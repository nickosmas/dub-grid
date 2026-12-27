import { getIsoDateInTimeZone, getZonedMidnightUtc } from "@dubgrid/schedule-core";
import { assertSafeFilterValue } from "@/lib/db/shared";

export const DECIDED_STATUSES = ["approved", "rejected", "cancelled", "expired"] as const;
export type DecidedStatus = (typeof DECIDED_STATUSES)[number];
export const HISTORY_PAGE_SIZE = 25;

/** Where the next page starts: the last row shown, by decision time then id. */
export interface HistoryCursor {
  resolvedAt: string | null;
  id: string;
}

// The timestamp goes into a PostgREST `or` filter quoted, so it may hold only
// the characters a timestamptz renders with.
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;

export const HISTORY_SORTS = ["newest", "oldest"] as const;
export type HistorySort = (typeof HISTORY_SORTS)[number];

/**
 * The rows after `cursor` in decision-time order, newest first unless
 * `sort` is "oldest". A row with no `resolved_at` has only just run out, so it
 * is the newest: first in one order, last in the other.
 */
export function historyCursorClause(cursor: HistoryCursor, sort: HistorySort = "newest"): string {
  assertSafeFilterValue(cursor.id, "cursor.id");
  const past = sort === "oldest" ? "gt" : "lt";
  const undated = `and(resolved_at.is.null,id.${past}.${cursor.id})`;
  if (cursor.resolvedAt === null) {
    return sort === "oldest" ? undated : `resolved_at.not.is.null,${undated}`;
  }
  if (!TIMESTAMP.test(cursor.resolvedAt)) throw new Error("Unsafe history cursor");
  const at = `"${cursor.resolvedAt}"`;
  const dated = `resolved_at.${past}.${at},and(resolved_at.eq.${at},id.${past}.${cursor.id})`;
  return sort === "oldest" ? `${dated},resolved_at.is.null` : dated;
}

/**
 * Rows with this outcome. A request still waiting past its expiry is over
 * (the database refuses any answer), so it counts as expired before the hourly
 * job marks it so.
 */
export function outcomeClause(outcome: DecidedStatus | undefined, now: string): string {
  const decided = outcome ? `status.eq.${outcome}` : `status.in.(${DECIDED_STATUSES.join(",")})`;
  return outcome && outcome !== "expired"
    ? decided
    : `${decided},and(status.in.(open,pending_approval),expires_at.lte.${now})`;
}

/** Rows that were over between two instants, dated as they are shown. */
export function resolvedWithinClause(start: string, end: string): string {
  return `and(resolved_at.gte.${start},resolved_at.lt.${end}),and(status.in.(open,pending_approval),resolved_at.is.null,expires_at.gte.${start},expires_at.lt.${end})`;
}

/** The `in` list for leaving out hidden staff, or null when there are none. */
export function hiddenStaffList(ids: ReadonlySet<string>): string | null {
  if (ids.size === 0) return null;
  const list = [...ids].sort();
  list.forEach((id) => assertSafeFilterValue(id, "hiddenStaffId"));
  return `(${list.join(",")})`;
}

/** "2026-11" for an instant, as the viewer's calendar reads it. */
export function historyMonthKey(at: string, timeZone: string): string {
  return getIsoDateInTimeZone(new Date(at), timeZone).slice(0, 7);
}

/** The instants a viewer's calendar month spans, end exclusive. */
export function historyMonthRange(
  monthKey: string,
  timeZone: string,
): { start: string; end: string } {
  const [year, month] = monthKey.split("-").map(Number);
  const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
  return {
    start: getZonedMidnightUtc(`${monthKey}-01`, timeZone).toISOString(),
    end: getZonedMidnightUtc(`${next}-01`, timeZone).toISOString(),
  };
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}
