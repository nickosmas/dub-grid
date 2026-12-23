import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireOrgPermissions = vi.fn();
const rpc = vi.fn();
vi.mock("@/app/api/shared/permissions", () => ({
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
}));
vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: () => null }));

import { POST } from "./route";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const EFFECTIVE_ORG_ID = "22222222-2222-4222-8222-222222222222";
const post = (body: unknown) =>
  POST(
    new NextRequest("http://localhost/api/onboarding/guides", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );

describe("POST /api/onboarding/guides", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.mockResolvedValue({ error: null });
    requireOrgPermissions.mockResolvedValue({ orgId: EFFECTIVE_ORG_ID, userClient: { rpc } });
  });

  it("records the guide for the effective organization", async () => {
    expect((await post({ orgId: ORG_ID, guide: "schedule-tour" })).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("complete_tooltip_tour", {
      p_org_id: EFFECTIVE_ORG_ID,
      p_page_key: "schedule-tour",
    });
  });

  it("refuses a guide that doesn't exist", async () => {
    expect((await post({ orgId: ORG_ID, guide: "anything" })).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("returns the permission check's refusal", async () => {
    requireOrgPermissions.mockResolvedValue({
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });
    expect((await post({ orgId: ORG_ID, guide: "schedule-tour" })).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });
});
