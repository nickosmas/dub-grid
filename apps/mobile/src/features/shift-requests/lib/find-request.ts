import type { MobileOpenShift, MobileShiftRequest } from "@dubgrid/contracts";
import { isOpenShiftVolunteer } from "@dubgrid/domain";

type LoadedRequests = {
  /** The live list: what waits, and what was decided on a shift still ahead. */
  live: readonly MobileShiftRequest[];
  /** Past requests loaded so far. */
  past: readonly MobileShiftRequest[];
  /** The request loaded by its own id. */
  byId?: readonly MobileShiftRequest[];
};

const isDecided = (request: MobileShiftRequest) =>
  request.status !== "open" && request.status !== "pending_approval";

/**
 * A request from everything loaded. A decided one comes from past requests
 * when it's there: only that copy says who decided it and each step it took.
 */
export function findLoadedRequest(
  id: string | null | undefined,
  { live, past, byId = [] }: LoadedRequests,
): MobileShiftRequest | null {
  if (!id) return null;
  const full = [...past, ...byId].filter((request) => request.id === id);
  return full.find(isDecided) ?? live.find((request) => request.id === id) ?? full[0] ?? null;
}

/**
 * Whether a request has to be asked for by its id: the lists don't hold it, or
 * hold only the live copy of a decided one.
 */
export function needsRequestLoad(
  id: string | null | undefined,
  loaded: Pick<LoadedRequests, "live" | "past">,
): boolean {
  if (!id) return false;
  const found = findLoadedRequest(id, loaded);
  return found == null || (isDecided(found) && !loaded.past.some((request) => request.id === id));
}

/** An open shift as claiming it names it. */
export type VolunteeredShift = {
  empId: string;
  shiftDate: string;
  focusAreaId: number;
  state: MobileOpenShift["state"];
};

/** The request that claiming an open shift made, which the answer to it doesn't name. */
export function findVolunteeredRequest(
  requests: readonly MobileShiftRequest[],
  { empId, shiftDate, focusAreaId, state }: VolunteeredShift,
): MobileShiftRequest | null {
  return (
    requests.find(
      (request) =>
        isOpenShiftVolunteer(request) &&
        request.requesterEmpId === empId &&
        request.requesterShiftDate === shiftDate &&
        (request.requesterState.focusAreaId ?? request.requesterPresentation?.focusAreaId) ===
          focusAreaId &&
        request.requesterState.segments.some((asked) =>
          state.segments.some(
            (open) => open.shiftId === asked.shiftId && open.jobId === asked.jobId,
          ),
        ),
    ) ?? null
  );
}
