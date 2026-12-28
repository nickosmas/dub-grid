import { useQuery } from "@tanstack/react-query";
import { formatMoney } from "@/features/billing/overview";
import { fetchGridmasterBillingHistory } from "@/features/gridmaster/client";
import type {
  BillingHistoryMonth,
  BillingHistoryReport,
} from "@/features/gridmaster/billing-history";
import { queryKeys } from "@/lib/query-keys";

export function useBillingHistory(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.gridmaster.billingHistory(),
    queryFn: fetchGridmasterBillingHistory,
    enabled,
    staleTime: 60_000,
  });
}

/** `2026-12` as "December", or "Dec 2026" where space is short. */
export function monthName(month: string, style: "long" | "short" = "long"): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", {
    ...(style === "long" ? { month: "long" } : { month: "short", year: "numeric" }),
    timeZone: "UTC",
  });
}

/** The currency most of the money came in, so amounts in two are never added up. */
export function mainCurrency(months: readonly BillingHistoryMonth[]): string {
  const totals = new Map<string, number>();
  for (const { revenue } of months) {
    for (const { currency, paidCents } of revenue) {
      totals.set(currency, (totals.get(currency) ?? 0) + paidCents);
    }
  }
  return [...totals].sort((left, right) => right[1] - left[1])[0]?.[0] ?? "usd";
}

export function centsIn(month: BillingHistoryMonth, currency: string): number {
  return month.revenue.find((entry) => entry.currency === currency)?.paidCents ?? 0;
}

/**
 * This month's billing, with last month's beside it. No difference is worked
 * out: a month that is still running would always look like a drop.
 */
export function monthFigures(report: BillingHistoryReport | undefined) {
  const now = report?.months.at(-1);
  if (!report || !now) return undefined;
  const before = report.months.at(-2);
  const currency = mainCurrency(report.months);
  const last = before ? monthName(before.month) : null;
  return {
    month: monthName(now.month),
    revenue: formatMoney(centsIn(now, currency), currency),
    revenueBefore: before
      ? `${formatMoney(centsIn(before, currency), currency)} in ${last}`
      : undefined,
    seats: now.billedSeats.toLocaleString("en-US"),
    seatsBefore: before ? `${before.billedSeats.toLocaleString("en-US")} in ${last}` : undefined,
    failed: now.failedInvoices.toLocaleString("en-US"),
  };
}

/** The last days in the reader's own calendar, oldest first. */
export function lastDays(count: number, now: Date = new Date()): Date[] {
  return Array.from(
    { length: count },
    (_, index) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (count - 1 - index)),
  );
}
