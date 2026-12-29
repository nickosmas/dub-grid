import { fetchDeletedAccountNames } from "@/lib/db/deleted-accounts";
import { orgDb } from "@/lib/db/org-db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { validateCsrfOrigin } from "@/lib/csrf";
import { API_ERRORS } from "@dubgrid/client-errors";
import logger from "@/lib/logger";
import { requireOrgPermissions } from "@/app/api/shared/permissions";

const actorNamesSchema = z.object({
  orgId: z.guid(),
  ids: z.array(z.guid()).min(1).max(200),
});

function formatDisplayName(firstName: string | null, lastName: string | null): string | null {
  const name = [firstName?.trim(), lastName?.trim()].filter(Boolean).join(" ").trim();
  return name || null;
}

/** A Test Sandbox's sample schedule is published by someone of the organization it copies. */
async function membersOfSandboxSource(
  serviceClient: SupabaseClient,
  orgId: string,
  ids: string[],
): Promise<string[]> {
  const { data: org, error: orgError } = await serviceClient
    .from("organizations")
    .select("sandbox_source_org_id")
    .eq("id", orgId)
    .eq("workspace_kind", "sandbox")
    .maybeSingle();
  if (orgError) throw orgError;
  if (!org?.sandbox_source_org_id) return [];
  const { data, error } = await orgDb(serviceClient, org.sandbox_source_org_id as string)
    .query("organization_memberships", (rows) => rows.select("user_id"))
    .in("user_id", ids)
    .is("archived_at", null);
  if (error) throw error;
  return (data ?? []).map((row) => row.user_id as string);
}

export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
    }

    const parsed = actorNamesSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
    }

    // Route this read through the shared guard as well as mutations. It
    // verifies membership and archive state and, crucially, redirects a
    // sandboxed caller to their owned Test Sandbox before service-role reads.
    const orgAuth = await requireOrgPermissions(req, parsed.data.orgId, () => true, {
      allowDuringSetup: true,
      allowLockedOrganization: true,
    });
    if ("response" in orgAuth) {
      return orgAuth.response;
    }

    // These names say who published and who edited each cell, which the
    // organization may keep from staff (item 46f).
    if (!orgAuth.scheduleVisibility.showPublisher) {
      return NextResponse.json({ names: {} });
    }

    const ids = Array.from(new Set(parsed.data.ids));
    const { orgId, serviceClient } = orgAuth;

    // profiles is a global (not per-org) table, so scope the lookup to ids
    // that are actually members of orgId first — otherwise any org member
    // could submit arbitrary UUIDs and resolve names of users in other orgs.
    const { data: memberships, error: membershipError } = await orgDb(serviceClient, orgId)
      .query("organization_memberships", (rows) => rows.select("user_id"))
      .in("user_id", ids)
      .is("archived_at", null);

    if (membershipError) {
      throw membershipError;
    }

    const orgMemberIds = (memberships ?? []).map((row) => row.user_id as string);
    const others = ids.filter((id) => !orgMemberIds.includes(id));
    if (others.length > 0) {
      orgMemberIds.push(...(await membersOfSandboxSource(serviceClient, orgId, others)));
    }

    const { data: profiles, error: profileError } =
      orgMemberIds.length > 0
        ? await serviceClient
            .from("profiles")
            .select("id, first_name, last_name")
            .in("id", orgMemberIds)
        : { data: [], error: null };

    if (profileError) {
      throw profileError;
    }

    const names: Record<string, string> = {};
    for (const row of profiles ?? []) {
      const name = formatDisplayName(
        (row.first_name as string | null) ?? null,
        (row.last_name as string | null) ?? null,
      );
      if (name) {
        names[row.id as string] = name;
      }
    }

    const leftIds = ids.filter((id) => !names[id]);
    if (leftIds.length > 0) {
      for (const row of await fetchDeletedAccountNames(serviceClient, leftIds, {
        memberOf: orgId,
      })) {
        const name = formatDisplayName(row.first_name, row.last_name);
        if (name) names[row.id] = name;
      }
    }

    const unresolvedIds = ids.filter((id) => !names[id]);
    if (unresolvedIds.length > 0) {
      const { data: employees, error: employeeError } = await orgDb(serviceClient, orgId)
        .query("employees", (rows) => rows.select("user_id, first_name, last_name"))
        .in("user_id", unresolvedIds);

      if (employeeError) {
        throw employeeError;
      }

      for (const row of employees ?? []) {
        const userId = (row.user_id as string | null) ?? null;
        if (!userId) continue;
        const name = formatDisplayName(
          (row.first_name as string | null) ?? null,
          (row.last_name as string | null) ?? null,
        );
        if (name) {
          names[userId] = name;
        }
      }
    }

    return NextResponse.json({ names });
  } catch (error) {
    logger.error({ error }, "schedule actor names POST failed");
    return NextResponse.json(
      { error: "Couldn't load who made each change. Refresh and try again." },
      { status: 500 },
    );
  }
}
