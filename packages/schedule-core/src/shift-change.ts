import { formatScheduleTimeValue } from "./dates";
import {
  formatHoursLabel,
  getMinutesSinceMidnight,
  getRangeDurationMinutes,
  getShiftRangeMinutes,
  type ShiftDay,
  subtractBreakMinutes,
  toHoursValue,
} from "./schedule-time";
import { absenceSideOf } from "./absence-side";
import { alignSegmentsToBefore, unclaimedBeforeIndices } from "./segment-alignment";

export interface ShiftChangeShiftInput {
  kind: "shift";
  /** Pairing identity: `buildShiftJobPairKey(shiftId, jobId)`. */
  key: string;
  /** The shift's lasting key (item 65a); pairs before the shift and job do. */
  shiftKey?: string | null;
  /** Null for a job worked without a shift. */
  shiftName: string | null;
  jobName: string;
  shiftArchived?: boolean;
  jobArchived?: boolean;
  focusAreaName: string | null;
  /** "HH:MM". An end at or before the start crosses midnight. */
  start: string | null;
  end: string | null;
  breakMinutes?: number | null;
}

export interface ShiftChangeAbsenceInput {
  kind: "absence";
  key: string;
  name: string;
  archived?: boolean;
  scope: "allDay" | "restOfDay";
  /**
   * "HH:MM": the scheduled time an absence beside a shift covers (item 50).
   * Null for a whole-day absence and one saved untimed before 50b.
   */
  start?: string | null;
  end?: string | null;
  /** Set when laid out on a day: the absence starts after midnight. */
  nextDay?: boolean;
}

export type ShiftChangeItemInput = ShiftChangeShiftInput | ShiftChangeAbsenceInput;

/** One side of a cell's day. No items means no shift. */
export interface ShiftChangeDayInput {
  items: ShiftChangeItemInput[];
}

export interface ShiftChangeTextPart {
  text: string;
  changed?: boolean;
}

export type ShiftChangeItemLabel = "shift1" | "shift2" | "absence";
export type ShiftChangeItemStatus = "same" | "changed" | "added" | "removed";

export interface ShiftChangeBreak {
  minutes: number;
  start: string;
  end: string;
}

export interface ShiftChangeItem {
  kind: "shift" | "absence";
  label: ShiftChangeItemLabel | null;
  status: ShiftChangeItemStatus;
  /** "Day Shift · Registered Nurse", "Sick", or "Sick (all day)". */
  title: ShiftChangeTextPart[];
  /** "7:00 AM - 3:00 PM (8 hrs) · Skilled Nursing", or an absence's "11:00 AM - 3:00 PM, not worked". */
  detail: ShiftChangeTextPart[];
  plain: string;
  /** Worked minutes after the break; null for an absence or unknown times. */
  minutes: number | null;
  breakBefore: ShiftChangeBreak | null;
  /** Position on the shared day-bar scale, in minutes from its start. */
  bar: { from: number; to: number } | null;
}

export interface ShiftChangeSide {
  /** Time order. Empty means "No shift". */
  items: ShiftChangeItem[];
  /** Total worked minutes; only on days with more than one item. */
  totalMinutes: number | null;
}

export interface ShiftChange {
  kind: "none" | "single" | "multi";
  date: string;
  before: ShiftChangeSide;
  after: ShiftChangeSide;
  barScale: { start: string; end: string; minutes: number } | null;
}

/**
 * A day that had nothing before. It reads as what is new, never as Before and
 * After, since there is nothing it changed from.
 */
export function isNewShiftChange(change: ShiftChange): boolean {
  return change.kind !== "none" && change.before.items.length === 0;
}

/**
 * A day that has nothing left. It reads as what was removed, never as Before
 * and After, since there is nothing it became.
 */
export function isRemovedShiftChange(change: ShiftChange): boolean {
  return change.kind !== "none" && change.after.items.length === 0;
}

/** Which fields of one item differ from its partner on the other side. */
export interface ShiftChangeMarks {
  all?: boolean;
  shift?: boolean;
  job?: boolean;
  start?: boolean;
  end?: boolean;
  hours?: boolean;
  focusArea?: boolean;
  absence?: boolean;
  scope?: boolean;
}

export type DescribedShiftChangeItem = Pick<
  ShiftChangeItem,
  "kind" | "title" | "detail" | "plain" | "minutes"
>;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const SEPARATOR = " · ";

function weekdayOf(date: string, offsetDays: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + offsetDays));
  return WEEKDAYS[utc.getUTCDay()];
}

function withArchived(name: string, archived: boolean | undefined): string {
  return archived ? `${name} (archived)` : name;
}

/** A separator is marked only when the parts on both sides of it are. */
function markSeparators(
  parts: ShiftChangeTextPart[],
  separators: Set<number>,
): ShiftChangeTextPart[] {
  return parts.map((part, index) => {
    if (!separators.has(index)) return part;
    const changed = Boolean(parts[index - 1]?.changed && parts[index + 1]?.changed);
    return changed ? { text: part.text, changed } : { text: part.text };
  });
}

function part(text: string, changed: boolean | undefined): ShiftChangeTextPart {
  return changed ? { text, changed: true } : { text };
}

function joinText(parts: ShiftChangeTextPart[]): string {
  return parts.map((p) => p.text).join("");
}

/** A shift's worked minutes; pass its day so a night across a DST change counts real time. */
export function shiftChangeItemMinutes(
  item: ShiftChangeItemInput,
  day?: ShiftDay | null,
): number | null {
  if (item.kind !== "shift" || !item.start || !item.end) return null;
  const range = getShiftRangeMinutes(item.start, item.end, day);
  if (range <= 0) return null;
  return subtractBreakMinutes(range, item.breakMinutes);
}

export function formatShiftChangeHours(minutes: number): string {
  const hours = toHoursValue(minutes);
  return `${formatHoursLabel(hours)} ${hours === 1 ? "hr" : "hrs"}`;
}

function describeShift(
  item: ShiftChangeShiftInput,
  date: string,
  marks: ShiftChangeMarks,
  timeZone?: string | null,
): DescribedShiftChangeItem {
  const all = marks.all;
  const titleParts: ShiftChangeTextPart[] = [];
  const titleSeparators = new Set<number>();
  // A job named like its shift ("Night Shift · Night Shift") is said once,
  // unless the job itself is what changed.
  const jobRepeatsShift =
    !!item.shiftName &&
    !marks.job &&
    item.shiftName.trim().toLowerCase() === item.jobName.trim().toLowerCase();
  if (item.shiftName) {
    titleParts.push(part(withArchived(item.shiftName, item.shiftArchived), all || marks.shift));
    if (!jobRepeatsShift) {
      titleSeparators.add(titleParts.length);
      titleParts.push({ text: SEPARATOR });
    }
  }
  if (!jobRepeatsShift) {
    titleParts.push(part(withArchived(item.jobName, item.jobArchived), all || marks.job));
  }

  const minutes = shiftChangeItemMinutes(item, { date, timeZone });
  const detailParts: ShiftChangeTextPart[] = [];
  const detailSeparators = new Set<number>();
  // Shift, job, then focus area, then time: one order everywhere.
  if (item.focusAreaName) {
    detailParts.push(part(item.focusAreaName, all || marks.focusArea));
  }
  if (item.start && item.end) {
    if (detailParts.length > 0) {
      detailSeparators.add(detailParts.length);
      detailParts.push({ text: SEPARATOR });
    }
    const startMinutes = getMinutesSinceMidnight(item.start);
    const endMinutes = getMinutesSinceMidnight(item.end);
    const overnight = startMinutes != null && endMinutes != null && endMinutes <= startMinutes;
    const startText = formatScheduleTimeValue(item.start);
    const endText = formatScheduleTimeValue(item.end);
    detailParts.push(
      part(overnight ? `${weekdayOf(date, 0)} ${startText}` : startText, all || marks.start),
    );
    detailSeparators.add(detailParts.length);
    detailParts.push({ text: " - " });
    detailParts.push(
      part(overnight ? `${weekdayOf(date, 1)} ${endText}` : endText, all || marks.end),
    );
    if (minutes != null) {
      detailSeparators.add(detailParts.length);
      detailParts.push({ text: " " });
      detailParts.push(part(`(${formatShiftChangeHours(minutes)})`, all || marks.hours));
    }
  }

  const title = markSeparators(titleParts, titleSeparators);
  const detail = markSeparators(detailParts, detailSeparators);
  const plain =
    detail.length > 0 ? `${joinText(title)}${SEPARATOR}${joinText(detail)}` : joinText(title);
  return { kind: "shift", title, detail, plain, minutes };
}

function describeAbsence(
  item: ShiftChangeAbsenceInput,
  date: string,
  marks: ShiftChangeMarks,
): DescribedShiftChangeItem {
  if (item.start && item.end) {
    // An absence beside a shift names the time it covers (item 50), which the
    // day is assumed to begin at or before; a span past midnight names both days.
    const title = [part(withArchived(item.name, item.archived), marks.all || marks.absence)];
    const startMinutes = getMinutesSinceMidnight(item.start);
    const endMinutes = getMinutesSinceMidnight(item.end);
    const overnight = startMinutes != null && endMinutes != null && endMinutes <= startMinutes;
    const startText = formatScheduleTimeValue(item.start);
    const endText = formatScheduleTimeValue(item.end);
    const detail = markSeparators(
      [
        part(
          overnight || item.nextDay
            ? `${weekdayOf(date, item.nextDay ? 1 : 0)} ${startText}`
            : startText,
          marks.all || marks.start,
        ),
        { text: " - " },
        part(overnight ? `${weekdayOf(date, 1)} ${endText}` : endText, marks.all || marks.end),
        { text: ", not worked" },
      ],
      new Set([1]),
    );
    return {
      kind: "absence",
      title,
      detail,
      plain: `${joinText(title)} ${joinText(detail)}`,
      minutes: null,
    };
  }
  const scopeText = item.scope === "restOfDay" ? "(part of day)" : "(all day)";
  const title = markSeparators(
    [
      part(withArchived(item.name, item.archived), marks.all || marks.absence),
      { text: " " },
      part(scopeText, marks.all || marks.scope),
    ],
    new Set([1]),
  );
  return { kind: "absence", title, detail: [], plain: joinText(title), minutes: null };
}

/** Formats one shift or absence; `date` ("YYYY-MM-DD") names the weekdays of an overnight shift. */
export function describeShiftChangeItem(
  item: ShiftChangeItemInput,
  options: { date: string; marks?: ShiftChangeMarks; timeZone?: string | null },
): DescribedShiftChangeItem {
  const marks = options.marks ?? {};
  return item.kind === "shift"
    ? describeShift(item, options.date, marks, options.timeZone)
    : describeAbsence(item, options.date, marks);
}

const MINUTES_PER_DAY = 24 * 60;

function sameShiftChangeItem(a: ShiftChangeItemInput, b: ShiftChangeItemInput): boolean {
  return Object.keys(shiftChangeMarks(a, b)).length === 0;
}

/** The visible differences between two items; empty when they read the same. */
export function shiftChangeMarks(
  a: ShiftChangeItemInput,
  b: ShiftChangeItemInput,
): ShiftChangeMarks {
  if (a.kind !== b.kind) return { all: true };
  const marks: ShiftChangeMarks = {};
  if (a.kind === "absence" && b.kind === "absence") {
    if (a.name !== b.name || Boolean(a.archived) !== Boolean(b.archived)) marks.absence = true;
    if (a.scope !== b.scope) marks.scope = true;
    if ((a.start ?? null) !== (b.start ?? null)) marks.start = true;
    if ((a.end ?? null) !== (b.end ?? null)) marks.end = true;
    return marks;
  }
  if (a.kind !== "shift" || b.kind !== "shift") return marks;
  if (a.shiftName !== b.shiftName || Boolean(a.shiftArchived) !== Boolean(b.shiftArchived)) {
    marks.shift = true;
  }
  if (a.jobName !== b.jobName || Boolean(a.jobArchived) !== Boolean(b.jobArchived))
    marks.job = true;
  if (a.start !== b.start) marks.start = true;
  if (a.end !== b.end) marks.end = true;
  if (shiftChangeItemMinutes(a) !== shiftChangeItemMinutes(b)) marks.hours = true;
  if (a.focusAreaName !== b.focusAreaName) marks.focusArea = true;
  return marks;
}

function startMinutesOf(item: ShiftChangeItemInput): number | null {
  return item.kind === "shift" && item.start ? getMinutesSinceMidnight(item.start) : null;
}

/**
 * Shifts by start time (unknown times keep their order, after timed ones),
 * with the absence beside them where it happened: first when they arrived
 * late, otherwise last (item 50).
 */
function inTimeOrder(items: ShiftChangeItemInput[]): ShiftChangeItemInput[] {
  const ordered = items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      const kindOrder =
        Number(left.item.kind === "absence") - Number(right.item.kind === "absence");
      if (kindOrder !== 0) return kindOrder;
      const leftStart = startMinutesOf(left.item) ?? Number.POSITIVE_INFINITY;
      const rightStart = startMinutesOf(right.item) ?? Number.POSITIVE_INFINITY;
      if (leftStart !== rightStart) return leftStart - rightStart;
      return left.index - right.index;
    })
    .map(({ item }) => item);
  const absence = ordered.at(-1);
  const shifts = ordered.filter(
    (item): item is ShiftChangeShiftInput => item.kind === "shift" && !!item.start && !!item.end,
  );
  if (
    absence?.kind === "absence" &&
    absence.start &&
    absence.end &&
    shifts.length > 0 &&
    absenceSideOf(
      { start: absence.start, end: absence.end },
      { start: shifts[0].start!, end: shifts[shifts.length - 1].end! },
    ) === "arrived-late"
  ) {
    return [absence, ...ordered.slice(0, -1)];
  }
  return ordered;
}

interface PairedItem {
  input: ShiftChangeItemInput;
  status: ShiftChangeItemStatus;
  marks: ShiftChangeMarks;
}

function sameDay(before: ShiftChangeItemInput[], after: ShiftChangeItemInput[]): boolean {
  return (
    before.length === after.length &&
    before.every((item, index) => sameShiftChangeItem(item, after[index]))
  );
}

/**
 * Whether one item can be the other edited. Two shifts with different lasting
 * keys are two shifts (item 65a), and a shift and an absence are never one
 * thing changed: each reads as removed and added.
 */
function sameItemIdentity(before: ShiftChangeItemInput, after: ShiftChangeItemInput): boolean {
  if (before.kind !== after.kind) return false;
  if (before.kind !== "shift" || after.kind !== "shift") return true;
  return !before.shiftKey || !after.shiftKey || before.shiftKey === after.shiftKey;
}

function pairSingle(before: ShiftChangeItemInput[], after: ShiftChangeItemInput[]) {
  const [b] = before;
  const [a] = after;
  if (b && a && sameItemIdentity(b, a)) {
    const marks = shiftChangeMarks(b, a);
    return {
      before: [{ input: b, status: "changed" as const, marks }],
      after: [{ input: a, status: "changed" as const, marks }],
    };
  }
  return {
    before: b ? [{ input: b, status: "removed" as const, marks: {} }] : [],
    after: a ? [{ input: a, status: "added" as const, marks: {} }] : [],
  };
}

function pairDay(before: ShiftChangeItemInput[], after: ShiftChangeItemInput[]) {
  const beforeShifts = before.filter((item) => item.kind === "shift");
  const afterShifts = after.filter((item) => item.kind === "shift");
  const alignment = alignSegmentsToBefore(
    beforeShifts,
    afterShifts,
    (item) => item.key,
    (item) => (item.kind === "shift" ? item.shiftKey : null),
  );
  const pairs: Array<[ShiftChangeItemInput | null, ShiftChangeItemInput | null]> = alignment.map(
    (beforeIndex, afterIndex) => [
      beforeIndex == null ? null : beforeShifts[beforeIndex],
      afterShifts[afterIndex],
    ],
  );
  for (const beforeIndex of unclaimedBeforeIndices(alignment, beforeShifts.length)) {
    pairs.push([beforeShifts[beforeIndex], null]);
  }
  const beforeAbsence = before.find((item) => item.kind === "absence") ?? null;
  const afterAbsence = after.find((item) => item.kind === "absence") ?? null;
  if (beforeAbsence || afterAbsence) pairs.push([beforeAbsence, afterAbsence]);

  const pairedBefore = new Map<ShiftChangeItemInput, PairedItem>();
  const pairedAfter = new Map<ShiftChangeItemInput, PairedItem>();
  for (const [b, a] of pairs) {
    if (b && a) {
      const marks = shiftChangeMarks(b, a);
      const status = Object.keys(marks).length === 0 ? "same" : "changed";
      pairedBefore.set(b, { input: b, status, marks });
      pairedAfter.set(a, { input: a, status, marks });
    } else if (b) {
      pairedBefore.set(b, { input: b, status: "removed", marks: {} });
    } else if (a) {
      pairedAfter.set(a, { input: a, status: "added", marks: {} });
    }
  }
  return {
    before: before.map((item) => pairedBefore.get(item) as PairedItem),
    after: after.map((item) => pairedAfter.get(item) as PairedItem),
  };
}

interface Interval {
  from: number;
  to: number;
}

/**
 * Each timed item's interval in minutes from the day's midnight, with
 * overnight ends past 24:00: the shifts and a timed absence beside them.
 */
function shiftIntervals(items: ShiftChangeItemInput[]): Array<Interval | null> {
  let previousStart: number | null = null;
  return items.map((item) => {
    if (!item.start || !item.end) return null;
    let from = getMinutesSinceMidnight(item.start);
    const endMinutes = getMinutesSinceMidnight(item.end);
    if (from == null || endMinutes == null) return null;
    if (previousStart != null && from < previousStart) from += MINUTES_PER_DAY;
    previousStart = from;
    const length = getRangeDurationMinutes(item.start, item.end);
    return { from, to: from + length };
  });
}

/** Names the next day on an absence that starts after midnight, such as after a Night shift. */
function markNextDay(items: ShiftChangeItemInput[], intervals: Array<Interval | null>) {
  items.forEach((item, index) => {
    const interval = intervals[index];
    if (item.kind === "absence" && interval && interval.from >= MINUTES_PER_DAY) {
      items[index] = { ...item, nextDay: true };
    }
  });
}

function clockText(minutes: number): string {
  const wrapped = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hours = Math.floor(wrapped / 60);
  const mins = wrapped % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

/** A break sits before a shift whose start is later than the previous shift's end. */
function breaksFor(
  items: ShiftChangeItemInput[],
  intervals: Array<Interval | null>,
): Array<ShiftChangeBreak | null> {
  let previous: Interval | null = null;
  return items.map((item, index) => {
    const interval = intervals[index];
    if (item.kind !== "shift") return null;
    const gap: ShiftChangeBreak | null =
      previous && interval && interval.from > previous.to
        ? {
            minutes: interval.from - previous.to,
            start: clockText(previous.to),
            end: clockText(interval.from),
          }
        : null;
    if (interval) previous = interval;
    else previous = null;
    return gap;
  });
}

function labelsFor(items: ShiftChangeItemInput[]): Array<ShiftChangeItemLabel | null> {
  let shiftNumber = 0;
  return items.map((item) => {
    if (item.kind === "absence") return "absence";
    shiftNumber += 1;
    return shiftNumber === 1 ? "shift1" : shiftNumber === 2 ? "shift2" : null;
  });
}

function buildSide(
  paired: PairedItem[],
  date: string,
  multi: boolean,
  breaks: Array<ShiftChangeBreak | null>,
  timeZone?: string | null,
): ShiftChangeSide {
  const labels = multi ? labelsFor(paired.map((p) => p.input)) : paired.map(() => null);
  const items = paired.map(({ input, status, marks }, index) => ({
    ...describeShiftChangeItem(input, { date, marks, timeZone }),
    label: labels[index],
    status,
    breakBefore: breaks[index],
    bar: null,
  }));
  const timed = items.filter((item) => item.minutes != null);
  const totalMinutes =
    multi && timed.length > 0
      ? timed.reduce((total, item) => total + (item.minutes ?? 0), 0)
      : null;
  return { items, totalMinutes };
}

/** Lays both sides on one scale: the earliest start to the latest end, past midnight when needed. */
function applyBar(
  sides: Array<{ side: ShiftChangeSide; intervals: Array<Interval | null> }>,
): ShiftChange["barScale"] {
  const all = sides.flatMap(({ intervals }) => intervals.filter((i): i is Interval => i != null));
  if (all.length === 0) return null;
  const scaleStart = Math.min(...all.map((i) => i.from));
  let scaleEnd = Math.max(...all.map((i) => i.to));

  const absenceFrom = (intervals: Array<Interval | null>): number | null => {
    const last = intervals.filter((i): i is Interval => i != null).at(-1);
    return last ? last.to : null;
  };
  for (const { side, intervals } of sides) {
    const from = absenceFrom(intervals);
    // Only an untimed absence runs to the end of the day; a timed one has its own interval.
    const hasRestOfDay = side.items.some(
      (item, index) => item.kind === "absence" && intervals[index] == null,
    );
    if (hasRestOfDay && from != null && from >= scaleEnd) {
      scaleEnd = (Math.floor(from / MINUTES_PER_DAY) + 1) * MINUTES_PER_DAY;
    }
  }
  for (const { side, intervals } of sides) {
    side.items.forEach((item, index) => {
      const interval = intervals[index];
      if (interval) {
        item.bar = { from: interval.from - scaleStart, to: interval.to - scaleStart };
      } else if (item.kind === "absence") {
        const from = absenceFrom(intervals);
        if (from != null) item.bar = { from: from - scaleStart, to: scaleEnd - scaleStart };
      }
    });
  }
  return { start: clockText(scaleStart), end: clockText(scaleEnd), minutes: scaleEnd - scaleStart };
}

/**
 * Compares two versions of one cell's day. `none` when they read the same,
 * `single` when neither side has more than one item, `multi` otherwise.
 */
export function describeShiftChange(
  beforeDay: ShiftChangeDayInput,
  afterDay: ShiftChangeDayInput,
  options: { date: string; timeZone?: string | null },
): ShiftChange {
  const before = [...inTimeOrder(beforeDay.items)];
  const after = [...inTimeOrder(afterDay.items)];
  const { date, timeZone } = options;
  if (sameDay(before, after)) {
    return {
      kind: "none",
      date,
      before: buildSide(
        before.map((input) => ({ input, status: "same", marks: {} })),
        date,
        false,
        [],
        timeZone,
      ),
      after: buildSide(
        after.map((input) => ({ input, status: "same", marks: {} })),
        date,
        false,
        [],
        timeZone,
      ),
      barScale: null,
    };
  }
  const multi = before.length > 1 || after.length > 1;
  const beforeIntervals = shiftIntervals(before);
  const afterIntervals = shiftIntervals(after);
  markNextDay(before, beforeIntervals);
  markNextDay(after, afterIntervals);
  const paired = multi ? pairDay(before, after) : pairSingle(before, after);
  const beforeSide = buildSide(
    paired.before,
    date,
    multi,
    breaksFor(before, beforeIntervals),
    timeZone,
  );
  const afterSide = buildSide(
    paired.after,
    date,
    multi,
    breaksFor(after, afterIntervals),
    timeZone,
  );
  const barScale = multi
    ? applyBar([
        { side: beforeSide, intervals: beforeIntervals },
        { side: afterSide, intervals: afterIntervals },
      ])
    : null;
  return { kind: multi ? "multi" : "single", date, before: beforeSide, after: afterSide, barScale };
}
