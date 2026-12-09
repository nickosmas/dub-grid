import { describe, expect, it } from "vitest";
import type { ShiftChangeResolvers } from "@dubgrid/schedule-core";
import { mergeShiftCells } from "./day-changes";
import { summarizeActivityGroup, toActivityGroup } from "./grouping";
import { shiftCellsForAuditRow } from "./shift-changes";

const resolvers: ShiftChangeResolvers = {
  segment: (shiftId) =>
    shiftId === 1
      ? {
          shiftName: "Day Shift",
          jobName: "Supervisor",
          focusAreaId: 5,
          defaultStart: "07:00",
          defaultEnd: "15:30",
        }
      : {
          shiftName: "Evening Shift",
          jobName: "Supervisor",
          focusAreaId: 5,
          defaultStart: "15:30",
          defaultEnd: "00:00",
        },
  absenceType: () => ({ name: "Vacation" }),
  focusArea: () => "Skilled Nursing",
};

const worked = (...shiftIds: number[]) => ({
  kind: "worked",
  segments: shiftIds.map((shiftId, position) => ({ shiftId, jobId: 7, position })),
  absenceTypeId: null,
  customStartTime: null,
  customEndTime: null,
  seriesId: null,
  fromRecurring: false,
});
const vacation = { ...worked(), kind: "absence", absenceTypeId: 3 };

let clock = 0;
/** One logged edit, newest-first order comes from the caller. */
function edit(action: string, cell: string, details: Record<string, unknown>) {
  clock += 1;
  const row = {
    id: clock,
    orgId: "org-1",
    actorId: "user-1",
    action,
    resourceType: "shift",
    resourceId: cell,
    targetLabel: "Nico Kosmas",
    createdAt: new Date(Date.UTC(2026, 11, 4, 17, 43, clock)).toISOString(),
    details,
  };
  return { ...row, shiftCells: shiftCellsForAuditRow(row, resolvers) };
}

const kinds = (days: ReturnType<typeof mergeShiftCells>) =>
  days.map((day) => `${day.date} ${day.kind}`);

describe("mergeShiftCells", () => {
  it("reads a shift removed and then replaced as one changed day", () => {
    const removed = edit("shift.deleted", "emp-1:2026-12-07", { before: worked(1) });
    const replaced = edit("shift.updated", "emp-1:2026-12-07", { before: null, input: worked(2) });
    const days = mergeShiftCells([replaced, removed]);
    expect(kinds(days)).toEqual(["2026-12-07 changed"]);
    expect(days[0].change.before.items.map((item) => item.plain)).toEqual([
      expect.stringMatching(/^Day Shift/),
    ]);
    expect(days[0].change.after.items.map((item) => item.plain)).toEqual([
      expect.stringMatching(/^Evening Shift/),
    ]);
  });

  it("reads a vacation replaced by two shifts as one changed day", () => {
    const removed = edit("shift.deleted", "emp-1:2026-12-11", { before: vacation });
    const filled = edit("shift.updated", "emp-1:2026-12-11", { before: null, input: worked(1, 2) });
    const days = mergeShiftCells([filled, removed]);
    expect(kinds(days)).toEqual(["2026-12-11 changed"]);
    expect(days[0].change.after.items).toHaveLength(2);
  });

  it("drops a day the run put back the way it was", () => {
    const added = edit("shift.created", "emp-1:2026-12-08", { before: null, input: worked(1) });
    const removed = edit("shift.deleted", "emp-1:2026-12-08", { before: worked(1) });
    expect(mergeShiftCells([removed, added])).toEqual([]);
  });

  it("reads a move as its source emptied and its target filled, in date order", () => {
    const moved = edit("shift.moved", "emp-1:2026-12-10", {
      before: worked(1),
      targetEmpId: "emp-1",
      targetDate: "2026-12-08",
      targetBefore: vacation,
      input: worked(1),
      dragMode: "move",
    });
    expect(kinds(mergeShiftCells([moved]))).toEqual(["2026-12-08 changed", "2026-12-10 removed"]);
  });

  it("leaves a copy's source alone", () => {
    const copied = edit("shift.moved", "emp-1:2026-12-10", {
      before: worked(1),
      targetEmpId: "emp-2",
      targetDate: "2026-12-10",
      targetBefore: null,
      input: worked(1),
      dragMode: "copy",
    });
    expect(mergeShiftCells([copied]).map((day) => `${day.empId} ${day.kind}`)).toEqual([
      "emp-2 added",
    ]);
  });
});

describe("summarizeActivityGroup with recorded versions", () => {
  it("counts the screenshot's run as 2 changed days, not 2 changed and 2 removed", () => {
    const members = [
      edit("shift.deleted", "emp-1:2026-12-07", { before: worked(1) }),
      edit("shift.updated", "emp-1:2026-12-07", { before: null, input: worked(2) }),
      edit("shift.deleted", "emp-1:2026-12-09", { before: worked(1) }),
      edit("shift.updated", "emp-1:2026-12-09", { before: null, input: worked(2) }),
    ].reverse();
    const summary = summarizeActivityGroup(toActivityGroup(members), () => "");
    expect(summary).toMatchObject({ added: 0, changed: 2, removed: 0 });
    expect(summary.counts).toEqual(["2 days", "2 changed"]);
    expect(summary.headline).toBe("Changed Nico Kosmas's shifts on Dec 7 and Dec 9");
    expect(
      summarizeActivityGroup(toActivityGroup(members), () => "", { subjectIsPage: true }).headline,
    ).toBe("Changed shifts on Dec 7 and Dec 9");
  });
});
