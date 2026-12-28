"use client";

import { useQuery } from "@tanstack/react-query";
import {
  fetchGridmasterBillingHistory,
  fetchGridmasterOrgSeatHistory,
  type GridmasterSeatHistoryRow,
} from "@/features/gridmaster/client";
import { EmptyState } from "@/components/EmptyState";
import { PortalSection } from "@/components/gridmaster/portal/PortalFigures";
import {
  PlainTable,
  TableSkeleton,
  type TableColumn,
} from "@/components/gridmaster/portal/PortalTable";
import type { BillingHistoryReport } from "@/features/gridmaster/billing-history";
import { queryKeys } from "@/lib/query-keys";

const SEAT_SOURCE_LABELS: Record<GridmasterSeatHistoryRow["source"], string> = {
  stripe: "Stripe",
  checkout: "Checkout",
  gridmaster: "Matched here",
  backfill: "Starting count",
};

function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency.toUpperCase(),
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

function formatMonth(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatDay(value: string): string {
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

type Month = BillingHistoryReport["months"][number];

const MONTH_COLUMNS: TableColumn<Month>[] = [
  { id: "month", label: "Month", cell: (month) => formatMonth(month.month) },
  {
    id: "revenue",
    label: "Revenue",
    cell: (month) =>
      month.revenue.length === 0
        ? "None"
        : month.revenue.map((entry) => formatMoney(entry.paidCents, entry.currency)).join(", "),
    align: "right",
  },
  {
    id: "failed",
    label: "Failed invoices",
    cell: (month) => month.failedInvoices,
    align: "right",
    from: "sm",
  },
  { id: "seats", label: "Billed seats", cell: (month) => month.billedSeats, align: "right" },
];

const SEAT_COLUMNS: TableColumn<GridmasterSeatHistoryRow>[] = [
  { id: "date", label: "Date", cell: (row) => formatDay(row.recorded_at) },
  { id: "seats", label: "Billed seats", cell: (row) => row.seats, align: "right" },
  {
    id: "people",
    label: "People in the app",
    cell: (row) => row.billable_app_users ?? "Not counted",
    align: "right",
    from: "sm",
  },
  { id: "source", label: "Source", cell: (row) => SEAT_SOURCE_LABELS[row.source] ?? row.source },
];

/** Monthly revenue and seats across organizations, from the recorded history. */
export function BillingHistoryCard() {
  const historyQuery = useQuery({
    queryKey: queryKeys.gridmaster.billingHistory(),
    queryFn: fetchGridmasterBillingHistory,
    staleTime: 60_000,
  });
  const report = historyQuery.data;
  return (
    <PortalSection
      title="Every month"
      detail={report?.since ? `Since ${formatDay(report.since)}` : undefined}
    >
      {!report ? (
        historyQuery.isError ? (
          <EmptyState size="compact" title="Couldn't load the billing history" />
        ) : (
          <TableSkeleton />
        )
      ) : report.months.length === 0 ? (
        <EmptyState
          size="compact"
          title="No history yet"
          description="Seat changes and invoices are recorded from now on."
        />
      ) : (
        <PlainTable
          label="Revenue and seats by month"
          columns={MONTH_COLUMNS}
          rows={[...report.months].reverse()}
          rowKey={(month) => month.month}
        />
      )}
    </PortalSection>
  );
}

/** One organization's recent seat changes. */
export function OrgSeatHistoryCard({ orgId }: { orgId: string }) {
  const seatsQuery = useQuery({
    queryKey: queryKeys.gridmaster.orgSeatHistory(orgId),
    queryFn: () => fetchGridmasterOrgSeatHistory(orgId),
    staleTime: 30_000,
  });
  const rows = seatsQuery.data?.seats;
  return (
    <PortalSection title="Seat history">
      {!rows ? (
        seatsQuery.isError ? (
          <EmptyState size="compact" title="Couldn't load the seat history" />
        ) : (
          <TableSkeleton rows={3} />
        )
      ) : rows.length === 0 ? (
        <EmptyState size="compact" title="No seat changes yet" />
      ) : (
        <PlainTable
          label="Seat history"
          columns={SEAT_COLUMNS}
          rows={rows}
          rowKey={(row) => `${row.recorded_at}-${row.source}`}
        />
      )}
    </PortalSection>
  );
}
