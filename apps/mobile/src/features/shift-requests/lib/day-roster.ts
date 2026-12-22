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
  /** Whose initials their face shows, when `name` reads "You". */
  faceName?: string;
  avatarColor: number | null;
  /** Their own hours, only when they differ from the shift's. */
  time: string | null;
  /** What they're doing in the request on screen ("Swapping"); null for everyone else. */
  role?: string | null;
};

/** Someone a request involves, on the shift it touches for them. */
export type DayRosterParty = {
  employeeId: string;
  name: string;
  faceName: string;
  avatarColor: number | null;
  role: string;
  shiftKey: string;
  title: string;
  time: string | null;
};

/**
 * Puts the people a request involves first on their shift, tagged with their
 * part in it, adding anyone the schedule doesn't list there (a teammate who
 * would cover, a volunteer) and the shift itself when nobody else works it.
 */
export function withRequestParties(
  roster: readonly DayRosterShift[],
  parties: readonly DayRosterParty[],
): DayRosterShift[] {
  const shifts = roster.map((shift) => ({ ...shift, people: [...shift.people] }));
  for (const party of parties) {
    let shift = shifts.find((candidate) => candidate.key === party.shiftKey);
    if (!shift) {
      shift = {
        key: party.shiftKey,
        title: party.title,
        time: party.time,
        focusArea: null,
        people: [],
      };
      shifts.push(shift);
    }
    const index = shift.people.findIndex((person) => person.employeeId === party.employeeId);
    const listed = index >= 0 ? shift.people.splice(index, 1)[0] : null;
    const time = listed ? listed.time : party.time !== shift.time ? party.time : null;
    const firstOther = shift.people.findIndex((person) => !person.role);
    shift.people.splice(firstOther < 0 ? shift.people.length : firstOther, 0, {
      employeeId: party.employeeId,
      name: party.name,
      faceName: party.faceName,
      avatarColor: party.avatarColor,
      time,
      role: party.role,
    });
  }
  return shifts;
}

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
    const times = group.entries.map((entry) =>
      getScheduleEntryTimeRange(entry, { namesDays: true }),
    );
    const time = mostCommon(times);
    const people = group.entries.map((entry, index) => ({
      employeeId: entry.employeeId,
      name: entry.employeeName,
      avatarColor: entry.employeeAvatarColor ?? null,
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

export type WorkingPerson = {
  employeeId: string;
  name: string;
  avatarColor: number | null;
  focusArea: string | null;
  /** Their own hours, only when they differ from the shift's. */
  time: string | null;
};

export type WorkingShift = {
  key: string;
  title: string;
  time: string | null;
  people: WorkingPerson[];
  /** One of the shifts the request is about. */
  isRequested: boolean;
};

/**
 * Everyone else working a request's own shifts on one day, since the rest of
 * the day isn't what changes (owner, 2026-12-21); the whole day, in the
 * schedule's order, when `requestShifts` can't say which. `withoutIds` are the
 * people the request is about, already named above the list.
 */
export function buildWorkingShifts(
  entries: readonly MobileScheduleEntry[],
  date: string,
  requestShifts: ReadonlySet<string>,
  withoutIds: ReadonlySet<string>,
): WorkingShift[] {
  const entryOf = new Map(
    entries.filter((entry) => entry.date === date).map((entry) => [entry.employeeId, entry]),
  );
  const shifts = new Map<string, WorkingShift>();
  for (const { key, title, time, people } of buildDayRoster(entries, date)) {
    // An organization may keep one Morning per area; the person's own area
    // says which, so they read as one shift here.
    const shiftKey = `${title}|${time ?? ""}`;
    const shift = shifts.get(shiftKey) ?? {
      key: shiftKey,
      title,
      time,
      people: [],
      isRequested: false,
    };
    shifts.set(shiftKey, shift);
    shift.isRequested ||= requestShifts.has(key);
    for (const person of people) {
      if (withoutIds.has(person.employeeId)) continue;
      const entry = entryOf.get(person.employeeId);
      shift.people.push({
        employeeId: person.employeeId,
        name: person.name,
        avatarColor: person.avatarColor,
        focusArea:
          entry?.presentation.displayFocusAreaName ?? entry?.presentation.focusAreaName ?? null,
        time: person.time,
      });
    }
  }
  return [...shifts.values()].filter(
    (shift) => shift.people.length > 0 && (requestShifts.size === 0 || shift.isRequested),
  );
}
