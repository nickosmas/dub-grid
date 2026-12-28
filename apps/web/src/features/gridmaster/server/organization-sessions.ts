import type { SupabaseClient } from "@supabase/supabase-js";

type Row = Record<string, unknown>;

interface SessionQuery {
  not(column: string, operator: string, value: unknown): this;
  filter(column: string, operator: string, value: unknown): this;
  eq(column: string, value: unknown): this;
  is(column: string, value: null): this;
}

export type SessionPlatformFilter = "web" | "ios" | "android" | "unknown";

/** Everyone on the DubGrid team, whose sessions belong to no organization. */
export async function loadTeamIds(
  requestClient: Pick<SupabaseClient, "rpc">,
  serviceClient: Pick<SupabaseClient, "from">,
): Promise<{ accounts: Row[]; staffIds: string[]; teamUserIds: string[] }> {
  // Team accounts have platform_role 'none', so only this table tells them apart.
  const [accountsResult, assignmentsResult] = await Promise.all([
    requestClient.rpc("get_gridmaster_accounts"),
    serviceClient.from("platform_role_assignments").select("user_id").is("revoked_at", null),
  ]);
  if (accountsResult.error) throw accountsResult.error;
  if (assignmentsResult.error) throw assignmentsResult.error;
  const accounts = (accountsResult.data ?? []) as Row[];
  const idsOf = (rows: Row[], column: string) =>
    rows
      .map((row) => row[column])
      .filter((id): id is string => typeof id === "string" && id !== "");
  const staffIds = idsOf((assignmentsResult.data ?? []) as Row[], "user_id");
  return { accounts, staffIds, teamUserIds: [...idsOf(accounts, "id"), ...staffIds] };
}

/** The sessions the Sessions page lists, so its rows and its counts can't disagree. */
export function onlyCustomerSessions<Q>(
  query: Q,
  {
    teamUserIds,
    orgId,
    platform,
  }: { teamUserIds: string[]; orgId?: string; platform?: SessionPlatformFilter },
): Q {
  // Skip transient rows inserted by the JWT hook / switch_org before
  // track-session fills in device + org. Matches the filter used by
  // fetchUserSessionsForUser.
  let narrowed = (query as SessionQuery).not("refresh_token_hash", "is", null);
  if (teamUserIds.length > 0) {
    narrowed = narrowed.filter("user_id", "not.in", `(${teamUserIds.join(",")})`);
  }
  if (orgId) narrowed = narrowed.eq("org_id", orgId);
  if (platform === "unknown") narrowed = narrowed.is("platform", null);
  else if (platform) narrowed = narrowed.eq("platform", platform);
  return narrowed as Q;
}
