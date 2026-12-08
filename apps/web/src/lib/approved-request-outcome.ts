import type { ApprovedRequestChange, ApprovedRequestOutcome, PublishChange } from "@/types";

/** Whether this day's person received the shift in a pickup, rather than gave it. */
function receivesPickup(
  change: Pick<PublishChange, "empId" | "kind">,
  request: ApprovedRequestChange,
): boolean {
  if (change.kind === "new") return true;
  if (change.kind === "deleted") return false;
  if (request.fromCallOff) return true;
  // A volunteer for an open shift is the requester; an offer's requester gives it away.
  return request.targetEmpId == null || change.empId !== request.requesterEmpId;
}

export function approvedRequestOutcome(
  change: Pick<PublishChange, "empId" | "kind" | "approvedRequest">,
  nameOf: (empId: string) => string | null | undefined,
): ApprovedRequestOutcome | null {
  const request = change.approvedRequest;
  if (!request) return null;
  const kind = change.kind;

  if (request.type === "swap") {
    const otherId =
      change.empId === request.requesterEmpId ? request.targetEmpId : request.requesterEmpId;
    const other = otherId ? nameOf(otherId) : null;
    return { label: "Swapped", kind, title: other ? `Swapped with ${other}` : "Swapped" };
  }

  if (request.type === "calloff") {
    return { label: "Called off", kind, title: "Called off" };
  }

  if (receivesPickup(change, request)) {
    const giver =
      !request.fromCallOff && request.targetEmpId != null && change.empId !== request.requesterEmpId
        ? nameOf(request.requesterEmpId)
        : null;
    return {
      label: "Picked up",
      kind,
      title: giver ? `Picked up from ${giver}` : "Picked up as an open shift",
    };
  }

  const taker = request.targetEmpId ? nameOf(request.targetEmpId) : null;
  return { label: "Given away", kind, title: taker ? `Picked up by ${taker}` : "Given away" };
}

/**
 * What an approved request did to each shift it touched, by the shift's key
 * (item 65b): only the shift picked up, given away, swapped or called off is
 * tagged, never the day's other shift. Null when the change carries no
 * per-shift records, and the day's outcome is all there is.
 */
export function approvedShiftOutcomes(
  change: Pick<PublishChange, "approvedRequest" | "shiftChanges">,
): Map<string, Pick<ApprovedRequestOutcome, "label" | "kind">> | null {
  const request = change.approvedRequest;
  if (!request || !change.shiftChanges) return null;
  const outcomes = new Map<string, Pick<ApprovedRequestOutcome, "label" | "kind">>();
  for (const record of change.shiftChanges) {
    if (record.item !== "shift" || !record.shiftKey || !record.requestRole) continue;
    const outcome: Pick<ApprovedRequestOutcome, "label" | "kind"> | null =
      record.requestRole === "called_off"
        ? { label: "Called off", kind: "deleted" }
        : request.type === "swap"
          ? { label: "Swapped", kind: "modified" }
          : record.requestRole === "taken"
            ? { label: "Picked up", kind: "new" }
            : { label: "Given away", kind: "deleted" };
    outcomes.set(record.shiftKey, outcome);
  }
  return outcomes;
}

/**
 * The day's outcome read from its shifts (item 65c): a pickup beside a shift
 * the person kept gained them a shift, so it reads green, not as a changed
 * day. Without per-shift records, or when the shifts disagree, the day's own
 * outcome stands.
 */
export function approvedDayOutcome(
  change: Pick<PublishChange, "empId" | "kind" | "approvedRequest" | "shiftChanges">,
  nameOf: (empId: string) => string | null | undefined,
): ApprovedRequestOutcome | null {
  const outcome = approvedRequestOutcome(change, nameOf);
  if (!outcome) return null;
  const byShift = [...(approvedShiftOutcomes(change)?.values() ?? [])];
  if (byShift.length === 0) return outcome;
  const labels = new Set(byShift.map((shift) => shift.label));
  const kinds = new Set(byShift.map((shift) => shift.kind));
  return {
    ...outcome,
    label: labels.size === 1 ? byShift[0]!.label : outcome.label,
    kind: kinds.size === 1 ? byShift[0]!.kind : outcome.kind,
  };
}
