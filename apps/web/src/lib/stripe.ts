import { orgDb } from "@/lib/db/org-db";
import { auditOrigin } from "@/lib/audit/origin";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import {
  billingPolicyOverridesFromRow,
  endedSubscriptionGraceStart,
  isLiveSubscriptionStatus,
  locksSubscription,
  needsPaymentAttention,
  resolveBillingPolicy,
} from "@dubgrid/domain";
import {
  BILLING_POLICY_OVERRIDE_SELECT,
  getPlatformBillingPolicy,
  invalidatePlatformBillingPolicyCache,
} from "@/lib/billing-policy";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseSecretKey, getSupabaseUrl } from "@/lib/supabase-keys";
import { serverEnv } from "@/lib/env.server";
import { cacheDel, CacheKey } from "@/lib/cache";
import { recordSeatChange, type SeatHistorySource } from "@/lib/billing-history";
import { outageMessage } from "@/lib/feature-outage";

let _stripe: Stripe | null | undefined;

/**
 * Kill-switch check for all /api/stripe/* routes. Call at the top of each
 * route handler; a non-null return is the 503 to send back immediately.
 */
export async function requireStripeEnabled(): Promise<NextResponse | null> {
  if (await isFeatureEnabled("stripe")) return null;
  return NextResponse.json({ error: outageMessage("stripe") }, { status: 503 });
}

type BillingSyncClient = Pick<SupabaseClient, "from">;

const SEAT_HISTORY_SOURCE: Record<
  NonNullable<StripeSubscriptionSyncOptions["audit"]>["source"],
  SeatHistorySource
> = {
  stripe_webhook: "stripe",
  checkout_sync: "checkout",
  gridmaster_sync: "gridmaster",
};

type StripeSubscriptionSyncOptions = {
  audit?: {
    source: "stripe_webhook" | "checkout_sync" | "gridmaster_sync";
    actor?: {
      id: string;
      email?: string | null;
    };
    stripeEventId?: string;
    stripeEventType?: string;
  };
};

type PreviousSubscriptionRow = {
  org_id?: string | null;
  stripe_subscription_id: string | null;
  status: string | null;
  quantity: number | null;
  current_period_end: string | null;
  cancel_at: string | null;
  canceled_at: string | null;
  trial_end: string | null;
};

type StripeCustomerActivityAction =
  | "billing.billing_details_updated"
  | "billing.payment_method_updated"
  | "billing.portal_opened"
  | "billing.payment_succeeded";

function withBillingResult(returnUrl: string, result: "success" | "canceled") {
  const url = new URL(returnUrl);
  url.searchParams.set("billing", result);
  return url.toString();
}

function withCheckoutSessionPlaceholder(returnUrl: string) {
  const successUrl = withBillingResult(returnUrl, "success");
  const separator = successUrl.includes("?") ? "&" : "?";
  return `${successUrl}${separator}stripe_checkout_session_id={CHECKOUT_SESSION_ID}`;
}

function resolveStripeTrialEnd(sub: Stripe.Subscription): string | null {
  return sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null;
}

function stripeCustomerId(
  customer: string | Stripe.Customer | Stripe.DeletedCustomer | null,
): string | null {
  if (!customer) return null;
  return typeof customer === "string" ? customer : customer.id;
}

function getStripe(): Stripe | null {
  if (_stripe !== undefined) return _stripe;
  if (!serverEnv?.STRIPE_SECRET_KEY) {
    logger.warn("STRIPE_SECRET_KEY not configured — billing features disabled");
    _stripe = null;
    return null;
  }
  _stripe = new Stripe(serverEnv?.STRIPE_SECRET_KEY, { apiVersion: "2026-03-25.dahlia" });
  return _stripe;
}

/** Which Stripe dashboard the configured key belongs to; null when none is set. */
export function stripeMode(): "test" | "live" | null {
  const key = serverEnv?.STRIPE_SECRET_KEY ?? "";
  if (/^(sk|rk)_test_/.test(key)) return "test";
  if (/^(sk|rk)_live_/.test(key)) return "live";
  return null;
}

/** Lazily-initialized Stripe instance. Returns null if STRIPE_SECRET_KEY is not set. */
export { getStripe };

/**
 * Get or create a Stripe customer for an organization. Idempotent by `org_id` metadata:
 * if the persist of `stripe_customer_id` ever failed on a prior attempt (leaving a customer
 * in Stripe the org row doesn't know about), we reuse that customer instead of creating a
 * duplicate. Callers guard on a null local `stripe_customer_id`, so without this an
 * unpersisted customer would silently orphan and the next attempt would create another.
 */
export async function createStripeCustomer(orgId: string, orgName: string, email: string) {
  const s = getStripe();
  if (!s) throw new Error("Stripe not configured");

  const existing = await s.customers.search({
    query: `metadata['org_id']:'${orgId}'`,
    limit: 1,
  });
  if (existing.data[0]) return existing.data[0];

  return s.customers.create({
    metadata: { org_id: orgId },
    name: orgName,
    email,
  });
}

/** The id of a subscription Stripe can still change for this customer, if any. */
export async function findLiveStripeSubscription(customerId: string): Promise<string | null> {
  const s = getStripe();
  if (!s) throw new Error("Stripe not configured");
  const subscriptions = await s.subscriptions.list({
    customer: customerId,
    status: "all",
    limit: 10,
  });
  return subscriptions.data.find((sub) => isLiveSubscriptionStatus(sub.status))?.id ?? null;
}

/** Closes every checkout page still open for this customer, so only one can be paid. */
export async function expireOpenCheckoutSessions(customerId: string): Promise<void> {
  const s = getStripe();
  if (!s) throw new Error("Stripe not configured");
  const open = await s.checkout.sessions.list({
    customer: customerId,
    status: "open",
    limit: 100,
  });
  for (const session of open.data) await s.checkout.sessions.expire(session.id);
}

/**
 * Create a Stripe Checkout Session for a new subscription. `trialEnd` (Unix
 * seconds, from `checkoutTrialEnd`) keeps the rest of the in-app trial, so the
 * first charge lands when it ends; null charges at once.
 */
export async function createCheckoutSession(
  customerId: string,
  orgId: string,
  seats: number,
  returnUrl: string,
  trialEnd: number | null = null,
) {
  const s = getStripe();
  if (!s) throw new Error("Stripe not configured");
  const priceId = serverEnv?.STRIPE_PRICE_ID_MONTHLY;
  if (!priceId) throw new Error("STRIPE_PRICE_ID_MONTHLY not configured");

  return s.checkout.sessions.create({
    customer: customerId,
    mode: "subscription",
    line_items: [{ price: priceId, quantity: seats }],
    subscription_data: {
      // Never trial_period_days: the in-app trial is the only trial, and
      // Stripe's ends exactly when it does rather than adding a second one.
      ...(trialEnd !== null ? { trial_end: trialEnd } : {}),
      metadata: { org_id: orgId },
    },
    success_url: withCheckoutSessionPlaceholder(returnUrl),
    cancel_url: withBillingResult(returnUrl, "canceled"),
    metadata: { org_id: orgId },
  });
}

/**
 * Create a Stripe Billing Portal session.
 */
export async function createBillingPortalSession(customerId: string, returnUrl: string) {
  const s = getStripe();
  if (!s) throw new Error("Stripe not configured");
  return s.billingPortal.sessions.create({
    customer: customerId,
    return_url: returnUrl,
  });
}

export async function writeBillingPortalOpenedAuditLog(
  serviceClient: BillingSyncClient,
  input: {
    orgId: string;
    actor: { id: string; email?: string | null };
  },
): Promise<void> {
  try {
    const { error } = await serviceClient.from("audit_log").insert({
      ...(await auditOrigin()),
      org_id: input.orgId,
      actor_id: input.actor.id,
      actor_email: input.actor.email ?? null,
      action: "billing.portal_opened",
      resource_type: "billing",
      resource_id: input.orgId,
      details: {
        initiated_by: "customer_portal",
      },
    });
    if (error) {
      logger.warn({ error, orgId: input.orgId }, "Billing portal audit log write failed");
    }
  } catch (error) {
    logger.warn({ error, orgId: input.orgId }, "Billing portal audit log write failed");
  }
}

/**
 * Update subscription quantity (seat sync).
 */
export async function syncSubscriptionSeats(subscriptionId: string, seats: number) {
  const s = getStripe();
  if (!s) throw new Error("Stripe not configured");
  const sub = await s.subscriptions.retrieve(subscriptionId);
  if (!sub.items.data[0]) return;
  await s.subscriptions.update(subscriptionId, {
    items: [{ id: sub.items.data[0].id, quantity: seats }],
    proration_behavior: "create_prorations",
  });
}

/**
 * Cancel a Stripe subscription immediately.
 */
export async function cancelSubscription(subscriptionId: string): Promise<Stripe.Subscription> {
  const s = getStripe();
  if (!s) throw new Error("Stripe not configured");
  return s.subscriptions.cancel(subscriptionId);
}

/**
 * Cancel a Stripe subscription at the end of the current billing period.
 */
export async function scheduleSubscriptionCancellation(
  subscriptionId: string,
): Promise<Stripe.Subscription> {
  const s = getStripe();
  if (!s) throw new Error("Stripe not configured");
  return s.subscriptions.update(subscriptionId, {
    cancel_at_period_end: true,
  });
}

/**
 * Extend a subscription's trial period.
 */
export async function extendTrial(
  subscriptionId: string,
  newTrialEnd: Date,
): Promise<Stripe.Subscription> {
  const s = getStripe();
  if (!s) throw new Error("Stripe not configured");
  return s.subscriptions.update(subscriptionId, {
    trial_end: Math.floor(newTrialEnd.getTime() / 1000),
  });
}

/**
 * Stop collecting payment while a Gridmaster holds billing. Invoices made
 * during the hold are voided, so resuming never bills for the paused time.
 */
export async function pauseSubscriptionCollection(
  subscriptionId: string,
): Promise<Stripe.Subscription> {
  const s = getStripe();
  if (!s) throw new Error("Stripe not configured");
  return s.subscriptions.update(subscriptionId, { pause_collection: { behavior: "void" } });
}

/** Collect payment again after a hold. */
export async function resumeSubscriptionCollection(
  subscriptionId: string,
): Promise<Stripe.Subscription> {
  const s = getStripe();
  if (!s) throw new Error("Stripe not configured");
  return s.subscriptions.update(subscriptionId, { pause_collection: "" });
}

/**
 * Retrieve a Stripe subscription by ID.
 */
export async function getSubscription(subscriptionId: string): Promise<Stripe.Subscription> {
  const s = getStripe();
  if (!s) throw new Error("Stripe not configured");
  return s.subscriptions.retrieve(subscriptionId);
}

// The organization cache and the bootstrap each keep the billing state for up
// to 30 seconds, and nothing else clears them when Stripe changes it: a payment
// that unlocked the organization still sent people to billing until those
// copies expired. Deleting the organization entry also drops the bootstrap's
// copy. The proxy reads the database behind a 10-second memo.
export async function invalidateOrganizationBillingCache(orgId: string): Promise<void> {
  await cacheDel(CacheKey.organization(orgId));
}

/**
 * What to store as the payment grace start with a subscription's new status:
 * null clears it, and undefined leaves what is recorded.
 */
async function graceStartFor(
  serviceClient: BillingSyncClient,
  orgId: string,
  sub: Stripe.Subscription,
): Promise<string | null | undefined> {
  if (needsPaymentAttention(sub.status)) return undefined;
  if (!locksSubscription(sub.status)) return null;

  const { data, error } = await serviceClient
    .from("organizations")
    .select(
      `subscription_status, payment_grace_started_at, ${BILLING_POLICY_OVERRIDE_SELECT}` as "*",
    )
    .eq("id", orgId)
    .maybeSingle();
  if (error) throw error;
  const org = data as Record<string, unknown> | null;
  // Later events for a subscription that already ended never move its deadline.
  if (locksSubscription(org?.subscription_status as string | null)) return undefined;

  // The outage may have started since this process last read the policy.
  await invalidatePlatformBillingPolicyCache();
  const { values } = resolveBillingPolicy(
    await getPlatformBillingPolicy(serviceClient),
    billingPolicyOverridesFromRow(org),
  );
  return endedSubscriptionGraceStart({
    endedAt: sub.ended_at ? new Date(sub.ended_at * 1000).toISOString() : null,
    paymentGraceStartedAt: org?.payment_grace_started_at as string | null,
    paymentsOffSince: values.paymentsOffSince,
    paymentGraceDays: values.paymentGraceDays,
  });
}

export async function upsertStripeSubscriptionToDb(
  serviceClient: BillingSyncClient,
  sub: Stripe.Subscription,
  options: StripeSubscriptionSyncOptions = {},
): Promise<void> {
  const customerId = stripeCustomerId(sub.customer);
  if (!customerId) {
    logger.warn({ subscriptionId: sub.id }, "Subscription missing customer ID");
    return;
  }
  const orgId =
    sub.metadata?.org_id ??
    (await resolveStripeSubscriptionOrgId(serviceClient, {
      subscriptionId: sub.id,
      customerId,
    }));
  if (!orgId) {
    logger.warn(
      { subscriptionId: sub.id, customerId },
      "Subscription could not be resolved to an organization",
    );
    return;
  }
  const item = sub.items.data[0];
  const trialEnd = resolveStripeTrialEnd(sub);
  const currentPeriodEnd = item?.current_period_end
    ? new Date(item.current_period_end * 1000).toISOString()
    : null;
  const cancelAt = sub.cancel_at ? new Date(sub.cancel_at * 1000).toISOString() : null;
  const canceledAt = sub.canceled_at ? new Date(sub.canceled_at * 1000).toISOString() : null;
  const previous = await loadPreviousSubscription(serviceClient, orgId);
  // An older subscription ending (say, a duplicate checkout) must not overwrite
  // the newer one the organization is billed on.
  if (
    previous?.stripe_subscription_id &&
    previous.stripe_subscription_id !== sub.id &&
    isLiveSubscriptionStatus(previous.status) &&
    !isLiveSubscriptionStatus(sub.status)
  ) {
    logger.warn(
      { orgId, subscriptionId: sub.id, liveSubscriptionId: previous.stripe_subscription_id },
      "Ignoring an ended subscription that is not the organization's live one",
    );
    return;
  }

  if (
    previous?.stripe_subscription_id &&
    previous.stripe_subscription_id !== sub.id &&
    isLiveSubscriptionStatus(previous.status) &&
    isLiveSubscriptionStatus(sub.status)
  ) {
    // Only one is stored, so Stripe would go on billing the other unseen.
    const extra = {
      orgId,
      subscriptionId: sub.id,
      otherSubscriptionId: previous.stripe_subscription_id,
    };
    logger.error(extra, "An organization has two live subscriptions");
    Sentry.captureException(new Error("An organization has two live subscriptions"), { extra });
  }

  const { error: subError } = await orgDb(serviceClient, orgId).upsert(
    "subscriptions",
    {
      org_id: orgId,
      stripe_subscription_id: sub.id,
      stripe_customer_id: customerId,
      status: sub.status,
      price_id: item?.price?.id ?? null,
      quantity: item?.quantity ?? 1,
      current_period_start: item?.current_period_start
        ? new Date(item.current_period_start * 1000).toISOString()
        : null,
      current_period_end: currentPeriodEnd,
      cancel_at: cancelAt,
      canceled_at: canceledAt,
      trial_end: trialEnd,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "org_id" },
  );
  if (subError) throw subError;

  // The trial clock is DubGrid's: a trialing subscription that names no end,
  // or the same end to the second, leaves the organization's own date alone.
  const keepOrgTrialEnd = sub.trial_end
    ? await orgTrialEndsWithin(serviceClient, orgId, sub.trial_end)
    : sub.status === "trialing";

  const graceStart = await graceStartFor(serviceClient, orgId, sub);
  const { error: orgError } = await serviceClient
    .from("organizations")
    .update({
      stripe_customer_id: customerId,
      subscription_status: sub.status,
      subscription_seats: item?.quantity ?? null,
      ...(keepOrgTrialEnd ? {} : { trial_ends_at: trialEnd }),
      ...(graceStart === undefined ? {} : { payment_grace_started_at: graceStart }),
    })
    .eq("id", orgId);
  if (orgError) throw orgError;
  if (needsPaymentAttention(sub.status)) {
    // Only while none is recorded: a redelivered event, or the next event for
    // an organization that was already past due, never moves the deadline.
    const { error: graceError } = await serviceClient
      .from("organizations")
      .update({ payment_grace_started_at: new Date().toISOString() })
      .eq("id", orgId)
      .is("payment_grace_started_at", null);
    if (graceError) throw graceError;
  }
  await invalidateOrganizationBillingCache(orgId);

  const seats = item?.quantity ?? 1;
  if (previous?.quantity !== seats) {
    await recordSeatChange(serviceClient, {
      orgId,
      seats,
      source: SEAT_HISTORY_SOURCE[options.audit?.source ?? "stripe_webhook"],
    });
  }

  await writeStripeSubscriptionAuditLog(serviceClient, {
    orgId,
    previous,
    next: {
      stripe_subscription_id: sub.id,
      status: sub.status,
      quantity: item?.quantity ?? 1,
      current_period_end: currentPeriodEnd,
      cancel_at: cancelAt,
      canceled_at: canceledAt,
      trial_end: trialEnd,
    },
    source: options.audit?.source ?? "stripe_webhook",
    actor: options.audit?.actor,
    stripeEventId: options.audit?.stripeEventId,
    stripeEventType: options.audit?.stripeEventType,
  });
}

export async function syncCheckoutSessionToDb(
  serviceClient: BillingSyncClient,
  sessionId: string,
  expectedOrgId: string,
  options: {
    actor?: {
      id: string;
      email?: string | null;
    };
  } = {},
): Promise<void> {
  const s = getStripe();
  if (!s) throw new Error("Stripe not configured");

  const session = await s.checkout.sessions.retrieve(sessionId, {
    expand: ["subscription"],
  });
  if (session.mode !== "subscription" || session.status !== "complete") {
    throw new Error("Checkout session is not complete");
  }

  const subscription =
    typeof session.subscription === "string"
      ? await s.subscriptions.retrieve(session.subscription)
      : session.subscription;
  if (!subscription) {
    throw new Error("Checkout session has no subscription");
  }

  const orgId = session.metadata?.org_id ?? subscription.metadata?.org_id;
  if (orgId !== expectedOrgId) {
    throw new Error("Checkout session organization mismatch");
  }

  await upsertStripeSubscriptionToDb(serviceClient, subscription, {
    audit: {
      source: "checkout_sync",
      actor: options.actor,
    },
  });
}

/**
 * Force re-sync an organization's Stripe subscription state to the local DB.
 * Fetches the customer's active subscriptions from Stripe and updates both
 * the subscriptions table and the organizations table.
 */
export async function syncSubscriptionToDb(orgId: string): Promise<void> {
  const s = getStripe();
  if (!s) throw new Error("Stripe not configured");

  const supabaseUrl = getSupabaseUrl();
  const serviceRoleKey = getSupabaseSecretKey();
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Supabase service role credentials not configured");
  }
  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  // Get the org's Stripe customer ID
  const { data: org, error: orgError } = await adminClient
    .from("organizations")
    .select("stripe_customer_id")
    .eq("id", orgId)
    .single();
  if (orgError) throw orgError;
  if (!org?.stripe_customer_id) {
    throw new Error(`Organization ${orgId} has no Stripe customer ID`);
  }

  // Fetch active subscriptions from Stripe
  const subscriptions = await s.subscriptions.list({
    customer: org.stripe_customer_id,
    status: "all",
    limit: 1,
  });

  const sub = subscriptions.data[0];
  if (!sub) {
    // A customer with no subscription is usually an abandoned checkout, and the
    // organization is still on its trial. Only a subscription we recorded and
    // Stripe no longer has means billing ended.
    const { data: recorded, error: recordedError } = await orgDb(adminClient, orgId)
      .query("subscriptions", (rows) => rows.select("stripe_subscription_id"))
      .maybeSingle();
    if (recordedError) throw recordedError;
    if (!recorded?.stripe_subscription_id) return;

    const { error: subUpdateError } = await orgDb(adminClient, orgId).query(
      "subscriptions",
      (rows) =>
        rows.update({
          status: "canceled",
          updated_at: new Date().toISOString(),
        }),
    );
    if (subUpdateError) throw subUpdateError;

    const { error: orgUpdateError } = await adminClient
      .from("organizations")
      .update({
        subscription_status: "canceled",
        subscription_seats: null,
        trial_ends_at: null,
        payment_grace_started_at: null,
      })
      .eq("id", orgId);
    if (orgUpdateError) throw orgUpdateError;
    await invalidateOrganizationBillingCache(orgId);
    return;
  }

  await upsertStripeSubscriptionToDb(
    adminClient,
    {
      ...sub,
      metadata: { ...sub.metadata, org_id: orgId },
    },
    {
      audit: { source: "gridmaster_sync" },
    },
  );
}

/**
 * Whether the organization's trial already ends within a second of Stripe's.
 * Stripe keeps whole seconds, so writing its value back would move the in-app
 * end by a fraction of one. A failed read writes Stripe's value, as before.
 */
async function orgTrialEndsWithin(
  serviceClient: BillingSyncClient,
  orgId: string,
  stripeTrialEnd: number,
): Promise<boolean> {
  try {
    const { data, error } = await serviceClient
      .from("organizations")
      .select("trial_ends_at")
      .eq("id", orgId)
      .maybeSingle();
    if (error) return false;
    const stored = (data as { trial_ends_at?: string | null } | null)?.trial_ends_at;
    const storedMs = stored ? Date.parse(stored) : Number.NaN;
    return Number.isFinite(storedMs) && Math.abs(storedMs - stripeTrialEnd * 1000) < 1000;
  } catch (error) {
    logger.warn({ error, orgId }, "Could not read the organization's trial end");
    return false;
  }
}

/**
 * What is stored now. A failed read throws rather than reading as nothing
 * stored, which would let an ended subscription overwrite the live one.
 */
async function loadPreviousSubscription(
  serviceClient: BillingSyncClient,
  orgId: string,
): Promise<PreviousSubscriptionRow | null> {
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("subscriptions", (rows) =>
      rows.select(
        "stripe_subscription_id, status, quantity, current_period_end, cancel_at, canceled_at, trial_end",
      ),
    )
    .maybeSingle();
  if (error) throw error;
  return (data as PreviousSubscriptionRow | null) ?? null;
}

/** Null only when no organization has it; a failed read throws, so Stripe sends the event again. */
async function resolveStripeSubscriptionOrgId(
  serviceClient: BillingSyncClient,
  input: { subscriptionId: string; customerId: string | null },
): Promise<string | null> {
  // eslint-disable-next-line design/no-raw-tenant-query -- finds which organization a Stripe subscription belongs to
  const { data: subscription, error } = await serviceClient
    .from("subscriptions")
    .select("org_id")
    .eq("stripe_subscription_id", input.subscriptionId)
    .maybeSingle();
  if (error) throw error;
  const subscriptionOrgId = (subscription as { org_id?: string | null } | null)?.org_id;
  if (subscriptionOrgId) return subscriptionOrgId;
  return input.customerId ? resolveStripeCustomerOrgId(serviceClient, input.customerId) : null;
}

/** Null only when no organization has it; a failed read throws, so Stripe sends the event again. */
export async function resolveStripeCustomerOrgId(
  serviceClient: BillingSyncClient,
  customerId: string,
): Promise<string | null> {
  const { data: org, error } = await serviceClient
    .from("organizations")
    .select("id")
    .eq("stripe_customer_id", customerId)
    .maybeSingle();
  if (error) throw error;
  return (org as { id?: string | null } | null)?.id ?? null;
}

function changed<T>(previous: T | null | undefined, next: T | null | undefined) {
  return (previous ?? null) !== (next ?? null);
}

function billingAuditAction(input: {
  previous: PreviousSubscriptionRow | null;
  next: PreviousSubscriptionRow;
}): string | null {
  const { previous, next } = input;
  if (!previous?.stripe_subscription_id) return "billing.subscription_created";
  if (next.status === "canceled" && previous.status !== "canceled") {
    return "billing.subscription_canceled";
  }
  // Stripe stamps canceled_at when an end is asked for, so while the status says
  // otherwise the subscription is only scheduled to end.
  if (
    next.status !== "canceled" &&
    ((next.cancel_at && changed(previous.cancel_at, next.cancel_at)) ||
      (next.canceled_at && changed(previous.canceled_at, next.canceled_at)))
  ) {
    return "billing.subscription_cancel_scheduled";
  }

  const meaningfulChange =
    changed(previous.status, next.status) ||
    changed(previous.quantity, next.quantity) ||
    changed(previous.current_period_end, next.current_period_end) ||
    changed(previous.trial_end, next.trial_end) ||
    changed(previous.cancel_at, next.cancel_at) ||
    changed(previous.canceled_at, next.canceled_at);

  return meaningfulChange ? "billing.subscription_updated" : null;
}

async function writeStripeSubscriptionAuditLog(
  serviceClient: BillingSyncClient,
  input: {
    orgId: string;
    previous: PreviousSubscriptionRow | null;
    next: PreviousSubscriptionRow;
    source: "stripe_webhook" | "checkout_sync" | "gridmaster_sync";
    actor?: {
      id: string;
      email?: string | null;
    };
    stripeEventId?: string;
    stripeEventType?: string;
  },
): Promise<void> {
  const action = billingAuditAction(input);
  if (!action) return;

  try {
    const { error } = await serviceClient.from("audit_log").insert({
      // Stripe's own servers are not where a person acted from.
      ...(input.actor ? await auditOrigin() : {}),
      org_id: input.orgId,
      actor_id: input.actor?.id ?? null,
      actor_email: input.actor?.email ?? (input.source === "stripe_webhook" ? "Stripe" : null),
      action,
      resource_type: "billing",
      resource_id: input.next.stripe_subscription_id,
      details: {
        initiated_by: input.source === "stripe_webhook" ? "stripe" : input.source,
        stripe_event_id: input.stripeEventId,
        stripe_event_type: input.stripeEventType,
        status: input.next.status,
        previous_status: input.previous?.status ?? null,
        quantity: input.next.quantity,
        previous_quantity: input.previous?.quantity ?? null,
        cancel_at: input.next.cancel_at,
        previous_cancel_at: input.previous?.cancel_at ?? null,
        canceled_at: input.next.canceled_at,
        current_period_end: input.next.current_period_end,
        trial_end: input.next.trial_end,
      },
    });
    if (error) {
      logger.warn({ error, orgId: input.orgId, action }, "Billing audit log write failed");
    }
  } catch (error) {
    logger.warn({ error, orgId: input.orgId, action }, "Billing audit log write failed");
  }
}

export async function writeStripePaymentFailedAuditLog(
  serviceClient: BillingSyncClient,
  invoice: Stripe.Invoice,
  options: { stripeEventId?: string; stripeEventType?: string } = {},
): Promise<{ orgId: string } | null> {
  const customerId = stripeCustomerId(invoice.customer ?? null);
  if (!customerId) return null;

  const orgId = await resolveStripeCustomerOrgId(serviceClient, customerId);
  if (!orgId) {
    logger.warn(
      { customerId, invoiceId: invoice.id },
      "Could not resolve Stripe invoice payment failure to an organization",
    );
    return null;
  }

  try {
    const { error } = await serviceClient.from("audit_log").insert({
      org_id: orgId,
      actor_id: null,
      actor_email: "Stripe",
      action: "billing.payment_failed",
      resource_type: "billing",
      resource_id: invoice.id,
      details: {
        initiated_by: "stripe",
        stripe_event_id: options.stripeEventId,
        stripe_event_type: options.stripeEventType,
        invoice_id: invoice.id,
        customer_id: customerId,
        amount_due: invoice.amount_due ?? null,
        currency: invoice.currency ?? null,
      },
    });
    if (error) {
      logger.warn({ error, orgId, invoiceId: invoice.id }, "Billing audit log write failed");
    }
  } catch (error) {
    logger.warn({ error, orgId, invoiceId: invoice.id }, "Billing audit log write failed");
  }
  return { orgId };
}

export async function writeStripePaymentSucceededAuditLog(
  serviceClient: BillingSyncClient,
  invoice: Stripe.Invoice,
  options: { stripeEventId?: string; stripeEventType?: string } = {},
): Promise<void> {
  const customerId = stripeCustomerId(invoice.customer ?? null);
  if (!customerId) return;

  await writeStripeCustomerBillingActivityLog(serviceClient, {
    customerId,
    action: "billing.payment_succeeded",
    resourceId: invoice.id,
    details: {
      invoice_id: invoice.id,
      amount_paid: invoice.amount_paid ?? null,
      currency: invoice.currency ?? null,
    },
    stripeEventId: options.stripeEventId,
    stripeEventType: options.stripeEventType,
  });
}

export async function writeStripeCustomerBillingActivityLog(
  serviceClient: BillingSyncClient,
  input: {
    customerId: string;
    action: StripeCustomerActivityAction;
    resourceId?: string | null;
    details?: Record<string, unknown>;
    stripeEventId?: string;
    stripeEventType?: string;
  },
): Promise<void> {
  const orgId = await resolveStripeCustomerOrgId(serviceClient, input.customerId);
  if (!orgId) {
    logger.warn(
      { customerId: input.customerId, action: input.action },
      "Could not resolve Stripe customer activity to an organization",
    );
    return;
  }

  try {
    const { error } = await serviceClient.from("audit_log").insert({
      org_id: orgId,
      actor_id: null,
      actor_email: "Stripe",
      action: input.action,
      resource_type: "billing",
      resource_id: input.resourceId ?? input.customerId,
      details: {
        initiated_by: "stripe",
        stripe_event_id: input.stripeEventId,
        stripe_event_type: input.stripeEventType,
        customer_id: input.customerId,
        ...input.details,
      },
    });
    if (error) {
      logger.warn({ error, orgId, action: input.action }, "Billing audit log write failed");
    }
  } catch (error) {
    logger.warn({ error, orgId, action: input.action }, "Billing audit log write failed");
  }
}
