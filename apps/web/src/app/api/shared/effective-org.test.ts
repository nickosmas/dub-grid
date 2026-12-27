import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAuthenticatedUser = vi.fn();
const serviceFrom = vi.fn();
const serviceRpc = vi.fn();

vi.mock("@/lib/api-auth", () => ({
  requireAuthenticatedUser: (...args: unknown[]) => requireAuthenticatedUser(...args),
  createRequestSupabaseClient: vi.fn(),
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({ from: serviceFrom, rpc: serviceRpc }),
}));

import { resolveEffectiveOrgId } from "./permissions";
import { encodeSandboxCookieValue, SANDBOX_COOKIE_NAME } from "@/lib/sandbox-cookie";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const AUTH_SESSION_ID = "22222222-2222-4222-8222-222222222222";
const SANDBOX_ORG_ID = "33333333-3333-4333-8333-333333333333";
const REAL_ORG_ID = "44444444-4444-4444-8444-444444444444";

function request(cookieSessionId = AUTH_SESSION_ID) {
  const value = encodeSandboxCookieValue({
    sandboxOrgId: SANDBOX_ORG_ID,
    userId: USER_ID,
    sessionId: cookieSessionId,
  });
  return new NextRequest("http://localhost/api/example", {
    headers: { cookie: `${SANDBOX_COOKIE_NAME}=${value}` },
  });
}

function query(data: unknown) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
    maybeSingle: vi.fn(async () => ({ data, error: null })),
  };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.is.mockReturnValue(chain);
  return chain;
}

describe("resolveEffectiveOrgId", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAuthenticatedUser.mockResolvedValue({
      user: { id: USER_ID },
      sessionId: AUTH_SESSION_ID,
    });
  });

  it("uses a live sandbox owned by the verified auth session", async () => {
    const organizationQuery = query({ id: SANDBOX_ORG_ID, sandbox_source_org_id: REAL_ORG_ID });
    const profileQuery = query({ platform_role: null });
    const membershipQuery = query({ org_role: "super_admin" });
    serviceFrom.mockImplementation((table: string) =>
      table === "organizations"
        ? organizationQuery
        : table === "organization_memberships"
          ? membershipQuery
          : profileQuery,
    );

    await expect(resolveEffectiveOrgId(request(), USER_ID, REAL_ORG_ID)).resolves.toBe(
      SANDBOX_ORG_ID,
    );
    expect(organizationQuery.eq).toHaveBeenCalledWith("sandbox_owner_session_id", AUTH_SESSION_ID);
  });

  it("rejects a cookie copied from another auth session before tenant access", async () => {
    await expect(
      resolveEffectiveOrgId(request("55555555-5555-4555-8555-555555555555"), USER_ID, REAL_ORG_ID),
    ).rejects.toThrow("Invalid Test Sandbox session state");
    expect(serviceFrom).not.toHaveBeenCalled();
  });

  it("rejects an owner demoted since entering (F-198)", async () => {
    // The live role in the source organization, then the one the sandbox was made with.
    const memberships = [query({ org_role: "user" }), query({ org_role: "super_admin" })];
    serviceFrom.mockImplementation((table: string) =>
      table === "organizations"
        ? query({ id: SANDBOX_ORG_ID, sandbox_source_org_id: REAL_ORG_ID })
        : table === "organization_memberships"
          ? memberships.shift()
          : query({ platform_role: null }),
    );
    await expect(resolveEffectiveOrgId(request(), USER_ID, REAL_ORG_ID)).rejects.toThrow(
      "Invalid Test Sandbox ownership state",
    );
  });

  it("rejects stale server-side sandbox state instead of falling back to the real tenant", async () => {
    serviceFrom.mockImplementation((table: string) =>
      table === "organizations" ? query(null) : query({ platform_role: null }),
    );
    await expect(resolveEffectiveOrgId(request(), USER_ID, REAL_ORG_ID)).rejects.toThrow(
      "Invalid Test Sandbox ownership state",
    );
  });

  it("sends even the Owner to their own sample organization", async () => {
    serviceRpc.mockResolvedValue({ data: true, error: null });
    serviceFrom.mockImplementation((table: string) =>
      table === "organizations"
        ? query({ id: SANDBOX_ORG_ID, sandbox_source_org_id: null, sandbox_is_sample: true })
        : query({ platform_role: "gridmaster" }),
    );
    await expect(resolveEffectiveOrgId(request(), USER_ID, REAL_ORG_ID)).resolves.toBe(
      SANDBOX_ORG_ID,
    );
  });
});
