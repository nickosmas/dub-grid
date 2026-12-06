/**
 * The count beside Dashboard (item 63): work waiting on this person, which
 * drops only when it is answered. Web and mobile count with these, so the
 * same person sees the same number on both.
 */

export type NeedsYouInput =
  | {
      kind: "manager";
      /** Requests waiting on this person's approval. */
      approvals: number;
      /** Any change in the draft not yet published, from today on. */
      hasDraftChanges: boolean;
      /** Any shift short of the coverage set for today or tomorrow. */
      hasUrgentOpenShifts: boolean;
    }
  | {
      kind: "staff";
      /** Swaps a teammate offered that wait on this person's answer. */
      swapsAwaitingYou: number;
    };

/**
 * Managers count each request to approve, plus one for unpublished changes and
 * one for urgent open shifts, as the Dashboard's Needs you lists them. Staff
 * count only the swaps waiting on their answer: an open shift they could pick
 * up is their choice, not work (owner, 2026-12-05).
 */
export function countNeedsYou(input: NeedsYouInput): number {
  if (input.kind === "staff") return Math.max(0, input.swapsAwaitingYou);
  return (
    Math.max(0, input.approvals) +
    (input.hasDraftChanges ? 1 : 0) +
    (input.hasUrgentOpenShifts ? 1 : 0)
  );
}

export interface SwapLike {
  type: string;
  status: string;
  targetEmpId: string | null;
}

/** A swap offered to this person that waits on their Accept or Decline. */
export function isSwapAwaitingAnswer(request: SwapLike, employeeId: string): boolean {
  return request.type === "swap" && request.status === "open" && request.targetEmpId === employeeId;
}
