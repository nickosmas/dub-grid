import { describe, expect, it } from "vitest";
import type { ScheduleCellInput } from "@/types";
import { unsavedSegmentKeys } from "@/components/staff/RecurringScheduleSection";

const worked = (...pairs: Array<[number | null, number]>): ScheduleCellInput => ({
  kind: "worked",
  segments: pairs.map(([shiftId, jobId], position) => ({ shiftId, jobId, position })),
  absenceTypeId: null,
  customStartTime: null,
  customEndTime: null,
  seriesId: null,
  fromRecurring: true,
});

const absence: ScheduleCellInput = {
  kind: "absence",
  segments: [],
  absenceTypeId: 9,
  customStartTime: null,
  customEndTime: null,
  seriesId: null,
  fromRecurring: true,
};

describe("unsavedSegmentKeys", () => {
  it("marks only the shift added beside a saved one", () => {
    expect([...unsavedSegmentKeys(worked([1, 40]), worked([1, 40], [3, 40]))]).toEqual(["3:40"]);
  });

  it("matches a saved shift wherever it now sits in the day", () => {
    expect([...unsavedSegmentKeys(worked([3, 40]), worked([1, 40], [3, 40]))]).toEqual(["1:40"]);
  });

  it("marks every shift on a day that had none saved", () => {
    expect([...unsavedSegmentKeys(null, worked([1, 40], [3, 40]))]).toEqual(["1:40", "3:40"]);
    expect([...unsavedSegmentKeys(absence, worked([1, 40]))]).toEqual(["1:40"]);
  });

  it("tells the same shift with another job apart", () => {
    expect([...unsavedSegmentKeys(worked([1, 40]), worked([1, 41]))]).toEqual(["1:41"]);
  });

  it("has nothing to mark on an absence or a cleared day", () => {
    expect(unsavedSegmentKeys(worked([1, 40]), absence).size).toBe(0);
    expect(unsavedSegmentKeys(worked([1, 40]), null).size).toBe(0);
  });
});
