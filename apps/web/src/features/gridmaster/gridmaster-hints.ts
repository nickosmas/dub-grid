import type { GridmasterOrgHealthSummary } from "@/types";
import { formatClientLabel } from "@/lib/client-facing";

type RiskFlag = GridmasterOrgHealthSummary["riskFlags"][number];

/** Points each risk takes off an organization's oversight score of 100. */
export const OVERSIGHT_RISK_PENALTIES: Record<RiskFlag, number> = {
  suspended: 35,
  archived: 35,
  billing_risk: 25,
  setup_incomplete: 20,
  no_recent_login: 20,
  open_requests: 10,
  pending_invites: 10,
};

/** The score shows red below this, amber from it up. */
export const OVERSIGHT_SCORE_RED_BELOW = 60;

/** A session used within this many hours reads Active (the server's USER_SESSION_ACTIVE_WINDOW_MS). */
export const ACTIVE_SESSION_WINDOW_HOURS = 8;

/** A session used within this many days, but not the hours above, reads Recent; older reads Stale. */
export const RECENT_SESSION_WINDOW_DAYS = 30;

export const SESSION_STATUS_HINTS: Record<"active" | "recent" | "stale", string> = {
  active: `Used in the last ${ACTIVE_SESSION_WINDOW_HOURS} hours`,
  recent: `Last used between ${ACTIVE_SESSION_WINDOW_HOURS} hours and ${RECENT_SESSION_WINDOW_DAYS} days ago`,
  stale: `Not used in over ${RECENT_SESSION_WINDOW_DAYS} days`,
};

/** Organizations keeping data longer than this are a retention risk. */
export const RETENTION_RISK_DAYS = 365;

export function oversightScore(flags: readonly RiskFlag[]): number {
  return Math.max(
    0,
    100 - flags.reduce((total, flag) => total + OVERSIGHT_RISK_PENALTIES[flag], 0),
  );
}

/** How a score out of 100 came to be: one line per risk with the points it took. */
export function oversightScoreHint(flags: readonly RiskFlag[]): string[] {
  if (flags.length === 0) return ["Out of 100. No risks found, so nothing is taken off"];
  return [
    "Out of 100, minus points for each risk",
    ...flags.map((flag) => `${formatClientLabel(flag)}: -${OVERSIGHT_RISK_PENALTIES[flag]}`),
  ];
}

export function staffCountHint(count: number): string {
  return `${count} ${count === 1 ? "staff member" : "staff members"}, not counting archived`;
}

/** Why a billing row is drawn red, or null when it isn't. */
export function billingRowRiskHint(
  statusLabel: string,
  billingRisk: boolean,
  seatDelta: number | null,
): string[] | null {
  const reasons: string[] = [];
  if (billingRisk) reasons.push(`At risk: billing status is ${statusLabel}`);
  if (seatDelta != null && seatDelta < 0) {
    const short = -seatDelta;
    reasons.push(`At risk: ${short} more app ${short === 1 ? "user" : "users"} than billed seats`);
  }
  return reasons.length ? reasons : null;
}

export const SEAT_DELTA_HINT =
  "Billed seats minus app users. Below 0, more people use the app than pay";

export const RETENTION_RISK_HINT = `At risk: keeps data longer than ${RETENTION_RISK_DAYS} days`;

interface CoverageAssignment {
  name: string;
  coverageStatus: { actual: number; required: number; isMet: boolean } | null;
}

/** One line per shift that day still short of its requirement. */
export function coverageShortHint(assignments: readonly CoverageAssignment[]): string[] {
  return assignments.flatMap(({ name, coverageStatus }) => {
    if (!coverageStatus || coverageStatus.isMet) return [];
    const short = coverageStatus.required - coverageStatus.actual;
    return [`${name}: ${short} short (${coverageStatus.actual} of ${coverageStatus.required})`];
  });
}

/** "+3 archived" names what it counts, three at a time. */
export function archivedNamesHint(items: readonly { name: string }[]): string {
  const names = items.map((item) => item.name.trim() || "Unnamed");
  if (names.length <= 3) return `Archived: ${names.join(", ")}`;
  return `Archived: ${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

interface MarkAwayFacts {
  /** False for management-only people, who aren't on the schedule. */
  onSchedule: boolean;
  awayPlanned: boolean;
  suspended: boolean;
}

/** Why Mark away can't be used for this person, or null when it can. */
export function markAwayBlockedReason({
  onSchedule,
  awayPlanned,
  suspended,
}: MarkAwayFacts): string | null {
  if (!onSchedule) return "They aren't on the schedule, so they can't be marked away";
  if (awayPlanned) return "They're already set to be away on a later date";
  if (suspended) return "They're suspended, and marking them away would end the suspension";
  return null;
}
