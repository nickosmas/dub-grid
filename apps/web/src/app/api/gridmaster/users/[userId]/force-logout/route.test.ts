import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePlatformPermission = vi.fn();
const requireSensitiveActionAuth = vi.fn();
const validateCsrfOrigin = vi.fn();
const requestRpc = vi.fn();
const serviceRpc = vi.fn();
const serviceFrom = vi.fn();
const auditInsert = vi.fn();
const dispatchNotificationEvent = vi.fn();
const endUserSessions = vi.fn();
const after = vi.fn((task: () => unknown) => void task());

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => after(task),
}));

vi.mock("@/lib/api-auth", () => ({
  createRequestSupabaseClient: () => ({
    rpc: requestRpc,
  }),
  platformRpcClient: () => ({
    rpc: requestRpc,
  }),
  requirePlatformPermission: async (req: NextRequest, permission: unknown) => ({
    access: ["owner"],
    ...(await requirePlatformPermission(req, permission)),
  }),
  refusePlatformAction: () => null,
  requireSensitiveActionAuth: (req: NextRequest) => requireSensitiveActionAuth(req),
  // As the real helper: a database STEP_UP_REQUIRED becomes the route's step-up answer.
  stepUpResponseForRefusal: async (
    req: NextRequest,
    error: { message?: string; code?: string } | null,
  ) => {
    if (error?.message !== "STEP_UP_REQUIRED" || error.code !== "42501") return null;
    const assurance = await requireSensitiveActionAuth(req);
    return "response" in assurance ? assurance.response : null;
  },
}));

vi.mock("@/lib/csrf", () => ({
  validateCsrfOrigin: (req: NextRequest) => validateCsrfOrigin(req),
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    rpc: serviceRpc,
    from: serviceFrom,
  }),
}));

vi.mock("@/lib/logger", () => ({
  default: {
    error: vi.fn(),
  },
}));

vi.mock("@/features/notifications/server/events", () => ({
  dispatchNotificationEvent: (...args: unknown[]) => dispatchNotificationEvent(...args),
}));

vi.mock("@/lib/auth/revocation", () => ({
  endUserSessions: (...args: unknown[]) => endUserSessions(...args),
}));

import { POST } from "./route";

const USER_ID = "11111111-1111-4111-8111-111111111111";

function makeRequest() {
  return new NextRequest(`http://localhost/api/gridmaster/users/${USER_ID}/force-logout`, {
    method: "POST",
  });
}

describe("POST /api/gridmaster/users/[userId]/force-logout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    validateCsrfOrigin.mockReturnValue(null);
    requirePlatformPermission.mockResolvedValue({
      user: { id: "gridmaster-user", email: "gm@example.com" },
      session: { access_token: "token" },
    });
    requireSensitiveActionAuth.mockResolvedValue({
      user: { id: "gridmaster-user", email: "gm@example.com" },
      session: { access_token: "fresh-token" },
      claims: { platform_role: "gridmaster" },
    });
    requestRpc.mockResolvedValue({ error: null });
    auditInsert.mockResolvedValue({ error: null });
    dispatchNotificationEvent.mockResolvedValue({ success: true });
    endUserSessions.mockResolvedValue(undefined);
    serviceFrom.mockImplementation((table: string) => {
      if (table === "audit_log") {
        return { insert: auditInsert };
      }
      throw new Error(`Unexpected table: ${table}`);
    });
  });

  it("rejects CSRF failures before gridmaster auth", async () => {
    validateCsrfOrigin.mockReturnValueOnce(
      NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    );

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ userId: USER_ID }),
    });

    expect(response.status).toBe(403);
    expect(requireSensitiveActionAuth).not.toHaveBeenCalled();
    expect(requirePlatformPermission).not.toHaveBeenCalled();
    expect(requestRpc).not.toHaveBeenCalled();
    expect(serviceRpc).not.toHaveBeenCalled();
  });

  it("returns STEP_UP_REQUIRED before resolving a target or revoking sessions", async () => {
    requireSensitiveActionAuth.mockResolvedValueOnce({
      response: NextResponse.json(
        { error: "Confirm your identity.", code: "STEP_UP_REQUIRED", method: "totp" },
        { status: 403 },
      ),
    });

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ userId: USER_ID }),
    });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ code: "STEP_UP_REQUIRED" });
    expect(requestRpc).not.toHaveBeenCalled();
    expect(endUserSessions).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
  });

  // The route's check passed and the proof lapsed before the database's (055).
  it("answers a database refusal for lapsed proof with the step-up prompt", async () => {
    requestRpc.mockResolvedValueOnce({
      data: null,
      error: { message: "STEP_UP_REQUIRED", code: "42501" },
    });
    requireSensitiveActionAuth
      .mockResolvedValueOnce({ user: { id: "gridmaster-user" } })
      .mockResolvedValueOnce({
        response: NextResponse.json(
          { error: "Confirm your identity.", code: "STEP_UP_REQUIRED", method: "totp" },
          { status: 403 },
        ),
      });

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ userId: USER_ID }),
    });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ code: "STEP_UP_REQUIRED" });
    expect(endUserSessions).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
  });

  it("rejects non-gridmaster sessions before parameter validation", async () => {
    requirePlatformPermission.mockResolvedValueOnce({
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ userId: "not-a-uuid" }),
    });

    expect(response.status).toBe(403);
    expect(requestRpc).not.toHaveBeenCalled();
    expect(serviceRpc).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
  });

  it("validates the user id before mutating", async () => {
    const response = await POST(makeRequest(), {
      params: Promise.resolve({ userId: "not-a-uuid" }),
    });

    expect(response.status).toBe(400);
    expect(requestRpc).not.toHaveBeenCalled();
    expect(serviceRpc).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
  });

  it("reports a failure to end the sessions instead of claiming the sign-out", async () => {
    endUserSessions.mockRejectedValueOnce(new Error("auth schema down"));

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ userId: USER_ID }),
    });

    expect(response.status).toBe(500);
    expect(auditInsert).not.toHaveBeenCalled();
    expect(dispatchNotificationEvent).not.toHaveBeenCalled();
  });

  // Ending every session would sign the Gridmaster out of the one they are
  // using, and the SQL function deletes the rows a keep-one sign-out would
  // list, leaving their other devices' tokens valid (41b1/F-08).
  it("refuses a Gridmaster's force-logout of their own account", async () => {
    const selfId = "22222222-2222-4222-8222-222222222222";
    requirePlatformPermission.mockResolvedValueOnce({
      user: { id: selfId, email: "gm@example.com" },
      session: { access_token: "token" },
    });

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ userId: selfId }),
    });

    expect(response.status).toBe(400);
    expect(requestRpc).not.toHaveBeenCalled();
    expect(endUserSessions).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
  });

  it("refuses self however the id is cased", async () => {
    const selfId = "22222222-aaaa-4aaa-8aaa-222222222222";
    requirePlatformPermission.mockResolvedValueOnce({
      user: { id: selfId, email: "gm@example.com" },
      session: { access_token: "token" },
    });

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ userId: selfId.toUpperCase() }),
    });

    expect(response.status).toBe(400);
    expect(requestRpc).not.toHaveBeenCalled();
  });

  it("forces logout and writes a platform audit event", async () => {
    const response = await POST(makeRequest(), {
      params: Promise.resolve({ userId: USER_ID }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true });
    expect(requestRpc).toHaveBeenCalledWith("force_logout_user", {
      p_target_user_id: USER_ID,
    });
    expect(endUserSessions).toHaveBeenCalledWith(USER_ID);
    expect(serviceRpc).not.toHaveBeenCalled();
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        org_id: null,
        actor_id: "gridmaster-user",
        actor_email: "gm@example.com",
        action: "user.force_logout",
        resource_type: "user",
        resource_id: USER_ID,
        details: expect.objectContaining({
          initiated_by: "gridmaster",
          targetUserId: USER_ID,
        }),
      }),
    );
    // Kept alive past the response, and about the sign-in rather than the
    // organization the target last switched to.
    expect(after).toHaveBeenCalledTimes(1);
    expect(dispatchNotificationEvent).toHaveBeenCalledWith("gridmaster-user", {
      action: "security_session_revoked",
      orgId: null,
      targetUserId: USER_ID,
      initiatedBy: "gridmaster",
      deviceLabel: null,
    });
  });
});
