import type { SupabaseClient } from "@supabase/supabase-js";
import { DUBGRID_BILLING_ACTOR_LABEL } from "@/lib/client-facing";
import type { EnrichedAuditEntry } from "./enrich";
import { getAuditCategory } from "./registry";

/**
 * A visit by the DubGrid team as the organization reads it, keyed by the row
 * that was written. The reason, address and team member stay in Gridmaster.
 */
const ORGANIZATION_ACTION_BY_WRITTEN: Record<string, string> = {
  "impersonation.started": "support_access.account_used",
  "impersonation.view_started": "support_access.viewed",
};

const WRITTEN_BY_ORGANIZATION_ACTION = new Map(
  Object.entries(ORGANIZATION_ACTION_BY_WRITTEN).map(([written, shown]) => [shown, written]),
);

/** The stored name to query for an action an organization may read. */
export function writtenAuditAction(action: string): string {
  return WRITTEN_BY_ORGANIZATION_ACTION.get(action) ?? action;
}

export function isSupportAccess(action: string): boolean {
  return WRITTEN_BY_ORGANIZATION_ACTION.has(action);
}

/** Not null, since a row without an actor reads as an automatic update. */
export const DUBGRID_ACTOR_ID = "dubgrid";

const SIGN_OUT_ACTIONS = new Set([
  "user.force_logout",
  "user.session_ended",
  "security_session_revoked",
]);

/**
 * The team an organization sees behind a change. It names the kind of work and
 * never the role of whoever did it: an Owner does every team's work, and a label
 * of their own would point them out (owner, 2026-12-27).
 */
function dubGridTeamLabel(writtenAction: string): string {
  if (SIGN_OUT_ACTIONS.has(writtenAction)) return "DubGrid Security";
  switch (getAuditCategory(writtenAction)) {
    case "billing":
      return DUBGRID_BILLING_ACTOR_LABEL;
    case "organization":
      return "DubGrid Operations";
    case "security":
      return "DubGrid Security";
    default:
      return "DubGrid Support";
  }
}

const isByDubGrid = (details: Record<string, unknown> | null | undefined) =>
  details?.initiated_by === "gridmaster" || details?.initiated_by === "gridmaster_sync";

/** Accounts that are, or ever were, on the DubGrid team. */
async function fetchTeamAccountIds(
  serviceClient: SupabaseClient,
  actorIds: string[],
): Promise<Set<string>> {
  if (actorIds.length === 0) return new Set();
  const [owners, members] = await Promise.all([
    serviceClient.from("profiles").select("id, platform_role").in("id", actorIds),
    serviceClient.from("platform_role_assignments").select("user_id").in("user_id", actorIds),
  ]);
  if (owners.error) throw owners.error;
  if (members.error) throw members.error;
  const team = new Set([
    ...owners.data.filter((row) => row.platform_role === "gridmaster").map((row) => row.id),
    ...members.data.map((row) => row.user_id),
  ] as string[]);

  // An Owner or Administrator who left holds no role any more, but every
  // account they worked in still names them.
  const others = actorIds.filter((id) => !team.has(id));
  if (others.length === 0) return team;
  const sessions = await serviceClient
    .from("impersonation_sessions")
    .select("gridmaster_id")
    .in("gridmaster_id", others);
  if (sessions.error) throw sessions.error;
  for (const row of sessions.data) team.add(row.gridmaster_id as string);
  return team;
}

/**
 * Entries as the organization's own admins may read them: DubGrid's team is
 * never identified. A change made inside a member's account says only who acted,
 * so the team is found by account as well as by what the row says of itself.
 */
export async function forOrganizationReaders<TId>(
  serviceClient: SupabaseClient,
  entries: EnrichedAuditEntry<TId>[],
  viewerId: string,
): Promise<EnrichedAuditEntry<TId>[]> {
  const actorIds = new Set(
    entries.flatMap(({ actorId }) => (actorId && actorId !== viewerId ? [actorId] : [])),
  );
  const team = await fetchTeamAccountIds(serviceClient, [...actorIds]);
  return entries.map((entry) => forOrganizationReader(entry, team));
}

/** What the team typed for itself, as `audit_log_private` keeps it. */
export function withoutPrivateDetails(details: Record<string, unknown>): Record<string, unknown> {
  const { reason: _reason, justification: _justification, ...shown } = details;
  return shown;
}

/** A visit carries only whose access it used. */
export function forOrganizationReader<TId>(
  entry: EnrichedAuditEntry<TId>,
  team: ReadonlySet<string> = new Set(),
): EnrichedAuditEntry<TId> {
  const shownAction = ORGANIZATION_ACTION_BY_WRITTEN[entry.action];
  const byTeam =
    entry.byDubGrid === true || isByDubGrid(entry.details) || team.has(entry.actorId ?? "");
  if (!shownAction && !byTeam) return entry;

  const anonymous = {
    ...entry,
    details: withoutPrivateDetails(entry.details),
    actorId: DUBGRID_ACTOR_ID,
    actorEmail: null,
    actorName: dubGridTeamLabel(entry.action),
    actorAvatarColor: null,
  };
  if (!shownAction) return anonymous;

  const { role, targetUserId } = entry.details ?? {};
  return {
    ...anonymous,
    action: shownAction,
    resourceType: "support_access",
    resourceId: null,
    details: {
      initiated_by: "gridmaster",
      ...(role ? { role } : {}),
      ...(targetUserId ? { targetUserId } : {}),
    },
  };
}
