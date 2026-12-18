import { describe, expect, it } from "vitest";
import type { ShiftMap } from "@/types";
import {
  computeDraftBreakdown,
  computeOutOfWindowDraftGroups,
  countDraftEntryChanges,
  countShiftsAddedToPublishedCell,
  countShiftsAddedToPublishedEntry,
  draftDateKeys,
  publishableDateRange,
} from "./draft-utils";

const day = { shiftId: 1, jobId: 10 };
const evening = { shiftId: 2, jobId: 10 };

function side(
  segments: Array<{ shiftId: number | null; jobId: number; isMentored?: boolean }>,
  overrides: Partial<{
    absenceTypeId: number | null;
    customStartTime: string | null;
    customEndTime: string | null;
  }> = {},
) {
  return {
    segments,
    absenceTypeId: null,
    customStartTime: null,
    customEndTime: null,
    ...overrides,
  };
}

describe("countShiftsAddedToPublishedCell", () => {
  it("counts a shift added beside a published one as new", () => {
    expect(countShiftsAddedToPublishedCell(side([day]), side([day, evening]))).toBe(1);
  });

  it("keeps a replacement an edit", () => {
    expect(countShiftsAddedToPublishedCell(side([day]), side([evening]))).toBe(0);
  });

  it("counts a shift added in front of a published one as new", () => {
    expect(countShiftsAddedToPublishedCell(side([evening]), side([day, evening]))).toBe(1);
  });

  it("follows the published shift's custom time to its new position", () => {
    expect(
      countShiftsAddedToPublishedCell(
        side([evening], { customStartTime: "15:30", customEndTime: "23:00" }),
        side([day, evening], { customStartTime: "|15:30", customEndTime: "|23:00" }),
      ),
    ).toBe(1);
  });

  it("keeps an added shift an edit when the moved published one was retimed", () => {
    expect(
      countShiftsAddedToPublishedCell(
        side([evening], { customStartTime: "15:30", customEndTime: "23:00" }),
        side([day, evening], { customStartTime: "15:30|", customEndTime: "23:00|" }),
      ),
    ).toBe(0);
  });

  it("keeps a removal an edit", () => {
    expect(countShiftsAddedToPublishedCell(side([day, evening]), side([day]))).toBe(0);
  });

  it("keeps an added shift an edit when the published one was retimed", () => {
    expect(
      countShiftsAddedToPublishedCell(
        side([day], { customStartTime: "07:00", customEndTime: "15:00" }),
        side([day, evening], { customStartTime: "08:00|", customEndTime: "15:00|" }),
      ),
    ).toBe(0);
  });

  it("ignores the delimiter the second segment adds to custom times", () => {
    expect(
      countShiftsAddedToPublishedCell(
        side([day], { customStartTime: "07:00", customEndTime: "15:00" }),
        side([day, evening], { customStartTime: "07:00|", customEndTime: "15:00|" }),
      ),
    ).toBe(1);
  });

  it("keeps an added shift an edit when the published one changed mentoring", () => {
    expect(
      countShiftsAddedToPublishedCell(side([day]), side([{ ...day, isMentored: true }, evening])),
    ).toBe(0);
  });

  it("is not new when nothing was published", () => {
    expect(countShiftsAddedToPublishedCell(side([]), side([day]))).toBe(0);
  });
});

describe("countShiftsAddedToPublishedEntry with a rest-of-day absence (item 45)", () => {
  const entry = (overrides: Partial<ShiftMap[string]>): ShiftMap[string] => ({
    label: "D/E",
    assignmentIds: [1, 2],
    segments: [
      { ...day, position: 0, label: "D" },
      { ...evening, position: 1, label: "E" },
    ],
    isDraft: true,
    draftKind: "modified",
    publishedAssignmentDefinitionIds: [1],
    publishedSegments: [{ ...day, position: 0, label: "D" }],
    publishedLabel: "D",
    ...overrides,
  });

  it("keeps an added shift new when the absence did not change", () => {
    expect(
      countShiftsAddedToPublishedEntry(
        entry({ restOfDayAbsenceTypeId: 9, publishedRestOfDayAbsenceTypeId: 9 }),
      ),
    ).toBe(1);
  });

  it("makes it an edit when the absence was added at the same time", () => {
    expect(countShiftsAddedToPublishedEntry(entry({ restOfDayAbsenceTypeId: 9 }))).toBe(0);
  });
});

describe("computeDraftBreakdown", () => {
  const baseEntry: ShiftMap[string] = {
    label: "D/E",
    assignmentIds: [1, 2],
    segments: [
      { ...day, label: "D" },
      { ...evening, label: "E" },
    ],
    isDraft: true,
    draftKind: "modified",
    publishedAssignmentDefinitionIds: [1],
    publishedSegments: [{ ...day, label: "D" }],
    publishedLabel: "D",
  };

  it("reports a double shift as one new shift, not an edit", () => {
    expect(countShiftsAddedToPublishedEntry(baseEntry)).toBe(1);
    const breakdown = computeDraftBreakdown({ "emp_2026-09-18": baseEntry }, {});
    expect(breakdown.newShifts).toBe(1);
    expect(breakdown.modifiedShifts).toBe(0);
    expect(breakdown.totalChanges).toBe(1);
  });

  it("counts a new day off as an absence, not a shift", () => {
    const dayOff: ShiftMap[string] = {
      label: "Off",
      assignmentIds: [],
      segments: [],
      absenceTypeId: 5,
      isDraft: true,
      draftKind: "new",
      publishedAssignmentDefinitionIds: [],
      publishedLabel: "",
    };
    const breakdown = computeDraftBreakdown(
      { "emp_2026-09-18": dayOff, "emp_2026-09-19": { ...baseEntry, draftKind: "new" } },
      {},
    );
    expect(breakdown.newShifts).toBe(1);
    expect(breakdown.newAbsences).toBe(1);
    expect(breakdown.totalChanges).toBe(2);
  });

  it("counts only the days asked for", () => {
    const breakdown = computeDraftBreakdown(
      {
        "emp_2026-12-19": baseEntry,
        "emp_2026-12-20": { ...baseEntry, draftKind: "new" },
      },
      { "emp_2026-12-21": [{ indicatorTypeId: 1, status: "draft" }] },
      undefined,
      (dateKey) => dateKey < "2026-12-20",
    );
    expect(breakdown.newShifts).toBe(1);
    expect(breakdown.newNotes).toBe(0);
    expect(breakdown.totalChanges).toBe(1);
  });

  it("still reports a replaced shift as an edit", () => {
    const replaced: ShiftMap[string] = {
      ...baseEntry,
      assignmentIds: [2],
      segments: [{ ...evening, label: "E" }],
    };
    const breakdown = computeDraftBreakdown({ "emp_2026-09-18": replaced }, {});
    expect(breakdown.newShifts).toBe(0);
    expect(breakdown.modifiedShifts).toBe(1);
  });

  it("counts an out-of-window double shift the same way as the headline", () => {
    const groups = computeOutOfWindowDraftGroups(
      { "emp_2026-09-25": baseEntry },
      {},
      { startDateKey: "2026-09-14", endDateKey: "2026-09-20" },
      (dateKey) => dateKey.slice(0, 7),
      (periodKey) => new Date(`${periodKey}-01T00:00:00`),
    );
    expect(countDraftEntryChanges(baseEntry)).toBe(1);
    expect(groups).toEqual([
      {
        periodKey: "2026-09",
        periodStart: new Date("2026-09-01T00:00:00"),
        count: 1,
        statusCount: 0,
        statusEmpIds: [],
      },
    ]);
  });
});

describe("publishableDateRange", () => {
  const window = { startDateKey: "2026-12-06", endDateKey: "2026-12-19" };

  it("starts at today when the window started earlier", () => {
    expect(publishableDateRange(window, "2026-12-09")).toEqual({
      startDateKey: "2026-12-09",
      endDateKey: "2026-12-19",
    });
  });

  it("keeps a window that starts today or later", () => {
    expect(publishableDateRange(window, "2026-12-06")).toEqual(window);
    expect(publishableDateRange(window, "2026-12-01")).toEqual(window);
  });

  it("is empty once the whole window has passed", () => {
    const range = publishableDateRange(window, "2026-12-20");
    expect(range.startDateKey > range.endDateKey).toBe(true);
  });

  it("counts only the drafts a publish writes", () => {
    const shifts = {
      "e1_2026-12-07": { draftKind: "new" },
      "e1_2026-12-10": { draftKind: "new" },
    } as unknown as ShiftMap;
    const range = publishableDateRange(window, "2026-12-09");
    expect(computeDraftBreakdown(shifts, {}, window).totalChanges).toBe(2);
    expect(computeDraftBreakdown(shifts, {}, range).totalChanges).toBe(1);
  });
});

describe("draftDateKeys", () => {
  it("collects days holding a shift, absence or note draft", () => {
    const shifts = {
      "e1_2026-12-14": { draftKind: "new" },
      "e1_2026-12-15": { draftKind: null },
      "e2_2026-12-16": { draftKind: "deleted" },
    } as unknown as Parameters<typeof draftDateKeys>[0];
    const notes = {
      "e1_2026-12-17_3": [{ status: "draft_deleted" as const }],
      "e1_2026-12-18": [{ status: "published" as const }],
    };
    expect([...draftDateKeys(shifts, notes)].sort()).toEqual([
      "2026-12-14",
      "2026-12-16",
      "2026-12-17",
    ]);
  });
});
