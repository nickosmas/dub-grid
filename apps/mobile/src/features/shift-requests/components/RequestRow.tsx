import type { MobileShiftRequest } from "@dubgrid/contracts";
import {
  describeShiftRequestPill,
  describeShiftRequestWaitingOn,
  isOwnShiftRequest,
} from "@dubgrid/domain";

export const REQUEST_ROW_AVATAR_SIZE = 26;

type RowState = { label: string; tone: "warning" | "success" | "muted" };

/** Where a request stands: what it waits on, or what came of it. */
export function describeRequestRowState(
  request: MobileShiftRequest,
  viewer: { needsYou: boolean; employeeId: string | null },
): RowState {
  if (request.status !== "open" && request.status !== "pending_approval") {
    return {
      label: describeShiftRequestPill(request.type, request.status).label.split(" · ").at(-1)!,
      tone: request.status === "approved" ? "success" : "muted",
    };
  }
  if (viewer.needsYou) return { label: "Needs you", tone: "warning" };
  if (
    request.status === "open" &&
    request.targetEmpId == null &&
    !isOwnShiftRequest(request, viewer.employeeId)
  ) {
    return { label: "Open", tone: "warning" };
  }
  return { label: describeShiftRequestWaitingOn(request), tone: "warning" };
}
