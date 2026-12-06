import { formatScheduleTimeRange } from "./dates";
import {
  shiftChangeMarks,
  type ShiftChange,
  type ShiftChangeDayInput,
  type ShiftChangeItemInput,
} from "./shift-change";

export type ShiftChangeFieldKey = "shift" | "job" | "time" | "focusArea";

/** One field that moved: what it reads now and what it was. */
export interface ShiftChangeField {
  key: ShiftChangeFieldKey;
  now: string;
  was: string;
}

/**
 * What a changed day was, said where it happened (item 62). A one-shift day
 * names each field that moved; anything else (two shifts, an absence, a shift
 * removed) reads as one line of what the day was. Null when there is nothing
 * to say, as for a day that had nothing before.
 */
export interface ShiftChangeFields {
  fields: ShiftChangeField[];
  wasSummary: string | null;
}

function timeText(item: ShiftChangeItemInput): string {
  return formatScheduleTimeRange(item.start ?? null, item.end ?? null) ?? "no set time";
}

function fieldsOf(
  before: ShiftChangeItemInput,
  after: ShiftChangeItemInput,
): ShiftChangeField[] | null {
  if (before.kind !== "shift" || after.kind !== "shift") return null;
  const marks = shiftChangeMarks(before, after);
  if (marks.all) return null;
  const fields: ShiftChangeField[] = [];
  // A job worked without a shift reads by its job's name, so that is what it was.
  if (marks.shift) {
    fields.push({
      key: "shift",
      now: after.shiftName ?? after.jobName,
      was: before.shiftName ?? before.jobName,
    });
  }
  if (marks.job && before.shiftName != null && after.shiftName != null) {
    fields.push({ key: "job", now: after.jobName, was: before.jobName });
  }
  if (marks.start || marks.end) {
    fields.push({ key: "time", now: timeText(after), was: timeText(before) });
  }
  if (marks.focusArea) {
    fields.push({
      key: "focusArea",
      now: after.focusAreaName ?? "No focus area",
      was: before.focusAreaName ?? "no focus area",
    });
  }
  return fields;
}

export function describeShiftChangeFields(
  before: ShiftChangeDayInput,
  after: ShiftChangeDayInput,
  change: ShiftChange,
): ShiftChangeFields | null {
  if (change.kind === "none" || before.items.length === 0) return null;
  const beforeText = change.before.items.map((item) => item.plain).join("; ") || null;
  if (before.items.length === 1 && after.items.length === 1) {
    const fields = fieldsOf(before.items[0]!, after.items[0]!);
    if (fields && fields.length > 0) return { fields, wasSummary: null };
  }
  return beforeText ? { fields: [], wasSummary: beforeText } : null;
}

export type ScheduleChangeKind = "added" | "changed" | "removed";

export interface ScheduleChangeLike {
  kind: "new" | "modified" | "deleted";
  isNewAddition?: boolean;
  publishedAt?: string | null;
  shiftChange?: ShiftChange | null;
}

/**
 * What happened to a day, as the person is told it. A period's first
 * publication is where the schedule starts, not news, and a day that ended
 * where it started is nothing.
 */
export function scheduleChangeKind(
  change: ScheduleChangeLike | null | undefined,
): ScheduleChangeKind | null {
  if (!change) return null;
  if (change.kind === "new" && change.isNewAddition !== true) return null;
  const shiftChange = change.shiftChange;
  if (shiftChange) {
    if (shiftChange.kind === "none") return null;
    if (shiftChange.before.items.length === 0) return "added";
    if (shiftChange.after.items.length === 0) return "removed";
    return "changed";
  }
  return change.kind === "deleted" ? "removed" : change.kind === "new" ? "added" : "changed";
}

/**
 * A person's days, from today on, whose change was published after they last
 * looked, in date order: what "Your schedule changed" counts and What changed
 * lists.
 */
export function selectScheduleChangesSince<
  T extends { date: string; change: ScheduleChangeLike | null },
>(entries: readonly T[], options: { since: string; today: string }): T[] {
  const since = Date.parse(options.since);
  return entries
    .filter((entry) => {
      if (entry.date < options.today) return false;
      const publishedAt = entry.change?.publishedAt;
      if (!publishedAt || !(Date.parse(publishedAt) > since)) return false;
      return scheduleChangeKind(entry.change) !== null;
    })
    .sort((left, right) => left.date.localeCompare(right.date));
}

function publishedDay(value: string, timeZone?: string | null): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: timeZone ?? "UTC",
  }).format(new Date(value));
}

/**
 * The line under "Your schedule changed": how many days and the newest
 * publish, "3 days · Published by you, Dec 4". The publisher is left out
 * when the organization hides it.
 */
export function describeScheduleChangesLine(
  entries: ReadonlyArray<{
    change: (ScheduleChangeLike & { publishedByName?: string | null }) | null;
  }>,
  timeZone?: string | null,
): string | null {
  let newest: { publishedAt: string; publishedByName: string | null } | null = null;
  for (const entry of entries) {
    const publishedAt = entry.change?.publishedAt;
    if (publishedAt && (!newest || Date.parse(publishedAt) > Date.parse(newest.publishedAt))) {
      newest = { publishedAt, publishedByName: entry.change?.publishedByName ?? null };
    }
  }
  if (entries.length === 0 || !newest) return null;
  const days = `${entries.length} ${entries.length === 1 ? "day" : "days"}`;
  const day = publishedDay(newest.publishedAt, timeZone);
  return newest.publishedByName
    ? `${days} · Published by ${newest.publishedByName}, ${day}`
    : `${days} · Published ${day}`;
}

/** The newest change among those shown, which is how far they were read. */
export function newestScheduleChangeAt(
  entries: ReadonlyArray<{ change: ScheduleChangeLike | null }>,
): string | null {
  let newest: string | null = null;
  for (const entry of entries) {
    const publishedAt = entry.change?.publishedAt;
    if (publishedAt && (!newest || Date.parse(publishedAt) > Date.parse(newest))) {
      newest = publishedAt;
    }
  }
  return newest;
}

/** "Changed Dec 4, 2026, 5:44 PM by you", under the shift that changed. */
export function formatChangedSummary(
  publishedByName: string | null | undefined,
  publishedAtLabel: string | null | undefined,
): string | null {
  if (!publishedAtLabel) return null;
  return publishedByName
    ? `Changed ${publishedAtLabel} by ${publishedByName}`
    : `Changed ${publishedAtLabel}`;
}
