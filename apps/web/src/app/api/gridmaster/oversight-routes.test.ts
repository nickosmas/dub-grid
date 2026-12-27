import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePlatformPermission = vi.fn();
const getServiceClient = vi.fn();
const loadGridmasterOverview = vi.fn();
const loadGridmasterOrgHealth = vi.fn();
const loadGridmasterSecurity = vi.fn();
const loadGridmasterBilling = vi.fn();
const loadGridmasterCompliance = vi.fn();
const loadGridmasterOrgBilling = vi.fn();
const resolveActors = vi.fn();

vi.mock("@/lib/api-auth", () => ({
  requirePlatformPermission: async (req: NextRequest, permission: unknown) => ({
    access: ["owner"],
    ...(await requirePlatformPermission(req, permission)),
  }),
  refusePlatformAction: () => null,
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => getServiceClient(),
}));

vi.mock("@/app/api/gridmaster/_lib/oversight", () => ({
  loadGridmasterOverview: (...args: unknown[]) => loadGridmasterOverview(...args),
  loadGridmasterOrgHealth: (...args: unknown[]) => loadGridmasterOrgHealth(...args),
  loadGridmasterSecurity: (...args: unknown[]) => loadGridmasterSecurity(...args),
  loadGridmasterBilling: (...args: unknown[]) => loadGridmasterBilling(...args),
  loadGridmasterCompliance: (...args: unknown[]) => loadGridmasterCompliance(...args),
  loadGridmasterOrgBilling: (...args: unknown[]) => loadGridmasterOrgBilling(...args),
}));

vi.mock("@/features/gridmaster/server/person-record", () => ({
  resolveActors: (...args: unknown[]) => resolveActors(...args),
}));

vi.mock("@/lib/stripe", () => ({ stripeMode: () => "test" }));

import { GET as getOverview } from "./overview/route";
import { GET as getOrgHealth } from "./org-health/route";
import { GET as getSecurity } from "./security/route";
import { GET as getBilling } from "./billing/route";
import { GET as getCompliance } from "./compliance/route";

const serviceClient = { from: vi.fn() };

describe("gridmaster oversight read APIs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getServiceClient.mockReturnValue(serviceClient);
    requirePlatformPermission.mockResolvedValue({
      user: { id: "gridmaster-user", email: "gm@example.com" },
      session: { access_token: "token" },
    });
    loadGridmasterOverview.mockResolvedValue({ generatedAt: "2026-05-02T00:00:00.000Z" });
    loadGridmasterOrgHealth.mockResolvedValue([]);
    loadGridmasterSecurity.mockResolvedValue({
      generatedAt: "2026-05-02T00:00:00.000Z",
      impersonation: { activeCount: 0, expiredUnendedCount: 0, recent: [] },
    });
    resolveActors.mockResolvedValue({});
    loadGridmasterBilling.mockResolvedValue({ generatedAt: "2026-05-02T00:00:00.000Z" });
    loadGridmasterCompliance.mockResolvedValue({ generatedAt: "2026-05-02T00:00:00.000Z" });
  });

  it("keeps oversight endpoints gridmaster-only", async () => {
    requirePlatformPermission.mockResolvedValueOnce({
      response: NextResponse.json({ error: "Unauthorized" }, { status: 403 }),
    });

    const response = await getOverview(new NextRequest("http://localhost/api/gridmaster/overview"));

    expect(response.status).toBe(403);
    expect(loadGridmasterOverview).not.toHaveBeenCalled();
  });

  it("loads overview, security, billing, and compliance summaries", async () => {
    const responses = await Promise.all([
      getOverview(new NextRequest("http://localhost/api/gridmaster/overview")),
      getSecurity(new NextRequest("http://localhost/api/gridmaster/security")),
      getBilling(new NextRequest("http://localhost/api/gridmaster/billing")),
      getCompliance(new NextRequest("http://localhost/api/gridmaster/compliance")),
    ]);

    expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200]);
    expect(loadGridmasterOverview).toHaveBeenCalledWith(serviceClient);
    expect(loadGridmasterSecurity).toHaveBeenCalledWith(serviceClient);
    expect(loadGridmasterBilling).toHaveBeenCalledWith(serviceClient);
    expect(loadGridmasterCompliance).toHaveBeenCalledWith(serviceClient);
  });

  it("names each impersonated person by email in the security summary", async () => {
    const target = "33333333-3333-4333-8333-333333333333";
    const unknown = "44444444-4444-4444-8444-444444444444";
    loadGridmasterSecurity.mockResolvedValueOnce({
      generatedAt: "2026-05-02T00:00:00.000Z",
      impersonation: {
        activeCount: 0,
        expiredUnendedCount: 0,
        recent: [
          { sessionId: "a", targetUserId: target },
          { sessionId: "b", targetUserId: unknown },
        ],
      },
    });
    resolveActors.mockResolvedValueOnce({ [target]: "staff@example.com" });

    const response = await getSecurity(new NextRequest("http://localhost/api/gridmaster/security"));
    const body = await response.json();

    expect(resolveActors).toHaveBeenCalledWith(serviceClient, [target, unknown]);
    expect(body.impersonation.recent).toEqual([
      { sessionId: "a", targetUserId: target, targetUserEmail: "staff@example.com" },
      { sessionId: "b", targetUserId: unknown, targetUserEmail: null },
    ]);
  });

  it("validates org-health orgId query and passes valid org filters", async () => {
    const invalid = await getOrgHealth(
      new NextRequest("http://localhost/api/gridmaster/org-health?orgId=bad"),
    );
    expect(invalid.status).toBe(400);

    const orgId = "22222222-2222-4222-8222-222222222222";
    const valid = await getOrgHealth(
      new NextRequest(`http://localhost/api/gridmaster/org-health?orgId=${orgId}`),
    );
    expect(valid.status).toBe(200);
    expect(loadGridmasterOrgHealth).toHaveBeenCalledWith(serviceClient, orgId);
  });

  describe("one organization's billing", () => {
    const ORG_ID = "11111111-1111-4111-8111-111111111111";
    const url = (orgId: string) =>
      new NextRequest(`http://localhost/api/gridmaster/billing?orgId=${orgId}`);

    it("returns just that organization, with the Stripe mode for links", async () => {
      loadGridmasterOrgBilling.mockResolvedValueOnce({ orgId: ORG_ID, orgName: "Acme" });

      const response = await getBilling(url(ORG_ID));

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({
        organization: { orgId: ORG_ID, orgName: "Acme" },
        stripeMode: "test",
      });
      expect(loadGridmasterOrgBilling).toHaveBeenCalledWith(serviceClient, ORG_ID);
      expect(loadGridmasterBilling).not.toHaveBeenCalled();
    });

    it("refuses a malformed id and reports an unknown organization", async () => {
      expect((await getBilling(url("not-a-uuid"))).status).toBe(400);
      loadGridmasterOrgBilling.mockResolvedValueOnce(null);
      expect((await getBilling(url(ORG_ID))).status).toBe(404);
    });

    it("stays Gridmaster-only", async () => {
      requirePlatformPermission.mockResolvedValueOnce({
        response: NextResponse.json({ error: "Unauthorized" }, { status: 403 }),
      });

      expect((await getBilling(url(ORG_ID))).status).toBe(403);
      expect(loadGridmasterOrgBilling).not.toHaveBeenCalled();
    });
  });
});
