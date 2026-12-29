import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const validateCsrfOrigin = vi.fn();
const billingOff = vi.fn();
vi.mock("@/lib/billing-policy", () => ({
  refuseWhileBillingOff: () => billingOff(),
}));
const requireOrgPermissions = vi.fn();
const serviceFrom = vi.fn();
const organizationSingle = vi.fn();
const organizationMembershipSelect = vi.fn();
const employeeSelect = vi.fn();
const superAdminMaybeSingle = vi.fn();
const seatCountEq = vi.fn();
const organizationUpdate = vi.fn();
const organizationUpdateEq = vi.fn();
const getUserById = vi.fn();
const createCheckoutSession = vi.fn();
const createStripeCustomer = vi.fn();
const findLiveStripeSubscription = vi.fn();
const expireOpenCheckoutSessions = vi.fn();
const subscriptionMaybeSingle = vi.fn();
const checkRateLimit = vi.fn();

vi.mock("@/lib/csrf", () => ({
  validateCsrfOrigin: (req: NextRequest) => validateCsrfOrigin(req),
}));

vi.mock("@/app/api/shared/permissions", () => ({
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
}));

vi.mock("@/lib/stripe", () => ({
  createCheckoutSession: (...args: unknown[]) => createCheckoutSession(...args),
  createStripeCustomer: (...args: unknown[]) => createStripeCustomer(...args),
  findLiveStripeSubscription: (...args: unknown[]) => findLiveStripeSubscription(...args),
  expireOpenCheckoutSessions: (...args: unknown[]) => expireOpenCheckoutSessions(...args),
  requireStripeEnabled: async () => null,
}));

vi.mock("@/lib/rate-limit", () => ({
  apiLimiter: {},
  checkRateLimit: (...args: unknown[]) => checkRateLimit(...args),
}));

vi.mock("@/lib/logger", () => ({
  default: {
    error: vi.fn(),
  },
}));

vi.mock("@/lib/sentry", () => ({
  captureException: vi.fn(),
}));

import { POST } from "./route";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const ORIGINAL_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;

function makeRequest(body: unknown) {
  return new NextRequest("http://localhost/api/stripe/create-checkout", {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

/** Answers `mock` as one page of an ordered, paged read. */
function paged(mock: () => unknown) {
  return () => ({ order: () => ({ range: () => mock() }) });
}

describe("POST /api/stripe/create-checkout", () => {
  afterEach(() => {
    process.env.NEXT_PUBLIC_SITE_URL = ORIGINAL_SITE_URL;
  });

  beforeEach(() => {
    vi.clearAllMocks();
    billingOff.mockResolvedValue(null);
    process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
    validateCsrfOrigin.mockReturnValue(null);
    organizationSingle.mockResolvedValue({
      data: {
        id: ORG_ID,
        name: "Acme Health",
        stripe_customer_id: "cus_123",
      },
      error: null,
    });
    superAdminMaybeSingle.mockResolvedValue({
      data: { user_id: "super-admin-user" },
      error: null,
    });
    seatCountEq.mockResolvedValue({
      data: [
        { id: 1, status: "active", archived_at: null, user_id: "linked-user" },
        { id: 2, status: "active", archived_at: null, user_id: null },
        { id: 3, status: "active", archived_at: null, user_id: null },
        { id: 4, status: "active", archived_at: null, user_id: null },
        { id: 5, status: "active", archived_at: null, user_id: null },
        { id: 6, status: "active", archived_at: null, user_id: null },
        { id: 7, status: "inactive", archived_at: null, user_id: null },
      ],
      error: null,
    });
    organizationMembershipSelect.mockImplementation((columns: string) => {
      if (columns === "user_id" || columns === "user_id, org_role") {
        const is = vi.fn(() => ({
          limit: vi.fn(() => ({
            maybeSingle: superAdminMaybeSingle,
          })),
        }));
        return {
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              is,
            })),
            is: paged(() =>
              Promise.resolve({
                data: [{ user_id: "linked-user" }, { user_id: "management-only-user" }],
                error: null,
              }),
            ),
          })),
        };
      }
    });
    employeeSelect.mockReturnValue({
      eq: paged(seatCountEq),
    });
    organizationUpdateEq.mockResolvedValue({ error: null });
    organizationUpdate.mockReturnValue({ eq: organizationUpdateEq });
    getUserById.mockResolvedValue({
      data: { user: { email: "owner@example.com" } },
      error: null,
    });
    serviceFrom.mockImplementation((table: string) => {
      if (table === "organizations") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: organizationSingle,
            })),
          })),
          update: organizationUpdate,
        };
      }
      if (table === "organization_memberships") {
        return { select: organizationMembershipSelect };
      }
      if (table === "employees") {
        return { select: employeeSelect };
      }
      if (table === "subscriptions") {
        return {
          select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: subscriptionMaybeSingle })) })),
        };
      }
      if (table === "profiles") {
        // The internal-account lookup behind the seat count.
        return { select: () => ({ eq: async () => ({ data: [], error: null }) }) };
      }
      throw new Error(`Unexpected table: ${table}`);
    });
    requireOrgPermissions.mockResolvedValue({
      actor: { id: "user-1", email: "actor@example.com" },
      orgId: ORG_ID,
      permissions: { isGridmaster: false, isSuperAdmin: true },
      serviceClient: {
        from: serviceFrom,
        auth: { admin: { getUserById } },
      },
      userClient: { from: vi.fn() },
    });
    createCheckoutSession.mockResolvedValue({
      url: "https://checkout.stripe.com/session",
    });
    createStripeCustomer.mockResolvedValue({ id: "cus_created" });
    findLiveStripeSubscription.mockResolvedValue(null);
    subscriptionMaybeSingle.mockResolvedValue({ data: null, error: null });
    checkRateLimit.mockResolvedValue({ limited: false });
  });

  it("closes a checkout left open elsewhere before looking for a subscription (F-317)", async () => {
    const order: string[] = [];
    expireOpenCheckoutSessions.mockImplementationOnce(async () => void order.push("expire"));
    findLiveStripeSubscription.mockImplementationOnce(async () => {
      order.push("look");
      return "sub_live";
    });

    const response = await POST(
      makeRequest({ orgId: ORG_ID, returnUrl: "http://localhost:3000/settings" }),
    );

    expect(response.status).toBe(409);
    expect(order).toEqual(["expire", "look"]);
    expect(expireOpenCheckoutSessions).toHaveBeenCalledWith("cus_123");
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("uses super-admin or gridmaster org permissions before checkout", async () => {
    await POST(
      makeRequest({
        orgId: ORG_ID,
        returnUrl: "http://localhost:3000/settings?section=org-billing",
      }),
    );

    expect(requireOrgPermissions).toHaveBeenCalledWith(
      expect.any(NextRequest),
      ORG_ID,
      expect.any(Function),
      { allowLockedOrganization: true, allowDuringSetup: true },
    );
    const isAllowed = requireOrgPermissions.mock.calls[0][2];
    expect(isAllowed({ isGridmaster: false, isSuperAdmin: true })).toBe(true);
    expect(isAllowed({ isGridmaster: true, isSuperAdmin: false })).toBe(true);
    expect(isAllowed({ isGridmaster: false, isSuperAdmin: false })).toBe(false);
    expect(createCheckoutSession).toHaveBeenCalledWith(
      "cus_123",
      ORG_ID,
      7,
      "http://localhost:3000/settings?section=org-billing",
      null,
    );
  });

  it("refuses checkout while billing is off for the platform", async () => {
    billingOff.mockResolvedValueOnce(
      NextResponse.json({ error: "Billing is turned off." }, { status: 503 }),
    );

    const response = await POST(
      makeRequest({ orgId: ORG_ID, returnUrl: "http://localhost:3000/settings" }),
    );

    expect(response.status).toBe(503);
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("does not create checkout when org permissions fail", async () => {
    requireOrgPermissions.mockResolvedValueOnce({
      response: NextResponse.json({ error: "Insufficient permissions" }, { status: 403 }),
    });

    const response = await POST(
      makeRequest({
        orgId: ORG_ID,
        returnUrl: "http://localhost:3000/settings?section=org-billing",
      }),
    );

    expect(response.status).toBe(403);
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("rate limits checkout creation after permissions pass", async () => {
    checkRateLimit.mockResolvedValueOnce({
      limited: true,
      reset: Date.now() + 30_000,
    });

    const response = await POST(
      makeRequest({
        orgId: ORG_ID,
        returnUrl: "http://localhost:3000/settings?section=org-billing",
      }),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("30");
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("rejects return URLs outside the configured site origin", async () => {
    const response = await POST(
      makeRequest({
        orgId: ORG_ID,
        returnUrl: "https://evil.example/settings?section=org-billing",
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "That link looks wrong. Start again from your billing settings.",
    });
    expect(requireOrgPermissions).not.toHaveBeenCalled();
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("allows the CSRF-validated request origin when NEXT_PUBLIC_SITE_URL is missing locally", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = "";

    const response = await POST(
      makeRequest({
        orgId: ORG_ID,
        returnUrl: "http://localhost:3000/settings?section=org-billing",
      }),
    );

    expect(response.status).toBe(200);
    expect(createCheckoutSession).toHaveBeenCalledWith(
      "cus_123",
      ORG_ID,
      7,
      "http://localhost:3000/settings?section=org-billing",
      null,
    );
  });

  it("creates a Stripe customer with a real billing contact email and directory seat count", async () => {
    organizationSingle.mockResolvedValueOnce({
      data: {
        id: ORG_ID,
        name: "Acme Health",
        stripe_customer_id: null,
      },
      error: null,
    });

    const response = await POST(
      makeRequest({
        orgId: ORG_ID,
        returnUrl: "http://localhost:3000/settings?section=org-billing",
      }),
    );

    expect(response.status).toBe(200);
    expect(getUserById).toHaveBeenCalledWith("super-admin-user");
    expect(createStripeCustomer).toHaveBeenCalledWith(ORG_ID, "Acme Health", "owner@example.com");
    expect(organizationUpdate).toHaveBeenCalledWith({
      stripe_customer_id: "cus_created",
    });
    expect(createCheckoutSession).toHaveBeenCalledWith(
      "cus_created",
      ORG_ID,
      7,
      "http://localhost:3000/settings?section=org-billing",
      null,
    );
  });

  it("refuses a second checkout while the recorded subscription is live", async () => {
    subscriptionMaybeSingle.mockResolvedValueOnce({ data: { status: "past_due" }, error: null });

    const response = await POST(
      makeRequest({
        orgId: ORG_ID,
        returnUrl: "http://localhost:3000/settings?section=org-billing",
      }),
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: "Your organization already has a subscription. Use Manage billing to change it.",
    });
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("refuses a second checkout when Stripe has a live subscription we haven't recorded", async () => {
    findLiveStripeSubscription.mockResolvedValueOnce("sub_live");

    const response = await POST(
      makeRequest({
        orgId: ORG_ID,
        returnUrl: "http://localhost:3000/settings?section=org-billing",
      }),
    );

    expect(response.status).toBe(409);
    expect(findLiveStripeSubscription).toHaveBeenCalledWith("cus_123");
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("keeps the rest of a running trial as Stripe's trial", async () => {
    const trialEndsAt = new Date(Date.now() + 10 * 86_400_000).toISOString();
    organizationSingle.mockResolvedValueOnce({
      data: {
        id: ORG_ID,
        name: "Acme Health",
        stripe_customer_id: "cus_123",
        subscription_status: "trialing",
        trial_ends_at: trialEndsAt,
        billing_paused_at: null,
      },
      error: null,
    });

    const response = await POST(
      makeRequest({
        orgId: ORG_ID,
        returnUrl: "http://localhost:3000/settings?section=org-billing",
      }),
    );

    expect(response.status).toBe(200);
    expect(createCheckoutSession).toHaveBeenCalledWith(
      "cus_123",
      ORG_ID,
      7,
      "http://localhost:3000/settings?section=org-billing",
      Math.ceil(Date.parse(trialEndsAt) / 1000),
    );
  });

  it("charges at once when less than two days of the trial are left", async () => {
    organizationSingle.mockResolvedValueOnce({
      data: {
        id: ORG_ID,
        name: "Acme Health",
        stripe_customer_id: "cus_123",
        subscription_status: "trialing",
        trial_ends_at: new Date(Date.now() + 47 * 3_600_000).toISOString(),
        billing_paused_at: null,
      },
      error: null,
    });

    await POST(
      makeRequest({
        orgId: ORG_ID,
        returnUrl: "http://localhost:3000/settings?section=org-billing",
      }),
    );

    expect(createCheckoutSession).toHaveBeenCalledWith(
      "cus_123",
      ORG_ID,
      7,
      "http://localhost:3000/settings?section=org-billing",
      null,
    );
  });

  it("refuses checkout while billing is paused", async () => {
    organizationSingle.mockResolvedValueOnce({
      data: {
        id: ORG_ID,
        name: "Acme Health",
        stripe_customer_id: "cus_123",
        subscription_status: "trialing",
        trial_ends_at: new Date(Date.now() + 10 * 86_400_000).toISOString(),
        billing_paused_at: "2026-10-01T00:00:00Z",
      },
      error: null,
    });

    const response = await POST(
      makeRequest({
        orgId: ORG_ID,
        returnUrl: "http://localhost:3000/settings?section=org-billing",
      }),
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: "Billing is paused. You can start a subscription once it resumes.",
    });
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("lets an organization whose subscription ended subscribe again", async () => {
    subscriptionMaybeSingle.mockResolvedValueOnce({ data: { status: "canceled" }, error: null });

    const response = await POST(
      makeRequest({
        orgId: ORG_ID,
        returnUrl: "http://localhost:3000/settings?section=org-billing",
      }),
    );

    expect(response.status).toBe(200);
    expect(createCheckoutSession).toHaveBeenCalledWith(
      "cus_123",
      ORG_ID,
      7,
      "http://localhost:3000/settings?section=org-billing",
      null,
    );
  });
});
