import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { platformRoleCan } from "@dubgrid/authz";
import { API_ERRORS } from "@dubgrid/client-errors";
import {
  platformRpcClient,
  requirePlatformPermission,
  requireSensitiveActionAuth,
} from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import { getServiceClient } from "@/lib/supabase-service";
import logger from "@/lib/logger";
import { writeGridmasterAuditLog } from "@/app/api/gridmaster/_lib/audit";
import { endUserSessions } from "@/lib/auth/revocation";
import { loadAccountOrigins } from "@/features/gridmaster/server/account-origins";
import { readUnusedAccounts } from "@/features/gridmaster/server/deleted-accounts";
import { loadPersonTarget } from "@/features/gridmaster/server/person-target";
import { isSwitchedOn } from "@/lib/feature-flags";
import type { PlatformRole, OrganizationRole } from "@dubgrid/domain";
import { fetchAllRowsResult } from "@/lib/db/shared";
import type { PlatformUser, PlatformUserMembership, PlatformUserPastMembership } from "@/types";

const activationSchema = z.object({
  userId: z.guid(),
  orgId: z.guid(),
  deactivate: z.boolean(),
});

interface MembershipRow {
  user_id: string;
  org_id: string;
  org_role: OrganizationRole;
  archived_at: string | null;
  organizations: { name: string };
}

function groupMemberships(rows: MembershipRow[]) {
  const current = new Map<string, PlatformUserMembership[]>();
  const past = new Map<string, PlatformUserPastMembership[]>();
  for (const row of rows) {
    const membership = {
      orgId: row.org_id,
      orgName: row.organizations.name,
      orgRole: row.org_role,
    };
    if (row.archived_at) {
      const left = { ...membership, leftAt: row.archived_at };
      past.set(row.user_id, [...(past.get(row.user_id) ?? []), left]);
    } else {
      current.set(row.user_id, [...(current.get(row.user_id) ?? []), membership]);
    }
  }
  for (const memberships of current.values()) {
    memberships.sort((a, b) => a.orgName.localeCompare(b.orgName));
  }
  for (const memberships of past.values()) {
    memberships.sort((a, b) => Date.parse(b.leftAt) - Date.parse(a.leftAt));
  }
  return { current, past };
}

function mapPlatformUser(row: Record<string, unknown>): PlatformUser {
  return {
    id: row.id as string,
    email: (row.email as string | null) ?? null,
    firstName: null,
    lastName: null,
    platformRole: ((row.platform_role as string | null) ?? "none") as PlatformRole,
    orgRole: ((row.org_role as string | null) ?? null) as OrganizationRole | null,
    orgId: (row.org_id as string | null) ?? null,
    orgName: (row.org_name as string | null) ?? null,
    orgSlug: (row.org_slug as string | null) ?? null,
    createdAt: row.created_at as string,
    lastSignInAt: (row.last_sign_in_at as string | null) ?? null,
    deactivatedAt: (row.deactivated_at as string | null) ?? null,
  };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePlatformPermission(req, "people.lookup");
    if ("response" in auth) {
      return auth.response;
    }

    const result = await platformRpcClient(req, auth).rpc("get_all_users_with_profiles");
    if (result.error) {
      throw result.error;
    }

    const users: PlatformUser[] = (result.data ?? [])
      .filter((row: Record<string, unknown>) => row.platform_role !== "gridmaster")
      .map((row: Record<string, unknown>) => mapPlatformUser(row));
    const userIds = users.map((user) => user.id);
    const serviceClient = getServiceClient();
    const [
      sessionsResult,
      mobileTokensResult,
      membershipsResult,
      forceLogoutResult,
      profilesResult,
    ] =
      userIds.length > 0
        ? await Promise.all([
            serviceClient
              .from("user_sessions")
              .select("user_id, last_active_at")
              .in("user_id", userIds),
            serviceClient
              .from("mobile_device_tokens")
              .select("user_id, disabled_at")
              .in("user_id", userIds),
            fetchAllRowsResult<MembershipRow>((from, to) =>
              serviceClient
                .from("organization_memberships")
                .select("user_id, org_id, org_role, archived_at, organizations!inner(name)")
                .in("user_id", userIds)
                .eq("organizations.workspace_kind", "real")
                .order("id")
                .range(from, to)
                .returns<MembershipRow[]>(),
            ),
            serviceClient
              .from("audit_log")
              .select("resource_id, created_at")
              .eq("action", "user.force_logout")
              .in("resource_id", userIds)
              .order("created_at", { ascending: false }),
            serviceClient
              .from("profiles")
              .select("id, first_name, last_name, terminated_at, terminated_reason")
              .in("id", userIds),
          ])
        : [
            { data: [], error: null },
            { data: [], error: null },
            { data: [], error: null },
            { data: [], error: null },
            { data: [], error: null },
          ];
    for (const extraResult of [
      sessionsResult,
      mobileTokensResult,
      membershipsResult,
      forceLogoutResult,
      profilesResult,
    ]) {
      if (extraResult.error) throw extraResult.error;
    }
    const dayAgo = Date.now() - 86_400_000;
    const activeSessionsByUser = countBy(
      (sessionsResult.data ?? []).filter(
        (row: Record<string, unknown>) => Date.parse(String(row.last_active_at ?? "")) >= dayAgo,
      ) as Record<string, unknown>[],
      "user_id",
    );
    const mobileDevicesByUser = countBy(
      (mobileTokensResult.data ?? []).filter(
        (row: Record<string, unknown>) => !row.disabled_at,
      ) as Record<string, unknown>[],
      "user_id",
    );
    const { current: membershipsByUser, past: pastByUser } = groupMemberships(
      (membershipsResult.data ?? []) as MembershipRow[],
    );
    const [origins, unused, deletesUnused] = await Promise.all([
      loadAccountOrigins(
        serviceClient,
        users.filter(({ id }) => !membershipsByUser.has(id) && !pastByUser.has(id)),
      ),
      readUnusedAccounts(serviceClient),
      isSwitchedOn("cron_unused_accounts"),
    ]);
    const profileByUser = new Map(
      ((profilesResult.data ?? []) as Record<string, unknown>[]).map((row) => [row.id, row]),
    );
    const profileText = (userId: string, column: string) => {
      const value = profileByUser.get(userId)?.[column];
      return typeof value === "string" && value.trim() ? value : null;
    };
    const lastForceLogoutByUser = new Map<string, string>();
    for (const row of (forceLogoutResult.data ?? []) as Record<string, unknown>[]) {
      const userId = typeof row.resource_id === "string" ? row.resource_id : null;
      if (userId && !lastForceLogoutByUser.has(userId)) {
        lastForceLogoutByUser.set(userId, String(row.created_at ?? ""));
      }
    }

    const seesSessions = platformRoleCan(auth.access, "sessions.read");
    return NextResponse.json({
      deletesUnused,
      users: users.map((user: PlatformUser) => ({
        ...user,
        firstName: profileText(user.id, "first_name"),
        lastName: profileText(user.id, "last_name"),
        membershipCount: membershipsByUser.get(user.id)?.length ?? 0,
        memberships: membershipsByUser.get(user.id) ?? [],
        pastMemberships: pastByUser.get(user.id) ?? [],
        ...origins.get(user.id),
        unused: unused.get(user.id) ?? null,
        activeSessionCount: seesSessions ? (activeSessionsByUser.get(user.id) ?? 0) : 0,
        mobileDeviceCount: seesSessions ? (mobileDevicesByUser.get(user.id) ?? 0) : 0,
        lastForceLogoutAt: seesSessions ? (lastForceLogoutByUser.get(user.id) ?? null) : null,
        terminatedAt: profileText(user.id, "terminated_at"),
        terminatedReason: profileText(user.id, "terminated_reason"),
      })),
    });
  } catch (error) {
    logger.error({ error }, "gridmaster users GET failed");
    return NextResponse.json(
      { error: "Couldn't load the people list. Refresh and try again." },
      { status: 500 },
    );
  }
}

function countBy(rows: Record<string, unknown>[], key: string) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const value = typeof row[key] === "string" ? row[key] : null;
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

export async function PATCH(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) {
    return csrfError;
  }

  try {
    const auth = await requirePlatformPermission(req, "people.access.manage");
    if ("response" in auth) {
      return auth.response;
    }

    // Deactivating signs someone out everywhere, like the other account
    // actions on the person page, so it needs fresh proof too (F-80).
    const assurance = await requireSensitiveActionAuth(req);
    if ("response" in assurance) {
      return assurance.response;
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
    }

    const parsed = activationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
    }

    const { userId, deactivate } = parsed.data;
    const serviceClient = getServiceClient();
    const target = await loadPersonTarget(serviceClient, userId, auth);
    if (!target) {
      return NextResponse.json(
        { error: "Couldn't find that account. Refresh the page and try again." },
        { status: 404 },
      );
    }
    // Deactivation is account-wide; the row joins an organization's activity
    // only when the person belongs to it, never on the client's word (F-93).
    const { data: membership, error: membershipError } = await serviceClient
      .from("organization_memberships")
      .select("org_id")
      .eq("user_id", userId)
      .eq("org_id", parsed.data.orgId)
      .maybeSingle();
    if (membershipError) throw membershipError;

    const { error } = await serviceClient
      .from("profiles")
      .update({
        deactivated_at: deactivate ? new Date().toISOString() : null,
        deactivated_by: deactivate ? auth.user.id : null,
      })
      .eq("id", userId);

    if (error) {
      throw error;
    }

    // The hook refuses a deactivated account at the next token issue; ending
    // its sessions also deletes their refresh tokens, so a device cannot mint
    // new ones after reactivation (F-89).
    if (deactivate) {
      await endUserSessions(userId);
    }

    await writeGridmasterAuditLog({
      serviceClient,
      actor: auth.user,
      action: deactivate ? "user.deactivated" : "user.reactivated",
      resourceType: "user",
      resourceId: userId,
      orgId: membership ? parsed.data.orgId : null,
      details: { targetUserId: userId },
      request: req,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "gridmaster users PATCH failed");
    return NextResponse.json(
      { error: "Couldn't update their status. Try again." },
      { status: 500 },
    );
  }
}
