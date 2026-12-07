import type { MobileScheduleEntry, MobileScheduleEntrySegment } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import { mobileColors } from "../../../shared/theme/tokens";
import { buildWeeklyHoursSummary } from "./schedule";
import {
  restOfDayAbsenceComesFirst,
  restOfDayAbsenceTimeLabel,
  buildRestOfDayAbsenceChip,
  getSegmentCallOff,
  describeScheduleEntryChanges,
  getScheduleEntrySegmentChange,
  getScheduleSegmentAlignmentKey,
} from "./scheduleScreenChips";

type Presentation = MobileScheduleEntry["presentation"];

const day: MobileScheduleEntrySegment = {
  shiftId: 1,
  jobId: 10,
  label: "D",
  shiftName: "Day Shift",
  jobName: "Nurse",
  startTime: "07:00:00",
  endTime: "15:30:00",
  focusAreaId: 5,
  displayFocusAreaName: "Skilled Nursing",
  isMentored: false,
};

const evening: MobileScheduleEntrySegment = {
  ...day,
  shiftId: 2,
  label: "E",
  shiftName: "Evening Shift",
  startTime: "15:30:00",
  endTime: "00:00:00",
};

const night: MobileScheduleEntrySegment = {
  ...day,
  shiftId: 3,
  label: "N",
  shiftName: "Night Shift",
  startTime: "23:00:00",
  endTime: "07:00:00",
};

const absence: MobileScheduleEntrySegment = {
  label: "PTO",
  shiftName: "PTO",
  startTime: null,
  endTime: null,
  displayFocusAreaName: null,
};

function presentation(segments: MobileScheduleEntrySegment[]): Presentation {
  const [first] = segments;
  return {
    label: segments.map((segment) => segment.label ?? "?").join("/"),
    shiftName: first?.shiftName ?? null,
    focusAreaId: first?.focusAreaId ?? null,
    focusAreaName: first?.displayFocusAreaName ?? null,
    displayFocusAreaName: first?.displayFocusAreaName ?? null,
    startTime: first?.startTime ?? null,
    endTime: first?.endTime ?? null,
    segments,
  };
}

function entry(
  segments: MobileScheduleEntrySegment[],
  change: MobileScheduleEntry["change"],
): MobileScheduleEntry {
  return {
    employeeId: "00000000-0000-0000-0000-000000000001",
    employeeName: "Richard Bennett",
    employeeFocusAreaIds: [5],
    date: "2026-09-18",
    state: {
      kind: "worked",
      segments: segments.map((segment, position) => ({
        shiftId: segment.shiftId ?? null,
        jobId: segment.jobId ?? 0,
        position,
      })),
      absenceTypeId: null,
      customStartTime: null,
      customEndTime: null,
      seriesId: null,
      fromRecurring: false,
    },
    presentation: presentation(segments),
    change,
    publishedAt: "2026-09-18T03:31:00.000Z",
    publishedByName: "Nic Kosmas",
    indicators: [],
  };
}

function modified(previous: MobileScheduleEntrySegment[]): MobileScheduleEntry["change"] {
  return { kind: "modified", previousPresentation: presentation(previous) };
}

describe("getScheduleSegmentAlignmentKey", () => {
  it("keys a worked segment by shift and job", () => {
    expect(getScheduleSegmentAlignmentKey(day)).toBe("1:10");
    expect(getScheduleSegmentAlignmentKey({ ...day, shiftId: null })).toBe("general:10");
  });

  it("gives an absence segment no key", () => {
    expect(getScheduleSegmentAlignmentKey(absence)).toBeNull();
  });
});

describe("a change whose details the organization hides (46f)", () => {
  it("keeps the edited mark and says nothing of the earlier shift", () => {
    const hidden: MobileScheduleEntry["change"] = {
      kind: "modified",
      isNewAddition: false,
      previousPresentation: null,
    };
    const edited = entry([day], hidden);

    expect(getScheduleEntrySegmentChange(edited, day)).toEqual(hidden);
    expect(describeScheduleEntryChanges(edited)).toEqual([]);
  });
});

describe("describeScheduleEntryChanges with two shifts of one name", () => {
  it("names the focus area of each", () => {
    const otherDay = { ...day, shiftId: 9, displayFocusAreaName: "Memory Care" };
    const added = entry([day, otherDay], {
      kind: "new",
      isNewAddition: true,
      previousPresentation: null,
    });
    expect(describeScheduleEntryChanges(added)).toEqual([
      "Added Day Shift · Skilled Nursing",
      "Added Day Shift · Memory Care",
    ]);
  });
});

describe("getScheduleEntrySegmentChange", () => {
  it("passes a new, deleted, or absent change through unchanged", () => {
    const newChange: MobileScheduleEntry["change"] = {
      kind: "new",
      isNewAddition: true,
      previousPresentation: null,
    };
    expect(getScheduleEntrySegmentChange(entry([day], newChange), day)).toBe(newChange);

    const deletedChange = { kind: "deleted" as const, previousPresentation: presentation([day]) };
    expect(getScheduleEntrySegmentChange(entry([day], deletedChange), day)).toBe(deletedChange);

    expect(getScheduleEntrySegmentChange(entry([day], null), day)).toBeNull();
  });

  it("marks a second shift added beside a kept one as new, and the kept one as unchanged", () => {
    const double = entry([day, evening], modified([day]));
    const [keptDay, addedEvening] = double.presentation.segments;

    expect(getScheduleEntrySegmentChange(double, keptDay!)).toBeNull();
    expect(getScheduleEntrySegmentChange(double, addedEvening!)).toMatchObject({
      kind: "new",
      isNewAddition: true,
    });
  });

  it("pairs an edited segment with the published one it continues, not with its index", () => {
    const reordered = entry([{ ...evening, isMentored: true }, day], modified([day, evening]));
    const [editedEvening, keptDay] = reordered.presentation.segments;

    expect(getScheduleEntrySegmentChange(reordered, editedEvening!)).toMatchObject({
      kind: "modified",
      previousSegment: evening,
    });
    expect(getScheduleEntrySegmentChange(reordered, keptDay!)).toBeNull();
  });

  it("reads a replaced single shift as edited with the old shift attached", () => {
    const replaced = entry([night], modified([day]));

    expect(
      getScheduleEntrySegmentChange(replaced, replaced.presentation.segments[0]!),
    ).toMatchObject({ kind: "modified", previousSegment: day });
  });

  it("pairs a shift that replaced an absence with that absence", () => {
    const fromAbsence = entry([day], modified([absence]));

    expect(
      getScheduleEntrySegmentChange(fromAbsence, fromAbsence.presentation.segments[0]!),
    ).toMatchObject({ kind: "modified", previousSegment: absence });
  });

  it("lets the first surviving segment carry a removed sibling", () => {
    const shrunk = entry([night], modified([day, night]));

    expect(getScheduleEntrySegmentChange(shrunk, shrunk.presentation.segments[0]!)).toMatchObject({
      kind: "modified",
      previousSegment: null,
      removedSegments: [day],
    });
  });

  it("matches the synthetic single segment by content", () => {
    const bare = entry([], modified([day]));
    bare.presentation = { ...presentation([night]), segments: [] };
    const [synthetic] = [
      {
        label: "N",
        shiftName: "Night Shift",
        startTime: "23:00:00",
        endTime: "07:00:00",
        displayFocusAreaName: "Skilled Nursing",
      },
    ];

    expect(getScheduleEntrySegmentChange(bare, synthetic)).toMatchObject({
      kind: "modified",
      previousSegment: day,
    });
  });
});

describe("buildRestOfDayAbsenceChip", () => {
  const sick = {
    absenceTypeId: 8,
    label: "S",
    name: "Sick",
    color: "#FEE2E2",
    borderColor: "#FCA5A5",
    textColor: "#991B1B",
  };

  function mixed(): MobileScheduleEntry {
    const cell = entry([day], null);
    return {
      ...cell,
      state: { ...cell.state, absenceTypeId: sick.absenceTypeId } as MobileScheduleEntry["state"],
      presentation: { ...cell.presentation, restOfDayAbsence: sick },
    };
  }

  it("is an absence chip in the absence's own colours", () => {
    expect(buildRestOfDayAbsenceChip(mobileColors, false, mixed())).toMatchObject({
      kind: "absence",
      eyebrowLabel: "Absence",
      label: "Sick",
      backgroundColor: "#FEE2E2",
      textColor: "#991B1B",
    });
  });

  it("is null for a cell without one", () => {
    expect(buildRestOfDayAbsenceChip(mobileColors, false, entry([day], null))).toBeNull();
    expect(buildRestOfDayAbsenceChip(mobileColors, false, null)).toBeNull();
  });

  it("adds no hours: the week counts only the shift", () => {
    expect(buildWeeklyHoursSummary([mixed()], 40).scheduledHours).toBe(
      buildWeeklyHoursSummary([entry([day], null)], 40).scheduledHours,
    );
    expect(buildWeeklyHoursSummary([mixed()], 40).scheduledHours).toBeGreaterThan(0);
  });
});

describe("restOfDayAbsenceTimeLabel and restOfDayAbsenceComesFirst (item 50)", () => {
  const entry = (absence: Record<string, unknown> | null) =>
    ({ presentation: { restOfDayAbsence: absence } }) as never;
  const sick = {
    absenceTypeId: 8,
    label: "S",
    name: "Sick",
    color: null,
    borderColor: null,
    textColor: null,
  };

  it("names the time it covers, and nothing for an untimed one", () => {
    expect(
      restOfDayAbsenceTimeLabel(entry({ ...sick, startTime: "11:00", endTime: "15:00" })),
    ).toBe("11:00 AM - 3:00 PM");
    expect(restOfDayAbsenceTimeLabel(entry(sick))).toBeNull();
    expect(restOfDayAbsenceTimeLabel(entry(null))).toBeNull();
  });

  it("comes first only when they arrived late", () => {
    expect(restOfDayAbsenceComesFirst(entry({ ...sick, arrivedLate: true }))).toBe(true);
    expect(restOfDayAbsenceComesFirst(entry(sick))).toBe(false);
  });
});

describe("getSegmentCallOff (call-off bar)", () => {
  const sick = {
    absenceTypeId: 8,
    label: "S",
    name: "Sick",
    color: null,
    borderColor: null,
    textColor: null,
  };
  const withAbsence = (
    segments: MobileScheduleEntrySegment[],
    absence: Record<string, unknown>,
  ) => {
    const cell = entry(segments, null);
    return {
      ...cell,
      presentation: { ...cell.presentation, restOfDayAbsence: { ...sick, ...absence } },
    } as MobileScheduleEntry;
  };

  it("joins a left-early absence to the shift it meets", () => {
    const leftEarly = withAbsence([{ ...day, endTime: "11:00:00" }], {
      startTime: "11:00",
      endTime: "15:30",
    });
    expect(getSegmentCallOff(leftEarly, null)).toEqual([
      { kind: "worked", name: "Worked", start: 420, end: 660 },
      { kind: "absent", name: "Sick", start: 660, end: 930 },
    ]);
  });

  it("goes only on the shift the absence meets", () => {
    const twoShifts = withAbsence([day, { ...evening, endTime: "20:00:00" }], {
      startTime: "20:00",
      endTime: "00:00",
    });
    expect(getSegmentCallOff(twoShifts, day)).toBeNull();
    expect(
      getSegmentCallOff(twoShifts, { ...evening, endTime: "20:00:00" })?.map((s) => s.kind),
    ).toEqual(["worked", "absent"]);
  });

  it("meets the first shift when they arrived late", () => {
    const late = withAbsence([{ ...day, startTime: "09:00:00" }, evening], {
      startTime: "07:00",
      endTime: "09:00",
      arrivedLate: true,
    });
    expect(getSegmentCallOff(late, evening)).toBeNull();
    expect(getSegmentCallOff(late, { ...day, startTime: "09:00:00" })?.[0].kind).toBe("absent");
  });

  it("is null for an untimed absence", () => {
    expect(getSegmentCallOff(withAbsence([day], {}), null)).toBeNull();
  });
});

describe("getScheduleEntrySegmentChange with lasting shift keys", () => {
  it("follows each shift by key when both changed shift", () => {
    // The first shift became an evening and the second a day: by shift and job
    // each looks unchanged, by key each one changed.
    const before = [
      { ...day, shiftKey: "k1" },
      { ...evening, shiftKey: "k2" },
    ];
    const after = [
      { ...evening, startTime: "07:00:00", endTime: "15:30:00", shiftKey: "k1" },
      { ...day, startTime: "15:30:00", endTime: "00:00:00", shiftKey: "k2" },
    ];
    const edited = entry(after, modified(before));
    expect(getScheduleEntrySegmentChange(edited, after[0]!)?.previousSegment).toEqual(before[0]);
    expect(getScheduleEntrySegmentChange(edited, after[1]!)?.previousSegment).toEqual(before[1]);
  });

  it("leaves a kept shift beside a picked-up one unchanged", () => {
    const kept = { ...evening, shiftKey: "kept" };
    const picked = { ...day, shiftKey: "picked" };
    const edited = entry([picked, kept], modified([kept]));
    expect(getScheduleEntrySegmentChange(edited, kept)).toBeNull();
    expect(getScheduleEntrySegmentChange(edited, picked)?.kind).toBe("new");
  });
});
