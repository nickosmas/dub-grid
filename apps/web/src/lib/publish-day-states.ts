/** Where a day stands with staff: seen before, first shown by the highlighted publish, or never shown. */
export type DayPublishState = "published" | "first" | "unpublished";

export interface PublishedRangeStamp {
  startDate: string;
  endDate: string;
  publishedAt?: string;
}

export interface DayPublishStatus {
  state: DayPublishState;
  /** When a publish first covered the day; null when none has. */
  firstPublishedAt: string | null;
}

/**
 * A day's publish state. With Highlight changes on, `highlightSince` is the
 * oldest highlighted publish: a day no publish covered before it was first
 * published inside the highlight, so it has nothing to compare with.
 */
export function dayPublishStatus(
  dateKey: string,
  ranges: readonly PublishedRangeStamp[],
  highlightSince: string | null = null,
): DayPublishStatus {
  let covered = false;
  let untimed = false;
  let earliest: string | null = null;
  for (const range of ranges) {
    if (range.startDate > dateKey || range.endDate < dateKey) continue;
    covered = true;
    if (!range.publishedAt) untimed = true;
    else if (earliest === null || timeOf(range.publishedAt) < timeOf(earliest)) {
      earliest = range.publishedAt;
    }
  }
  if (!covered) return { state: "unpublished", firstPublishedAt: null };
  // A range with no time predates any highlight, so it counts as earliest.
  const firstPublishedAt = untimed ? null : earliest;
  // The two sources format times differently, so they compare as instants.
  const isFirst =
    highlightSince !== null &&
    firstPublishedAt !== null &&
    timeOf(firstPublishedAt) >= timeOf(highlightSince);
  return { state: isFirst ? "first" : "published", firstPublishedAt };
}

function timeOf(iso: string): number {
  return Date.parse(iso);
}

const SHORT_DATE = new Map<string, Intl.DateTimeFormat>();

/** What a bracket says over days in one state: "First published Dec 12". */
export function publishStateLabel(status: DayPublishStatus, timeZone?: string | null): string {
  if (status.state === "unpublished") return "Not published yet";
  if (status.state === "published" || !status.firstPublishedAt) return "Published";
  const zone = timeZone ?? undefined;
  const key = zone ?? "";
  let format = SHORT_DATE.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: zone });
    SHORT_DATE.set(key, format);
  }
  return `First published ${format.format(new Date(status.firstPublishedAt))}`;
}

export interface PublishStateDay {
  state: DayPublishState;
  /** What the bracket says; days with the same state and label share one. */
  label: string;
}

export interface PublishStateRun extends PublishStateDay {
  /** Index of the run's first day among the days on screen. */
  start: number;
  length: number;
  /** The run carries on before the first day on screen. */
  openStart: boolean;
  /** The run carries on after the last day on screen. */
  openEnd: boolean;
}

/**
 * Runs of days in one publish state, for the brackets over the grid. A run
 * reaching an edge of the view stays open there when the day just past the
 * edge is in the same state. One run across the whole view draws nothing.
 */
export function buildPublishStateRuns(
  days: readonly PublishStateDay[],
  before: PublishStateDay | null,
  after: PublishStateDay | null,
): PublishStateRun[] {
  const same = (left: PublishStateDay | null, right: PublishStateDay) =>
    !!left && left.state === right.state && left.label === right.label;
  const runs: PublishStateRun[] = [];
  days.forEach((day, index) => {
    const last = runs.at(-1);
    if (last && same(last, day)) last.length += 1;
    else runs.push({ ...day, start: index, length: 1, openStart: false, openEnd: false });
  });
  if (runs.length < 2) return [];
  runs[0].openStart = same(before, runs[0]);
  const lastRun = runs[runs.length - 1];
  lastRun.openEnd = same(after, lastRun);
  return runs;
}

const DAY_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

/** "Dec 20 - 26" for days in a row; null when there are none or they have gaps. */
export function formatDayRun(dateKeys: readonly string[]): string | null {
  if (dateKeys.length === 0) return null;
  const sorted = [...dateKeys].sort();
  const dayMs = 86_400_000;
  const at = (key: string) => Date.parse(`${key}T00:00:00Z`);
  for (let index = 1; index < sorted.length; index++) {
    if (at(sorted[index]) - at(sorted[index - 1]) !== dayMs) return null;
  }
  const from = DAY_FORMAT.format(at(sorted[0]));
  if (sorted.length === 1) return from;
  const to = DAY_FORMAT.format(at(sorted[sorted.length - 1]));
  const sameMonth = sorted[0].slice(0, 7) === sorted[sorted.length - 1].slice(0, 7);
  return `${from} - ${sameMonth ? to.split(" ")[1] : to}`;
}
