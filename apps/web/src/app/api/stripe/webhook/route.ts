import { NextRequest, NextResponse, after } from "next/server";
import { recordInvoiceEvent } from "@/lib/billing-history";
import {
  getStripe,
  resolveStripeCustomerOrgId,
  upsertStripeSubscriptionToDb,
  writeStripeCustomerBillingActivityLog,
  writeStripePaymentFailedAuditLog,
  writeStripePaymentSucceededAuditLog,
} from "@/lib/stripe";
import { getServiceClient } from "@/lib/supabase-service";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { dispatchNotificationEvent } from "@/features/notifications/server/events";
import type Stripe from "stripe";
import { serverEnv } from "@/lib/env.server";

export const dynamic = "force-dynamic";

function stripeObjectId(value: string | { id: string } | null | undefined) {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

async function upsertSubscription(stripe: Stripe, subscriptionId: string, event: Stripe.Event) {
  // Stripe delivers events out of order and retries late ones, so the payload
  // can be older than what is stored. Write Stripe's current state instead.
  const current = await stripe.subscriptions.retrieve(subscriptionId);
  await upsertStripeSubscriptionToDb(getServiceClient(), current, {
    audit: {
      source: "stripe_webhook",
      stripeEventId: event.id,
      stripeEventType: event.type,
    },
  });
}

const BILLING_DETAIL_FIELDS = ["address", "email", "name", "phone", "shipping", "tax_exempt"];

/** Stripe also sends customer.updated for its own bookkeeping, such as a balance. */
function billingDetailsChanged(previous: object | undefined): boolean {
  return BILLING_DETAIL_FIELDS.some((field) => field in (previous ?? {}));
}

/**
 * Stripe redelivers a missed event for days, so an old failure can arrive after
 * the invoice was paid. A failed lookup alerts anyway: a missed payment alert
 * costs more than a late one.
 */
async function invoiceNoLongerOwed(stripe: Stripe, invoiceId: string): Promise<boolean> {
  try {
    const { status } = await stripe.invoices.retrieve(invoiceId);
    return status === "paid" || status === "void";
  } catch (error) {
    logger.warn({ error, invoiceId }, "Couldn't re-read a failed invoice before alerting");
    return false;
  }
}

// Longer than any function runs, so an older claim was left by one that was killed.
const CLAIM_ABANDONED_AFTER_MS = 15 * 60 * 1000;

const claimIdFor = (eventId: string) => `claim:${eventId}`;

/**
 * Replay idempotency (M-4): Stripe redelivers events, and a second run would
 * write duplicate activity. While an event is worked on the ledger holds a claim
 * on it; the event's own id is written only once it is done, so a claim whose
 * function was killed can be taken over. Processing goes ahead without a guard
 * when the ledger can't be used.
 */
async function claimEvent(eventId: string): Promise<"claimed" | "done" | "busy" | "unguarded"> {
  const ledger = () => getServiceClient().from("stripe_processed_events");
  const unguarded = (error: unknown) => {
    logger.warn({ error, id: eventId }, "Stripe event ledger unavailable, no replay guard");
    return "unguarded" as const;
  };

  const abandonedBefore = new Date(Date.now() - CLAIM_ABANDONED_AFTER_MS).toISOString();
  const { error: staleError } = await ledger()
    .delete()
    .eq("event_id", claimIdFor(eventId))
    .lt("processed_at", abandonedBefore);
  if (staleError) return unguarded(staleError);

  const { error: claimError } = await ledger().insert({ event_id: claimIdFor(eventId) });
  if (claimError && claimError.code !== "23505") return unguarded(claimError);

  // Read after claiming: a delivery that just finished records the event before
  // it lets go of its claim.
  const { data: done, error: doneError } = await ledger()
    .select("event_id")
    .eq("event_id", eventId)
    .maybeSingle();
  if (done) {
    if (!claimError) await releaseClaim(eventId);
    return "done";
  }
  if (claimError) return "busy";
  if (doneError) {
    await releaseClaim(eventId);
    return unguarded(doneError);
  }
  return "claimed";
}

async function releaseClaim(eventId: string): Promise<void> {
  const { error } = await getServiceClient()
    .from("stripe_processed_events")
    .delete()
    .eq("event_id", claimIdFor(eventId));
  if (error) {
    logger.error({ error, id: eventId }, "Couldn't release a Stripe event claim");
  }
}

export async function POST(req: NextRequest) {
  // Not gated by the billing switch: Stripe keeps charging while it is off, and
  // stops redelivering after a few days, so a refused event is lost (F-354).
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json({ error: "Stripe not configured" }, { status: 503 });
  }

  const webhookSecret = serverEnv?.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    logger.error("STRIPE_WEBHOOK_SECRET not configured");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });
  }

  const body = await req.text();
  const sig = req.headers.get("stripe-signature");
  if (!sig) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
  } catch (err) {
    logger.warn({ error: err }, "Stripe webhook signature verification failed");
    return NextResponse.json({ error: "Couldn't verify that request." }, { status: 400 });
  }

  logger.info({ type: event.type, id: event.id }, "Stripe webhook received");

  const claim = await claimEvent(event.id);
  if (claim === "done") return NextResponse.json({ received: true, duplicate: true });
  if (claim === "busy") {
    // Not acknowledged: if the delivery working on it dies, Stripe has to try again.
    return NextResponse.json({ error: "This event is being processed" }, { status: 409 });
  }

  try {
    switch (event.type) {
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      // Three days before a Stripe trial ends; the trial cron sends the reminder,
      // so this only keeps the stored trial current.
      case "customer.subscription.trial_will_end": {
        const sub = event.data.object as Stripe.Subscription;
        await upsertSubscription(stripe, sub.id, event);
        break;
      }
      case "checkout.session.completed": {
        // Opens the organization even if the browser never returns from checkout.
        const session = event.data.object as Stripe.Checkout.Session;
        const subscriptionId = stripeObjectId(session.subscription);
        if (session.mode === "subscription" && subscriptionId) {
          await upsertSubscription(stripe, subscriptionId, event);
        }
        break;
      }
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        // The audit-log helper resolves the customer to an org and returns it.
        // We piggyback off that lookup to fan out a billing_payment_failed
        // alert to the org's super_admins. The dispatcher dedupes on
        // stripeInvoiceId so Stripe retries don't multiply rows. When Stripe
        // then flips the subscription to past_due, the organizations trigger
        // (194) alerts only the DubGrid team.
        const result = await writeStripePaymentFailedAuditLog(getServiceClient(), invoice, {
          stripeEventId: event.id,
          stripeEventType: event.type,
        });
        logger.warn(
          { customerId: invoice.customer, invoiceId: invoice.id },
          "Invoice payment failed",
        );
        if (result?.orgId) {
          await recordInvoiceEvent(getServiceClient(), {
            orgId: result.orgId,
            invoice,
            kind: "failed",
            occurredAt: new Date(event.created * 1000),
          });
        }
        if (result?.orgId && invoice.id) {
          const invoiceId = invoice.id;
          after(async () => {
            if (await invoiceNoLongerOwed(stripe, invoiceId)) return;
            await dispatchNotificationEvent("stripe-webhook", {
              action: "billing_payment_failed",
              orgId: result.orgId,
              stripeInvoiceId: invoiceId,
              amountDue: invoice.amount_due ?? null,
              currency: invoice.currency ?? null,
            });
          });
        }
        break;
      }
      case "invoice.payment_succeeded": {
        const invoice = event.data.object as Stripe.Invoice;
        // Subscribing during the trial opens with an invoice for nothing; it
        // isn't a payment, so it stays out of the billing feed and history.
        if (invoice.amount_paid === 0) break;
        const customerId = stripeObjectId(invoice.customer);
        const orgId = customerId
          ? await resolveStripeCustomerOrgId(getServiceClient(), customerId)
          : null;
        await writeStripePaymentSucceededAuditLog(getServiceClient(), invoice, {
          stripeEventId: event.id,
          stripeEventType: event.type,
        });
        if (orgId) {
          await recordInvoiceEvent(getServiceClient(), {
            orgId,
            invoice,
            kind: "paid",
            occurredAt: new Date(event.created * 1000),
          });
        }
        break;
      }
      case "customer.updated": {
        const customer = event.data.object as Stripe.Customer;
        if (!billingDetailsChanged(event.data.previous_attributes)) break;
        await writeStripeCustomerBillingActivityLog(getServiceClient(), {
          customerId: customer.id,
          action: "billing.billing_details_updated",
          resourceId: customer.id,
          stripeEventId: event.id,
          stripeEventType: event.type,
        });
        break;
      }
      case "payment_method.attached":
      case "payment_method.detached":
      case "payment_method.updated": {
        const paymentMethod = event.data.object as Stripe.PaymentMethod;
        const previous = event.data.previous_attributes as
          Partial<Stripe.PaymentMethod> | undefined;
        const customerId =
          stripeObjectId(paymentMethod.customer) ?? stripeObjectId(previous?.customer);
        if (customerId) {
          await writeStripeCustomerBillingActivityLog(getServiceClient(), {
            customerId,
            action: "billing.payment_method_updated",
            resourceId: paymentMethod.id,
            details: {
              payment_method_type: paymentMethod.type,
            },
            stripeEventId: event.id,
            stripeEventType: event.type,
          });
        }
        break;
      }
      default:
        logger.info({ type: event.type }, "Unhandled Stripe event type");
    }
  } catch (err) {
    Sentry.captureException(err, { extra: { eventType: event.type, eventId: event.id } });
    logger.error({ error: err, type: event.type }, "Error processing Stripe webhook");
    // The 500 asks Stripe to redeliver, so the claim goes too.
    if (claim === "claimed") await releaseClaim(event.id);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }

  if (claim === "claimed") {
    const { error } = await getServiceClient()
      .from("stripe_processed_events")
      .insert({ event_id: event.id });
    if (error) {
      logger.error({ error, id: event.id }, "Couldn't record a processed Stripe event");
    } else {
      await releaseClaim(event.id);
    }
  }
  return NextResponse.json({ received: true });
}
