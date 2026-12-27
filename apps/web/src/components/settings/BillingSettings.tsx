"use client";

import { TruncationHint } from "@/components/ui/truncation-hint";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import { MaybeHint } from "@/components/ui/hint";
import ProgressBar from "@/components/ProgressBar";
import {
  completeBillingCheckout,
  fetchOrganizationBilling,
  openBillingPortal,
  startBillingCheckout,
} from "@/features/billing/client";
import { describeBillingOverview } from "@/features/billing/overview";
import { useClientFeatureFlags, useIsInSandbox, useLogout, useSandboxSourceOrgId } from "@/hooks";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { Banner } from "@/components/ui/Banner";
import { BillingBanner, FooterActions } from "./billing/billing-ui";
import { BillingHistoryCard } from "./billing/BillingHistoryCard";
import { BillingOverviewCard } from "./billing/BillingOverviewCard";
import { BillingSeatsCard } from "./billing/BillingSeatsCard";
import { SeatHistoryChart } from "./billing/SeatHistoryChart";
import { OUTAGE_REASONS } from "@/lib/feature-outage";

function LoadingCards() {
  return (
    <div
      aria-hidden
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
        gap: 12,
      }}
    >
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          style={{
            padding: 14,
            borderRadius: "var(--dg-radius-md)",
            border: "1px solid var(--dg-color-border-light)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div
            className="dg-skeleton"
            style={{ width: 90, height: 10, borderRadius: "var(--dg-radius-xs)" }}
          />
          <div
            className="dg-skeleton"
            style={{ width: 64, height: 20, borderRadius: "var(--dg-radius-xs)" }}
          />
        </div>
      ))}
    </div>
  );
}

export default function BillingSettings({ organization }: { organization: { id: string } }) {
  const queryClient = useQueryClient();
  const { signOut } = useLogout();
  const isInSandbox = useIsInSandbox();
  const sandboxSourceOrgId = useSandboxSourceOrgId();
  const featureFlags = useClientFeatureFlags();
  const searchParams = useSearchParams();
  const handledBillingReturnRef = useRef<string | null>(null);
  const [openingCheckout, setOpeningCheckout] = useState(false);
  const [openingPortal, setOpeningPortal] = useState(false);
  const billingResult = searchParams.get("billing");
  const checkoutSessionId = searchParams.get("stripe_checkout_session_id");
  // In sandbox mode the active org is the sandbox clone, which has no
  // real Stripe state. Display the source organization's billing instead so
  // the user can see what's actually billed. Action buttons are still
  // gated by isInSandbox below, so the source-org data is read-only here.
  const billingOrgId = isInSandbox && sandboxSourceOrgId ? sandboxSourceOrgId : organization.id;
  const billingQuery = useQuery({
    queryKey: queryKeys.org.billing(billingOrgId),
    queryFn: () => fetchOrganizationBilling(billingOrgId),
    staleTime: 30_000,
  });
  const billing = billingQuery.data;

  useEffect(() => {
    const returnKey = `${billingResult ?? ""}:${checkoutSessionId ?? ""}`;
    if (!billingResult || handledBillingReturnRef.current === returnKey) return;
    handledBillingReturnRef.current = returnKey;

    function clearBillingReturnParams() {
      if (typeof window === "undefined") return;
      const url = new URL(window.location.href);
      url.searchParams.delete("billing");
      url.searchParams.delete("stripe_checkout_session_id");
      window.history.replaceState(null, "", url.toString());
    }

    if (billingResult === "success") {
      if (checkoutSessionId) {
        completeBillingCheckout({
          orgId: organization.id,
          sessionId: checkoutSessionId,
        })
          .then(() => {
            toast.success("Billing updated");
            void queryClient.invalidateQueries({
              queryKey: queryKeys.org.billing(organization.id),
            });
          })
          .catch((error) => {
            toast.error(
              formatClientErrorMessage(
                error,
                "Your payment went through, but your plan hasn't updated here yet. Refresh to check.",
              ),
            );
          })
          .finally(clearBillingReturnParams);
      } else {
        toast.success("Billing updated");
        void queryClient.invalidateQueries({
          queryKey: queryKeys.org.billing(organization.id),
        });
        clearBillingReturnParams();
      }
    } else if (billingResult === "canceled") {
      toast.info("Billing setup canceled");
      clearBillingReturnParams();
    }
  }, [billingResult, checkoutSessionId, organization.id, queryClient]);

  const returnUrl = useMemo(() => {
    if (typeof window === "undefined") return "/settings?section=org-billing";
    return `${window.location.origin}/settings?section=org-billing`;
  }, []);

  async function handleCheckout() {
    setOpeningCheckout(true);
    try {
      const url = await startBillingCheckout({
        orgId: organization.id,
        returnUrl,
      });
      window.location.assign(url);
    } catch (error) {
      toast.error(formatClientErrorMessage(error, "Couldn't open checkout. Try again."));
    } finally {
      setOpeningCheckout(false);
    }
  }

  async function handlePortal() {
    setOpeningPortal(true);
    try {
      const url = await openBillingPortal({
        orgId: organization.id,
        returnUrl,
      });
      window.location.assign(url);
    } catch (error) {
      toast.error(formatClientErrorMessage(error, "Couldn't open the billing portal. Try again."));
    } finally {
      setOpeningPortal(false);
    }
  }

  const overview = billing ? describeBillingOverview(billing) : null;
  const opening = openingCheckout || openingPortal;
  const actionBlocked = isInSandbox
    ? "Billing actions are disabled in Practice Mode."
    : !featureFlags.stripe
      ? billing?.billingAccess.isLocked
        ? OUTAGE_REASONS.billingLocked
        : OUTAGE_REASONS.billing
      : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, width: "100%" }}>
      {/* A locked organization has no header, so no app-wide banner to say it. */}
      {!featureFlags.stripe && billing?.billingAccess.isLocked && (
        <Banner tone="warning">{OUTAGE_REASONS.billingLocked}</Banner>
      )}
      {billingQuery.error instanceof Error && (
        <BillingBanner tone="danger" icon="info">
          {formatClientErrorMessage(
            billingQuery.error,
            "Couldn't load your billing details. Refresh and try again.",
          )}
        </BillingBanner>
      )}

      <ProgressBar loading={billingQuery.isLoading || !billing} />

      {billingQuery.isLoading || !billing || !overview ? (
        <LoadingCards />
      ) : (
        <>
          {!billing.stripeConfigured && (
            <BillingBanner tone="warning" icon="info">
              Online billing isn&apos;t set up here. Contact us to subscribe.
            </BillingBanner>
          )}

          <BillingOverviewCard
            overview={overview}
            actions={
              <FooterActions>
                <Button
                  type="button"
                  className="dg-btn dg-btn-secondary"
                  onClick={() => billingQuery.refetch()}
                >
                  Refresh
                </Button>
                {billing.billingAccess.isLocked && (
                  <Button
                    type="button"
                    className="dg-btn dg-btn-secondary"
                    onClick={() => signOut()}
                  >
                    Sign out
                  </Button>
                )}
                {overview.action && billing.canManageBilling && (
                  <MaybeHint content={actionBlocked}>
                    <Button
                      type="button"
                      className="dg-btn dg-btn-primary"
                      onClick={overview.action.kind === "portal" ? handlePortal : handleCheckout}
                      disabled={!billing.stripeConfigured || opening || actionBlocked !== null}
                    >
                      <ButtonLoading loading={opening} spinnerSize={15}>
                        <TruncationHint content={overview.action.label}>
                          <span className="truncate">{overview.action.label}</span>
                        </TruncationHint>
                      </ButtonLoading>
                    </Button>
                  </MaybeHint>
                )}
              </FooterActions>
            }
          />

          {billing.seatBreakdown && (
            <BillingSeatsCard
              breakdown={billing.seatBreakdown}
              paidSeats={billing.subscriptionSeats}
            />
          )}

          <SeatHistoryChart history={billing.seatHistory ?? []} />

          <BillingHistoryCard operations={billing.recentOperations ?? []} />
        </>
      )}
    </div>
  );
}
