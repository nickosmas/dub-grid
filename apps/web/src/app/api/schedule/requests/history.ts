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
 * `sort` is "oldest". A decided row with no `resolved_at` sorts last either
 * way, so every page from a dated cursor still reaches them.
 */
export function historyCursorClause(cursor: HistoryCursor, sort: HistorySort = "newest"): string {
  assertSafeFilterValue(cursor.id, "cursor.id");
  const past = sort === "oldest" ? "gt" : "lt";
  if (cursor.resolvedAt === null) return `and(resolved_at.is.null,id.${past}.${cursor.id})`;
  if (!TIMESTAMP.test(cursor.resolvedAt)) throw new Error("Unsafe history cursor");
  const at = `"${cursor.resolvedAt}"`;
  return `resolved_at.${past}.${at},and(resolved_at.eq.${at},id.${past}.${cursor.id}),resolved_at.is.null`;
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
