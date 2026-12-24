import { describe, expect, it } from "vitest";
import {
  compareBySoonestShift,
  countRequestsBy,
  filterRequests,
  isRequestNeedingYou,
  soonestShiftDate,
  soonestShiftStart,
  splitRequestSections,
  type SectionableRequest,
} from "./shift-request-sections";

type Row = SectionableRequest & { area: number | null };

let seq = 0;
function req(overrides: Partial<Row> = {}): Row {
  seq += 1;
  return {
    id: `r${String(seq).padStart(3, "0")}`,
    type: "pickup",
    status: "open",
    requesterEmpId: "amy",
    requesterName: "Amy Ash",
    requesterShiftDate: "2026-12-10",
    targetEmpId: null,
    targetName: null,
    targetShiftDate: null,
    createdAt: "2026-12-01T10:00:00Z",
    area: 1,
    ...overrides,
  };
}

const manager = { employeeId: "mo", canApprove: true };
const staff = { employeeId: "sue", canApprove: false };

describe("isRequestNeedingYou", () => {
  it("is a teammate's ask aimed at you while it waits on your answer", () => {
    const ask = req({
      type: "swap",
      targetEmpId: "sue",
      targetName: "Sue",
      targetShiftDate: "2026-12-11",
    });
    expect(isRequestNeedingYou(ask, staff)).toBe(true);
    expect(isRequestNeedingYou({ ...ask, status: "pending_approval" }, staff)).toBe(false);
  });

  it("is a request to decide for an approver, never their own", () => {
    expect(isRequestNeedingYou(req({ status: "pending_approval" }), manager)).toBe(true);
    expect(
      isRequestNeedingYou(req({ status: "pending_approval", requesterEmpId: "mo" }), manager),
    ).toBe(false);
    expect(isRequestNeedingYou(req({ status: "pending_approval" }), staff)).toBe(false);
  });

  it("ignores what is decided", () => {
    expect(isRequestNeedingYou(req({ status: "approved" }), manager)).toBe(false);
  });
});

describe("ordering", () => {
  it("takes a swap's earlier shift as its day", () => {
    const swap = req({ type: "swap", targetShiftDate: "2026-12-08" });
    expect(soonestShiftDate(swap)).toBe("2026-12-08");
    expect(soonestShiftDate(req({ targetShiftDate: "2026-12-20" }))).toBe("2026-12-10");
  });

  it("puts the soonest shift first, then the oldest ask", () => {
    const later = req({ requesterShiftDate: "2026-12-12" });
    const newer = req({ createdAt: "2026-12-05T00:00:00Z" });
    const older = req({ createdAt: "2026-12-02T00:00:00Z" });
    expect([later, newer, older].sort(compareBySoonestShift)).toEqual([older, newer, later]);
  });

  it("reads one day by when its shifts start, work with no set hours last", () => {
    const at = (startTime: string | null) =>
      req({ requesterPresentation: { startTime: null, segments: [{ startTime }] } });
    const [night, day, open] = [at("23:00:00"), at("07:00:00"), at(null)];
    expect([open, night, day].sort(compareBySoonestShift)).toEqual([day, night, open]);
    // A swap starts with whichever of its shifts comes first.
    const swap = req({
      targetShiftDate: "2026-12-08",
      requesterPresentation: { startTime: "07:00:00" },
      targetPresentation: { startTime: "15:00:00" },
    });
    expect(soonestShiftStart(swap)).toBe("15:00:00");
  });
});

describe("splitRequestSections", () => {
  it("places each request once, most urgent section first", () => {
    const toDecide = req({ status: "pending_approval", requesterShiftDate: "2026-12-12" });
    const askedMe = req({
      type: "swap",
      requesterEmpId: "amy",
      targetEmpId: "mo",
      targetName: "Mo",
      targetShiftDate: "2026-12-09",
    });
    const mine = req({ requesterEmpId: "mo", requesterName: "Mo" });
    const open = req({ requesterEmpId: "bo", requesterName: "Bo" });
    const waitingOnOthers = req({
      type: "swap",
      requesterEmpId: "cy",
      targetEmpId: "di",
      targetName: "Di",
      targetShiftDate: "2026-12-11",
    });
    const sections = splitRequestSections(
      {
        visible: [toDecide, askedMe, mine, open, waitingOnOthers],
        mine: [mine],
        openShifts: [open, mine],
        canSeeTeam: true,
      },
      manager,
    );
    expect(sections["needs-you"].map((r) => r.id)).toEqual([askedMe.id, toDecide.id]);
    expect(sections.yours).toEqual([mine]);
    expect(sections["open-shifts"]).toEqual([open]);
    expect(sections.team).toEqual([waitingOnOthers]);
  });

  it("leaves Team requests empty for someone who can't see the team", () => {
    const other = req({ status: "pending_approval" });
    const sections = splitRequestSections(
      { visible: [other], mine: [], openShifts: [], canSeeTeam: false },
      staff,
    );
    expect(sections.team).toEqual([]);
    expect(sections["needs-you"]).toEqual([]);
  });

  it("drops decided requests", () => {
    const sections = splitRequestSections(
      { visible: [req({ status: "expired" })], mine: [], openShifts: [], canSeeTeam: true },
      manager,
    );
    expect(Object.values(sections).flat()).toEqual([]);
  });
});

describe("filterRequests", () => {
  const swap = req({
    type: "swap",
    requesterName: "Amy Ash",
    targetEmpId: "bo",
    targetName: "Bo Bell",
    targetShiftDate: "2026-12-11",
    area: 2,
  });
  const calloff = req({ type: "calloff", requesterEmpId: "cy", requesterName: "Cy Cole" });
  const rows = [swap, calloff];
  const areas = (r: Row) => [r.area];

  it("keeps everything while no filter is on", () => {
    expect(filterRequests(rows, {}, areas)).toEqual(rows);
  });

  it("matches any choice within a filter and every filter that is on", () => {
    expect(filterRequests(rows, { types: ["swap", "calloff"] }, areas)).toEqual(rows);
    expect(filterRequests(rows, { types: ["calloff"], focusAreaIds: [2] }, areas)).toEqual([]);
    expect(filterRequests(rows, { people: ["bo"] }, areas)).toEqual([swap]);
    expect(filterRequests(rows, { focusAreaIds: [1] }, areas)).toEqual([calloff]);
  });
});

describe("counts and days", () => {
  it("counts each key once per request", () => {
    const counts = countRequestsBy([req({ area: 1 }), req({ area: null })], (r) => [
      r.area,
      r.area,
    ]);
    expect([...counts]).toEqual([[1, 1]]);
  });
});

describe("an open shift an approved call-off left", () => {
  const left = (overrides: Partial<Row> = {}) =>
    req({ requesterEmpId: "mo", parentRequestId: "calloff-1", ...overrides });

  it("is nobody's own, so an approver who called off decides a claim on it", () => {
    const claimed = left({ status: "pending_approval", targetEmpId: "sue", targetName: "Sue" });
    expect(isRequestNeedingYou(claimed, manager)).toBe(true);
    const sections = splitRequestSections(
      { visible: [claimed], mine: [claimed], openShifts: [], canSeeTeam: true },
      manager,
    );
    expect(sections["needs-you"]).toEqual([claimed]);
  });

  it("is never listed as the caller-off's request or as one they can claim", () => {
    const open = left();
    const input = { visible: [open], mine: [open], openShifts: [open] };
    const seenByManager = splitRequestSections({ ...input, canSeeTeam: true }, manager);
    expect(seenByManager.yours).toEqual([]);
    expect(seenByManager["open-shifts"]).toEqual([]);
    expect(seenByManager.team).toEqual([open]);
    const seenByStaff = splitRequestSections(
      { ...input, canSeeTeam: false },
      { employeeId: "mo", canApprove: false },
    );
    expect(Object.values(seenByStaff).flat()).toEqual([]);
  });
});
