import type { JobChipTone } from "@dubgrid/design-tokens";
import type { ShiftRequestResultKind, ShiftRequestResultLines } from "@dubgrid/domain";
import { formatScheduleTimeValue } from "@dubgrid/schedule-core";
import type { ScheduleNoteMark } from "@/components/schedule-grid/noteDots";

export type HomeWeekRowTone = "green" | "amber" | "red" | "slate" | "white";

export interface HomeWeekRowTag {
  label: string;
  tone: HomeWeekRowTone;
}

export type HomeWeekRowLine =
  | {
      kind: "shift";
      title: string;
      time: string;
      /** "Caregiver · Memory Care": the job and focus area, when there are any. */
      detail?: string | null;
      struck: boolean;
      /** Its job, when it has one worth naming. */
      job?: { name: string; tone: JobChipTone | null };
      /** This shift's own schedule notes. */
      noteMarks?: ScheduleNoteMark[];
      /** What an approved request did to this shift. */
      result?: { kind: ShiftRequestResultKind; title: string };
    }
  | { kind: "absence"; title: string; time: string | null }
  | { kind: "empty"; title: string };

/** One row of the Home card: a day, or a run of days that read as one. */
export interface HomeWeekRow {
  key: string;
  /** "TUE 1". */
  head: string;
  /** "TUE", drawn small above the day. */
  weekday: string;
  /** "1", drawn large. */
  day: string;
  dateKeys: string[];
  isPast: boolean;
  isToday: boolean;
  lines: HomeWeekRowLine[];
  tags: HomeWeekRowTag[];
  hasNote: boolean;
  /** How many schedule notes the day's shifts carry. */
  noteCount?: number;
  /** The day's notes, spelled out in a row and drawn as dots on a tile. */
  noteMarks?: ScheduleNoteMark[];
  /** A pickup claim waiting on a manager: the row gets a dashed outline. */
  claimOutline: boolean;
}

/** One pill of the viewer's schedule, as the Home already resolves it. */
export interface HomeWeekItem {
  dateKey: string;
  isAbsence: boolean;
  /** The whole-day absence's type, for runs and the day off; null beside a shift. */
  absenceTypeId: number | null;
  title: string;
  /** Null for the default shift job, which goes without saying. */
  jobName?: string | null;
  /** The job's own color, as the grid draws it. */
  jobTone?: JobChipTone | null;
  focusAreaName?: string | null;
  startTime: string | null;
  endTime: string | null;
  sortTime: string;
  /** The shift's lasting key, for what a request did to it. */
  shiftKey?: string | null;
  /** A shift the latest publish removed, kept to show what was there. */
  isDeletedHistory: boolean;
  /** A removal the organization hides the details of. */
  removalHidden?: boolean;
  changeKind: "new" | "modified" | "deleted" | null;
  hasNotes: boolean;
  noteCount?: number;
  noteMarks?: ScheduleNoteMark[];
}

/** What an approved request did to a day (57c). */
export interface HomeApprovedOutcome {
  label: string;
  kind: "new" | "modified" | "deleted";
}

/** A waiting request on one of the viewer's days (57a). */
export interface HomeWaitingMark {
  type: "pickup" | "swap" | "calloff";
  role: "asker" | "partner" | "claimer" | "volunteer" | "open-shift";
  waitingOn: "teammate" | "manager";
  /** The shift a claimer would get, for the dashed row. */
  wouldGet?: { title: string; startTime: string | null; endTime: string | null } | null;
}

/** The viewer's staff status, for Away and the first day. */
export interface HomeWeekPerson {
  status: "active" | "inactive" | "removed";
  awayUntil?: string | null;
  plannedStatus?: string | null;
  plannedFrom?: string | null;
  plannedUntil?: string | null;
  firstDay?: string | null;
}

export interface HomeWeekRowsInput {
  dateKeys: readonly string[];
  todayKey: string;
  items: readonly HomeWeekItem[];
  absenceNameById: ReadonlyMap<number, string>;
  dayOffAbsenceTypeId?: number | null;
  person?: HomeWeekPerson | null;
  approvedByDate?: ReadonlyMap<string, HomeApprovedOutcome>;
  /** How a shift came to the viewer through an approved request. */
  resultForShift?: (dateKey: string, shiftKey: string) => ShiftRequestResultLines | null;
  /** How a shift left the viewer: given away or called off. */
  departedResultFor?: (dateKey: string, shiftKey: string) => ShiftRequestResultLines | null;
  waitingByDate?: ReadonlyMap<string, readonly HomeWaitingMark[]>;
  correctedDates?: ReadonlySet<string>;
  /** A manager sees a past day's edits and removals, never "New". */
  showPastChanges?: boolean;
}

const DAY_ABBR = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function utcDate(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00Z`);
}

function dayHead(dateKey: string): string {
  const date = utcDate(dateKey);
  return `${DAY_ABBR[date.getUTCDay()]} ${date.getUTCDate()}`;
}

function dayParts(dateKey: string): { weekday: string; day: string } {
  const date = utcDate(dateKey);
  return { weekday: DAY_ABBR[date.getUTCDay()], day: String(date.getUTCDate()) };
}

function untilLabel(dateKey: string): string {
  const date = utcDate(dateKey);
  return `Until ${DAY_SHORT[date.getUTCDay()]}, ${MONTH_SHORT[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

/** "7:00 AM - 3:00 PM", or "Thu 11:00 PM - Fri 7:00 AM" when it crosses midnight. */
export function formatHomeShiftTime(
  dateKey: string,
  start: string | null,
  end: string | null,
): string {
  if (!start || !end) return "";
  const from = formatScheduleTimeValue(start);
  const to = formatScheduleTimeValue(end);
  if (end.slice(0, 5) > start.slice(0, 5)) return `${from} - ${to}`;
  const day = utcDate(dateKey).getUTCDay();
  return `${DAY_SHORT[day]} ${from} - ${DAY_SHORT[(day + 1) % 7]} ${to}`;
}

export function isAwayOn(person: HomeWeekPerson | null | undefined, dateKey: string): boolean {
  if (!person) return false;
  if (person.status === "inactive" && (!person.awayUntil || dateKey < person.awayUntil)) {
    return true;
  }
  return (
    person.plannedStatus === "away" &&
    !!person.plannedFrom &&
    person.plannedFrom <= dateKey &&
    (!person.plannedUntil || dateKey < person.plannedUntil)
  );
}

export function awayReturn(person: HomeWeekPerson): string | null {
  if (person.status === "inactive") return person.awayUntil ?? null;
  return person.plannedStatus === "away" ? (person.plannedUntil ?? null) : null;
}

const OUTCOME_TONE: Record<HomeApprovedOutcome["kind"], HomeWeekRowTone> = {
  new: "green",
  modified: "amber",
  deleted: "red",
};

function waitingTag(mark: HomeWaitingMark): HomeWeekRowTag {
  const tone: HomeWeekRowTone = mark.waitingOn === "manager" ? "amber" : "slate";
  if (mark.type === "swap") {
    return { label: mark.waitingOn === "manager" ? "Swap waiting" : "Swap asked", tone };
  }
  if (mark.type === "calloff") return { label: "Call-off waiting", tone };
  if (mark.role === "asker") {
    return { label: mark.waitingOn === "manager" ? "Pickup waiting" : "Offered", tone };
  }
  if (mark.role === "partner") return { label: "Pickup asked", tone };
  return { label: "Pickup waiting", tone };
}

function pushTag(tags: HomeWeekRowTag[], tag: HomeWeekRowTag): void {
  if (!tags.some((existing) => existing.label === tag.label)) tags.push(tag);
}

interface DayFacts {
  dateKey: string;
  active: HomeWeekItem[];
  removed: HomeWeekItem[];
  wholeDayAbsenceId: number | null;
  away: boolean;
  beforeFirstDay: boolean;
}

/** A shift's job, beside its name, and its focus area, under it; a General shift's job is already its name. */
function shiftJobAndArea(item: HomeWeekItem) {
  const job = item.jobName && item.jobName !== item.title ? item.jobName : null;
  return {
    detail: item.focusAreaName || null,
    ...(job ? { job: { name: job, tone: item.jobTone ?? null } } : {}),
  };
}

function lineResult(
  lines: ShiftRequestResultLines | null | undefined,
): { result: { kind: ShiftRequestResultKind; title: string } } | Record<string, never> {
  return lines ? { result: { kind: lines.kind, title: lines.title } } : {};
}

function buildDayRow(day: DayFacts, input: HomeWeekRowsInput): HomeWeekRow {
  const { dateKey, active } = day;
  // A day that has passed is done: staff see no change on it, only that a
  // manager corrected it (owner, 2026-12-01).
  const past = dateKey < input.todayKey;
  const lines: HomeWeekRowLine[] = [];
  const tags: HomeWeekRowTag[] = [];
  const approved = past ? null : (input.approvedByDate?.get(dateKey) ?? null);
  const waiting = input.waitingByDate?.get(dateKey) ?? [];
  let claimOutline = false;

  for (const item of active) {
    if (!item.isAbsence) {
      lines.push({
        kind: "shift",
        title: item.title,
        time: formatHomeShiftTime(dateKey, item.startTime, item.endTime),
        ...shiftJobAndArea(item),
        struck: false,
        ...(item.noteMarks?.length ? { noteMarks: item.noteMarks } : {}),
        ...(past || !item.shiftKey
          ? {}
          : lineResult(input.resultForShift?.(dateKey, item.shiftKey))),
      });
    } else if (item.absenceTypeId != null && item.absenceTypeId === input.dayOffAbsenceTypeId) {
      lines.push({
        kind: "empty",
        title: input.absenceNameById.get(item.absenceTypeId) ?? item.title,
      });
    } else {
      const partial = item.startTime && item.endTime;
      lines.push({
        kind: "absence",
        title:
          !partial && item.absenceTypeId != null
            ? (input.absenceNameById.get(item.absenceTypeId) ?? item.title)
            : item.title,
        time: partial
          ? `${formatScheduleTimeValue(item.startTime!)} - ${formatScheduleTimeValue(item.endTime!)}`
          : "All day",
      });
    }
  }
  // What a publish changed is news on Home, not a tag, and a removed shift
  // is told there, not drawn (item 62), unless an approved request took it
  // away: that outcome is the row's (61a).
  if (approved) {
    for (const item of day.removed) {
      if (item.removalHidden || item.isAbsence) continue;
      lines.push({
        kind: "shift",
        title: item.title,
        time: formatHomeShiftTime(dateKey, item.startTime, item.endTime),
        ...shiftJobAndArea(item),
        struck: true,
        ...(item.shiftKey ? lineResult(input.departedResultFor?.(dateKey, item.shiftKey)) : {}),
      });
    }
  }

  for (const mark of waiting) {
    if ((mark.role === "claimer" || mark.role === "volunteer") && mark.wouldGet) {
      claimOutline = true;
      lines.push({
        kind: "shift",
        title: mark.wouldGet.title,
        time: formatHomeShiftTime(dateKey, mark.wouldGet.startTime, mark.wouldGet.endTime),
        struck: false,
      });
    }
    pushTag(tags, waitingTag(mark));
  }

  if (lines.length === 0) lines.push({ kind: "empty", title: "No shift" });
  // A shift that names its own result says it there; the tag is for a day without one.
  const told = lines.some((line) => line.kind === "shift" && line.result);
  if (approved && !told)
    pushTag(tags, { label: approved.label, tone: OUTCOME_TONE[approved.kind] });
  if (input.correctedDates?.has(dateKey)) pushTag(tags, { label: "Corrected", tone: "white" });
  if (input.person?.firstDay === dateKey) pushTag(tags, { label: "First day", tone: "white" });

  if (approved?.kind === "deleted") {
    for (const line of lines) if (line.kind === "shift") line.struck = true;
  }

  return {
    key: dateKey,
    head: dayHead(dateKey),
    ...dayParts(dateKey),
    dateKeys: [dateKey],
    isPast: dateKey < input.todayKey,
    isToday: dateKey === input.todayKey,
    lines,
    tags,
    hasNote: active.some((item) => item.hasNotes),
    noteCount: active.reduce((sum, item) => sum + (item.noteCount ?? (item.hasNotes ? 1 : 0)), 0),
    noteMarks: active.flatMap((item) => item.noteMarks ?? []),
    claimOutline,
  };
}

function spanRow(
  days: readonly DayFacts[],
  todayKey: string,
  line: HomeWeekRowLine,
  kind: string,
): HomeWeekRow {
  const dateKeys = days.map((day) => day.dateKey);
  const first = dateKeys[0];
  const last = dateKeys[dateKeys.length - 1];
  return {
    key: `${kind}:${first}`,
    head: dateKeys.length > 1 ? `${dayHead(first)} - ${dayHead(last)}` : dayHead(first),
    ...dayParts(first),
    dateKeys,
    isPast: last < todayKey,
    isToday: dateKeys.includes(todayKey),
    lines: [line],
    tags: [],
    hasNote: false,
    claimOutline: false,
  };
}

function collectDays(input: HomeWeekRowsInput): DayFacts[] {
  const byDate = new Map<string, HomeWeekItem[]>();
  for (const item of input.items) {
    const list = byDate.get(item.dateKey);
    if (list) list.push(item);
    else byDate.set(item.dateKey, [item]);
  }
  return input.dateKeys.map((dateKey) => {
    const items = [...(byDate.get(dateKey) ?? [])].sort((left, right) =>
      left.sortTime.localeCompare(right.sortTime),
    );
    const active = items.filter((item) => !item.isDeletedHistory);
    const wholeDay =
      active.length === 1 && active[0].isAbsence && !active[0].startTime ? active[0] : null;
    return {
      dateKey,
      active,
      removed: items.filter((item) => item.isDeletedHistory),
      wholeDayAbsenceId: wholeDay?.absenceTypeId ?? null,
      away: isAwayOn(input.person, dateKey),
      beforeFirstDay: !!input.person?.firstDay && dateKey < input.person.firstDay,
    };
  });
}

/** Days that need their own row: anything a request, correction or change marks. */
function isMarked(day: DayFacts, input: HomeWeekRowsInput): boolean {
  return (
    input.approvedByDate?.has(day.dateKey) === true ||
    (input.waitingByDate?.get(day.dateKey)?.length ?? 0) > 0 ||
    input.correctedDates?.has(day.dateKey) === true
  );
}

/**
 * The Home card's rows for a period: one per day, except that days Away,
 * days before a first day and a whole-day absence on days in a row each read
 * as one row. No row crosses the end of a week.
 */
export function buildHomeWeekRows(input: HomeWeekRowsInput): HomeWeekRow[] {
  // Each day stands alone on the card, so it reads as a list of days (owner, 2026-12-03).
  return collectDays(input).map((day) => {
    if (day.away) {
      const returnDay = input.person ? awayReturn(input.person) : null;
      return spanRow(
        [day],
        input.todayKey,
        {
          kind: "absence",
          title: "Away",
          time: returnDay ? untilLabel(returnDay) : null,
        },
        "away",
      );
    }
    if (day.beforeFirstDay) {
      return spanRow(
        [day],
        input.todayKey,
        { kind: "empty", title: "Before your first day" },
        "before-first-day",
      );
    }
    return buildDayRow(day, input);
  });
}
