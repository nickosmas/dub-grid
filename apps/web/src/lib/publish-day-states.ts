/** Where a day stands with staff: seen before, first shown by the highlighted publish, or never shown. */
export type DayPublishState = "published" | "first" | "unpublished";

export interface PublishedRangeStamp {
  startDate: string;
  endDate: string;
  publishedAt?: string;
  publishedBy?: string | null;
}

/** One publish: when, and who (null when unknown or hidden). */
export interface PublishStamp {
  publishedAt: string | null;
  publishedBy: string | null;
}

export interface DayPublishStatus {
  state: DayPublishState;
  /** When a publish first covered the day; null when none has. */
  firstPublishedAt: string | null;
  /** The publish that first showed the day to staff. */
  first: PublishStamp | null;
  /** The publish staff see the day from now. */
  latest: PublishStamp | null;
  /** More than one publish has covered the day. */
  republished: boolean;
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
  const covering = ranges
    .filter((range) => range.startDate <= dateKey && range.endDate >= dateKey)
    .map((range) => ({
      publishedAt: range.publishedAt ?? null,
      publishedBy: range.publishedBy ?? null,
    }))
    // A range with no time predates every timed one.
    .sort((left, right) => instantOf(left) - instantOf(right));
  if (covering.length === 0) {
    return {
      state: "unpublished",
      firstPublishedAt: null,
      first: null,
      latest: null,
      republished: false,
    };
  }
  const first = covering[0];
  const latest = covering[covering.length - 1];
  // The two sources format times differently, so they compare as instants.
  const isFirst =
    highlightSince !== null &&
    first.publishedAt !== null &&
    timeOf(first.publishedAt) >= timeOf(highlightSince);
  return {
    state: isFirst ? "first" : "published",
    firstPublishedAt: first.publishedAt,
    first,
    latest,
    republished: covering.length > 1,
  };
}

function timeOf(iso: string): number {
  return Date.parse(iso);
}

function instantOf(stamp: PublishStamp): number {
  return stamp.publishedAt === null ? Number.NEGATIVE_INFINITY : timeOf(stamp.publishedAt);
}

function stampKey(stamp: PublishStamp | null): string {
  return stamp ? `${stamp.publishedAt ?? ""}|${stamp.publishedBy ?? ""}` : "";
}

export interface PublishStateDay {
  dateKey: string;
  status: DayPublishStatus;
  /** The day holds a draft staff can't see yet. */
  hasDraft: boolean;
}

export interface PublishStateRun {
  state: DayPublishState;
  /** What the bracket says: "Republished Dec 14, 9:10 AM · John Lee". */
  label: string;
  /** More lines for its tooltip, such as which days each publish showed. */
  details: string[];
  /** Index of the run's first day among the days on screen. */
  start: number;
  length: number;
  /** The run carries on before the first day on screen. */
  openStart: boolean;
  /** The run carries on after the last day on screen. */
  openEnd: boolean;
}

export interface PublishStampFormat {
  timeZone?: string | null;
  /** A person's name; "you" for the viewer, null when unknown. */
  nameOf?: (userId: string) => string | null;
}

/** Days that share a bracket: first-published days split by the publish that showed them. */
function groupOf(day: Pick<PublishStateDay, "status">): string {
  const { status } = day;
  return status.state === "first" ? `first:${stampKey(status.first)}` : status.state;
}

/**
 * Brackets over the grid, one per run of days in one publish state. A run
 * reaching an edge of the view stays open there when the day just past the
 * edge is in the same state. Days nobody has published get a bracket only
 * where they hold a draft: an empty unpublished day has nothing to warn
 * about. With fewer than two kinds of bracket left, nothing is drawn.
 */
export function buildPublishStateRuns(
  days: readonly PublishStateDay[],
  before: Pick<PublishStateDay, "status"> | null,
  after: Pick<PublishStateDay, "status"> | null,
  format: PublishStampFormat = {},
): PublishStateRun[] {
  const groups: { group: string; start: number; days: PublishStateDay[] }[] = [];
  days.forEach((day, index) => {
    const last = groups.at(-1);
    if (last && last.group === groupOf(day)) last.days.push(day);
    else groups.push({ group: groupOf(day), start: index, days: [day] });
  });
  const shown = groups.filter(
    (group) => group.group !== "unpublished" || group.days.some((day) => day.hasDraft),
  );
  if (new Set(shown.map((group) => group.group)).size < 2) return [];
  const lastIndex = days.length - 1;
  return shown.map((group) => {
    const { label, details } = describeRun(group.days, format);
    const end = group.start + group.days.length - 1;
    return {
      state: group.days[0].status.state,
      label,
      details,
      start: group.start,
      length: group.days.length,
      openStart: group.start === 0 && !!before && groupOf(before) === group.group,
      openEnd: end === lastIndex && !!after && groupOf(after) === group.group,
    };
  });
}

function describeRun(
  days: readonly PublishStateDay[],
  format: PublishStampFormat,
): { label: string; details: string[] } {
  const { state } = days[0].status;
  if (state === "unpublished") return { label: "Not published yet", details: [] };
  if (state === "first") {
    return { label: withStamp("First published", days[0].status.first, format), details: [] };
  }
  const byLatest = groupDays(days, (day) => day.status.latest);
  if (byLatest.length > 1) {
    return {
      label: withStamp("Last published", byLatest[byLatest.length - 1].stamp, format),
      details: [...byLatest].reverse().map((group) => {
        const again = days
          .filter((day) => group.dateKeys.includes(day.dateKey))
          .every((day) => day.status.republished);
        return `${formatDayList(group.dateKeys)}: ${withStamp(again ? "Republished" : "Published", group.stamp, format)}`;
      }),
    };
  }
  const latest = byLatest[0].stamp;
  const republished = days.filter((day) => day.status.republished).length;
  if (republished === 0) return { label: withStamp("Published", latest, format), details: [] };
  const firsts = groupDays(days, (day) => day.status.first);
  const firstLines =
    firsts.length === 1
      ? [withStamp("First published", firsts[0].stamp, format)]
      : firsts.map(
          (first) =>
            `${formatDayList(first.dateKeys)}: ${withStamp("First published", first.stamp, format)}`,
        );
  // "Republished" only when every day had gone out before.
  const verb = republished === days.length ? "Republished" : "Last published";
  return { label: withStamp(verb, latest, format), details: firstLines };
}

/** Days grouped by a publish, oldest publish first. */
function groupDays(
  days: readonly PublishStateDay[],
  stampOf: (day: PublishStateDay) => PublishStamp | null,
): { stamp: PublishStamp | null; dateKeys: string[] }[] {
  const groups = new Map<string, { stamp: PublishStamp | null; dateKeys: string[] }>();
  for (const day of days) {
    const stamp = stampOf(day);
    const key = stampKey(stamp);
    const group = groups.get(key);
    if (group) group.dateKeys.push(day.dateKey);
    else groups.set(key, { stamp, dateKeys: [day.dateKey] });
  }
  return [...groups.values()].sort(
    (left, right) =>
      (left.stamp ? instantOf(left.stamp) : Number.NEGATIVE_INFINITY) -
      (right.stamp ? instantOf(right.stamp) : Number.NEGATIVE_INFINITY),
  );
}

const STAMP_FORMAT = new Map<string, Intl.DateTimeFormat>();

/** "Dec 14, 9:10 AM" where the organization is. */
export function formatPublishStamp(publishedAt: string, timeZone?: string | null): string {
  const zone = timeZone ?? undefined;
  const key = zone ?? "";
  let stampFormat = STAMP_FORMAT.get(key);
  if (!stampFormat) {
    stampFormat = new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: zone,
    });
    STAMP_FORMAT.set(key, stampFormat);
  }
  return stampFormat.format(new Date(publishedAt)).replace(/\s/g, " ");
}

/** The banner's stamp, naming the year of a publish from another one. */
export function formatPublishHistoryStamp(
  publishedAt: string,
  timeZone: string | null,
  now: Date = new Date(),
): string {
  const zone = timeZone ?? "UTC";
  const yearOf = (date: Date) =>
    new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: zone }).format(date);
  const stamp = formatPublishStamp(publishedAt, zone);
  const year = yearOf(new Date(publishedAt));
  return year === yearOf(now) ? stamp : stamp.replace(", ", `, ${year}, `);
}

/** "Republished Dec 14, 9:10 AM · John Lee", leaving out what isn't known. */
export function withStamp(
  verb: string,
  stamp: PublishStamp | null,
  { timeZone, nameOf }: PublishStampFormat = {},
): string {
  const parts = [verb];
  if (stamp?.publishedAt) parts.push(formatPublishStamp(stamp.publishedAt, timeZone));
  const name = stamp?.publishedBy ? (nameOf?.(stamp.publishedBy) ?? null) : null;
  const text = parts.join(" ");
  return name ? `${text} · ${name === "you" ? "You" : name}` : text;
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

/** "Dec 13 - 15, Dec 18" for days that may have gaps. */
export function formatDayList(dateKeys: readonly string[]): string {
  const sorted = [...dateKeys].sort();
  const runs: string[][] = [];
  const dayMs = 86_400_000;
  const at = (key: string) => Date.parse(`${key}T00:00:00Z`);
  for (const key of sorted) {
    const run = runs.at(-1);
    if (run && at(key) - at(run[run.length - 1]) === dayMs) run.push(key);
    else runs.push([key]);
  }
  return runs.map((run) => formatDayRun(run) ?? "").join(", ");
}
