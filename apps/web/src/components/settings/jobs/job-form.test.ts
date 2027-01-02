import { describe, expect, it } from "vitest";
import {
  buildJobFormState,
  newGeneralJob,
  newScheduledJob,
  serializeJobFormState,
  unsavedDefaultShiftJob,
  withPlacement,
  withShiftColor,
  withShifts,
  withShiftTime,
  type JobFormState,
} from "./job-form";

const day = { id: 10, focusAreaId: 1, startTime: "07:00:00", endTime: "15:00:00", color: "" };
const night = { id: 11, focusAreaId: 2, startTime: "23:00", endTime: "07:00", color: "" };
const areas = [
  { id: 1, departmentId: 1 },
  { id: 2, departmentId: 1 },
  { id: 3, departmentId: 2 },
];

const form = (change: Partial<JobFormState> = {}): JobFormState => ({
  ...buildJobFormState(newScheduledJob(-1, "org-1", 0), [], []),
  ...change,
});

describe("the rule a job starts with", () => {
  const place = { departmentIds: [], focusAreaIds: [], applicableShiftIds: [] };

  it("is either list for a new job", () => {
    for (const job of [
      newScheduledJob(-1, "org-1", 0),
      newGeneralJob(-1, "org-1", 0),
      unsavedDefaultShiftJob("org-1", place),
    ]) {
      expect(buildJobFormState(job, [], []).eligibilityMode).toBe("or");
    }
  });

  it("stays both for a saved job that says so, or that never said", () => {
    const { isNew: _isNew, ...saved } = newScheduledJob(5, "org-1", 0);
    for (const eligibilityMode of ["and", undefined] as const) {
      expect(buildJobFormState({ ...saved, eligibilityMode }, [], []).eligibilityMode).toBe("and");
    }
  });
});

describe("withShiftTime", () => {
  it("keeps the other time when one changes", () => {
    expect(withShiftTime(form(), day, { startTime: "09:00" }).shiftTimeOverrides).toEqual({
      "10": { startTime: "09:00", endTime: "15:00:00" },
    });
  });

  it("follows the shift again once its own time is chosen, or on reset", () => {
    const changed = withShiftTime(form(), day, { startTime: "09:00" });
    expect(withShiftTime(changed, day, { startTime: "07:00" }).shiftTimeOverrides).toEqual({});
    expect(withShiftTime(changed, day, null).shiftTimeOverrides).toEqual({});
  });
});

describe("withShiftColor", () => {
  const blue = { ...day, color: "#BFDBFE" };

  it("follows the shift again once its own color is chosen, or on reset", () => {
    const changed = withShiftColor(form(), blue, "#E2E8F0");
    expect(changed.shiftColorOverrides).toEqual({ "10": "#E2E8F0" });
    expect(withShiftColor(changed, blue, "#BFDBFE").shiftColorOverrides).toEqual({});
    expect(withShiftColor(changed, blue, null).shiftColorOverrides).toEqual({});
  });
});

describe("leaving shifts out", () => {
  const placed = form({
    departmentIds: [1],
    focusAreaIds: [1, 2],
    applicableShiftIds: [10, 11],
    shiftTimeOverrides: {
      "10": { startTime: "08:00", endTime: "15:00" },
      "11": { startTime: "22:00", endTime: "07:00" },
    },
    shiftColorOverrides: { "11": "#E2E8F0" },
  });

  it("drops a shift's own time and color with it", () => {
    const next = withShifts(placed, [10]);
    expect(Object.keys(next.shiftTimeOverrides)).toEqual(["10"]);
    expect(next.shiftColorOverrides).toEqual({});
  });

  it("drops the shifts of an area that is taken away", () => {
    const next = withPlacement(placed, { departmentIds: [1], focusAreaIds: [2] }, areas, [
      day,
      night,
    ]);
    expect(next.applicableShiftIds).toEqual([11]);
    expect(Object.keys(next.shiftTimeOverrides)).toEqual(["11"]);
  });

  it("drops the areas of a department that is taken away", () => {
    const next = withPlacement(placed, { departmentIds: [2], focusAreaIds: [1, 2] }, areas, [
      day,
      night,
    ]);
    expect(next).toMatchObject({ departmentIds: [2], focusAreaIds: [], applicableShiftIds: [] });
  });
});

it("reads a job put back as it was as unchanged", () => {
  const before = form({ applicableShiftIds: [10] });
  const after = withShiftTime(withShiftTime(before, day, { endTime: "16:00" }), day, null);
  expect(serializeJobFormState(after, "scheduled")).toBe(
    serializeJobFormState(before, "scheduled"),
  );
});
