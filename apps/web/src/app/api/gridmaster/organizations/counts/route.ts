import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { PlatformPermission } from "@dubgrid/authz";
import { API_ERRORS } from "@dubgrid/client-errors";
import type { CountedList, OrganizationCounts } from "@/features/gridmaster/organization-summary";
import { EMAIL_RESULT_KEYS } from "@/features/gridmaster/emails";
import { narrowEmails } from "@/features/gridmaster/server/emails";
import {
  loadTeamIds,
  onlyCustomerSessions,
} from "@/features/gridmaster/server/organization-sessions";
import { platformRpcClient, refusePlatformAction, requirePlatformPermission } from "@/lib/api-auth";
import { actionPrefixesSchema } from "@/lib/audit/action-prefixes";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

/** How many organizations are counted at once. */
const BATCH = 10;

const PERMISSION: Record<CountedList, PlatformPermission> = {
  activity: "activity.read",
  sessions: "sessions.read",
  impersonation: "impersonation.history",
  views: "impersonation.history",
  emails: "invitations.manage",
};

const querySchema = z.discriminatedUnion("of", [
  z.object({
    of: z.literal("activity"),
    startDate: z.string().datetime(),
    endDate: z.string().datetime(),
    actionPrefixes: actionPrefixesSchema,
    resourceType: z.string().min(1).max(64).optional(),
  }),
  z.object({
    of: z.literal("sessions"),
    platform: z.enum(["web", "ios", "android", "unknown"]).optional(),
  }),
  z.object({ of: z.literal("impersonation") }),
  z.object({ of: z.literal("views") }),
  z.object({
    of: z.literal("emails"),
    result: z.enum(EMAIL_RESULT_KEYS).optional(),
    search: z.string().trim().min(1).max(254).optional(),
  }),
]);

type Counted = PromiseLike<{ count: number | null; error: unknown }>;

const COUNT = { count: "exact", head: true } as const;

/** Counts one organization's rows, or everyone's when no organization is given. */
async function counterFor(
  req: NextRequest,
  auth: Parameters<typeof platformRpcClient>[1],
  query: z.infer<typeof querySchema>,
): Promise<(orgId?: string) => Counted> {
  const client = getServiceClient();
  switch (query.of) {
    case "activity":
      return (orgId) => {
        let rows = client
          .from("audit_log")
          .select("id", COUNT)
          .gte("created_at", query.startDate)
          .lte("created_at", query.endDate);
        if (orgId) rows = rows.eq("org_id", orgId);
        if (query.resourceType) rows = rows.eq("resource_type", query.resourceType);
        if (query.actionPrefixes?.length) {
          rows = rows.or(query.actionPrefixes.map((prefix) => `action.like.${prefix}%`).join(","));
        }
        return rows;
      };
    case "sessions": {
      const { teamUserIds } = await loadTeamIds(platformRpcClient(req, auth), client);
      return (orgId) =>
        onlyCustomerSessions(client.from("user_sessions").select("id", COUNT), {
          teamUserIds,
          orgId,
          platform: query.platform,
        });
    }
    case "impersonation":
      return (orgId) => {
        const rows = client.from("impersonation_sessions").select("session_id", COUNT);
        return orgId ? rows.eq("target_org_id", orgId) : rows;
      };
    case "views":
      return (orgId) => {
        const rows = client.from("organization_view_sessions").select("session_id", COUNT);
        return orgId ? rows.eq("org_id", orgId) : rows;
      };
    case "emails":
      return (orgId) =>
        narrowEmails(client.from("email_deliveries").select("id", COUNT), {
          orgId,
          result: query.result,
          search: query.search,
        });
  }
}

/** How many rows a Gridmaster list holds for each organization, under the filters it has on. */
export async function GET(req: NextRequest) {
  try {
    const auth = await requirePlatformPermission(req, [
      "activity.read",
      "sessions.read",
      "impersonation.history",
      "invitations.manage",
    ]);
    if ("response" in auth) return auth.response;

    const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
    }
    const refused = refusePlatformAction(auth, PERMISSION[parsed.data.of]);
    if (refused) return refused;

    const { data, error } = await getServiceClient()
      .from("organizations")
      .select("id")
      .eq("workspace_kind", "real");
    if (error) throw error;

    const countRows = await counterFor(req, auth, parsed.data);
    const read = async (orgId?: string) => {
      const result = await countRows(orgId);
      if (result.error) throw result.error;
      return result.count ?? 0;
    };
    const orgIds = (data ?? []).map(({ id }) => id as string);
    const counts: OrganizationCounts = { total: await read(), byOrganization: {} };
    for (let start = 0; start < orgIds.length; start += BATCH) {
      await Promise.all(
        orgIds.slice(start, start + BATCH).map(async (orgId) => {
          counts.byOrganization[orgId] = await read(orgId);
        }),
      );
    }
    return NextResponse.json(counts);
  } catch (error) {
    logger.error(
      { err: error, path: "/api/gridmaster/organizations/counts" },
      "gridmaster organization counts failed",
    );
    return NextResponse.json(
      { error: "Couldn't count each organization. Refresh and try again." },
      { status: 500 },
    );
  }
}
