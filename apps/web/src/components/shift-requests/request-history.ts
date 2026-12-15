import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import type { ShiftRequest } from "@/types";

type HistoryRequest = Pick<ShiftRequest, "id" | "resolvedAt" | "createdAt">;

export interface HistoryMonth<T extends HistoryRequest> {
  /** "2026-11", the key the server counts months by. */
  key: string;
  label: string;
  /** The whole month's count under the filters, however much has loaded. */
  count: number;
  requests: T[];
}

function monthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * The loaded history under one heading per month it was decided, in the
 * order it arrived (by decision time, in the order chosen). A request with no decision time
 * goes by when it was made.
 */
export function groupHistoryByMonth<T extends HistoryRequest>(
  requests: readonly T[],
  monthCounts: Readonly<Record<string, number>>,
  timeZone: string,
): HistoryMonth<T>[] {
  const months: HistoryMonth<T>[] = [];
  for (const request of requests) {
    const key = getIsoDateInTimeZone(
      new Date(request.resolvedAt ?? request.createdAt),
      timeZone,
    ).slice(0, 7);
    let month = months.find((existing) => existing.key === key);
    if (!month) {
      month = { key, label: monthLabel(key), count: 0, requests: [] };
      months.push(month);
    }
    month.requests.push(request);
  }
  for (const month of months) {
    month.count = Math.max(monthCounts[month.key] ?? 0, month.requests.length);
  }
  return months;
}
