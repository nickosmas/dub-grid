"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import { Banner } from "@/components/ui/Banner";
import { StatusPill, type StatusPillTone } from "@/components/ui/status-pill";
import { UnderlineTabs, underlineTabPanelProps } from "@/components/ui/underline-tabs";
import { BillingHistoryCard } from "@/components/gridmaster/BillingHistoryCards";
import {
  PlatformBillingPolicyCard,
  PlatformBillingSwitchCard,
} from "@/components/gridmaster/BillingPolicyCards";
import { displayStatusFor } from "@/components/gridmaster/gridmaster-billing-rules";
import { useGridmasterBillingActions } from "@/components/gridmaster/useGridmasterBillingActions";
import {
  fetchGridmasterBilling,
  fetchGridmasterBillingHistory,
} from "@/features/gridmaster/client";
import { billingTabs, type BillingTab } from "@/features/gridmaster/portal-areas";
import { formatBillingStatusLabel, formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { GridmasterBillingOrgSummary } from "@/types";
import { formatDay } from "../person/person-format";
import { billingProblems, type BillingProblem } from "./billing-problems";
import { RevenueChart, SeatsChart } from "./home-charts";
import { timeOf } from "./labels";
import { usePortal } from "./navigation";
import { PortalHeading } from "./PortalCard";
import { CellText, PortalTable, type TableColumn } from "./PortalTable";
import type { TableView } from "./table-rows";

export function useBillingSummary(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.gridmaster.billing(),
    queryFn: fetchGridmasterBilling,
    enabled,
    staleTime: 30_000,
  });
}

type BillingView = "all" | "attention" | "paying" | "trial";

interface AccountRow extends GridmasterBillingOrgSummary {
  label: string;
  problems: BillingProblem[];
}

const STATUS_TONES: Record<string, StatusPillTone> = {
  active: "success",
  trialing: "info",
  past_due: "danger",
  unpaid: "danger",
};

/** What happens to its billing next: a trial's end, a renewal, or the day it stops. */
function nextDate(org: GridmasterBillingOrgSummary): { words: string; day: string | null } {
  if (org.billingHold) return { words: "Paused since", day: org.billingHold.pausedAt };
  if (org.cancelAt) return { words: "Cancels", day: org.cancelAt };
  if (org.status === "trialing" || !org.status) {
    return org.trialEndsAt
      ? { words: "Trial ends", day: org.trialEndsAt }
      : { words: "Trial not started", day: null };
  }
  return org.currentPeriodEnd
    ? { words: "Renews", day: org.currentPeriodEnd }
    : { words: "None", day: null };
}

const VIEWS: TableView<AccountRow, BillingView>[] = [
  { value: "all", label: "All" },
  { value: "attention", label: "Needs attention", match: (row) => row.problems.length > 0 },
  {
    value: "paying",
    label: "Paying",
    match: (row) => row.status === "active" && Boolean(row.stripeSubscriptionId),
  },
  { value: "trial", label: "On trial", match: (row) => !row.status || row.status === "trialing" },
];

const COLUMNS: TableColumn<AccountRow>[] = [
  {
    id: "name",
    label: "Organization",
    cell: (row) => (
      <CellText
        title={row.orgName}
        detail={row.problems.map((problem) => problem.detail).join(". ")}
      />
    ),
    sortBy: (row) => row.orgName,
  },
  {
    id: "status",
    label: "Status",
    cell: (row) => (
      <StatusPill tone={STATUS_TONES[row.status ?? "trialing"] ?? "neutral"}>
        {row.label}
      </StatusPill>
    ),
    sortBy: (row) => row.label,
  },
  {
    id: "seats",
    label: "Billed seats",
    cell: (row) => row.seats ?? "None",
    sortBy: (row) => row.seats,
    startsDescending: true,
    align: "right",
    from: "sm",
  },
  {
    id: "app",
    label: "People in the app",
    cell: (row) => row.appUsers,
    sortBy: (row) => row.appUsers,
    startsDescending: true,
    align: "right",
    from: "lg",
  },
  {
    id: "next",
    label: "Next date",
    cell: (row) => {
      const next = nextDate(row);
      return next.day ? `${next.words} ${formatDay(next.day)}` : next.words;
    },
    sortBy: (row) => timeOf(nextDate(row).day),
    from: "md",
  },
];

function Accounts() {
  const { can, go } = usePortal();
  const [view, setView] = useState<BillingView>("all");
  const billing = useBillingSummary(true);
  const actions = useGridmasterBillingActions();
  const problems = billingProblems(billing.data);
  const rows = (billing.data?.organizations ?? []).map((org) => ({
    ...org,
    label: formatBillingStatusLabel(displayStatusFor(org)),
    problems: problems.filter((problem) => problem.org.orgId === org.orgId),
  }));
  const fixOf = (row: AccountRow) =>
    row.stripeSubscriptionId && can("billing.manage")
      ? row.problems.find((problem) => problem.fix)?.fix
      : undefined;
  const labels = [...new Set(rows.map((row) => row.label))].sort();
  const fix: TableColumn<AccountRow> = {
    id: "fix",
    label: "",
    cell: (row) => {
      const kind = fixOf(row);
      return kind ? (
        <Button
          className="dg-btn dg-btn-ghost dg-btn-sm"
          disabled={actions.busyOrgId !== null}
          loading={actions.busyOrgId === row.orgId}
          onClick={() => actions.confirm({ kind, org: row })}
        >
          Match seats
        </Button>
      ) : null;
    },
    align: "right",
  };

  return (
    <div className="flex flex-col gap-4">
      {billing.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(billing.error, "Couldn't load billing. Try again.")}
        </Banner>
      ) : null}
      <PortalTable<AccountRow, BillingView>
        label="Billing accounts"
        one="account"
        columns={rows.some(fixOf) ? [...COLUMNS, fix] : COLUMNS}
        rows={rows}
        rowKey={(row) => row.orgId}
        onOpen={(row) => () => go({ page: "organization", orgId: row.orgId, tab: "billing" })}
        loading={billing.isLoading}
        startSort={{ id: "name", direction: "asc" }}
        views={VIEWS}
        view={view}
        onView={setView}
        searchLabel="Organization"
        searchOf={(row) => [row.orgName, row.orgSlug]}
        filters={[
          {
            id: "status",
            label: "Status",
            options: labels.map((label) => ({ value: label, label })),
            read: (row) => [row.label],
          },
        ]}
        empty="No organizations to bill"
      />
      {actions.dialogs}
    </div>
  );
}

function History() {
  const history = useQuery({
    queryKey: queryKeys.gridmaster.billingHistory(),
    queryFn: fetchGridmasterBillingHistory,
    staleTime: 60_000,
  });
  return (
    <div className="flex flex-col gap-6">
      {history.data?.months.length ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <RevenueChart history={history} />
          <SeatsChart history={history} />
        </div>
      ) : null}
      <BillingHistoryCard />
    </div>
  );
}

export default function PortalBilling({ tab }: { tab?: BillingTab }) {
  const { access, switchTo } = usePortal();
  const tabs = billingTabs(access);
  const current = tabs.find((item) => item.value === tab)?.value ?? "accounts";
  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading title="Billing" />
      <UnderlineTabs<BillingTab>
        aria-label="Billing sections"
        idPrefix="portal-billing"
        items={tabs}
        value={current}
        onChange={(next) => switchTo({ page: "billing", tab: next })}
      />
      <div {...underlineTabPanelProps("portal-billing", current)}>
        {current === "accounts" ? <Accounts /> : null}
        {current === "history" ? <History /> : null}
        {current === "defaults" ? (
          <div className="flex max-w-[960px] flex-col gap-[18px]">
            <PlatformBillingSwitchCard />
            <PlatformBillingPolicyCard />
          </div>
        ) : null}
      </div>
    </div>
  );
}
