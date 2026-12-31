import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { z } from "zod";
import { isGridmasterAccess } from "@dubgrid/authz";
import type { OrganizationRole, PlatformRole } from "@dubgrid/domain";
import { platformRpcClient, requirePlatformPermission } from "@/lib/api-auth";
import { getServiceClient } from "@/lib/supabase-service";
import logger from "@/lib/logger";
import { USER_SESSION_ACTIVE_WINDOW_MS } from "@/features/account/server";
import { RECENT_SESSION_WINDOW_DAYS } from "@/features/gridmaster/gridmaster-hints";
import {
  loadTeamIds,
  onlyCustomerSessions,
} from "@/features/gridmaster/server/organization-sessions";
import { resolveActors } from "@/features/gridmaster/server/person-record";
import { readByIds } from "@/features/gridmaster/server/read-by-ids";
import type { GridmasterUserSession, GridmasterUserSessionOrg } from "@/types";

type Row = Record<string, unknown>;

interface UserLookup {
  name: string | null;
  email: string | null;
  platformRole: PlatformRole | null;
}

interface OrgLookup {
  name: string;
  slug: string | null;
}

const SESSION_SELECT =
  "id, user_id, org_id, supabase_session_id, platform, app_version, device_label, ip_address, last_active_at, created_at";
const MEMBERSHIP_SELECT = "user_id, org_id, org_role, archived_at";
const ORG_SELECT = "id, name, slug";
const PROFILE_SELECT = "id, first_name, last_name";
const RECENT_SESSION_WINDOW_MS = RECENT_SESSION_WINDOW_DAYS * 86_400_000;
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

const querySchema = z.object({
  orgId: z.guid().optional(),
  platform: z.enum(["web", "ios", "android", "unknown"]).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePlatformPermission(req, "sessions.read");
    if ("response" in auth) {
      return auth.response;
    }

    const parsed = querySchema.safeParse({
      orgId: req.nextUrl.searchParams.get("orgId") ?? undefined,
      platform: req.nextUrl.searchParams.get("platform") ?? undefined,
      limit: req.nextUrl.searchParams.get("limit") ?? undefined,
      offset: req.nextUrl.searchParams.get("offset") ?? undefined,
    });
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
    }

    const limit = parsed.data.limit ?? DEFAULT_PAGE_SIZE;
    const offset = parsed.data.offset ?? 0;

    const requestClient = platformRpcClient(req, auth);
    const serviceClient = getServiceClient();

    const {
      accounts: gridmasterAccounts,
      staffIds,
      teamUserIds,
    } = await loadTeamIds(requestClient, serviceClient);

    const sessionsQuery = onlyCustomerSessions(
      serviceClient.from("user_sessions").select(SESSION_SELECT),
      { teamUserIds, orgId: parsed.data.orgId, platform: parsed.data.platform },
    )
      .order("last_active_at", { ascending: false })
      .range(offset, offset + limit - 1);

    const sessionsResult = await sessionsQuery;
    if (sessionsResult.error) {
      throw sessionsResult.error;
    }
    const sessionRows = (sessionsResult.data ?? []) as Row[];

    // The team's sessions are few, so they're read in full: all of them for an
    // Owner, and for an Administrator those of the people below them.
    const visibleTeamIds = auth.access.includes("owner")
      ? teamUserIds
      : isGridmasterAccess(auth.access)
        ? staffIds
        : [];
    let gridmasterSessionRows: Row[] = [];
    if (visibleTeamIds.length > 0) {
      const { data, error } = await serviceClient
        .from("user_sessions")
        .select(SESSION_SELECT)
        .not("refresh_token_hash", "is", null)
        .in("user_id", visibleTeamIds)
        .order("last_active_at", { ascending: false });
      if (error) {
        throw error;
      }
      gridmasterSessionRows = (data ?? []) as Row[];
    }

    // Only the people on this page are read, so it doesn't grow with DubGrid.
    const shown = [...sessionRows, ...gridmasterSessionRows];
    const idsIn = (column: string) => [
      ...new Set(shown.map((row) => stringOrNull(row[column])).filter((id) => id !== null)),
    ];
    const userIds = idsIn("user_id");
    const [emails, memberships, organizations, profiles] = await Promise.all([
      resolveActors(serviceClient, userIds),
      readByIds<Row>(userIds, (ids, from, to) =>
        serviceClient
          .from("organization_memberships")
          .select(MEMBERSHIP_SELECT)
          .is("archived_at", null)
          .in("user_id", ids)
          .order("id")
          .range(from, to),
      ),
      readByIds<Row>(idsIn("org_id"), (ids, from, to) =>
        serviceClient
          .from("organizations")
          .select(ORG_SELECT)
          .in("id", ids)
          .order("id")
          .range(from, to),
      ),
      readByIds<Row>(userIds, (ids, from, to) =>
        serviceClient
          .from("profiles")
          .select(PROFILE_SELECT)
          .in("id", ids)
          .order("id")
          .range(from, to),
      ),
    ]);

    const mapArgs = {
      gridmasterAccounts,
      emails,
      memberships,
      organizations,
      profiles,
      now: new Date(),
    };

    const sessions = mapSessions({ sessions: sessionRows, ...mapArgs });
    const gridmasterSessions = mapSessions({ sessions: gridmasterSessionRows, ...mapArgs });

    return NextResponse.json({
      sessions: sessions.filter((session) => session.userPlatformRole !== "gridmaster"),
      gridmasterSessions,
    });
  } catch (error) {
    logger.error({ error }, "gridmaster security sessions GET failed");
    return NextResponse.json(
      { error: "Couldn't load your devices. Refresh and try again." },
      { status: 500 },
    );
  }
}

function mapSessions(input: {
  sessions: Row[];
  gridmasterAccounts: Row[];
  emails: Record<string, string>;
  memberships: Row[];
  organizations: Row[];
  profiles: Row[];
  now: Date;
}): GridmasterUserSession[] {
  const namesByUserId = new Map<string, string>();
  for (const row of input.profiles) {
    const id = stringOrNull(row.id);
    const name = fullName(row.first_name, row.last_name);
    if (!id || !name) continue;
    namesByUserId.set(id, name);
  }

  const usersById = new Map<string, UserLookup>();
  for (const [id, email] of Object.entries(input.emails)) {
    usersById.set(id, { name: namesByUserId.get(id) ?? null, email, platformRole: "none" });
  }

  for (const row of input.gridmasterAccounts) {
    const id = stringOrNull(row.id);
    if (!id) continue;
    usersById.set(id, {
      name: fullName(row.first_name, row.last_name) ?? namesByUserId.get(id) ?? null,
      email: stringOrNull(row.email),
      platformRole: "gridmaster",
    });
  }

  const orgsById = new Map<string, OrgLookup>();
  for (const row of input.organizations) {
    const id = stringOrNull(row.id);
    const name = stringOrNull(row.name);
    if (!id || !name) continue;
    orgsById.set(id, {
      name,
      slug: stringOrNull(row.slug),
    });
  }

  const orgsByUserAndOrg = new Map<string, GridmasterUserSessionOrg>();
  for (const row of input.memberships) {
    const userId = stringOrNull(row.user_id);
    const orgId = stringOrNull(row.org_id);
    if (!userId || !orgId) continue;
    const org = orgsById.get(orgId);
    orgsByUserAndOrg.set(`${userId}:${orgId}`, {
      orgId,
      orgName: org?.name ?? orgId,
      orgSlug: org?.slug ?? null,
      orgRole: organizationRoleOrNull(row.org_role),
    });
  }

  const nowMs = input.now.getTime();
  return input.sessions.map((row) => {
    const userId = stringOrNull(row.user_id) ?? "";
    const orgId = stringOrNull(row.org_id);
    const user = usersById.get(userId);
    return {
      id: stringOrNull(row.id) ?? "",
      userId,
      userName: user?.name ?? null,
      userEmail: user?.email ?? null,
      userPlatformRole: user?.platformRole ?? null,
      org: getSessionOrg(userId, orgId, orgsById, orgsByUserAndOrg),
      supabaseSessionId: stringOrNull(row.supabase_session_id),
      platform: userSessionPlatformOrNull(row.platform),
      appVersion: stringOrNull(row.app_version),
      deviceLabel: stringOrNull(row.device_label),
      ipAddress: stringOrNull(row.ip_address),
      lastActiveAt: String(row.last_active_at ?? ""),
      createdAt: String(row.created_at ?? ""),
      status: getSessionStatus(String(row.last_active_at ?? ""), nowMs),
    };
  });
}

function getSessionOrg(
  userId: string,
  orgId: string | null,
  orgsById: Map<string, OrgLookup>,
  orgsByUserAndOrg: Map<string, GridmasterUserSessionOrg>,
): GridmasterUserSessionOrg | null {
  if (!orgId) return null;
  const membershipOrg = orgsByUserAndOrg.get(`${userId}:${orgId}`);
  if (membershipOrg) return membershipOrg;
  const org = orgsById.get(orgId);
  return {
    orgId,
    orgName: org?.name ?? orgId,
    orgSlug: org?.slug ?? null,
    orgRole: null,
  };
}

function getSessionStatus(lastActiveAt: string, nowMs: number): GridmasterUserSession["status"] {
  const lastActiveMs = Date.parse(lastActiveAt);
  if (!Number.isFinite(lastActiveMs)) {
    return "stale";
  }
  const ageMs = nowMs - lastActiveMs;
  if (ageMs <= USER_SESSION_ACTIVE_WINDOW_MS) {
    return "active";
  }
  if (ageMs <= RECENT_SESSION_WINDOW_MS) {
    return "recent";
  }
  return "stale";
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function fullName(firstName: unknown, lastName: unknown): string | null {
  const name = [stringOrNull(firstName), stringOrNull(lastName)].filter(Boolean).join(" ").trim();
  return name || null;
}

function userSessionPlatformOrNull(value: unknown): GridmasterUserSession["platform"] {
  return value === "web" || value === "ios" || value === "android" ? value : null;
}

function organizationRoleOrNull(value: unknown): OrganizationRole | null {
  return typeof value === "string" && value.trim() ? (value as OrganizationRole) : null;
}
