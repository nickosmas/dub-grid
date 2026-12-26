import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import type {
  PlatformOrganizationDetail,
  PlatformOrganizationSummary,
} from "@/features/gridmaster/organization-summary";
import { refusePlatformAction, requirePlatformPermission } from "@/lib/api-auth";
import {
  evaluateOrgBillingAccess,
  getPlatformBillingPolicy,
  ORG_ACCESS_SELECT,
  type OrgBillingRow,
} from "@/lib/billing-policy";
import { rowToOrganization } from "@/lib/db/mappers";
import { orgDb } from "@/lib/db/org-db";
import { ORGANIZATION_COLS } from "@/lib/db/shared";
import type { DbOrganization } from "@/lib/db/types";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";

type AccessRow = OrgBillingRow & {
  id: string;
  name: string;
  slug: string | null;
  archived_at: string | null;
};

const querySchema = z.object({ orgId: z.guid().optional() });

/**
 * Finding an organization, for the roles that work on one, or one
 * organization's details with `orgId`. It says whether an organization is
 * locked and never why, since billing is another role's work.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requirePlatformPermission(req, [
      "organizations.lookup",
      "organizations.read",
    ]);
    if ("response" in auth) return auth.response;

    const query = querySchema.safeParse({
      orgId: req.nextUrl.searchParams.get("orgId") ?? undefined,
    });
    if (!query.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
    }
    const { orgId } = query.data;
    const refusal = refusePlatformAction(
      auth,
      orgId ? "organizations.read" : "organizations.lookup",
    );
    if (refusal) return refusal;

    const client = getServiceClient();
    if (orgId) {
      const detail = await loadDetail(client, orgId);
      return detail
        ? NextResponse.json(detail)
        : NextResponse.json({ error: "Organization not found." }, { status: 404 });
    }

    const [{ data, error }, policy] = await Promise.all([
      client
        .from("organizations")
        .select(`id, name, slug, ${ORG_ACCESS_SELECT}`)
        .eq("workspace_kind", "real")
        .order("name"),
      getPlatformBillingPolicy(client),
    ]);
    if (error) throw error;
    const organizations: PlatformOrganizationSummary[] = await Promise.all(
      ((data ?? []) as unknown as AccessRow[]).map(async (row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        state: await organizationState(client, row, policy),
      })),
    );
    return NextResponse.json({ organizations });
  } catch (error) {
    logger.error(
      { err: error, path: "/api/gridmaster/organizations" },
      "gridmaster organization lookup failed",
    );
    return NextResponse.json(
      { error: "We couldn't load the organizations. Refresh and try again." },
      { status: 500 },
    );
  }
}

async function organizationState(
  client: SupabaseClient,
  row: AccessRow,
  policy: Awaited<ReturnType<typeof getPlatformBillingPolicy>>,
): Promise<PlatformOrganizationSummary["state"]> {
  if (row.archived_at) return "archived";
  if (row.suspended_at) return "suspended";
  return (await evaluateOrgBillingAccess(client, row, { policy })).isLocked ? "locked" : "active";
}

async function loadDetail(
  client: SupabaseClient,
  orgId: string,
): Promise<PlatformOrganizationDetail | null> {
  const [organization, access, admin, policy] = await Promise.all([
    client
      .from("organizations")
      .select(ORGANIZATION_COLS)
      .eq("id", orgId)
      .eq("workspace_kind", "real")
      .maybeSingle(),
    client
      .from("organizations")
      .select(`id, name, slug, ${ORG_ACCESS_SELECT}`)
      .eq("id", orgId)
      .maybeSingle(),
    orgDb(client, orgId)
      .query("organization_memberships", (memberships) => memberships.select("user_id"))
      .eq("org_role", "super_admin")
      .is("archived_at", null)
      .order("joined_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    getPlatformBillingPolicy(client),
  ]);
  if (organization.error) throw organization.error;
  if (access.error) throw access.error;
  if (admin.error) throw admin.error;
  if (!organization.data || !access.data) return null;

  const mapped = rowToOrganization(organization.data as unknown as DbOrganization);
  return {
    organization: {
      ...mapped,
      subscriptionStatus: null,
      trialEndsAt: null,
      trialStartedAt: null,
    },
    state: await organizationState(client, access.data as unknown as AccessRow, policy),
    firstSuperAdmin: admin.data ? await loadContact(client, admin.data.user_id as string) : null,
  };
}

async function loadContact(client: SupabaseClient, userId: string) {
  const [profile, account] = await Promise.all([
    client.from("profiles").select("first_name, last_name").eq("id", userId).maybeSingle(),
    client.auth.admin.getUserById(userId),
  ]);
  if (profile.error) throw profile.error;
  if (account.error) throw account.error;
  const name = [profile.data?.first_name, profile.data?.last_name].filter(Boolean).join(" ");
  return { name, email: account.data.user?.email ?? null };
}
