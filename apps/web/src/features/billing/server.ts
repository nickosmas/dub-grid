import { fetchAllRows } from "@/lib/db/shared";
import { orgDb } from "@/lib/db/org-db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchInternalUserIds } from "@dubgrid/data-access";
import { isLiveSubscriptionStatus } from "@dubgrid/domain";
import {
  BILLING_ACCESS_SELECT,
  evaluateOrgBillingAccess,
  getOrgBillingPolicy,
} from "@/lib/billing-policy";
import type { BillingOperationSummary, OrganizationBillingSummary, SeatBreakdown } from "@/types";
import { DUBGRID_BILLING_ACTOR_LABEL } from "@/lib/client-facing";
import { clientEnv } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";
import { breakdownBillableSeats, type SeatEmployee, type SeatMembership } from "./seats";
import {
  buildSeatHistory,
  summarizePayments,
  type InvoiceEventRow,
  type SeatHistoryRow,
} from "./seat-history";

type QueryClient = Pick<SupabaseClient, "from">;

type OrganizationBillingRow = {
  id: string;
  name: string;
  slug: string | null;
  stripe_customer_id: string | null;
  subscription_status: string | null;
  trial_ends_at: string | null;
  subscription_seats: number | null;
  suspended_at: string | null;
  trial_started_at: string | null;
  timezone: string | null;
  billing_paused_at: string | null;
  payment_grace_started_at: string | null;
};

type SubscriptionBillingRow = {
  stripe_subscription_id: string | null;
  stripe_customer_id: string | null;
  status: string | null;
  quantity: number | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at: string | null;
  canceled_at: string | null;
  trial_end: string | null;
};

type BillingAuditRow = {
  id: number | string;
  action: string;
  actor_id: string | null;
  actor_email: string | null;
  resource_type: string | null;
  resource_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
  by_dubgrid?: boolean;
};

type BillingActorContext = {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
} | null;

export function isStripeBillingConfigured(): boolean {
  return Boolean(
    serverEnv?.STRIPE_SECRET_KEY &&
    serverEnv?.STRIPE_PRICE_ID_MONTHLY &&
    serverEnv?.STRIPE_WEBHOOK_SECRET,
  );
}

function getOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export function resolveBillingReturnUrl(
  returnUrl: string,
  allowedOrigins: Array<string | null | undefined> = [],
): string | null {
  try {
    const parsedReturnUrl = new URL(returnUrl);
    const trustedOrigins = new Set(
      [
        getOrigin(clientEnv?.NEXT_PUBLIC_SITE_URL),
        getOrigin(
          clientEnv?.NEXT_PUBLIC_VERCEL_URL ? `https://${clientEnv?.NEXT_PUBLIC_VERCEL_URL}` : null,
        ),
        ...allowedOrigins.map(getOrigin),
      ].filter((origin): origin is string => Boolean(origin)),
    );
    if (!trustedOrigins.has(parsedReturnUrl.origin)) return null;
    return parsedReturnUrl.toString();
  } catch {
    return null;
  }
}

/**
 * The billing changes an organization sees about itself. Upkeep (syncs, seat
 * true-ups, billing portal visits) stays with DubGrid, and is left out of the
 * query so it never takes one of the feed's few rows.
 */
export const CUSTOMER_BILLING_ACTIONS = [
  "billing.subscription_created",
  "billing.subscription_updated",
  "billing.subscription_cancel_scheduled",
  "billing.subscription_canceled",
  "billing.payment_failed",
  "billing.payment_succeeded",
  "billing.payment_method_updated",
  "billing.billing_details_updated",
  "billing.trial_extended",
  "billing.trial_changed",
  "billing.trial_ended",
  "billing.trial_expired",
  "billing.status_overridden",
  "billing.paused",
  "billing.resumed",
  "billing.grace_extended",
] as const;

// Only what the billing detail rows display. Payment-provider ids and event
// names, and a Gridmaster's own note on an override, never reach the browser.
const CUSTOMER_DETAIL_KEYS = new Set([
  "status",
  "previous_status",
  "new_status",
  "quantity",
  "previous_quantity",
  "current_period_end",
  "cancel_at",
  "amount_due",
  "amount_paid",
  "currency",
  "payment_method_type",
  "trial_ends_at",
  "previous_trial_ends_at",
  "paused_at",
  "grace_days",
  "previous_grace_days",
  "days",
]);

function customerDetails(details: Record<string, unknown> | null): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(details ?? {}).filter(([key]) => CUSTOMER_DETAIL_KEYS.has(key)),
  );
}

function describeBillingOperation(action: string): string {
  switch (action) {
    case "billing.subscription_created":
      return "Subscription started";
    case "billing.subscription_updated":
      return "Subscription updated";
    case "billing.subscription_cancel_scheduled":
      return "Cancellation scheduled";
    case "billing.subscription_canceled":
      return "Subscription canceled";
    case "billing.payment_failed":
      return "Payment failed";
    case "billing.payment_succeeded":
      return "Payment succeeded";
    case "billing.payment_method_updated":
      return "Payment method updated";
    case "billing.billing_details_updated":
      return "Billing details updated";
    case "billing.portal_opened":
      return "Billing portal opened";
    case "billing.trial_extended":
      return "Trial extended";
    case "billing.trial_changed":
      return "Trial end date changed";
    case "billing.trial_ended":
      return "Trial ended early";
    case "billing.trial_expired":
      return "Trial expired";
    case "billing.seats_synced":
      return "Seats synced";
    case "billing.status_overridden":
      return "Billing status overridden";
    case "billing.paused":
      return "Billing paused";
    case "billing.resumed":
      return "Billing resumed";
    case "billing.grace_extended":
      return "Grace period extended";
    case "billing.synced":
      return "Billing synced";
    default:
      return action
        .replace(/^billing\./, "")
        .replace(/[._-]/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase());
  }
}

function actorLabelForBillingOperation(row: BillingAuditRow, actor: BillingActorContext): string {
  const initiatedBy = row.details?.initiated_by;
  if (
    row.by_dubgrid === true ||
    initiatedBy === "gridmaster" ||
    initiatedBy === "gridmaster_sync"
  ) {
    return DUBGRID_BILLING_ACTOR_LABEL;
  }
  if (actor?.id && row.actor_id === actor.id) {
    return "You";
  }
  // Webhook rows also store "Stripe" as their actor email, so check first.
  if (initiatedBy === "stripe" || initiatedBy === "stripe_webhook") {
    return "Payment provider";
  }
  // Billing pages never name the person: another member is described, not named.
  if (row.actor_id || (typeof row.actor_email === "string" && row.actor_email.trim())) {
    return "Someone in your organization";
  }
  return "DubGrid";
}

async function loadRecentBillingOperations(
  serviceClient: QueryClient,
  orgId: string,
  actor: BillingActorContext,
): Promise<BillingOperationSummary[]> {
  try {
    const { data, error } = await serviceClient
      .from("audit_log")
      .select(
        "id, action, actor_id, actor_email, resource_type, resource_id, details, created_at, by_dubgrid",
      )
      .eq("org_id", orgId)
      .in("action", [...CUSTOMER_BILLING_ACTIONS])
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) return [];

    return ((data ?? []) as BillingAuditRow[]).map((row) => ({
      id: String(row.id),
      action: row.action,
      label: describeBillingOperation(row.action),
      actorLabel: actorLabelForBillingOperation(row, actor),
      resourceType: row.resource_type ?? "billing",
      // The page never shows it, and it is the payment provider's id.
      resourceId: null,
      details: customerDetails(row.details),
      createdAt: row.created_at,
    }));
  } catch {
    return [];
  }
}

export async function loadSeatBreakdown(
  serviceClient: QueryClient,
  orgId: string,
): Promise<SeatBreakdown> {
  const [employees, memberships, internalUserIds] = await Promise.all([
    fetchAllRows<SeatEmployee>((from, to) =>
      orgDb(serviceClient, orgId)
        .query("employees", (rows) => rows.select("status, archived_at, suspended_at, user_id"))
        .order("id")
        .range(from, to),
    ),
    fetchAllRows<SeatMembership>((from, to) =>
      orgDb(serviceClient, orgId)
        .query("organization_memberships", (rows) => rows.select("user_id, org_role"))
        .is("archived_at", null)
        .order("id")
        .range(from, to),
    ),
    fetchInternalUserIds(serviceClient),
  ]);

  return breakdownBillableSeats(employees, memberships, new Set(internalUserIds));
}

async function loadBillingHistoryRows(
  serviceClient: QueryClient,
  orgId: string,
): Promise<{ seats: SeatHistoryRow[]; invoices: InvoiceEventRow[] }> {
  // History is a picture, not a gate: a failed read shows no chart.
  try {
    const [{ data: seats, error: seatsError }, { data: invoices, error: invoicesError }] =
      await Promise.all([
        serviceClient
          .from("subscription_seat_history")
          .select("seats, billable_app_users, recorded_at")
          .eq("org_id", orgId)
          .order("recorded_at", { ascending: true })
          .limit(500),
        serviceClient
          .from("billing_invoice_events")
          .select("kind, amount_cents, currency, occurred_at")
          .eq("org_id", orgId)
          .order("occurred_at", { ascending: false })
          .limit(100),
      ]);
    return {
      seats: seatsError ? [] : ((seats ?? []) as SeatHistoryRow[]),
      invoices: invoicesError ? [] : ((invoices ?? []) as InvoiceEventRow[]),
    };
  } catch {
    return { seats: [], invoices: [] };
  }
}

export async function countBillableAppUsers(
  serviceClient: QueryClient,
  orgId: string,
): Promise<number> {
  return (await loadSeatBreakdown(serviceClient, orgId)).total;
}

export async function loadOrganizationBillingSummary(
  serviceClient: QueryClient,
  orgId: string,
  options: { canManageBilling: boolean; actor?: BillingActorContext },
): Promise<OrganizationBillingSummary> {
  const [
    { data: org, error: orgError },
    { data: subscription },
    seatBreakdown,
    recentOperations,
    historyRows,
  ] = await Promise.all([
    serviceClient
      .from("organizations")
      .select(
        `id, name, slug, stripe_customer_id, subscription_status, trial_ends_at, subscription_seats, suspended_at, trial_started_at, timezone, ${BILLING_ACCESS_SELECT}`,
      )
      .eq("id", orgId)
      .single(),
    orgDb(serviceClient, orgId)
      .query("subscriptions", (rows) =>
        rows.select(
          "stripe_subscription_id, stripe_customer_id, status, quantity, current_period_start, current_period_end, cancel_at, canceled_at, trial_end",
        ),
      )
      .maybeSingle(),
    loadSeatBreakdown(serviceClient, orgId),
    loadRecentBillingOperations(serviceClient, orgId, options.actor ?? null),
    loadBillingHistoryRows(serviceClient, orgId),
  ]);

  if (orgError || !org) {
    throw new Error("Organization not found");
  }

  const orgRow = org as OrganizationBillingRow;
  const subscriptionRow = subscription as SubscriptionBillingRow | null;
  const appUserCount = seatBreakdown.total;
  const subscriptionSeats = orgRow.subscription_seats ?? subscriptionRow?.quantity ?? null;
  const seatDelta = subscriptionSeats == null ? null : subscriptionSeats - appUserCount;
  const policy = await getOrgBillingPolicy(serviceClient, orgRow);
  const seatHistory = buildSeatHistory(historyRows.seats, historyRows.invoices, {
    now: new Date(),
    timeZone: orgRow.timezone || "UTC",
    current: { paidSeats: subscriptionSeats, seatsInUse: appUserCount },
  });

  return {
    orgId: orgRow.id,
    orgName: orgRow.name,
    orgSlug: orgRow.slug,
    status: orgRow.subscription_status ?? subscriptionRow?.status ?? null,
    trialEndsAt: orgRow.trial_ends_at ?? subscriptionRow?.trial_end ?? null,
    currentPeriodEnd: subscriptionRow?.current_period_end ?? null,
    currentPeriodStart: subscriptionRow?.current_period_start ?? null,
    cancelAt: subscriptionRow?.cancel_at ?? null,
    canceledAt: subscriptionRow?.canceled_at ?? null,
    subscriptionSeats,
    appUserCount,
    seatBreakdown,
    seatDelta,
    hasStripeCustomer: Boolean(orgRow.stripe_customer_id ?? subscriptionRow?.stripe_customer_id),
    // Only a live subscription can be managed; an ended one means subscribing again.
    hasStripeSubscription:
      Boolean(subscriptionRow?.stripe_subscription_id) &&
      isLiveSubscriptionStatus(subscriptionRow?.status),
    stripeConfigured: isStripeBillingConfigured(),
    canManageBilling: options.canManageBilling,
    billingAccess: await evaluateOrgBillingAccess(serviceClient, orgRow, {
      subscriptionStatus: orgRow.subscription_status ?? subscriptionRow?.status ?? null,
      trialEndsAt: orgRow.trial_ends_at ?? subscriptionRow?.trial_end ?? null,
    }),
    recentOperations,
    trialStartedAt: orgRow.trial_started_at ?? null,
    billingPausedAt: orgRow.billing_paused_at ?? null,
    paymentGraceStartedAt: orgRow.payment_grace_started_at ?? null,
    billingPolicy: {
      trialDays: policy.values.trialDays,
      trialGraceDays: policy.values.trialGraceDays,
      paymentGraceDays: policy.values.paymentGraceDays,
    },
    seatHistory,
    ...summarizePayments(historyRows.invoices),
  };
}
