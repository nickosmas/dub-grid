import { addDaysToIsoDate } from "@dubgrid/schedule-core";
import { formatCompactRangeLabel } from "@/lib/period-presets";
import type { RequestCellMark } from "@/lib/request-marks";
import type { HomeWaitingMark } from "./homeWeekRows";

/** The card's name for the period: "This week", "Next week", "Last week", or its dates. */
export function describeHomePeriod(
  viewMode: "week" | "2weeks",
  startKey: string,
  endKey: string,
  todayKey: string,
): string {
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
  return formatCompactRangeLabel({ startDate: startKey, endDate: endKey });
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
  /** "94", or null when coverage isn't set up. */
  value: string | null;
  /** "3 open gaps", "No open gaps", or "Not set up". */
  caption: string;
  /** Where to set coverage up, for someone who can. */
  setupHref: string | null;
  label: string;
}

export function describeHomeTeamFigure(input: {
  coveragePct: number | null;
  hasRequirements: boolean;
  openGapCount: number;
  canManageCoverage: boolean;
}): HomeTeamFigure {
  if (!input.hasRequirements || input.coveragePct == null) {
    return {
      value: null,
      caption: "Not set up",
      setupHref: input.canManageCoverage ? "/settings?section=schedule-coverage" : null,
      label: "Team coverage is not set up",
    };
  }
  const value = String(Math.round(input.coveragePct));
  const gaps = input.openGapCount;
  return {
    value,
    caption: gaps === 0 ? "No open gaps" : `${gaps} open ${gaps === 1 ? "gap" : "gaps"}`,
    setupHref: null,
    label: `Team coverage ${value} percent`,
  };
}
