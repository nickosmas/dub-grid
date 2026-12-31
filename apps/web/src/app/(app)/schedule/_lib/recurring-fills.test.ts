import { describe, expect, it } from "vitest";
import type { RecurringShift, ScheduleCellInput, ScheduleCellStateEntry } from "@/types";
import {
  planRecurringFillReport,
  planRecurringFills,
  recurringOverlapSkippedLine,
  recurringSkippedLine,
  recurringStartedSkippedLine,
  type RecurringFillInput,
} from "./recurring-fills";

const DAY_SHIFT = 2;
const EVENING_SHIFT = 3;
const NURSE = 5;
const SICK = 7;
const worked: ScheduleCellInput = {
  kind: "worked",
  segments: [{ shiftId: DAY_SHIFT, jobId: NURSE, position: 0, isMentored: false }],
  absenceTypeId: null,
  customStartTime: null,
  customEndTime: null,
  seriesId: null,
  fromRecurring: false,
};
const absence: ScheduleCellInput = {
  ...worked,
  kind: "absence",
  segments: [],
  absenceTypeId: SICK,
};

function recurring(
  overrides: Partial<RecurringShift> & Pick<RecurringShift, "dayOfWeek">,
): RecurringShift {
  return {
    id: `r${overrides.dayOfWeek}${overrides.effectiveFrom ?? ""}`,
    empId: "ana",
    orgId: "org",
    input: worked,
    absenceTypeId: null,
    shiftLabel: "D",
    effectiveFrom: "2026-01-01",
    effectiveUntil: null,
    createdAt: "",
    updatedAt: "",
    ...overrides,
  };
}

// Sun Oct 25 to Sat Oct 31, 2026; Monday is the 26th.
function fill(overrides: Partial<RecurringFillInput> = {}) {
  return planRecurringFills({
    recurringShifts: [recurring({ dayOfWeek: 1 })],
    shifts: {},
    startDate: new Date(2026, 9, 25),
    endDate: new Date(2026, 9, 31),
    activeShiftIds: new Set([DAY_SHIFT]),
    activeJobIds: new Set([NURSE]),
    activeAbsenceTypeIds: new Set([SICK]),
    ...overrides,
  });
}

const entry = (overrides: Partial<ScheduleCellStateEntry> = {}): ScheduleCellStateEntry => ({
  label: "D",
  assignmentIds: [20],
  isDraft: false,
  draftKind: null,
  publishedAssignmentDefinitionIds: [20],
  publishedLabel: "D",
  ...overrides,
});

describe("planRecurringFills", () => {
  it("fills an empty cell on the schedule's weekday", () => {
    expect(fill()).toEqual([{ employeeId: "ana", dateKey: "2026-10-26", input: worked }]);
  });

  it("never fills a cell that already has an entry", () => {
    expect(fill({ shifts: { "ana_2026-10-26": entry() } })).toEqual([]);
    expect(
      fill({
        shifts: { "ana_2026-10-26": entry({ label: "", assignmentIds: [], absenceTypeId: 7 }) },
      }),
    ).toEqual([]);
  });

  it("leaves a day the draft removed alone, as the server does", () => {
    const removed = entry({ isDraft: true, draftKind: "deleted", isDelete: true });
    expect(fill({ shifts: { "ana_2026-10-26": removed } })).toEqual([]);
    const twoMondays = { startDate: new Date(2026, 9, 25), endDate: new Date(2026, 10, 7) };
    expect(
      fill({ ...twoMondays, shifts: { "ana_2026-10-26": removed } }).map((f) => f.dateKey),
    ).toEqual(["2026-11-02"]);
  });

  it("fills a cell whose entry holds nothing", () => {
    expect(
      fill({ shifts: { "ana_2026-10-26": entry({ label: "", assignmentIds: [] }) } }),
    ).toHaveLength(1);
  });

  it("respects the effective dates, open ended or not", () => {
    expect(
      fill({ recurringShifts: [recurring({ dayOfWeek: 1, effectiveFrom: "2026-10-27" })] }),
    ).toEqual([]);
    expect(
      fill({ recurringShifts: [recurring({ dayOfWeek: 1, effectiveUntil: "2026-10-25" })] }),
    ).toEqual([]);
    expect(
      fill({ recurringShifts: [recurring({ dayOfWeek: 1, effectiveUntil: "2026-10-26" })] }),
    ).toHaveLength(1);
  });

  it("takes the schedule that started latest", () => {
    const later = recurring({ dayOfWeek: 1, effectiveFrom: "2026-06-01", input: absence });
    expect(fill({ recurringShifts: [recurring({ dayOfWeek: 1 }), later] })[0].input).toBe(absence);
  });

  it("fills nothing from an archived shift, job or absence type", () => {
    expect(fill({ activeShiftIds: new Set() })).toEqual([]);
    expect(fill({ activeJobIds: new Set() })).toEqual([]);
    expect(
      fill({
        recurringShifts: [recurring({ dayOfWeek: 1, input: absence })],
        activeAbsenceTypeIds: new Set(),
      }),
    ).toEqual([]);
  });

  it("fills a recurring absence", () => {
    expect(fill({ recurringShifts: [recurring({ dayOfWeek: 1, input: absence })] })[0].input).toBe(
      absence,
    );
  });

  it("fills only the people it is given", () => {
    expect(fill({ employeeIds: new Set(["ben"]) })).toEqual([]);
    expect(fill({ employeeIds: new Set(["ana"]) })).toHaveLength(1);
  });

  it("fills someone Away until a date only from that date", () => {
    const awayUntil = "2026-10-28";
    const schedulableOn = (employeeId: string, dateKey: string) =>
      employeeId !== "ana" || dateKey >= awayUntil;
    const everyWeekday = [1, 2, 3, 4].map((dayOfWeek) => recurring({ dayOfWeek }));

    expect(
      fill({ recurringShifts: everyWeekday, schedulableOn }).map((planned) => planned.dateKey),
    ).toEqual(["2026-10-28", "2026-10-29"]);
  });

  it("fills a double shift with both shifts", () => {
    const double: ScheduleCellInput = {
      ...worked,
      segments: [
        { shiftId: DAY_SHIFT, jobId: NURSE, position: 0, isMentored: false },
        { shiftId: EVENING_SHIFT, jobId: NURSE, position: 1, isMentored: false },
      ],
    };
    expect(
      fill({
        recurringShifts: [recurring({ dayOfWeek: 1, input: double })],
        activeShiftIds: new Set([DAY_SHIFT, EVENING_SHIFT]),
      }),
    ).toEqual([{ employeeId: "ana", dateKey: "2026-10-26", input: double }]);
  });
});

describe("planRecurringFillReport", () => {
  const report = (overrides: Partial<RecurringFillInput> = {}) =>
    planRecurringFillReport({
      recurringShifts: [recurring({ dayOfWeek: 1 }), recurring({ dayOfWeek: 2 })],
      shifts: {},
      startDate: new Date(2026, 9, 25),
      endDate: new Date(2026, 9, 31),
      activeShiftIds: new Set([DAY_SHIFT]),
      activeJobIds: new Set([NURSE]),
      activeAbsenceTypeIds: new Set([SICK]),
      ...overrides,
    });

  it("counts a day that already has something as skipped, not filled", () => {
    const result = report({ shifts: { "ana_2026-10-26": entry() } });
    expect(result.fills.map((planned) => planned.dateKey)).toEqual(["2026-10-27"]);
    expect(result.skippedOccupied).toEqual([{ employeeId: "ana", dateKey: "2026-10-26" }]);
  });

  it("counts a day the draft cleared as skipped", () => {
    const removed = entry({ isDraft: true, draftKind: "deleted", isDelete: true });
    expect(report({ shifts: { "ana_2026-10-27": removed } }).skippedOccupied).toEqual([
      { employeeId: "ana", dateKey: "2026-10-27" },
    ]);
  });

  it("neither fills nor counts a past day", () => {
    const result = report({ shifts: { "ana_2026-10-26": entry() }, fromDateKey: "2026-10-27" });
    expect(result.fills.map((planned) => planned.dateKey)).toEqual(["2026-10-27"]);
    expect(result.skippedOccupied).toEqual([]);
  });

  it("does not count a day the person can't be scheduled", () => {
    const result = report({
      shifts: { "ana_2026-10-26": entry() },
      schedulableOn: (_employeeId, dateKey) => dateKey !== "2026-10-26",
    });
    expect(result.skippedOccupied).toEqual([]);
  });

  it("does not count an occupied day no schedule matches", () => {
    expect(report({ shifts: { "ana_2026-10-28": entry() } }).skippedOccupied).toEqual([]);
  });
});

describe("recurringSkippedLine", () => {
  it("names the days skipped", () => {
    expect(recurringSkippedLine(1)).toBe("1 day skipped: already scheduled.");
    expect(recurringSkippedLine(6)).toBe("6 days skipped: already scheduled.");
  });
});

describe("recurringOverlapSkippedLine", () => {
  it("says why the days were skipped", () => {
    expect(recurringOverlapSkippedLine(1)).toBe(
      "1 day skipped: it would overlap a shift the day before or after.",
    );
    expect(recurringOverlapSkippedLine(2)).toBe(
      "2 days skipped: they would overlap a shift the day before or after.",
    );
  });
});

describe("recurringStartedSkippedLine", () => {
  it("says why the days were skipped", () => {
    expect(recurringStartedSkippedLine(1)).toBe("1 day skipped: its shift has already started.");
    expect(recurringStartedSkippedLine(2)).toBe(
      "2 days skipped: their shifts have already started.",
    );
  });
});
