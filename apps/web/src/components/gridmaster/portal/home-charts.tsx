"use client";

import { useState } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { EmptyState } from "@/components/EmptyState";
import { formatMoney } from "@/features/billing/overview";
import type { BillingHistoryReport } from "@/features/gridmaster/billing-history";
import {
  fetchAuditLogDayCounts,
  fetchGridmasterImpersonationHistory,
  fetchOrganizationViewHistory,
} from "@/features/gridmaster/client";
import { queryKeys } from "@/lib/query-keys";
import { isImpersonationActive } from "../ImpersonationHistory";
import { centsIn, lastDays, mainCurrency, monthName } from "./home-figures";
import { usePortal } from "./navigation";
import { BarChart, PortalSection } from "./PortalFigures";
import { CellText, PlainTable, TableSkeleton } from "./PortalTable";

const MONTHS = 12;
const DAYS = 14;

type History = UseQueryResult<BillingHistoryReport>;

function Waiting({ query, empty }: { query: Pick<History, "isLoading" | "error">; empty: string }) {
  if (query.isLoading) return <TableSkeleton rows={4} />;
  return <EmptyState size="inline" title={query.error ? "Couldn't load this" : empty} />;
}

export function RevenueChart({ history }: { history: History }) {
  const { go } = usePortal();
  const months = history.data?.months.slice(-MONTHS) ?? [];
  const currency = mainCurrency(months);
  return (
    <PortalSection
      title="Revenue"
      detail="By month"
      action={{ label: "View history", onClick: () => go({ page: "billing", tab: "history" }) }}
    >
      {months.length === 0 ? (
        <Waiting query={history} empty="No revenue recorded yet" />
      ) : (
        <BarChart
          label="Revenue by month"
          bars={months.map((month) => ({
            label: monthName(month.month, "short"),
            short: monthName(month.month).slice(0, 3),
            value: centsIn(month, currency) / 100,
          }))}
          format={(value) => formatMoney(value * 100, currency).replace(/\.00$/, "")}
        />
      )}
    </PortalSection>
  );
}

export function SeatsChart({ history }: { history: History }) {
  const months = history.data?.months.slice(-MONTHS) ?? [];
  return (
    <PortalSection title="Billed seats" detail="By month">
      {months.length === 0 ? (
        <Waiting query={history} empty="No seats recorded yet" />
      ) : (
        <BarChart
          label="Billed seats by month"
          bars={months.map((month) => ({
            label: monthName(month.month, "short"),
            short: monthName(month.month).slice(0, 3),
            value: month.billedSeats,
          }))}
        />
      )}
    </PortalSection>
  );
}

export function ActivityChart() {
  const { go } = usePortal();
  const [days] = useState(() => lastDays(DAYS));
  const start = days[0]!;
  const last = days.at(-1)!;
  const end = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const counts = useQuery({
    queryKey: [...queryKeys.gridmaster.auditAll(), "home-days", start.toDateString()],
    queryFn: () =>
      fetchAuditLogDayCounts({
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        timeZone,
      }),
    staleTime: 60_000,
  });
  const data = counts.data;
  return (
    <PortalSection
      title="Activity"
      detail={`Last ${DAYS} days`}
      action={{ label: "View log", onClick: () => go({ page: "activity" }) }}
    >
      {!data ? (
        <Waiting query={counts} empty="No activity" />
      ) : (
        <BarChart
          label={`Events for each of the last ${DAYS} days`}
          bars={days.map((day) => ({
            label: day.toLocaleDateString("en-US", {
              weekday: "short",
              month: "short",
              day: "numeric",
            }),
            short: day.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
            value: data.counts[getIsoDateInTimeZone(day, timeZone)] ?? 0,
          }))}
        />
      )}
      {data?.truncated ? (
        <p className="m-0 mt-2 text-[13px] text-[var(--dg-color-text-muted)]">
          The earliest days may be missing some events.
        </p>
      ) : null}
    </PortalSection>
  );
}

/** Who on the team is inside a customer's organization right now. */
export function OpenSupportSessions() {
  const { go } = usePortal();
  const sessions = useQuery({
    queryKey: [...queryKeys.gridmaster.impersonation(), "open"],
    queryFn: async () => {
      const [changes, views] = await Promise.all([
        fetchGridmasterImpersonationHistory({ limit: 20, offset: 0 }),
        fetchOrganizationViewHistory({ limit: 20, offset: 0 }),
      ]);
      return [
        ...changes.map((entry) => ({ ...entry, kind: "Impersonation" })),
        ...views.map((entry) => ({ ...entry, kind: "View only" })),
      ];
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const now = Date.now();
  const open = (sessions.data ?? []).filter((entry) => isImpersonationActive(entry, now));
  return (
    <PortalSection
      title="Open support sessions"
      action={{ label: "View all", onClick: () => go({ page: "access" }) }}
    >
      {open.length === 0 ? (
        <Waiting query={sessions} empty="No open sessions" />
      ) : (
        <PlainTable
          label="Open support sessions"
          rows={open}
          rowKey={(entry) => entry.sessionId}
          columns={[
            {
              id: "who",
              label: "Team member",
              cell: (entry) => (
                <CellText
                  title={entry.gridmasterEmail}
                  detail={[entry.kind, entry.targetOrgName].filter(Boolean).join(", ")}
                />
              ),
            },
            {
              id: "left",
              label: "Time left",
              align: "right",
              cell: (entry) =>
                `${Math.max(1, Math.ceil((Date.parse(entry.expiresAt) - now) / 60_000))} min`,
            },
          ]}
        />
      )}
    </PortalSection>
  );
}
