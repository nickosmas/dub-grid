import { addDaysToIsoDate, formatScheduleSpan } from "@dubgrid/schedule-core";
import { describeScheduledOfRequired, describeShort, type CoverageCounts } from "../team/teamModel";
import type { RequestCellMark } from "@/lib/request-marks";
import type { HomeWaitingMark, HomeWeekRow, HomeWeekRowTone } from "./homeWeekRows";

/** The card's name for the period: "This week", "Next week", "Last week", or its dates. */
export function describeHomePeriod(
  viewMode: "week" | "2weeks" | "month",
  startKey: string,
  endKey: string,
  todayKey: string,
): string {
  if (viewMode === "month") {
    const month = (key: string) => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7));
    const delta = month(startKey) - month(todayKey);
    if (delta === 0) return "This month";
    if (delta === 1) return "Next month";
    if (delta === -1) return "Last month";
    return new Date(`${startKey}T00:00:00Z`).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  }
  const length = viewMode === "2weeks" ? 14 : 7;
  if (todayKey >= startKey && todayKey <= endKey) {
    return viewMode === "2weeks" ? "These 2 weeks" : "This week";
  }
  if (addDaysToIsoDate(startKey, -length) <= todayKey && todayKey < startKey) {
    return viewMode === "2weeks" ? "Next 2 weeks" : "Next week";
  }
  if (endKey < todayKey && todayKey <= addDaysToIsoDate(endKey, length)) {
    return viewMode === "2weeks" ? "Last 2 weeks" : "Last week";
  }
  return formatScheduleSpan(startKey, endKey, todayKey);
}

/**
 * The line under the hours: "9 shifts · Dec 13 - 26", as on the phone. The
 * dates name the month (and the year outside this one), so the rows keep their
 * weekdays; a title that is already the dates, and Month, give only the count.
 */
export function formatHomeCardCaption(
  shiftCount: number,
  viewMode: "week" | "2weeks" | "month",
  startKey: string,
  endKey: string,
  todayKey: string,
): string {
  const count = formatHomeShiftCount(shiftCount);
  const dates = formatScheduleSpan(startKey, endKey, todayKey);
  if (viewMode === "month" || describeHomePeriod(viewMode, startKey, endKey, todayKey) === dates) {
    return count;
  }
  return `${count} · ${dates}`;
}

/** A waiting request's mark on the viewer's day, as the card reads it. */
export function toHomeWaitingMark(
  mark: RequestCellMark,
  describe: (state: NonNullable<RequestCellMark["wouldGet"]>) => HomeWaitingMark["wouldGet"],
): HomeWaitingMark {
  return {
    type: mark.type,
    role: mark.role,
    waitingOn: mark.waitingOn === "manager" ? "manager" : "teammate",
    wouldGet: mark.wouldGet ? describe(mark.wouldGet) : null,
  };
}

/** The manager card's second figure: the team's coverage beside Your hours (61d). */
export interface HomeTeamFigure {
  /** "98", or null when there is nothing to measure yet. */
  value: string | null;
  /** "338 of 344 staff scheduled", "Not published yet", or "Not set up". */
  caption: string;
  /** "6 short", the Short card's total, or "Every shift staffed"; null with nothing measured. */
  short: string | null;
  /** Where to set coverage up, for someone who can. */
  setupHref: string | null;
  label: string;
}

/**
 * The period's coverage as counts, from the same day-by-day tally the
 * Coverage by area card shows, so the two never disagree (2026-12-14).
 * `counts` is null while the period isn't published. Short is what the
 * Short card it opens still lists, never days already past.
 */
export function describeHomeTeamFigure(input: {
  counts: CoverageCounts | null;
  shortAhead: number;
  hasRequirements: boolean;
  canManageCoverage: boolean;
}): HomeTeamFigure {
  if (!input.hasRequirements) {
    return {
      value: null,
      caption: "Not set up",
      short: null,
      setupHref: input.canManageCoverage ? "/settings?section=schedule-coverage" : null,
      label: "Team coverage is not set up",
    };
  }
  if (!input.counts || input.counts.pct == null) {
    return {
      value: null,
      caption: "Not published yet",
      short: null,
      setupHref: null,
      label: "Team coverage shows once the period is published",
    };
  }
  const value = String(input.counts.pct);
  return {
    value,
    caption: describeScheduledOfRequired(input.counts),
    short: describeShort(input.shortAhead),
    setupHref: null,
    label: `Team coverage ${value} percent, ${describeScheduledOfRequired(input.counts)}, ${describeShort(input.shortAhead)}`,
  };
}

/** A day of the narrow-width band's strip (61e): the day, its first line, and dots. */
export interface HomeDayTile {
  key: string;
  dateKey: string;
  head: string;
  title: string;
  wide: boolean;
  dots: HomeWeekRowTone[];
  hasNote: boolean;
  isToday: boolean;
  isPast: boolean;
}

export function toHomeDayTile(row: HomeWeekRow): HomeDayTile {
  const first = row.lines[0];
  const title =
    row.lines.length > 1 ? `${first?.title ?? ""} +${row.lines.length - 1}` : (first?.title ?? "");
  const dots: HomeWeekRowTone[] = [];
  for (const tag of row.tags) if (!dots.includes(tag.tone)) dots.push(tag.tone);
  return {
    key: row.key,
    dateKey: row.dateKeys[0],
    head: row.head,
    title,
    wide: row.dateKeys.length > 1,
    dots,
    hasNote: row.hasNote,
    isToday: row.isToday,
    isPast: row.isPast,
  };
}

/** The day a click on a row picks: a run that reaches today picks today, else its first day. */
export function pickableHomeDate(
  dateKeys: readonly string[],
  todayKey: string | undefined,
): string | null {
  const ahead = todayKey ? dateKeys.find((key) => key >= todayKey) : undefined;
  return ahead && ahead !== dateKeys[0] ? ahead : (dateKeys[0] ?? null);
}

/** The figure's caption under Your hours: the period's shift count. */
export function formatHomeShiftCount(count: number): string {
  if (count === 0) return "No shifts";
  return `${count} ${count === 1 ? "shift" : "shifts"}`;
}

/** What a period arrow does: "Previous 2 weeks", "Next month". */
export function homePeriodStepLabel(
  viewMode: "week" | "2weeks" | "month",
  direction: "previous" | "next",
): string {
  const span = viewMode === "month" ? "month" : viewMode === "week" ? "week" : "2 weeks";
  return `${direction === "previous" ? "Previous" : "Next"} ${span}`;
}

/**
 * A narrow band's day tile shows only its first line, "+1" for the rest and
 * colored dots for its tags, so its hint spells each of them out.
 */
export function homeDayTileHint(row: HomeWeekRow): string[] {
  const lines = row.lines.map((line) => {
    if (line.kind === "empty") return line.title;
    const parts = [line.title, line.time];
    if (line.kind === "shift") {
      if (line.struck) parts[0] = `${line.title} (removed)`;
      parts.push(line.job?.name ?? "", line.detail ?? "", line.result?.title ?? "");
    }
    return parts.filter(Boolean).join(", ");
  });
  const notes = row.noteCount ?? (row.hasNote ? 1 : 0);
  return [
    ...lines,
    ...row.tags.map((tag) => tag.label),
    ...(notes > 0 ? [notes === 1 ? "1 schedule note" : `${notes} schedule notes`] : []),
  ];
}
