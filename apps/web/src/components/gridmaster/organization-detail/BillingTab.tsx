import CustomSelect from "@/components/CustomSelect";
import { Button } from "@/components/Button";
import Modal from "@/components/Modal";
import { useGridmasterBillingActions } from "@/components/gridmaster/useGridmasterBillingActions";
import { OrganizationBillingPolicyCard } from "@/components/gridmaster/BillingPolicyCards";
import { OrgSeatHistoryCard } from "@/components/gridmaster/BillingHistoryCards";
import {
  billingActionStates,
  displayStatusFor,
  holdControlsFor,
  stripeDashboardUrl,
  trialActionReasons,
} from "@/components/gridmaster/gridmaster-billing-rules";
import { plural } from "@/components/gridmaster/portal/labels";
import { usePortal } from "@/components/gridmaster/portal/navigation";
import {
  FactRow,
  PortalCard,
  PortalEmptyRow,
  PortalFoot,
  PortalLoadingRows,
  type FactTone,
} from "@/components/gridmaster/portal/PortalCard";
import { formatDay } from "@/components/gridmaster/person/person-format";
import { fetchGridmasterOrgBilling } from "@/features/gridmaster/client";
import { formatBillingStatusLabel, formatClientErrorMessage } from "@/lib/client-facing";
import { evaluateOrganizationBillingAccess, trialControls } from "@dubgrid/domain";
import { queryKeys } from "@/lib/query-keys";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Banner } from "@/components/ui/Banner";

const BILLING_STATUSES = [
  "trialing",
  "active",
  "past_due",
  "unpaid",
  "canceled",
  "incomplete",
  "incomplete_expired",
] as const;

function formatBillingDate(value: string | null) {
  return value ? formatDay(value) : "Not set";
}

function billingStatusTone(status: string | null): FactTone {
  if (status === "past_due" || status === "incomplete" || status === "trial_grace") {
    return "warning";
  }
  return status === "canceled" ||
    status === "unpaid" ||
    status === "incomplete_expired" ||
    status === "trial_expired"
    ? "danger"
    : "neutral";
}

/** One organization's subscription: each fact with what can be changed about it beside it. */
export function BillingTab({ orgId }: { orgId: string }) {
  const { can } = usePortal();
  const mayManage = can("billing.manage");
  const [status, setStatus] = useState<string>("");
  const [overriding, setOverriding] = useState(false);
  const actions = useGridmasterBillingActions();
  const billingQuery = useQuery({
    queryKey: queryKeys.gridmaster.orgBilling(orgId),
    queryFn: () => fetchGridmasterOrgBilling(orgId),
    staleTime: 30_000,
  });
  const billingOrg = billingQuery.data?.organization ?? null;
  const busy = actions.busyOrgId !== null;
  const running = (...kinds: NonNullable<typeof actions.busyAction>[]) =>
    actions.busyAction !== null && kinds.includes(actions.busyAction);

  // Start the override select on the current status, never on a default that
  // one click would apply.
  useEffect(() => {
    setStatus(billingOrg?.status ?? "");
  }, [billingOrg?.status]);

  if (billingQuery.isLoading) {
    return (
      <PortalCard title="Subscription">
        <PortalLoadingRows rows={5} />
      </PortalCard>
    );
  }

  if (billingQuery.error instanceof Error) {
    return (
      <Banner tone="danger">
        {formatClientErrorMessage(
          billingQuery.error,
          "Couldn't load this billing. Refresh and try again.",
        )}
      </Banner>
    );
  }

  if (!billingOrg) {
    return (
      <PortalCard title="Subscription">
        <PortalEmptyRow>This organization has no billing yet.</PortalEmptyRow>
      </PortalCard>
    );
  }

  const { values: policy } = billingOrg.policy;
  const displayStatus = displayStatusFor(billingOrg);
  const hold = billingOrg.billingHold;
  const access = evaluateOrganizationBillingAccess({
    subscriptionStatus: billingOrg.status,
    trialEndsAt: billingOrg.trialEndsAt,
    billingPausedAt: hold?.pausedAt ?? null,
    paymentGraceStartedAt: billingOrg.paymentGraceStartedAt,
    trialGraceDays: policy.trialGraceDays,
    trialAdminNoticeDays: policy.trialReminderDays,
    paymentGraceDays: policy.paymentGraceDays,
    billingOffSince: policy.billingOffSince ?? null,
    paymentsOffSince: policy.paymentsOffSince ?? null,
  });
  const mode = billingQuery.data?.stripeMode ?? null;
  const stripeActions = billingActionStates(billingOrg);
  const trial = trialControls({
    status: billingOrg.status,
    trialEndsAt: billingOrg.trialEndsAt,
    hasStripeSubscription: Boolean(billingOrg.stripeSubscriptionId),
    billingPausedAt: hold?.pausedAt ?? null,
  });
  const trialReasons = trialActionReasons(trial);
  const holdControls = holdControlsFor(billingOrg);
  const noTrial =
    billingOrg.status === "trialing" || !billingOrg.status ? "Not started" : "Not on a trial";
  const small = "dg-btn dg-btn-secondary dg-btn-sm";
  const stripeId = (kind: "customers" | "subscriptions", id: string | null) =>
    id ? (
      <a
        href={stripeDashboardUrl(mode, kind, id)}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[var(--dg-color-link)] hover:underline"
      >
        {id}
      </a>
    ) : (
      "Not connected"
    );

  return (
    <div className="flex flex-col gap-[18px]">
      <PortalCard
        title="Subscription"
        actions={
          mayManage && stripeActions.sync.enabled ? (
            <Button
              className={small}
              disabled={busy}
              onClick={() => actions.confirm({ kind: "sync_billing", org: billingOrg })}
            >
              Sync with Stripe
            </Button>
          ) : null
        }
      >
        <FactRow
          label="Status"
          tone={billingStatusTone(displayStatus)}
          actions={
            mayManage ? (
              <Button className={small} disabled={busy} onClick={() => setOverriding(true)}>
                Override status
              </Button>
            ) : null
          }
        >
          {formatBillingStatusLabel(displayStatus)}
        </FactRow>
        <FactRow label="Access" tone={access.isLocked ? "danger" : "neutral"}>
          {access.isLocked
            ? "Locked"
            : access.state === "billing_off"
              ? "Open while billing is off"
              : access.state === "paused"
                ? "Open while billing is paused"
                : access.state === "payment_attention_required" && access.paymentGraceEndsAt
                  ? `Open until ${formatBillingDate(access.paymentGraceEndsAt)}, then locks`
                  : access.state === "trial_grace" && access.trialGraceEndsAt
                    ? `Open until ${formatBillingDate(access.trialGraceEndsAt)}, then locks`
                    : "Open"}
        </FactRow>
        {hold ? (
          <FactRow label="Paused">
            Since {formatBillingDate(hold.pausedAt)}
            {hold.reason ? (
              <span className="block text-[13px] text-[var(--dg-color-text-muted)]">
                {hold.reason}
              </span>
            ) : null}
          </FactRow>
        ) : null}
        <FactRow
          label="Trial"
          actions={
            mayManage && (trial.change || !trialReasons.end) ? (
              <>
                {trial.change ? (
                  <Button
                    className={small}
                    disabled={busy}
                    loading={running("set_trial_days")}
                    onClick={() => actions.changeTrial(billingOrg)}
                  >
                    Change trial
                  </Button>
                ) : null}
                {trialReasons.end ? null : (
                  <Button
                    className={small}
                    disabled={busy}
                    loading={running("end_trial", "expire_trial")}
                    onClick={() => actions.endTrial(billingOrg)}
                  >
                    End trial
                  </Button>
                )}
              </>
            ) : null
          }
        >
          {billingOrg.trialStartedAt && billingOrg.trialEndsAt
            ? `${formatBillingDate(billingOrg.trialStartedAt)} to ${formatBillingDate(billingOrg.trialEndsAt)}`
            : billingOrg.trialEndsAt
              ? `Ends ${formatBillingDate(billingOrg.trialEndsAt)}`
              : noTrial}
          {billingOrg.status === "trialing" && billingOrg.stripeSubscriptionId ? (
            <span className="block text-[13px] text-[var(--dg-color-text-muted)]">
              Stripe bills this trial. Cancel the subscription to end it.
            </span>
          ) : null}
        </FactRow>
        <FactRow
          label="Grace"
          actions={
            mayManage && holdControls.extendGrace.allowed ? (
              <Button
                className={small}
                disabled={busy}
                loading={running("extend_grace")}
                onClick={() => actions.extendGrace(billingOrg)}
              >
                Extend grace
              </Button>
            ) : null
          }
        >
          {plural(policy.trialGraceDays, "day")} after the trial,{" "}
          {plural(policy.paymentGraceDays, "day")} after a failed payment
        </FactRow>
        <FactRow
          label="Seats"
          tone={billingOrg.seatDelta ? "warning" : "neutral"}
          actions={
            mayManage && stripeActions.trueUp.enabled ? (
              <Button
                className={small}
                disabled={busy}
                loading={running("sync_seats")}
                onClick={() => actions.confirm({ kind: "sync_seats", org: billingOrg })}
              >
                Match seats
              </Button>
            ) : null
          }
        >
          {billingOrg.seats === null
            ? `None in Stripe, ${plural(billingOrg.appUsers, "person", "people")} in the app`
            : `${plural(billingOrg.seats, "seat")} in Stripe, ${plural(billingOrg.appUsers, "person", "people")} in the app`}
        </FactRow>
        <FactRow label="Staff">{plural(billingOrg.employeeCount, "person", "people")}</FactRow>
        <FactRow label="Period ends">
          {billingOrg.currentPeriodEnd
            ? formatBillingDate(billingOrg.currentPeriodEnd)
            : "No paid period yet"}
        </FactRow>
        {billingOrg.cancelAt || billingOrg.canceledAt ? (
          <FactRow label="Cancellation" tone="warning">
            {billingOrg.canceledAt
              ? `Canceled ${formatBillingDate(billingOrg.canceledAt)}`
              : `Cancels ${formatBillingDate(billingOrg.cancelAt)}`}
          </FactRow>
        ) : null}
        {billingOrg.updatedAt ? (
          <FactRow label="Last updated">{formatDay(billingOrg.updatedAt)}</FactRow>
        ) : null}
      </PortalCard>

      <OrganizationBillingPolicyCard org={billingOrg} />

      <PortalCard title="Stripe">
        <FactRow label="Customer">{stripeId("customers", billingOrg.stripeCustomerId)}</FactRow>
        <FactRow label="Subscription">
          {stripeId("subscriptions", billingOrg.stripeSubscriptionId)}
        </FactRow>
      </PortalCard>

      <OrgSeatHistoryCard orgId={billingOrg.orgId} />

      {mayManage ? (
        <PortalFoot>
          {hold ? (
            <Button
              className="dg-btn dg-btn-primary"
              disabled={busy}
              loading={running("resume_billing")}
              onClick={() => actions.confirm({ kind: "resume_billing", org: billingOrg })}
            >
              Resume billing
            </Button>
          ) : holdControls.pause.allowed ? (
            <Button
              className="dg-btn dg-btn-secondary"
              disabled={busy}
              loading={running("pause_billing")}
              onClick={() => actions.pauseBilling(billingOrg)}
            >
              Pause billing
            </Button>
          ) : null}
          {stripeActions.cancelAtPeriodEnd.enabled ? (
            <Button
              className="dg-btn dg-btn-secondary"
              disabled={busy}
              loading={running("cancel_at_period_end")}
              onClick={() => actions.confirm({ kind: "cancel_at_period_end", org: billingOrg })}
            >
              Cancel at period end
            </Button>
          ) : null}
          {stripeActions.cancel.enabled ? (
            <Button
              className="dg-btn dg-btn-danger"
              disabled={busy}
              loading={running("cancel")}
              onClick={() => actions.confirm({ kind: "cancel", org: billingOrg })}
            >
              Cancel now
            </Button>
          ) : null}
        </PortalFoot>
      ) : null}

      {overriding ? (
        <Modal
          title="Override the billing status"
          onClose={() => setOverriding(false)}
          style={{ maxWidth: 480 }}
          footer={
            <div className="flex justify-end gap-2">
              <Button className="dg-btn dg-btn-secondary" onClick={() => setOverriding(false)}>
                Cancel
              </Button>
              <Button
                className="dg-btn dg-btn-primary"
                disabled={!status || status === billingOrg.status}
                onClick={() => {
                  setOverriding(false);
                  actions.confirm({ kind: "override_status", org: billingOrg, status });
                }}
              >
                Continue
              </Button>
            </div>
          }
        >
          <CustomSelect
            ariaLabel={`Billing status for ${billingOrg.orgName}`}
            value={status}
            placeholder="Choose a status"
            onChange={setStatus}
            options={BILLING_STATUSES.map((nextStatus) => ({
              value: nextStatus,
              label: formatBillingStatusLabel(nextStatus),
            }))}
          />
        </Modal>
      ) : null}
      {actions.dialogs}
    </div>
  );
}
