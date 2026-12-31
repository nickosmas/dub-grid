import type { RecurringShift, ScheduleCellInput, ShiftMap } from "@/types";
import { hasVisibleGridShiftEntry } from "@/lib/schedule-logic";
import { iterateDateRange } from "@/lib/utils";

/** One empty cell a recurring schedule fills. */
export interface RecurringFill {
  employeeId: string;
  dateKey: string;
  input: ScheduleCellInput;
}

export interface RecurringFillInput {
  recurringShifts: ReadonlyArray<RecurringShift>;
  shifts: ShiftMap;
  startDate: Date;
  endDate: Date;
  activeShiftIds: ReadonlySet<number>;
  activeJobIds: ReadonlySet<number>;
  activeAbsenceTypeIds: ReadonlySet<number>;
  /** Only these people; everyone when omitted. */
  employeeIds?: ReadonlySet<string>;
  /**
   * Whether someone can be scheduled that day, as the database decides it
   * (someone Away until a date only from that date). Everyone when omitted.
   */
  schedulableOn?: (employeeId: string, dateKey: string) => boolean;
  /** Days before this one ("YYYY-MM-DD") are never filled, as the server skips them. */
  fromDateKey?: string;
}

/** A day a recurring schedule would fill but that already has something on it. */
export interface RecurringSkip {
  employeeId: string;
  dateKey: string;
}

export interface RecurringFillReport {
  fills: RecurringFill[];
  skippedOccupied: RecurringSkip[];
}

function isStillActive(input: ScheduleCellInput, fill: RecurringFillInput): boolean {
  if (input.kind === "worked") {
    return input.segments.every(
      (segment) =>
        fill.activeJobIds.has(segment.jobId) &&
        (segment.shiftId == null || fill.activeShiftIds.has(segment.shiftId)),
    );
  }
  if (input.kind === "absence") {
    return input.absenceTypeId != null && fill.activeAbsenceTypeIds.has(input.absenceTypeId);
  }
  return false;
}

/**
 * The cells recurring schedules fill, by the server's own rule: only empty
 * cells of someone schedulable that day (a day the draft removed is not empty:
 * the manager cleared it), on the schedule's weekday, within its
 * effective dates with the latest start winning, and never from an archived
 * shift, job or absence.
 */
export function planRecurringFills(fill: RecurringFillInput): RecurringFill[] {
  return planRecurringFillReport(fill).fills;
}

/** The fills, plus the days a schedule matched that already have something on them. */
export function planRecurringFillReport(fill: RecurringFillInput): RecurringFillReport {
  const byEmployee = new Map<string, RecurringShift[]>();
  for (const recurring of fill.recurringShifts) {
    if (fill.employeeIds && !fill.employeeIds.has(recurring.empId)) continue;
    byEmployee.set(recurring.empId, [...(byEmployee.get(recurring.empId) ?? []), recurring]);
  }
  const fills: RecurringFill[] = [];
  const skippedOccupied: RecurringSkip[] = [];
  for (const { dateKey, dayOfWeek } of iterateDateRange(fill.startDate, fill.endDate)) {
    if (fill.fromDateKey && dateKey < fill.fromDateKey) continue;
    for (const [employeeId, schedules] of byEmployee) {
      if (fill.schedulableOn && !fill.schedulableOn(employeeId, dateKey)) continue;
      const match = schedules
        .filter((schedule) => schedule.dayOfWeek === dayOfWeek)
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
        .find(
          (schedule) =>
            schedule.effectiveFrom <= dateKey &&
            (!schedule.effectiveUntil || schedule.effectiveUntil >= dateKey),
        );
      if (!match || !isStillActive(match.input, fill)) continue;
      const entry = fill.shifts[`${employeeId}_${dateKey}`];
      if (entry?.isDelete || hasVisibleGridShiftEntry(entry)) {
        skippedOccupied.push({ employeeId, dateKey });
        continue;
      }
      fills.push({ employeeId, dateKey, input: match.input });
    }
  }
  return { fills, skippedOccupied };
}

/** "6 days skipped: already scheduled." */
export function recurringSkippedLine(days: number): string {
  return `${days} ${days === 1 ? "day" : "days"} skipped: already scheduled.`;
}

/** "1 day skipped: it would overlap a shift the day before or after." */
export function recurringOverlapSkippedLine(days: number): string {
  return days === 1
    ? "1 day skipped: it would overlap a shift the day before or after."
    : `${days} days skipped: they would overlap a shift the day before or after.`;
}

/** "1 day skipped: its shift has already started." */
export function recurringStartedSkippedLine(days: number): string {
  return days === 1
    ? "1 day skipped: its shift has already started."
    : `${days} days skipped: their shifts have already started.`;
}
