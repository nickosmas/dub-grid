import type { MobileShiftRequest } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import { findLoadedRequest, findVolunteeredRequest, needsRequestLoad } from "./find-request";

const request = (status: MobileShiftRequest["status"], adminName: string | null = null) =>
  ({ id: "r", status, adminName }) as MobileShiftRequest;

describe("findLoadedRequest", () => {
  it("prefers the past copy of a decided request, which names who decided it", () => {
    const full = request("approved", "Maria Lopez");
    expect(findLoadedRequest("r", { live: [request("approved")], past: [full] })).toBe(full);
    expect(findLoadedRequest("r", { live: [request("approved")], past: [], byId: [full] })).toBe(
      full,
    );
  });

  it("reads a waiting request from the live list, which refreshes", () => {
    const live = request("pending_approval");
    expect(findLoadedRequest("r", { live: [live], past: [], byId: [request("open")] })).toBe(live);
  });

  it("finds one the lists don't reach, and nothing for one nobody has", () => {
    const far = request("open");
    expect(findLoadedRequest("r", { live: [], past: [], byId: [far] })).toBe(far);
    expect(findLoadedRequest("other", { live: [], past: [far], byId: [far] })).toBeNull();
    expect(findLoadedRequest(null, { live: [far], past: [] })).toBeNull();
  });
});

describe("needsRequestLoad", () => {
  it("asks for a request in neither list, or one decided whose steps aren't loaded", () => {
    expect(needsRequestLoad("r", { live: [], past: [] })).toBe(true);
    expect(needsRequestLoad("r", { live: [request("approved")], past: [] })).toBe(true);
  });

  it("asks for nothing the lists already hold", () => {
    expect(needsRequestLoad("r", { live: [request("open")], past: [] })).toBe(false);
    expect(needsRequestLoad("r", { live: [], past: [request("expired")] })).toBe(false);
    expect(needsRequestLoad(null, { live: [], past: [] })).toBe(false);
  });
});

describe("findVolunteeredRequest", () => {
  const state = { segments: [{ shiftId: 1, jobId: 2 }] } as never;
  const claimed = { empId: "me", shiftDate: "2026-12-30", focusAreaId: 7, state };
  const made = {
    id: "made",
    type: "pickup",
    status: "pending_approval",
    requesterEmpId: "me",
    requesterShiftDate: "2026-12-30",
    requesterState: { focusAreaId: 7, segments: [{ shiftId: 1, jobId: 2 }] },
    targetEmpId: null,
    parentRequestId: null,
  } as unknown as MobileShiftRequest;

  it("finds the request claiming an open shift made", () => {
    expect(findVolunteeredRequest([made], claimed)).toBe(made);
  });

  it("never mistakes another person's, day's or area's request for it", () => {
    for (const other of [
      { requesterEmpId: "someone" },
      { requesterShiftDate: "2026-12-31" },
      { requesterState: { focusAreaId: 8, segments: [{ shiftId: 1, jobId: 2 }] } },
      { targetEmpId: "someone" },
    ]) {
      expect(
        findVolunteeredRequest([{ ...made, ...other } as MobileShiftRequest], claimed),
      ).toBeNull();
    }
  });
});
