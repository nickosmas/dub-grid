import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const stripeConstructor = vi.fn();
const createClient = vi.fn();
const checkoutSessionsCreate = vi.fn();
const checkoutSessionsRetrieve = vi.fn();
const subscriptionsList = vi.fn();
const subscriptionsRetrieve = vi.fn();
const subscriptionsUpdate = vi.fn();
const serviceFrom = vi.fn();
const organizationSingle = vi.fn();
const organizationTrialMaybeSingle = vi.fn();
const organizationEq = vi.fn();
const organizationUpdate = vi.fn();
const subscriptionEq = vi.fn();
const subscriptionUpdate = vi.fn();
const subscriptionUpsert = vi.fn();
const subscriptionMaybeSingle = vi.fn();
const auditInsert = vi.fn();
const cacheDel = vi.fn();

vi.mock("stripe", () => ({
  default: stripeConstructor,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => createClient(...args),
}));

// CacheKey stays real: clearing the exact entries the proxy and the bootstrap
// read is the property the billing sync depends on.
vi.mock("@/lib/cache", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/cache")>();
  return { ...actual, cacheDel: (...keys: string[]) => cacheDel(...keys) };
});

vi.mock("@/lib/logger", () => ({
  default: {
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const ORG_ID = "11111111-1111-4111-8111-111111111111";

async function expectBillingCacheCleared() {
  const { CacheKey } = await import("@/lib/cache");
  expect(cacheDel).toHaveBeenCalledWith(CacheKey.organization(ORG_ID));
}
const ORIGINAL_STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;
const ORIGINAL_STRIPE_PRICE_ID_MONTHLY = process.env.STRIPE_PRICE_ID_MONTHLY;
const ORIGINAL_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ORIGINAL_SERVICE_KEY = process.env.SUPABASE_SECRET_KEY;

describe("syncSubscriptionToDb", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env.STRIPE_SECRET_KEY = "sk_test_mock";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SECRET_KEY = "service-role-key";

    stripeConstructor.mockImplementation(function () {
      return {
        checkout: {
          sessions: {
            create: checkoutSessionsCreate,
            retrieve: checkoutSessionsRetrieve,
          },
        },
        subscriptions: {
          list: subscriptionsList,
          retrieve: subscriptionsRetrieve,
          update: subscriptionsUpdate,
        },
      };
    });
    createClient.mockReturnValue({ from: serviceFrom });
    organizationSingle.mockResolvedValue({
      data: { stripe_customer_id: "cus_123" },
      error: null,
    });
    organizationTrialMaybeSingle.mockResolvedValue({ data: null, error: null });
    organizationEq.mockResolvedValue({ error: null });
    organizationUpdate.mockReturnValue({ eq: organizationEq });
    subscriptionEq.mockResolvedValue({ error: null });
    subscriptionUpdate.mockReturnValue({ eq: subscriptionEq });
    subscriptionUpsert.mockResolvedValue({ error: null });
    subscriptionMaybeSingle.mockResolvedValue({ data: null, error: null });
    auditInsert.mockResolvedValue({ error: null });
    serviceFrom.mockImplementation((table: string) => {
      if (table === "organizations") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: organizationSingle,
              maybeSingle: organizationTrialMaybeSingle,
            })),
          })),
          update: organizationUpdate,
        };
      }
      if (table === "subscriptions") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: subscriptionMaybeSingle,
            })),
          })),
          update: subscriptionUpdate,
          upsert: subscriptionUpsert,
        };
      }
      if (table === "audit_log") {
        return { insert: auditInsert };
      }
      throw new Error(`Unexpected table: ${table}`);
    });
  });

  afterEach(() => {
    process.env.STRIPE_SECRET_KEY = ORIGINAL_STRIPE_SECRET_KEY;
    process.env.STRIPE_PRICE_ID_MONTHLY = ORIGINAL_STRIPE_PRICE_ID_MONTHLY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = ORIGINAL_SUPABASE_URL;
    process.env.SUPABASE_SECRET_KEY = ORIGINAL_SERVICE_KEY;
  });

  it("syncs Stripe subscription state into subscriptions and organizations", async () => {
    subscriptionsList.mockResolvedValue({
      data: [
        {
          id: "sub_123",
          customer: "cus_123",
          status: "active",
          items: {
            data: [
              {
                price: { id: "price_123" },
                quantity: 7,
                current_period_start: 1_778_284_800,
                current_period_end: 1_780_876_800,
              },
            ],
          },
          cancel_at: null,
          canceled_at: null,
          trial_end: 1_777_766_400,
        },
      ],
    });
    const { syncSubscriptionToDb } = await import("./stripe");

    await syncSubscriptionToDb(ORG_ID);

    expect(subscriptionsList).toHaveBeenCalledWith({
      customer: "cus_123",
      status: "all",
      limit: 1,
    });
    expect(subscriptionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        org_id: ORG_ID,
        stripe_subscription_id: "sub_123",
        stripe_customer_id: "cus_123",
        status: "active",
        price_id: "price_123",
        quantity: 7,
      }),
      { onConflict: "org_id" },
    );
    expect(organizationUpdate).toHaveBeenCalledWith({
      stripe_customer_id: "cus_123",
      subscription_status: "active",
      subscription_seats: 7,
      trial_ends_at: "2026-05-03T00:00:00.000Z",
      payment_grace_started_at: null,
    });
    expect(organizationEq).toHaveBeenCalledWith("id", ORG_ID);
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        org_id: ORG_ID,
        action: "billing.subscription_created",
        resource_type: "billing",
        resource_id: "sub_123",
        details: expect.objectContaining({
          initiated_by: "gridmaster_sync",
          status: "active",
          quantity: 7,
        }),
      }),
    );
    await expectBillingCacheCleared();
  });

  it("adds the checkout session placeholder to successful subscription checkout redirects", async () => {
    process.env.STRIPE_PRICE_ID_MONTHLY = "price_123";
    checkoutSessionsCreate.mockResolvedValue({ id: "cs_test_123" });
    const { createCheckoutSession } = await import("./stripe");

    await createCheckoutSession(
      "cus_123",
      ORG_ID,
      9,
      "http://localhost:3000/settings?section=org-billing",
    );

    expect(checkoutSessionsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: "cus_123",
        mode: "subscription",
        line_items: [{ price: "price_123", quantity: 9 }],
        success_url:
          "http://localhost:3000/settings?section=org-billing&billing=success&stripe_checkout_session_id={CHECKOUT_SESSION_ID}",
        cancel_url: "http://localhost:3000/settings?section=org-billing&billing=canceled",
      }),
    );
    const [params] = checkoutSessionsCreate.mock.calls[0] as [Record<string, unknown>];
    expect(params.subscription_data).toEqual({ metadata: { org_id: ORG_ID } });
  });

  it("ends Stripe's trial when the in-app trial ends, never adding one", async () => {
    process.env.STRIPE_PRICE_ID_MONTHLY = "price_123";
    checkoutSessionsCreate.mockResolvedValue({ id: "cs_test_123" });
    const { createCheckoutSession } = await import("./stripe");

    await createCheckoutSession(
      "cus_123",
      ORG_ID,
      9,
      "http://localhost:3000/settings?section=org-billing",
      1_780_000_000,
    );

    const [params] = checkoutSessionsCreate.mock.calls[0] as [Record<string, unknown>];
    expect(params.subscription_data).toEqual({
      trial_end: 1_780_000_000,
      metadata: { org_id: ORG_ID },
    });
  });

  it("keeps the organization's own trial end when Stripe's matches it to the second", async () => {
    organizationTrialMaybeSingle.mockResolvedValue({
      data: { trial_ends_at: "2026-05-02T23:59:59.400Z" },
      error: null,
    });
    subscriptionsList.mockResolvedValue({
      data: [
        {
          id: "sub_123",
          customer: "cus_123",
          status: "trialing",
          items: { data: [{ price: { id: "price_123" }, quantity: 3 }] },
          cancel_at: null,
          canceled_at: null,
          trial_end: 1_777_766_400,
        },
      ],
    });
    const { syncSubscriptionToDb } = await import("./stripe");

    await syncSubscriptionToDb(ORG_ID);

    expect(organizationUpdate).toHaveBeenCalledWith({
      stripe_customer_id: "cus_123",
      subscription_status: "trialing",
      subscription_seats: 3,
      payment_grace_started_at: null,
    });
    expect(subscriptionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ status: "trialing", trial_end: "2026-05-03T00:00:00.000Z" }),
      { onConflict: "org_id" },
    );
  });

  it("takes Stripe's trial end when it differs from the organization's", async () => {
    organizationTrialMaybeSingle.mockResolvedValue({
      data: { trial_ends_at: "2026-04-30T00:00:00.000Z" },
      error: null,
    });
    subscriptionsList.mockResolvedValue({
      data: [
        {
          id: "sub_123",
          customer: "cus_123",
          status: "trialing",
          items: { data: [{ price: { id: "price_123" }, quantity: 3 }] },
          cancel_at: null,
          canceled_at: null,
          trial_end: 1_777_766_400,
        },
      ],
    });
    const { syncSubscriptionToDb } = await import("./stripe");

    await syncSubscriptionToDb(ORG_ID);

    expect(organizationUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ trial_ends_at: "2026-05-03T00:00:00.000Z" }),
    );
  });

  it("syncs a completed Checkout Session without a webhook", async () => {
    checkoutSessionsRetrieve.mockResolvedValue({
      id: "cs_test_123",
      mode: "subscription",
      status: "complete",
      metadata: { org_id: ORG_ID },
      subscription: {
        id: "sub_123",
        customer: "cus_123",
        status: "trialing",
        metadata: { org_id: ORG_ID },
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
    });
    const { syncCheckoutSessionToDb } = await import("./stripe");

    await syncCheckoutSessionToDb({ from: serviceFrom }, "cs_test_123", ORG_ID, {
      actor: {
        id: "user-1",
        email: "owner@example.com",
      },
    });

    expect(checkoutSessionsRetrieve).toHaveBeenCalledWith("cs_test_123", {
      expand: ["subscription"],
    });
    expect(subscriptionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        org_id: ORG_ID,
        stripe_subscription_id: "sub_123",
        stripe_customer_id: "cus_123",
        status: "trialing",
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
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "billing.subscription_created",
        actor_id: "user-1",
        actor_email: "owner@example.com",
        details: expect.objectContaining({ initiated_by: "checkout_sync" }),
      }),
    );
  });

  it("marks the organization canceled when Stripe no longer has its subscription", async () => {
    subscriptionsList.mockResolvedValue({ data: [] });
    subscriptionMaybeSingle.mockResolvedValue({
      data: { stripe_subscription_id: "sub_gone" },
      error: null,
    });
    const { syncSubscriptionToDb } = await import("./stripe");

    await syncSubscriptionToDb(ORG_ID);

    expect(subscriptionUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "canceled",
      }),
    );
    expect(subscriptionEq).toHaveBeenCalledWith("org_id", ORG_ID);
    expect(organizationUpdate).toHaveBeenCalledWith({
      subscription_status: "canceled",
      subscription_seats: null,
      trial_ends_at: null,
      payment_grace_started_at: null,
    });
    expect(organizationEq).toHaveBeenCalledWith("id", ORG_ID);
    await expectBillingCacheCleared();
  });

  it("leaves a trial alone when the customer never finished checkout", async () => {
    subscriptionsList.mockResolvedValue({ data: [] });
    subscriptionMaybeSingle.mockResolvedValue({ data: null, error: null });
    const { syncSubscriptionToDb } = await import("./stripe");

    await syncSubscriptionToDb(ORG_ID);

    expect(subscriptionUpdate).not.toHaveBeenCalled();
    expect(organizationUpdate).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
  });

  it("keeps the organization's trial end when a trialing subscription names none", async () => {
    subscriptionsList.mockResolvedValue({
      data: [
        {
          id: "sub_123",
          customer: "cus_123",
          status: "trialing",
          items: { data: [{ price: { id: "price_123" }, quantity: 3 }] },
          cancel_at: null,
          canceled_at: null,
          trial_end: null,
        },
      ],
    });
    const { syncSubscriptionToDb } = await import("./stripe");

    await syncSubscriptionToDb(ORG_ID);

    expect(organizationUpdate).toHaveBeenCalledWith({
      stripe_customer_id: "cus_123",
      subscription_status: "trialing",
      subscription_seats: 3,
      payment_grace_started_at: null,
    });
    expect(subscriptionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ status: "trialing", trial_end: null }),
      { onConflict: "org_id" },
    );
  });

  it("finds a live subscription among a customer's ended ones", async () => {
    subscriptionsList.mockResolvedValue({
      data: [
        { id: "sub_old", status: "canceled" },
        { id: "sub_live", status: "past_due" },
      ],
    });
    const { findLiveStripeSubscription } = await import("./stripe");

    await expect(findLiveStripeSubscription("cus_123")).resolves.toBe("sub_live");
    expect(subscriptionsList).toHaveBeenCalledWith({
      customer: "cus_123",
      status: "all",
      limit: 10,
    });
  });

  it("finds nothing when every subscription has ended", async () => {
    subscriptionsList.mockResolvedValue({ data: [{ id: "sub_old", status: "canceled" }] });
    const { findLiveStripeSubscription } = await import("./stripe");

    await expect(findLiveStripeSubscription("cus_123")).resolves.toBeNull();
  });

  it("schedules a subscription cancellation at period end", async () => {
    subscriptionsUpdate.mockResolvedValue({ id: "sub_123" });
    const { scheduleSubscriptionCancellation } = await import("./stripe");

    await scheduleSubscriptionCancellation("sub_123");

    expect(subscriptionsUpdate).toHaveBeenCalledWith("sub_123", {
      cancel_at_period_end: true,
    });
  });
});

describe("createStripeCustomer", () => {
  const customersSearch = vi.fn();
  const customersCreate = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env.STRIPE_SECRET_KEY = "sk_test_mock";
    stripeConstructor.mockImplementation(function () {
      return {
        customers: { search: customersSearch, create: customersCreate },
      };
    });
  });

  afterEach(() => {
    process.env.STRIPE_SECRET_KEY = ORIGINAL_STRIPE_SECRET_KEY;
  });

  it("reuses an existing customer found by org_id metadata instead of creating a duplicate", async () => {
    customersSearch.mockResolvedValue({ data: [{ id: "cus_existing" }] });
    const { createStripeCustomer } = await import("./stripe");

    const result = await createStripeCustomer(ORG_ID, "Acme", "billing@acme.test");

    expect(result).toEqual({ id: "cus_existing" });
    expect(customersSearch).toHaveBeenCalledWith({
      query: `metadata['org_id']:'${ORG_ID}'`,
      limit: 1,
    });
    expect(customersCreate).not.toHaveBeenCalled();
  });

  it("creates a new customer when none exists for the org", async () => {
    customersSearch.mockResolvedValue({ data: [] });
    customersCreate.mockResolvedValue({ id: "cus_new" });
    const { createStripeCustomer } = await import("./stripe");

    const result = await createStripeCustomer(ORG_ID, "Acme", "billing@acme.test");

    expect(result).toEqual({ id: "cus_new" });
    expect(customersCreate).toHaveBeenCalledWith({
      metadata: { org_id: ORG_ID },
      name: "Acme",
      email: "billing@acme.test",
    });
  });
});
