import { chunkIds } from "@/features/notifications/server/contact-eligibility";
import { fetchAllRows } from "@/lib/db/shared";
import { orgDb } from "@/lib/db/org-db";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchHiddenPeople, requireOrgPermissions } from "@/app/api/shared/permissions";
import { getServiceClient } from "@/lib/supabase-service";
import { membershipRowToOrganizationUser } from "@/lib/db/mappers";
import { mapInBatches } from "@/lib/async-batch";
import type { DbOrganizationMembership } from "@/lib/db/types";
import type { OrganizationUser } from "@/types";
import { API_ERRORS } from "@dubgrid/client-errors";
import logger from "@/lib/logger";
import { readPlatformLeadIds } from "@/lib/platform-team";

const searchSchema = z.object({
  orgId: z.guid(),
});

const AUTH_LOOKUP_BATCH_SIZE = 25;

async function fetchOrganizationUserRows(
  orgId: string,
  hiddenUserIds: readonly string[],
): Promise<OrganizationUser[]> {
  const serviceClient = getServiceClient();
  const membershipRows = await fetchAllRows<DbOrganizationMembership>((from, to) =>
    orgDb(serviceClient, orgId)
      .query("organization_memberships", (rows) =>
        rows.select(
          "id, user_id, org_id, org_role, admin_permissions, joined_at, updated_at, archived_at, archived_by, department_ids, dept_admin_ids, phone, onboarding_completed_at, tooltip_tours_completed",
        ),
      )
      .is("archived_at", null)
      .order("id")
      .range(from, to),
  );
  const userIds = membershipRows.map((membership) => membership.user_id);

  const chunks = await Promise.all(
    chunkIds(userIds).map(async (ids) => {
      const [profilesResult, leadIds] = await Promise.all([
        serviceClient
          .from("profiles")
          .select("id, first_name, last_name, created_at")
          .in("id", ids),
        readPlatformLeadIds(serviceClient, ids),
      ]);
      if (profilesResult.error) throw profilesResult.error;
      return { profiles: profilesResult.data ?? [], leadIds };
    }),
  );
  const leadIds = new Set(chunks.flatMap((chunk) => [...chunk.leadIds]));

  const profiles = new Map(
    chunks
      .flatMap((chunk) => chunk.profiles)
      .map((profile) => [
        profile.id as string,
        {
          firstName: (profile.first_name as string | null) ?? null,
          lastName: (profile.last_name as string | null) ?? null,
          createdAt: (profile.created_at as string | null) ?? null,
        },
      ]),
  );
  const hidden = new Set(hiddenUserIds);
  const visibleMemberships = membershipRows.filter(
    (membership) => !leadIds.has(membership.user_id) && !hidden.has(membership.user_id),
  );

  // Only visible memberships reach the response, so gridmaster rows filtered out
  // above never need an Auth lookup. Batching what remains keeps a large
  // organization from opening one upstream request per member at once.
  const authUsersResult = await mapInBatches(
    visibleMemberships.map((membership) => membership.user_id),
    AUTH_LOOKUP_BATCH_SIZE,
    (userId) => serviceClient.auth.admin.getUserById(userId),
  );

  const authUsers = new Map(
    authUsersResult.map((result) => [
      result.data.user?.id ?? "",
      {
        email: result.data.user?.email ?? null,
        lastSignInAt: result.data.user?.last_sign_in_at ?? null,
      },
    ]),
  );

  return visibleMemberships.map((membership) =>
    membershipRowToOrganizationUser(membership, {
      email: authUsers.get(membership.user_id)?.email ?? null,
      firstName: profiles.get(membership.user_id)?.firstName ?? null,
      lastName: profiles.get(membership.user_id)?.lastName ?? null,
      platformRole: "none",
      createdAt: profiles.get(membership.user_id)?.createdAt ?? null,
      lastSignInAt: authUsers.get(membership.user_id)?.lastSignInAt ?? null,
    }),
  );
}

export async function GET(req: NextRequest) {
  try {
    const parsed = searchSchema.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
    }

    // Full membership rows carry admin telemetry (admin_permissions, emails,
    // last sign-in). Every real consumer is a super_admin/gridmaster surface
    // (access management, gridmaster portal), so gate accordingly.
    const orgAuth = await requireOrgPermissions(
      req,
      parsed.data.orgId,
      (permissions) => permissions.isSuperAdmin || permissions.isGridmaster,
      { platformPermission: "people.lookup" },
    );
    if ("response" in orgAuth) {
      return orgAuth.response;
    }

    // Use the auth-effective orgId so sandbox callers see their
    // sandbox's users, not the real organization's users.
    const users = await fetchOrganizationUserRows(orgAuth.orgId, await fetchHiddenPeople(orgAuth));
    return NextResponse.json({ users });
  } catch (error) {
    logger.error({ error }, "organization users GET failed");
    return NextResponse.json(
      { error: "Couldn't load the people in that organization. Refresh and try again." },
      { status: 500 },
    );
  }
}
