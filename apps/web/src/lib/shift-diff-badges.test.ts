import { describe, expect, it } from "vitest";

import { buildShiftDiffDescriptors, withoutNewMarks } from "./shift-diff-badges";

const resolveAssignmentDefinitionLabel = (id: number) =>
  ({ 1: "DAY", 2: "NIGHT", 3: "SWING" })[id] ?? `?${id}`;
const resolveAbsenceLabel = (id: number) =>
  ({ 10: "Sick", 11: "Vacation", 12: "PTO" })[id] ?? `?${id}`;

describe("buildShiftDiffDescriptors — absence cells", () => {
  it("flags a newly added absence as a cell-level 'New' badge with no pill diffs", () => {
    const result = buildShiftDiffDescriptors({
      before: { assignmentIds: [], absenceTypeId: null },
      after: { assignmentIds: [], absenceTypeId: 10 },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs).toEqual([]);
    expect(result.cellBadge).toEqual({
      kind: "new",
      text: "New",
      detail: "Added Sick.",
    });
  });

  it("flags a replaced absence as an Edited cell badge while retaining its prior value in detail", () => {
    const result = buildShiftDiffDescriptors({
      before: { assignmentIds: [], absenceTypeId: 11 },
      after: { assignmentIds: [], absenceTypeId: 10 },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs).toEqual([]);
    expect(result.cellBadge?.kind).toBe("modified");
    expect(result.cellBadge?.text).toBe("Edited");
    expect(result.cellBadge?.detail).toBe("Was Vacation.");
  });

  it("flags a shift replaced by an absence as Edited while retaining its prior value in detail", () => {
    const result = buildShiftDiffDescriptors({
      before: { assignmentIds: [1], absenceTypeId: null },
      after: { assignmentIds: [], absenceTypeId: 10 },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs).toEqual([]);
    expect(result.cellBadge?.kind).toBe("modified");
    expect(result.cellBadge?.text).toBe("Edited");
    expect(result.cellBadge?.detail).toBe("Was DAY.");
  });

  it("returns null cellBadge when before and after are the same absence", () => {
    const result = buildShiftDiffDescriptors({
      before: { assignmentIds: [], absenceTypeId: 10 },
      after: { assignmentIds: [], absenceTypeId: 10 },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs).toEqual([]);
    expect(result.cellBadge).toBeNull();
  });
});

describe("buildShiftDiffDescriptors — shift cells (sanity)", () => {
  it("emits a pill diff for a newly added single shift so the regular pill-level badge path still triggers", () => {
    const result = buildShiftDiffDescriptors({
      before: { assignmentIds: [], absenceTypeId: null },
      after: { assignmentIds: [1], absenceTypeId: null },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs).toHaveLength(1);
    expect(result.pillDiffs[0]).toEqual({
      borderKind: "new",
      badge: { kind: "new", text: "New", detail: "Added DAY." },
    });
  });

  it("emits a modified pill diff when a single shift is swapped for another", () => {
    const result = buildShiftDiffDescriptors({
      before: { assignmentIds: [1], absenceTypeId: null },
      after: { assignmentIds: [2], absenceTypeId: null },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs).toHaveLength(1);
    expect(result.pillDiffs[0]?.borderKind).toBe("modified");
    expect(result.pillDiffs[0]?.badge?.text).toBe("Edited");
    expect(result.pillDiffs[0]?.badge?.detail).toBe("Was DAY.");
  });

  it("treats an absence replaced by a shift as a non-empty pill diff so the regular code path renders the ring", () => {
    const result = buildShiftDiffDescriptors({
      before: { assignmentIds: [], absenceTypeId: 10 },
      after: { assignmentIds: [1], absenceTypeId: null },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs).toHaveLength(1);
    expect(result.pillDiffs[0]?.borderKind).toBe("modified");
    expect(result.pillDiffs[0]?.badge?.text).toBe("Edited");
    expect(result.pillDiffs[0]?.badge?.detail).toBe("Was Sick.");
  });

  it("never exposes an unresolved prior assignment as a question-mark label", () => {
    const result = buildShiftDiffDescriptors({
      before: { assignmentIds: [99], absenceTypeId: null },
      after: { assignmentIds: [1], absenceTypeId: null },
      resolveAssignmentDefinitionLabel: () => "?",
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs[0]?.badge).toEqual({
      kind: "modified",
      text: "Edited",
      detail: "Replaced a previous assignment.",
    });
  });
});

describe("buildShiftDiffDescriptors — mentored flag", () => {
  it("names a pill that became mentored", () => {
    const result = buildShiftDiffDescriptors({
      before: { assignmentIds: [1], isMentoredFlags: [false] },
      after: { assignmentIds: [1], isMentoredFlags: [true] },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs[0]?.borderKind).toBe("modified");
    expect(result.pillDiffs[0]?.badge).toEqual({
      kind: "modified",
      text: "+ Mentored",
      detail: "Marked mentored.",
    });
    expect(result.cellBadge?.detail).toBe("Marked mentored.");
  });

  it("names a pill that stopped being mentored", () => {
    const result = buildShiftDiffDescriptors({
      before: { assignmentIds: [1], isMentoredFlags: [true] },
      after: { assignmentIds: [1], isMentoredFlags: [false] },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs[0]?.badge?.text).toBe("\u2212 Mentored");
    expect(result.pillDiffs[0]?.badge?.detail).toBe("Removed mentored.");
  });

  it("keeps both edits in the tooltip when the time changed too", () => {
    const result = buildShiftDiffDescriptors({
      before: {
        assignmentIds: [1],
        isMentoredFlags: [false],
        timeRanges: [{ start: "07:00", end: "15:00" }],
      },
      after: {
        assignmentIds: [1],
        isMentoredFlags: [true],
        timeRanges: [{ start: "08:00", end: "16:00" }],
      },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs[0]?.badge?.text).toBe("Time");
    expect(result.pillDiffs[0]?.badge?.detail).toBe(
      "Changed custom time 7:00 AM - 3:00 PM to 8:00 AM - 4:00 PM. Marked mentored.",
    );
  });

  it("says nothing about a pill whose mentored flag did not move", () => {
    const result = buildShiftDiffDescriptors({
      before: { assignmentIds: [1], isMentoredFlags: [true] },
      after: { assignmentIds: [1], isMentoredFlags: [true] },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs[0]).toEqual({ borderKind: null, badge: null });
    expect(result.cellBadge).toBeNull();
  });
});

describe("buildShiftDiffDescriptors — custom time", () => {
  it("signs a removed custom time so it cannot be read as a changed one", () => {
    const removed = buildShiftDiffDescriptors({
      before: { assignmentIds: [1], timeRanges: [{ start: "07:00", end: "15:00" }] },
      after: { assignmentIds: [1], timeRanges: [{ start: null, end: null }] },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });
    const changed = buildShiftDiffDescriptors({
      before: { assignmentIds: [1], timeRanges: [{ start: "07:00", end: "15:00" }] },
      after: { assignmentIds: [1], timeRanges: [{ start: "08:00", end: "16:00" }] },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(removed.pillDiffs[0]?.badge?.text).toBe("\u2212 Time");
    expect(removed.pillDiffs[0]?.badge?.detail).toBe("Removed custom time.");
    expect(changed.pillDiffs[0]?.badge?.text).toBe("Time");
    expect(removed.pillDiffs[0]?.badge?.text).not.toBe(changed.pillDiffs[0]?.badge?.text);
  });

  it("signs an added custom time the same way", () => {
    const result = buildShiftDiffDescriptors({
      before: { assignmentIds: [1], timeRanges: [{ start: null, end: null }] },
      after: { assignmentIds: [1], timeRanges: [{ start: "08:00", end: "16:00" }] },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs[0]?.badge?.text).toBe("+ Time");
  });
});

describe("buildShiftDiffDescriptors — removed split-shift segments", () => {
  it("marks a removed sibling as Edited without marking the surviving shift", () => {
    const result = buildShiftDiffDescriptors({
      before: { assignmentIds: [1, 2], absenceTypeId: null },
      after: { assignmentIds: [1], absenceTypeId: null },
      beforeShiftLabels: ["Day Shift · Mentor", "Evening Shift · Supervisor"],
      afterShiftLabels: ["Day Shift · Mentor"],
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs).toEqual([{ borderKind: null, badge: null }]);
    expect(result.cellBadge).toEqual({
      kind: "modified",
      text: "Changed",
      detail: "Was Evening Shift · Supervisor.",
    });
  });
});

describe("rest-of-day absence diffs (item 45)", () => {
  const base = {
    resolveAssignmentDefinitionLabel: () => "D",
    resolveAbsenceLabel: (id: number) => (id === 9 ? "Sick" : "Vacation"),
  };

  it("marks an added rest-of-day absence new on its own pill", () => {
    const result = buildShiftDiffDescriptors({
      ...base,
      before: { assignmentIds: [1] },
      after: { assignmentIds: [1], restOfDayAbsenceTypeId: 9 },
    });
    expect(result.restOfDayDiff).toEqual({
      borderKind: "new",
      badge: { kind: "new", text: "New", detail: "Added Sick for part of the day." },
    });
    expect(result.pillDiffs[0]?.badge ?? null).toBeNull();
  });

  it("marks a changed rest-of-day absence edited", () => {
    const result = buildShiftDiffDescriptors({
      ...base,
      before: { assignmentIds: [1], restOfDayAbsenceTypeId: 7 },
      after: { assignmentIds: [1], restOfDayAbsenceTypeId: 9 },
    });
    expect(result.restOfDayDiff?.badge).toEqual({
      kind: "modified",
      text: "Edited",
      detail: "Was Vacation.",
    });
  });

  it("says on the cell when a rest-of-day absence was removed", () => {
    const result = buildShiftDiffDescriptors({
      ...base,
      before: { assignmentIds: [1], restOfDayAbsenceTypeId: 9 },
      after: { assignmentIds: [1] },
    });
    expect(result.restOfDayDiff).toBeNull();
    expect(result.cellBadge).toEqual({
      kind: "modified",
      text: "Changed",
      detail: "Removed Sick for part of the day.",
    });
  });

  it("adds nothing when the rest-of-day absence is unchanged", () => {
    const result = buildShiftDiffDescriptors({
      ...base,
      before: { assignmentIds: [1], restOfDayAbsenceTypeId: 9 },
      after: { assignmentIds: [1], restOfDayAbsenceTypeId: 9 },
    });
    expect(result.restOfDayDiff).toBeNull();
    expect(result.cellBadge).toBeNull();
  });
});

describe("withoutNewMarks", () => {
  it("drops New from a past day's diff and keeps its edits", () => {
    const added = { kind: "new" as const, text: "New", detail: "Added." };
    const edited = { kind: "modified" as const, text: "Changed", detail: "Was Day." };
    const result = withoutNewMarks({
      pillDiffs: [
        { borderKind: "new", badge: added },
        { borderKind: "modified", badge: edited },
      ],
      cellBadge: added,
      restOfDayDiff: { borderKind: "new", badge: added },
    });

    expect(result.pillDiffs).toEqual([
      { borderKind: null, badge: null },
      { borderKind: "modified", badge: edited },
    ]);
    expect(result.cellBadge).toBeNull();
    expect(result.restOfDayDiff).toEqual({ borderKind: null, badge: null });
  });
});

describe("buildShiftDiffDescriptors - shifts in time order", () => {
  it("leaves a shift that only moved slot unmarked, and marks the one whose time moved it", () => {
    const result = buildShiftDiffDescriptors({
      before: {
        assignmentIds: [1, 2],
        absenceTypeId: null,
        timeRanges: [
          { start: null, end: null },
          { start: null, end: null },
        ],
      },
      after: {
        assignmentIds: [2, 1],
        absenceTypeId: null,
        timeRanges: [
          { start: null, end: null },
          { start: "19:00", end: "23:30" },
        ],
      },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

    expect(result.pillDiffs[0]).toEqual({ borderKind: null, badge: null });
    expect(result.pillDiffs[1]?.borderKind).toBe("modified");
  });
});

describe("buildShiftDiffDescriptors - lasting shift keys", () => {
  const swappedAssignments = (withKeys: boolean) =>
    buildShiftDiffDescriptors({
      before: { assignmentIds: [1, 2], shiftKeys: withKeys ? ["a", "b"] : null },
      // Each shift took the other's assignment: the first is now a NIGHT, the second a DAY.
      after: { assignmentIds: [2, 1], shiftKeys: withKeys ? ["a", "b"] : null },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });

  it("pairs each pill with its own earlier self by key", () => {
    const result = swappedAssignments(true);
    expect(result.pillDiffs.map((diff) => diff.borderKind)).toEqual(["modified", "modified"]);
  });

  it("pairs keyless pills by assignment as before", () => {
    const result = swappedAssignments(false);
    expect(result.pillDiffs.map((diff) => diff.borderKind)).toEqual([null, null]);
  });

  it("marks only the shift picked up beside a kept one as new", () => {
    const result = buildShiftDiffDescriptors({
      before: { assignmentIds: [2], shiftKeys: ["kept"] },
      after: { assignmentIds: [1, 2], shiftKeys: ["picked", "kept"] },
      resolveAssignmentDefinitionLabel,
      resolveAbsenceLabel,
    });
    expect(result.pillDiffs.map((diff) => diff.borderKind)).toEqual(["new", null]);
  });
});
