"use client";

import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import { Banner } from "@/components/ui/Banner";
import { UnderlineTabs, underlineTabPanelProps } from "@/components/ui/underline-tabs";
import { BillingHistoryCard } from "@/components/gridmaster/BillingHistoryCards";
import {
  PlatformBillingPolicyCard,
  PlatformBillingSwitchCard,
} from "@/components/gridmaster/BillingPolicyCards";
import { displayStatusFor } from "@/components/gridmaster/gridmaster-billing-rules";
import { useGridmasterBillingActions } from "@/components/gridmaster/useGridmasterBillingActions";
import { fetchGridmasterBilling } from "@/features/gridmaster/client";
import { billingTabs, type BillingTab } from "@/features/gridmaster/portal-areas";
import { formatBillingStatusLabel, formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { GridmasterBillingOrgSummary } from "@/types";
import { formatDay } from "../person/person-format";
import { billingProblems } from "./billing-problems";
import { plural } from "./labels";
import { usePortal } from "./navigation";
import {
  PortalCard,
  PortalEmptyRow,
  PortalHeading,
  PortalLoadingRows,
  PortalRow,
} from "./PortalCard";

export function useBillingSummary(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.gridmaster.billing(),
    queryFn: fetchGridmasterBilling,
    enabled,
    staleTime: 30_000,
  });
}

function accountSubtitle(org: GridmasterBillingOrgSummary): string {
  const seats = org.seats === null ? "No seats yet" : plural(org.seats, "seat");
  if (org.billingHold) return `${seats}, paused since ${formatDay(org.billingHold.pausedAt)}`;
  if (org.cancelAt) return `${seats}, cancels ${formatDay(org.cancelAt)}`;
  if (org.status === "trialing" || !org.status) {
    return org.trialEndsAt
      ? `Trial ends ${formatDay(org.trialEndsAt)}`
      : "The trial has not started";
  }
  return org.currentPeriodEnd ? `${seats}, renews ${formatDay(org.currentPeriodEnd)}` : seats;
}

function Accounts() {
  const { can, go } = usePortal();
  const billing = useBillingSummary(true);
  const actions = useGridmasterBillingActions();
  const problems = billingProblems(billing.data);
  const open = (orgId: string) => go({ page: "organization", orgId, tab: "billing" });

  return (
    <div className="flex flex-col gap-[18px]">
      {billing.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(billing.error, "We couldn't load billing. Try again.")}
        </Banner>
      ) : null}
      {problems.length > 0 ? (
        <PortalCard title="Needs you">
          {problems.map((problem) => (
            <PortalRow
              key={`${problem.org.orgId}-${problem.title}`}
              title={problem.title}
              subtitle={problem.detail}
              tone={problem.urgent ? "warning" : "neutral"}
              actions={
                <>
                  <Button
                    className="dg-btn dg-btn-secondary dg-btn-sm"
                    onClick={() => open(problem.org.orgId)}
                  >
                    Open billing
                  </Button>
                  {problem.fix && problem.org.stripeSubscriptionId && can("billing.manage") ? (
                    <Button
                      className="dg-btn dg-btn-secondary dg-btn-sm"
                      disabled={actions.busyOrgId !== null}
                      loading={actions.busyOrgId === problem.org.orgId}
                      onClick={() => actions.confirm({ kind: problem.fix!, org: problem.org })}
                    >
                      Match seats
                    </Button>
                  ) : null}
                </>
              }
            />
          ))}
        </PortalCard>
      ) : null}
      <PortalCard title="All accounts">
        {billing.isLoading ? (
          <PortalLoadingRows />
        ) : (billing.data?.organizations.length ?? 0) === 0 ? (
          <PortalEmptyRow>No organizations to bill.</PortalEmptyRow>
        ) : (
          billing.data!.organizations.map((org) => (
            <PortalRow
              key={org.orgId}
              title={org.orgName}
              subtitle={accountSubtitle(org)}
              meta={formatBillingStatusLabel(displayStatusFor(org))}
              onOpen={() => open(org.orgId)}
            />
          ))
        )}
      </PortalCard>
      {actions.dialogs}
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
        {current === "history" ? <BillingHistoryCard /> : null}
        {current === "defaults" ? (
          <div className="flex flex-col gap-[18px]">
            <PlatformBillingSwitchCard />
            <PlatformBillingPolicyCard />
          </div>
        ) : null}
      </div>
    </div>
  );
}
