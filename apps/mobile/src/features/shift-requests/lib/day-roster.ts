import type { MobileScheduleEntry } from "@dubgrid/contracts";
import {
  buildScheduleShiftGroups,
  getScheduleEntryAbsenceTypeId,
  getScheduleEntryTimeRange,
} from "@dubgrid/schedule-core";

export type DayRosterShift = {
  key: string;
  title: string;
  /** The hours most people on it work; null when none have hours. */
  time: string | null;
  /** Its focus area, only when another shift that day has the same name. */
  focusArea: string | null;
  people: DayRosterPerson[];
};

export type DayRosterPerson = {
  employeeId: string;
  name: string;
  /** Their own hours, only when they differ from the shift's. */
  time: string | null;
};

function mostCommon(values: ReadonlyArray<string | null>): string | null {
  const counts = new Map<string, number>();
  let best: string | null = null;
  for (const value of values) {
    if (value == null) continue;
    const count = (counts.get(value) ?? 0) + 1;
    counts.set(value, count);
    if (best == null || count > (counts.get(best) ?? 0)) best = value;
  }
  return best;
}

/**
 * Who works each shift on one day, as scheduled now, in the schedule's shift
 * order. Given `onlyShifts`, just the shifts with those keys (a request's
 * shift; see `getScheduleEntryCategoryKey`). Absences are left out.
 */
export function buildDayRoster(
  entries: readonly MobileScheduleEntry[],
  date: string,
  onlyShifts?: ReadonlySet<string>,
): DayRosterShift[] {
  const worked = entries.filter(
    (entry) => entry.date === date && getScheduleEntryAbsenceTypeId(entry) == null,
  );
  const groups = buildScheduleShiftGroups(worked);
  const roster = groups.map((group) => {
    const first = group.entries[0];
    const sharesName = groups.some((other) => other !== group && other.title === group.title);
    const times = group.entries.map((entry) => getScheduleEntryTimeRange(entry));
    const time = mostCommon(times);
    const people = group.entries.map((entry, index) => ({
      employeeId: entry.employeeId,
      name: entry.employeeName,
      time: times[index] != null && times[index] !== time ? times[index] : null,
    }));
    return {
      key: group.key,
      title: group.title,
      time,
      focusArea: sharesName
        ? (first?.presentation.displayFocusAreaName ?? first?.presentation.focusAreaName ?? null)
        : null,
      people,
    };
  });
  return onlyShifts ? roster.filter((shift) => onlyShifts.has(shift.key)) : roster;
}
