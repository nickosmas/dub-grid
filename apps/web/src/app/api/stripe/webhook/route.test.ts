import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const constructEvent = vi.fn();
const subscriptionsRetrieve = vi.fn();
const serviceFrom = vi.fn();
const subscriptionUpsert = vi.fn();
const subscriptionMaybeSingle = vi.fn();
const organizationMaybeSingle = vi.fn();
const organizationEq = vi.fn();
const organizationUpdate = vi.fn();
const auditInsert = vi.fn();
/** Stands in for `stripe_processed_events`: each id with when it was written. */
const ledger = new Map<string, string>();
const organizationIs = vi.fn();
const seatHistoryInsert = vi.fn();
const invoiceEventUpsert = vi.fn();
const invoicesRetrieve = vi.fn();
const dispatchNotificationEvent = vi.fn();
const afterTasks: Promise<unknown>[] = [];

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => Promise<unknown>) => afterTasks.push(Promise.resolve(task())),
}));
vi.mock("@/features/notifications/server/events", () => ({
  dispatchNotificationEvent: (...args: unknown[]) => dispatchNotificationEvent(...args),
}));

vi.mock("@/lib/stripe", async () => ({
  ...(await vi.importActual<typeof import("@/lib/stripe")>("@/lib/stripe")),
  getStripe: () => ({
    webhooks: {
      constructEvent,
    },
    subscriptions: {
      retrieve: subscriptionsRetrieve,
    },
    invoices: { retrieve: invoicesRetrieve },
  }),
  // Payments switched off: events are still recorded (F-354).
  requireStripeEnabled: async () => new Response(null, { status: 503 }),
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    from: serviceFrom,
  }),
}));

vi.mock("@/lib/logger", () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/lib/sentry", () => ({
  captureException: vi.fn(),
}));

const getPlatformBillingPolicy = vi.fn();
vi.mock("@/lib/billing-policy", () => ({
  BILLING_POLICY_OVERRIDE_SELECT: "payment_grace_days_override",
  getPlatformBillingPolicy: () => getPlatformBillingPolicy(),
  invalidatePlatformBillingPolicyCache: async () => {},
}));

import { captureException } from "@/lib/sentry";
import { POST } from "./route";

const ORIGINAL_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;

function makeRequest() {
  return new NextRequest("http://localhost/api/stripe/webhook", {
    method: "POST",
    body: JSON.stringify({ id: "evt_123" }),
    headers: {
      "stripe-signature": "sig_123",
    },
  });
}

describe("POST /api/stripe/webhook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    afterTasks.length = 0;
    getPlatformBillingPolicy.mockResolvedValue({ paymentGraceDays: 14, paymentsOffSince: null });
    invoicesRetrieve.mockResolvedValue({ status: "open" });
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_mock";
    subscriptionUpsert.mockResolvedValue({ error: null });
    subscriptionMaybeSingle.mockResolvedValue({ data: null, error: null });
    organizationMaybeSingle.mockResolvedValue({
      data: { id: "11111111-1111-4111-8111-111111111111" },
      error: null,
    });
    organizationIs.mockResolvedValue({ error: null });
    seatHistoryInsert.mockResolvedValue({ error: null });
    invoiceEventUpsert.mockResolvedValue({ error: null });
    // Awaited for the main update; `.is()` narrows the payment-grace stamp.
    organizationEq.mockImplementation(() =>
      Object.assign(Promise.resolve({ error: null }), { is: organizationIs }),
    );
    organizationUpdate.mockReturnValue({ eq: organizationEq });
    auditInsert.mockResolvedValue({ error: null });
    ledger.clear();
    // By default Stripe's current state is the event's own snapshot.
    subscriptionsRetrieve.mockImplementation(
      async () => constructEvent.mock.results.at(-1)?.value?.data?.object,
    );
    serviceFrom.mockImplementation((table: string) => {
      if (table === "stripe_processed_events") {
        return {
          insert: async ({ event_id }: { event_id: string }) => {
            if (ledger.has(event_id)) return { error: { code: "23505" } };
            ledger.set(event_id, new Date().toISOString());
            return { error: null };
          },
          select: () => ({
            eq: (_column: string, id: string) => ({
              maybeSingle: async () => ({
                data: ledger.has(id) ? { event_id: id } : null,
                error: null,
              }),
            }),
          }),
          delete: () => ({
            eq: (_column: string, id: string) => {
              const remove = (before = "9999") => {
                if ((ledger.get(id) ?? "9999") < before) ledger.delete(id);
                return { error: null };
              };
              return {
                lt: async (_lt: string, before: string) => remove(before),
                then: (resolve: (value: { error: null }) => void) => resolve(remove()),
              };
            },
          }),
        };
      }
      if (table === "subscriptions") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: subscriptionMaybeSingle,
            })),
          })),
          upsert: subscriptionUpsert,
        };
      }
      if (table === "organizations") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: organizationMaybeSingle,
            })),
          })),
          update: organizationUpdate,
        };
      }
      if (table === "audit_log") {
        return { insert: auditInsert };
      }
      if (table === "subscription_seat_history") {
        return { insert: seatHistoryInsert };
      }
      if (table === "billing_invoice_events") {
        return { upsert: invoiceEventUpsert };
      }
      throw new Error(`Unexpected table: ${table}`);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    process.env.STRIPE_WEBHOOK_SECRET = ORIGINAL_WEBHOOK_SECRET;
  });

  it("writes Stripe subscription state to the organization summary fields", async () => {
    constructEvent.mockReturnValue({
      id: "evt_123",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_123",
          customer: "cus_123",
          status: "trialing",
          metadata: { org_id: "11111111-1111-4111-8111-111111111111" },
          items: {
            data: [
              {
                price: { id: "price_123" },
                quantity: 9,
                current_period_start: 1_778_284_800,
                current_period_end: 1_780_876_800,
              },
            ],
          },
          cancel_at: null,
          canceled_at: null,
          trial_end: 1_777_766_400,
        },
      },
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ received: true });
    expect(subscriptionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        org_id: "11111111-1111-4111-8111-111111111111",
        stripe_subscription_id: "sub_123",
        stripe_customer_id: "cus_123",
        status: "trialing",
        price_id: "price_123",
        quantity: 9,
      }),
      { onConflict: "org_id" },
    );
    expect(organizationUpdate).toHaveBeenCalledWith({
      stripe_customer_id: "cus_123",
      subscription_status: "trialing",
      subscription_seats: 9,
      trial_ends_at: "2026-05-03T00:00:00.000Z",
      payment_grace_started_at: null,
    });
    expect(organizationEq).toHaveBeenCalledWith("id", "11111111-1111-4111-8111-111111111111");
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        org_id: "11111111-1111-4111-8111-111111111111",
        actor_email: "Stripe",
        action: "billing.subscription_created",
        resource_type: "billing",
        resource_id: "sub_123",
        details: expect.objectContaining({
          initiated_by: "stripe",
          stripe_event_id: "evt_123",
          stripe_event_type: "customer.subscription.updated",
          status: "trialing",
        }),
      }),
    );
  });

  function subscriptionEvent(type: string, status: string) {
    return {
      id: `evt_${status}`,
      type,
      data: {
        object: {
          id: "sub_123",
          customer: "cus_123",
          status,
          metadata: { org_id: "11111111-1111-4111-8111-111111111111" },
          items: { data: [{ price: { id: "price_123" }, quantity: 9 }] },
          cancel_at: null,
          canceled_at: null,
          trial_end: null,
        },
      },
    };
  }

  it("starts the payment grace only while none is recorded", async () => {
    constructEvent.mockReturnValue(subscriptionEvent("customer.subscription.updated", "past_due"));

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    const [mainUpdate] = organizationUpdate.mock.calls[0] as [Record<string, unknown>];
    expect(mainUpdate).not.toHaveProperty("payment_grace_started_at");
    expect(organizationUpdate).toHaveBeenCalledWith({
      payment_grace_started_at: expect.any(String),
    });
    expect(organizationIs).toHaveBeenCalledWith("payment_grace_started_at", null);
  });

  it("clears the payment grace once payment recovers", async () => {
    constructEvent.mockReturnValue(subscriptionEvent("customer.subscription.updated", "active"));

    await POST(makeRequest());

    expect(organizationUpdate).toHaveBeenCalledTimes(1);
    expect(organizationUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ subscription_status: "active", payment_grace_started_at: null }),
    );
  });

  describe("when Stripe ends a subscription", () => {
    async function endedUpdate(org: Record<string, unknown>, paymentsOffSince: string | null) {
      vi.useFakeTimers({ now: new Date("2026-12-27T12:00:00Z"), toFake: ["Date"] });
      getPlatformBillingPolicy.mockResolvedValue({ paymentGraceDays: 14, paymentsOffSince });
      organizationMaybeSingle.mockResolvedValue({ data: org, error: null });
      constructEvent.mockReturnValue(
        subscriptionEvent("customer.subscription.deleted", "canceled"),
      );
      expect((await POST(makeRequest())).status).toBe(200);
      expect(organizationUpdate).toHaveBeenCalledTimes(1);
      return organizationUpdate.mock.calls[0]![0] as Record<string, unknown>;
    }
    const active = { subscription_status: "active", payment_grace_started_at: null };

    it("locks the organization at once while payments work", async () => {
      await expect(endedUpdate(active, null)).resolves.toMatchObject({
        subscription_status: "canceled",
        payment_grace_started_at: null,
      });
    });

    it("leaves it a week to subscribe again while payments are off", async () => {
      await expect(endedUpdate(active, "2026-12-26T00:00:00Z")).resolves.toMatchObject({
        subscription_status: "canceled",
        payment_grace_started_at: "2026-12-20T12:00:00.000Z",
      });
    });

    it("leaves the deadline alone on later events, and one a Gridmaster canceled locked", async () => {
      const ended = { subscription_status: "canceled", payment_grace_started_at: null };
      await expect(endedUpdate(ended, "2026-12-26T00:00:00Z")).resolves.not.toHaveProperty(
        "payment_grace_started_at",
      );
    });
  });

  it("syncs the subscription when Stripe says a trial is about to end", async () => {
    constructEvent.mockReturnValue(
      subscriptionEvent("customer.subscription.trial_will_end", "trialing"),
    );

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(subscriptionsRetrieve).toHaveBeenCalledWith("sub_123");
    expect(subscriptionUpsert).toHaveBeenCalled();
  });

  it("syncs a completed checkout's subscription", async () => {
    const subscription = subscriptionEvent("customer.subscription.created", "active").data.object;
    subscriptionsRetrieve.mockResolvedValueOnce(subscription);
    constructEvent.mockReturnValue({
      id: "evt_checkout",
      type: "checkout.session.completed",
      data: { object: { id: "cs_123", mode: "subscription", subscription: "sub_123" } },
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(subscriptionsRetrieve).toHaveBeenCalledWith("sub_123");
    expect(organizationUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ subscription_status: "active" }),
    );
  });

  it("ignores a completed one-time checkout", async () => {
    constructEvent.mockReturnValue({
      id: "evt_payment",
      type: "checkout.session.completed",
      data: { object: { id: "cs_456", mode: "payment", subscription: null } },
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(subscriptionsRetrieve).not.toHaveBeenCalled();
  });

  it("adds a seat row when the billed seats change, and none when they don't", async () => {
    constructEvent.mockReturnValue(subscriptionEvent("customer.subscription.updated", "active"));
    subscriptionMaybeSingle.mockResolvedValueOnce({
      data: { stripe_subscription_id: "sub_123", status: "active", quantity: 7 },
      error: null,
    });

    await POST(makeRequest());

    expect(seatHistoryInsert).toHaveBeenCalledWith(
      expect.objectContaining({ seats: 9, source: "stripe" }),
    );

    seatHistoryInsert.mockClear();
    subscriptionMaybeSingle.mockResolvedValueOnce({
      data: { stripe_subscription_id: "sub_123", status: "active", quantity: 9 },
      error: null,
    });
    await POST(makeRequest());

    expect(seatHistoryInsert).not.toHaveBeenCalled();
  });

  it.each([
    ["is still owed", async () => ({ status: "open" }), 1],
    ["was paid before a late delivery", async () => ({ status: "paid" }), 0],
    ["was voided before a late delivery", async () => ({ status: "void" }), 0],
    ["can't be read again", async () => Promise.reject(new Error("stripe down")), 1],
  ])("alerts about a failed payment only when the invoice %s", async (_case, retrieve, alerts) => {
    invoicesRetrieve.mockImplementation(retrieve);
    constructEvent.mockReturnValue({
      id: "evt_failed_alert",
      type: "invoice.payment_failed",
      created: 1_780_000_000,
      data: { object: { id: "in_123", customer: "cus_123", currency: "usd", amount_due: 5000 } },
    });

    expect((await POST(makeRequest())).status).toBe(200);
    await Promise.all(afterTasks);

    expect(dispatchNotificationEvent).toHaveBeenCalledTimes(alerts);
  });

  it.each([
    ["invoice.payment_succeeded", "paid", 4200],
    ["invoice.payment_failed", "failed", 5000],
  ])("records %s as a %s invoice", async (type, kind, amount) => {
    organizationMaybeSingle.mockResolvedValue({
      data: { id: "11111111-1111-4111-8111-111111111111" },
      error: null,
    });
    constructEvent.mockReturnValue({
      id: `evt_${kind}`,
      type,
      created: 1_780_000_000,
      data: {
        object: {
          id: "in_123",
          customer: "cus_123",
          currency: "usd",
          amount_paid: 4200,
          amount_due: 5000,
          period_start: 1_777_000_000,
          period_end: 1_779_592_000,
        },
      },
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(invoiceEventUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        org_id: "11111111-1111-4111-8111-111111111111",
        stripe_invoice_id: "in_123",
        kind,
        amount_cents: amount,
        occurred_at: new Date(1_780_000_000 * 1000).toISOString(),
      }),
      { onConflict: "stripe_invoice_id,kind", ignoreDuplicates: true },
    );
  });

  it("keeps trialing webhook updates from clearing the trial end date", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-02T00:00:00.000Z"));
    constructEvent.mockReturnValue({
      id: "evt_123",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_123",
          customer: "cus_123",
          status: "trialing",
          metadata: { org_id: "11111111-1111-4111-8111-111111111111" },
          items: {
            data: [
              {
                price: { id: "price_123" },
                quantity: 9,
                current_period_start: 1_778_284_800,
                current_period_end: 1_780_876_800,
              },
            ],
          },
          cancel_at: null,
          canceled_at: null,
          trial_end: null,
        },
      },
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    // Neither cleared nor replaced with a made-up date: the stored end stands.
    const update = organizationUpdate.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(update).toMatchObject({ subscription_status: "trialing" });
    expect(update).not.toHaveProperty("trial_ends_at");
  });

  it("records nothing for the trial's opening invoice for nothing", async () => {
    constructEvent.mockReturnValue({
      id: "evt_trial_invoice",
      type: "invoice.payment_succeeded",
      created: 1_780_000_000,
      data: {
        object: { id: "in_trial", customer: "cus_123", currency: "usd", amount_paid: 0 },
      },
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(invoiceEventUpsert).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
  });

  it("stores a checkout's trialing subscription without moving the in-app trial end", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-25T00:00:00.000Z"));
    // Checkout rounded the in-app end up to Stripe's whole second.
    organizationMaybeSingle.mockResolvedValue({
      data: {
        id: "11111111-1111-4111-8111-111111111111",
        trial_ends_at: "2026-05-02T23:59:59.250Z",
      },
      error: null,
    });
    constructEvent.mockReturnValue({
      id: "evt_checkout_trial",
      type: "customer.subscription.created",
      data: {
        object: {
          id: "sub_123",
          customer: "cus_123",
          status: "trialing",
          metadata: { org_id: "11111111-1111-4111-8111-111111111111" },
          items: { data: [{ price: { id: "price_123" }, quantity: 9 }] },
          cancel_at: null,
          canceled_at: null,
          trial_end: 1_777_766_400,
        },
      },
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(subscriptionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        stripe_subscription_id: "sub_123",
        status: "trialing",
        trial_end: "2026-05-03T00:00:00.000Z",
      }),
      { onConflict: "org_id" },
    );
    expect(organizationUpdate).toHaveBeenCalledTimes(1);
    expect(organizationUpdate).toHaveBeenCalledWith({
      stripe_customer_id: "cus_123",
      subscription_status: "trialing",
      subscription_seats: 9,
      payment_grace_started_at: null,
    });
  });

  it("records a canceled billing operation when Stripe cancels a subscription", async () => {
    subscriptionMaybeSingle.mockResolvedValueOnce({
      data: {
        stripe_subscription_id: "sub_123",
        status: "active",
        quantity: 9,
        current_period_end: "2026-06-01T00:00:00.000Z",
        cancel_at: null,
        canceled_at: null,
        trial_end: null,
      },
      error: null,
    });
    constructEvent.mockReturnValue({
      id: "evt_456",
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_123",
          customer: "cus_123",
          status: "canceled",
          metadata: { org_id: "11111111-1111-4111-8111-111111111111" },
          items: {
            data: [
              {
                price: { id: "price_123" },
                quantity: 9,
                current_period_start: 1_778_284_800,
                current_period_end: 1_780_876_800,
              },
            ],
          },
          cancel_at: null,
          canceled_at: 1_778_284_800,
          trial_end: null,
        },
      },
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "billing.subscription_canceled",
        actor_email: "Stripe",
        details: expect.objectContaining({
          previous_status: "active",
          status: "canceled",
          stripe_event_id: "evt_456",
          stripe_event_type: "customer.subscription.deleted",
        }),
      }),
    );
  });

  it("resolves billing portal subscription activity by Stripe customer when subscription metadata is missing", async () => {
    subscriptionMaybeSingle
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({
        data: {
          stripe_subscription_id: "sub_123",
          status: "active",
          quantity: 9,
          current_period_end: "2026-06-01T00:00:00.000Z",
          cancel_at: null,
          canceled_at: null,
          trial_end: null,
        },
        error: null,
      });
    constructEvent.mockReturnValue({
      id: "evt_portal_cancel",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_123",
          customer: "cus_123",
          status: "active",
          metadata: {},
          items: {
            data: [
              {
                price: { id: "price_123" },
                quantity: 9,
                current_period_start: 1_778_284_800,
                current_period_end: 1_780_876_800,
              },
            ],
          },
          cancel_at: 1_780_876_800,
          canceled_at: null,
          trial_end: null,
        },
      },
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(subscriptionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        org_id: "11111111-1111-4111-8111-111111111111",
        stripe_subscription_id: "sub_123",
      }),
      { onConflict: "org_id" },
    );
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "billing.subscription_cancel_scheduled",
        actor_email: "Stripe",
        details: expect.objectContaining({
          stripe_event_type: "customer.subscription.updated",
          previous_cancel_at: null,
        }),
      }),
    );
  });

  it.each([
    ["a failed payment's delinquent mark", { delinquent: false }],
    ["nothing named", undefined],
  ])("logs no billing details update for %s", async (_case, previous_attributes) => {
    constructEvent.mockReturnValue({
      id: "evt_customer_housekeeping",
      type: "customer.updated",
      data: { object: { id: "cus_123" }, previous_attributes },
    });

    expect((await POST(makeRequest())).status).toBe(200);
    expect(auditInsert).not.toHaveBeenCalled();
  });

  it("logs an end asked for in the portal as scheduled while the subscription runs", async () => {
    const stored = {
      stripe_subscription_id: "sub_123",
      status: "active",
      quantity: 9,
      current_period_end: "2026-06-01T00:00:00.000Z",
      cancel_at: null,
      canceled_at: null,
      trial_end: null,
    };
    subscriptionMaybeSingle.mockResolvedValue({ data: stored, error: null });
    constructEvent.mockReturnValue({
      id: "evt_cancel_at_period_end",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_123",
          customer: "cus_123",
          status: "active",
          metadata: { org_id: "11111111-1111-4111-8111-111111111111" },
          items: {
            data: [
              {
                price: { id: "price_123" },
                quantity: 9,
                current_period_start: 1_778_284_800,
                current_period_end: 1_780_876_800,
              },
            ],
          },
          cancel_at: 1_780_876_800,
          canceled_at: 1_778_300_000,
          trial_end: null,
        },
      },
    });

    expect((await POST(makeRequest())).status).toBe(200);
    expect(auditInsert).toHaveBeenCalledTimes(1);
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({ action: "billing.subscription_cancel_scheduled" }),
    );
  });

  it("records Stripe customer billing details updates from the portal", async () => {
    constructEvent.mockReturnValue({
      id: "evt_customer_updated",
      type: "customer.updated",
      data: {
        object: {
          id: "cus_123",
        },
        previous_attributes: { address: null },
      },
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        org_id: "11111111-1111-4111-8111-111111111111",
        actor_email: "Stripe",
        action: "billing.billing_details_updated",
        resource_type: "billing",
        resource_id: "cus_123",
        details: expect.objectContaining({
          initiated_by: "stripe",
          stripe_event_type: "customer.updated",
          customer_id: "cus_123",
        }),
      }),
    );
  });

  it("records Stripe payment method removals from the portal", async () => {
    constructEvent.mockReturnValue({
      id: "evt_payment_method_detached",
      type: "payment_method.detached",
      data: {
        object: {
          id: "pm_123",
          customer: null,
          type: "card",
        },
        previous_attributes: {
          customer: "cus_123",
        },
      },
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        org_id: "11111111-1111-4111-8111-111111111111",
        actor_email: "Stripe",
        action: "billing.payment_method_updated",
        resource_type: "billing",
        resource_id: "pm_123",
        details: expect.objectContaining({
          initiated_by: "stripe",
          stripe_event_type: "payment_method.detached",
          customer_id: "cus_123",
          payment_method_type: "card",
        }),
      }),
    );
  });

  it("writes Stripe's current state when a late event carries an older snapshot", async () => {
    constructEvent.mockReturnValue({
      id: "evt_late",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_123",
          customer: "cus_123",
          status: "past_due",
          metadata: { org_id: "11111111-1111-4111-8111-111111111111" },
          items: { data: [{ price: { id: "price_123" }, quantity: 4 }] },
          cancel_at: null,
          canceled_at: null,
          trial_end: null,
        },
      },
    });
    subscriptionsRetrieve.mockResolvedValueOnce({
      id: "sub_123",
      customer: "cus_123",
      status: "active",
      metadata: { org_id: "11111111-1111-4111-8111-111111111111" },
      items: { data: [{ price: { id: "price_123" }, quantity: 4 }] },
      cancel_at: null,
      canceled_at: null,
      trial_end: null,
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(subscriptionsRetrieve).toHaveBeenCalledWith("sub_123");
    expect(organizationUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ subscription_status: "active" }),
    );
  });

  it("raises an alert when an organization has two live subscriptions (F-317)", async () => {
    subscriptionMaybeSingle.mockResolvedValue({
      data: { stripe_subscription_id: "sub_first", status: "active", quantity: 4 },
      error: null,
    });
    constructEvent.mockReturnValue({
      id: "evt_second",
      type: "customer.subscription.created",
      data: {
        object: {
          id: "sub_second",
          customer: "cus_123",
          status: "active",
          metadata: { org_id: "11111111-1111-4111-8111-111111111111" },
          items: { data: [{ price: { id: "price_123" }, quantity: 4 }] },
          cancel_at: null,
          canceled_at: null,
          trial_end: null,
        },
      },
    });

    expect((await POST(makeRequest())).status).toBe(200);
    expect(captureException).toHaveBeenCalledWith(
      expect.objectContaining({ message: "An organization has two live subscriptions" }),
      {
        extra: expect.objectContaining({
          subscriptionId: "sub_second",
          otherSubscriptionId: "sub_first",
        }),
      },
    );
  });

  it("leaves the live subscription in place when an older one ends", async () => {
    subscriptionMaybeSingle.mockResolvedValue({
      data: {
        stripe_subscription_id: "sub_new",
        status: "active",
        quantity: 4,
        current_period_end: null,
        cancel_at: null,
        canceled_at: null,
        trial_end: null,
      },
      error: null,
    });
    constructEvent.mockReturnValue({
      id: "evt_old_deleted",
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_old",
          customer: "cus_123",
          status: "canceled",
          metadata: { org_id: "11111111-1111-4111-8111-111111111111" },
          items: { data: [{ price: { id: "price_123" }, quantity: 4 }] },
          cancel_at: null,
          canceled_at: 1_780_876_800,
          trial_end: null,
        },
      },
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(subscriptionUpsert).not.toHaveBeenCalled();
    expect(organizationUpdate).not.toHaveBeenCalled();
  });

  it("asks Stripe to retry when the current state can't be read", async () => {
    constructEvent.mockReturnValue({
      id: "evt_123",
      type: "customer.subscription.updated",
      data: { object: { id: "sub_123", customer: "cus_123", status: "active" } },
    });
    subscriptionsRetrieve.mockRejectedValueOnce(new Error("Stripe unavailable"));

    const response = await POST(makeRequest());

    expect(response.status).toBe(500);
    expect(subscriptionUpsert).not.toHaveBeenCalled();
    expect(ledger.size).toBe(0);
  });

  it("returns a retryable error when the subscription write fails", async () => {
    subscriptionUpsert.mockResolvedValueOnce({
      error: new Error("database unavailable"),
    });
    constructEvent.mockReturnValue({
      id: "evt_123",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_123",
          customer: "cus_123",
          status: "active",
          metadata: { org_id: "11111111-1111-4111-8111-111111111111" },
          items: {
            data: [
              {
                price: { id: "price_123" },
                quantity: 9,
                current_period_start: 1_778_284_800,
                current_period_end: 1_780_876_800,
              },
            ],
          },
          cancel_at: null,
          canceled_at: null,
          trial_end: null,
        },
      },
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "Webhook processing failed",
    });
    expect(organizationUpdate).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
    // The claim is released so Stripe's redelivery is not read as a duplicate.
    expect(ledger.size).toBe(0);
  });

  it("applies the update on redelivery after a failed first attempt", async () => {
    const subscriptionEvent = {
      id: "evt_retry",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_123",
          customer: "cus_123",
          status: "active",
          metadata: { org_id: "11111111-1111-4111-8111-111111111111" },
          items: {
            data: [
              {
                price: { id: "price_123" },
                quantity: 9,
                current_period_start: 1_778_284_800,
                current_period_end: 1_780_876_800,
              },
            ],
          },
          cancel_at: null,
          canceled_at: null,
          trial_end: null,
        },
      },
    };
    constructEvent.mockReturnValue(subscriptionEvent);
    subscriptionUpsert.mockResolvedValueOnce({ error: new Error("database unavailable") });

    const first = await POST(makeRequest());
    expect(first.status).toBe(500);
    expect(organizationUpdate).not.toHaveBeenCalled();

    const second = await POST(makeRequest());
    expect(second.status).toBe(200);
    await expect(second.json()).resolves.toEqual({ received: true });
    expect(organizationUpdate).toHaveBeenCalledTimes(1);
    expect([...ledger.keys()]).toEqual(["evt_retry"]);
  });

  it("asks Stripe to retry when the organization can't be looked up", async () => {
    organizationMaybeSingle.mockResolvedValue({ data: null, error: { message: "timeout" } });
    for (const type of ["invoice.payment_failed", "invoice.payment_succeeded"]) {
      constructEvent.mockReturnValue({
        id: "evt_invoice",
        type,
        created: 1_778_284_800,
        data: { object: { id: "in_1", customer: "cus_123", amount_paid: 100, currency: "usd" } },
      });
      expect((await POST(makeRequest())).status).toBe(500);
    }
    expect(auditInsert).not.toHaveBeenCalled();
    expect(ledger.size).toBe(0);
  });

  it("takes over a claim a killed function left, but not one still running", async () => {
    constructEvent.mockReturnValue({ id: "evt_123", type: "other", data: { object: {} } });
    ledger.set("claim:evt_123", new Date().toISOString());
    expect((await POST(makeRequest())).status).toBe(409);

    ledger.set("claim:evt_123", new Date(Date.now() - 60 * 60 * 1000).toISOString());
    expect((await POST(makeRequest())).status).toBe(200);
    expect([...ledger.keys()]).toEqual(["evt_123"]);
  });

  it("skips reprocessing a redelivered event (replay idempotency, M-4)", async () => {
    ledger.set("evt_123", new Date().toISOString());
    constructEvent.mockReturnValue({
      id: "evt_123",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_123",
          customer: "cus_123",
          status: "active",
          metadata: { org_id: "11111111-1111-4111-8111-111111111111" },
          items: { data: [] },
        },
      },
    });

    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      received: true,
      duplicate: true,
    });
    // No side effects on a duplicate.
    expect(subscriptionUpsert).not.toHaveBeenCalled();
    expect(organizationUpdate).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
  });
});
