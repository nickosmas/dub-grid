import type { EnrichedAuditEntry } from "./enrich";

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
const DUBGRID_ACTOR_ID = "dubgrid";

const isByDubGrid = (details: Record<string, unknown> | null | undefined) =>
  details?.initiated_by === "gridmaster";

/**
 * An entry as the organization's own admins may read it: DubGrid's team is
 * never identified, and a visit carries only whose access it used.
 */
export function forOrganizationReader<TId>(
  entry: EnrichedAuditEntry<TId>,
): EnrichedAuditEntry<TId> {
  const shownAction = ORGANIZATION_ACTION_BY_WRITTEN[entry.action];
  if (!shownAction && !isByDubGrid(entry.details)) return entry;

  const anonymous = {
    ...entry,
    actorId: DUBGRID_ACTOR_ID,
    actorEmail: null,
    actorName: null,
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
