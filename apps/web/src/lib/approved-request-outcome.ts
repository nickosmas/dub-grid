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
      title: giver ? `Picked up from ${giver}` : "Picked up an open shift",
    };
  }

  const taker = request.targetEmpId ? nameOf(request.targetEmpId) : null;
  return { label: "Given away", kind, title: taker ? `Picked up by ${taker}` : "Given away" };
}
