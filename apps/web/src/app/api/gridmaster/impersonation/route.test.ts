import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePlatformPermission = vi.fn();
const validateCsrfOrigin = vi.fn();
const requestRpc = vi.fn();
const serviceRpc = vi.fn();
const serviceFrom = vi.fn();
const auditInsert = vi.fn();
const impersonationRow = vi.fn();
const scheduleImpersonationNotice = vi.fn();
const requireSensitiveActionAuth = vi.fn();

vi.mock("@/app/api/gridmaster/_lib/impersonation-notice", () => ({
  scheduleImpersonationNotice: (...args: unknown[]) => scheduleImpersonationNotice(...args),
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

import { GET, POST } from "./route";

const TARGET_USER_ID = "11111111-1111-4111-8111-111111111111";
const ORG_ID = "22222222-2222-4222-8222-222222222222";
const SESSION_ID = "33333333-3333-4333-8333-333333333333";

function makePostRequest(body: unknown) {
  return new NextRequest("http://localhost/api/gridmaster/impersonation", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

describe("GET /api/gridmaster/impersonation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePlatformPermission.mockResolvedValue({
      user: { id: "gridmaster-user", email: "gm@example.com" },
      session: { access_token: "token" },
    });
    requestRpc.mockResolvedValue({
      data: [
        {
          session_id: SESSION_ID,
          gridmaster_id: "gridmaster-user",
          gridmaster_email: "gm@example.com",
          target_user_id: TARGET_USER_ID,
          target_email: "user@example.com",
          target_org_id: ORG_ID,
          target_org_name: "Arden Wood",
          justification: "Need support investigation",
          ip_address: null,
          user_agent: "vitest",
          created_at: "2026-05-01T15:00:00.000Z",
          ended_at: null,
          end_reason: null,
          expires_at: "2026-05-01T17:00:00.000Z",
        },
      ],
      error: null,
    });
  });

  it("rejects non-gridmaster sessions before loading history", async () => {
    requirePlatformPermission.mockResolvedValueOnce({
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET(new NextRequest("http://localhost/api/gridmaster/impersonation"));

    expect(response.status).toBe(403);
    expect(requestRpc).not.toHaveBeenCalled();
    expect(serviceRpc).not.toHaveBeenCalled();
  });

  it("loads history with the authenticated request client", async () => {
    const response = await GET(
      new NextRequest("http://localhost/api/gridmaster/impersonation?limit=25"),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      entries: [
        {
          sessionId: SESSION_ID,
          gridmasterId: "gridmaster-user",
          gridmasterEmail: "gm@example.com",
          targetUserId: TARGET_USER_ID,
          targetEmail: "user@example.com",
          targetOrgId: ORG_ID,
          targetOrgName: "Arden Wood",
          justification: "Need support investigation",
          ipAddress: null,
          userAgent: "vitest",
          createdAt: "2026-05-01T15:00:00.000Z",
          endedAt: null,
          endReason: null,
          expiresAt: "2026-05-01T17:00:00.000Z",
        },
      ],
    });
    expect(requestRpc).toHaveBeenCalledWith("get_impersonation_history", {
      p_limit: 25,
      p_offset: 0,
    });
    expect(serviceRpc).not.toHaveBeenCalled();
  });

  it("reads one organization's history when asked for it", async () => {
    const filters: unknown[][] = [];
    serviceFrom.mockImplementation((table: string) => {
      const row = {
        session_id: SESSION_ID,
        gridmaster_id: "gridmaster-user",
        target_user_id: TARGET_USER_ID,
        justification: "Support",
        created_at: "2026-05-01T15:00:00.000Z",
        expires_at: "2026-05-01T17:00:00.000Z",
      };
      const chain: Record<string, unknown> = {
        select: () => chain,
        order: () => chain,
        in: async () => ({ data: [], error: null }),
        eq: (...args: unknown[]) => (filters.push([table, ...args]), chain),
        range: async (...args: unknown[]) => (
          filters.push([table, ...args]),
          { data: [row], error: null }
        ),
        maybeSingle: async () => ({ data: { name: "Calm Haven" }, error: null }),
      };
      return chain;
    });
    serviceRpc.mockResolvedValue({
      data: [{ id: TARGET_USER_ID, email: "user@example.com" }],
      error: null,
    });

    const response = await GET(
      new NextRequest(
        `http://localhost/api/gridmaster/impersonation?limit=25&offset=25&orgId=${ORG_ID}`,
      ),
    );

    expect((await response.json()).entries).toEqual([
      expect.objectContaining({
        targetOrgId: ORG_ID,
        targetOrgName: "Calm Haven",
        targetEmail: "user@example.com",
        gridmasterEmail: "Unknown account",
      }),
    ]);
    expect(filters).toEqual([
      ["impersonation_sessions", "target_org_id", ORG_ID],
      ["impersonation_sessions", 25, 49],
      ["organizations", "id", ORG_ID],
    ]);
    expect(requestRpc).not.toHaveBeenCalled();
  });

  it("refuses an organization that is not an id", async () => {
    const response = await GET(
      new NextRequest("http://localhost/api/gridmaster/impersonation?orgId=nope"),
    );
    expect(response.status).toBe(400);
    expect(requestRpc).not.toHaveBeenCalled();
  });
});

describe("POST /api/gridmaster/impersonation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    validateCsrfOrigin.mockReturnValue(null);
    requirePlatformPermission.mockResolvedValue({
      user: { id: "gridmaster-user", email: "gm@example.com" },
      session: { access_token: "token" },
    });
    auditInsert.mockResolvedValue({ error: null });
    impersonationRow.mockResolvedValue({
      data: { target_user_id: TARGET_USER_ID, target_org_id: ORG_ID, ended_at: null },
      error: null,
    });
    requireSensitiveActionAuth.mockResolvedValue({ user: { id: "gridmaster-user" } });
    serviceFrom.mockImplementation((table: string) => {
      if (table === "audit_log") {
        return { insert: auditInsert };
      }
      if (table === "impersonation_sessions") {
        const query = {
          select: () => query,
          eq: () => query,
          maybeSingle: () => impersonationRow(),
        };
        return query;
      }
      throw new Error(`Unexpected table: ${table}`);
    });
  });

  it("rejects CSRF failures before gridmaster auth", async () => {
    validateCsrfOrigin.mockReturnValueOnce(
      NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    );

    const response = await POST(
      makePostRequest({
        action: "start",
        targetUserId: TARGET_USER_ID,
        justification: "Need support investigation",
      }),
    );

    expect(response.status).toBe(403);
    expect(requirePlatformPermission).not.toHaveBeenCalled();
    expect(requestRpc).not.toHaveBeenCalled();
    expect(serviceRpc).not.toHaveBeenCalled();
  });

  it("rejects non-gridmaster sessions before validation", async () => {
    requirePlatformPermission.mockResolvedValueOnce({
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await POST(makePostRequest({ action: "bogus" }));

    expect(response.status).toBe(403);
    expect(requestRpc).not.toHaveBeenCalled();
    expect(serviceRpc).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
  });

  it("validates start input before mutating", async () => {
    const response = await POST(
      makePostRequest({
        action: "start",
        targetUserId: TARGET_USER_ID,
        justification: "short",
      }),
    );

    expect(response.status).toBe(400);
    expect(requestRpc).not.toHaveBeenCalled();
    expect(serviceRpc).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
  });

  it("starts impersonation and leaves the audit row to start_impersonation", async () => {
    requestRpc.mockResolvedValueOnce({
      data: {
        session_id: SESSION_ID,
        expires_at: "2026-05-01T17:00:00.000Z",
      },
      error: null,
    });

    const response = await POST(
      makePostRequest({
        action: "start",
        targetUserId: TARGET_USER_ID,
        targetOrgId: ORG_ID,
        justification: "Need support investigation",
        userAgent: "vitest",
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      sessionId: SESSION_ID,
      expiresAt: "2026-05-01T17:00:00.000Z",
    });
    expect(requestRpc).toHaveBeenCalledWith("start_impersonation", {
      p_target_user_id: TARGET_USER_ID,
      p_justification: "Need support investigation",
      p_ip_address: null,
      p_user_agent: "vitest",
      p_target_org_id: ORG_ID,
    });
    expect(serviceRpc).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
  });

  it("answers an already-active session with 409 and the RPC's own message", async () => {
    const message =
      "Cannot start a new impersonation while another session is active. End the current session first.";
    requestRpc.mockResolvedValue({ data: null, error: { message } });

    const response = await POST(
      makePostRequest({
        action: "start",
        targetUserId: TARGET_USER_ID,
        justification: "Need support investigation",
        targetOrgId: ORG_ID,
      }),
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: message });
    expect(auditInsert).not.toHaveBeenCalled();
    expect(scheduleImpersonationNotice).not.toHaveBeenCalled();
  });

  it("rejects an end reason outside the constraint before calling the RPC", async () => {
    const response = await POST(
      makePostRequest({ action: "end", sessionId: SESSION_ID, reason: "probe" }),
    );

    expect(response.status).toBe(400);
    expect(requestRpc).not.toHaveBeenCalled();
  });

  it("ends a session with a constraint-listed reason", async () => {
    requestRpc.mockResolvedValue({ data: true, error: null });

    const response = await POST(
      makePostRequest({ action: "end", sessionId: SESSION_ID, reason: "expired" }),
    );

    expect(response.status).toBe(200);
    expect(requestRpc).toHaveBeenCalledWith("end_impersonation", {
      p_session_id: SESSION_ID,
      p_reason: "expired",
    });
  });

  // The middleware's escape is the only navigation end, and the RPC records it.
  it("refuses a navigation end, which would be recorded twice", async () => {
    const response = await POST(
      makePostRequest({ action: "end", sessionId: SESSION_ID, reason: "navigation" }),
    );

    expect(response.status).toBe(400);
    expect(requestRpc).not.toHaveBeenCalled();
  });

  // The request used to name the organization (41c2).
  it("records the end against the session's organization, not the request's", async () => {
    requestRpc.mockResolvedValue({ data: null, error: null });

    await POST(
      makePostRequest({
        action: "end",
        sessionId: SESSION_ID,
        targetOrgId: "99999999-9999-4999-8999-999999999999",
      }),
    );

    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({ action: "impersonation.ended", org_id: ORG_ID }),
    );
    // The server sends the end notice itself, once, for a real end (41c3).
    expect(scheduleImpersonationNotice).toHaveBeenCalledExactlyOnceWith({
      kind: "end",
      targetUserId: TARGET_USER_ID,
      targetOrgId: ORG_ID,
    });
  });

  it.each([
    [
      "start",
      {
        action: "start",
        targetUserId: TARGET_USER_ID,
        justification: "Need support investigation",
      },
    ],
    ["end", { action: "end", sessionId: SESSION_ID }],
  ])("sends no notice when the %s RPC fails", async (_label, body) => {
    requestRpc.mockResolvedValue({ data: null, error: { message: "database unavailable" } });

    const response = await POST(makePostRequest(body));

    expect(response.status).toBe(500);
    expect(scheduleImpersonationNotice).not.toHaveBeenCalled();
  });

  // A retry after a failed audit write finds the session ended, so the notice
  // must already be on its way.
  it("still tells the person when recording the end fails", async () => {
    requestRpc.mockResolvedValue({ data: null, error: null });
    auditInsert.mockResolvedValue({ error: { message: "audit down" } });

    const response = await POST(makePostRequest({ action: "end", sessionId: SESSION_ID }));

    expect(response.status).toBe(500);
    expect(scheduleImpersonationNotice).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "end", targetUserId: TARGET_USER_ID }),
    );
  });

  it("records and announces nothing when a concurrent end got there first (F-26)", async () => {
    requestRpc.mockResolvedValue({ data: false, error: null });

    const response = await POST(makePostRequest({ action: "end", sessionId: SESSION_ID }));

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "That viewing session has already ended." });
    expect(auditInsert).not.toHaveBeenCalled();
    expect(scheduleImpersonationNotice).not.toHaveBeenCalled();
  });

  it.each([
    ["already ended", { target_org_id: ORG_ID, ended_at: "2026-05-01T16:00:00.000Z" }],
    ["not this Gridmaster's", null],
  ])("records nothing for a session that is %s", async (_label, row) => {
    impersonationRow.mockResolvedValue({ data: row, error: null });

    const response = await POST(makePostRequest({ action: "end", sessionId: SESSION_ID }));

    expect(response.status).toBe(404);
    expect(requestRpc).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
    expect(scheduleImpersonationNotice).not.toHaveBeenCalled();
  });

  it("still starts when the session row cannot be read back", async () => {
    requestRpc.mockResolvedValueOnce({
      data: { session_id: SESSION_ID, expires_at: "2026-05-01T17:00:00.000Z" },
      error: null,
    });
    impersonationRow.mockResolvedValueOnce({ data: null, error: new Error("read failed") });

    const response = await POST(
      makePostRequest({
        action: "start",
        targetUserId: TARGET_USER_ID,
        justification: "Need support investigation",
      }),
    );

    expect(response.status).toBe(200);
    expect(scheduleImpersonationNotice).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "start", targetOrgId: null }),
    );
  });

  it("announces a start in the organization the session landed in", async () => {
    requestRpc.mockResolvedValueOnce({
      data: { session_id: SESSION_ID, expires_at: "2026-05-01T17:00:00.000Z" },
      error: null,
    });

    await POST(
      makePostRequest({
        action: "start",
        targetUserId: TARGET_USER_ID,
        justification: "Need support investigation",
      }),
    );

    expect(scheduleImpersonationNotice).toHaveBeenCalledExactlyOnceWith({
      kind: "start",
      targetUserId: TARGET_USER_ID,
      targetOrgId: ORG_ID,
      expiresAt: "2026-05-01T17:00:00.000Z",
    });
  });

  describe("fresh proof (41d7, F-75)", () => {
    const staleSession = () => ({
      response: NextResponse.json(
        { code: "STEP_UP_REQUIRED", method: "password", error: "Confirm your identity." },
        { status: 403 },
      ),
    });

    it("starts nothing on a stale session", async () => {
      requireSensitiveActionAuth.mockResolvedValueOnce(staleSession());

      const response = await POST(
        makePostRequest({
          action: "start",
          targetUserId: TARGET_USER_ID,
          targetOrgId: ORG_ID,
          justification: "Need support investigation",
        }),
      );

      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toMatchObject({ code: "STEP_UP_REQUIRED" });
      expect(requestRpc).not.toHaveBeenCalled();
      expect(scheduleImpersonationNotice).not.toHaveBeenCalled();
      expect(auditInsert).not.toHaveBeenCalled();
    });

    it("answers a database refusal with the step-up prompt", async () => {
      requestRpc.mockResolvedValueOnce({
        data: null,
        error: { message: "STEP_UP_REQUIRED", code: "42501" },
      });
      requireSensitiveActionAuth
        .mockResolvedValueOnce({ user: { id: "gridmaster-user" } })
        .mockResolvedValueOnce(staleSession());

      const response = await POST(
        makePostRequest({
          action: "start",
          targetUserId: TARGET_USER_ID,
          targetOrgId: ORG_ID,
          justification: "Need support investigation",
        }),
      );

      expect(response.status).toBe(403);
      expect(scheduleImpersonationNotice).not.toHaveBeenCalled();
    });

    it("checks fresh proof alongside the Gridmaster check", async () => {
      let answerGridmaster: (value: unknown) => void = () => {};
      requirePlatformPermission.mockReturnValueOnce(
        new Promise((resolve) => {
          answerGridmaster = resolve;
        }),
      );
      requireSensitiveActionAuth.mockResolvedValueOnce(staleSession());

      const pending = POST(
        makePostRequest({
          action: "start",
          targetUserId: TARGET_USER_ID,
          targetOrgId: ORG_ID,
          justification: "Need support investigation",
        }),
      );
      await vi.waitFor(() => expect(requireSensitiveActionAuth).toHaveBeenCalledOnce());
      answerGridmaster({ response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
      const response = await pending;

      // The Gridmaster refusal still answers first.
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({ error: "Forbidden" });
      expect(requestRpc).not.toHaveBeenCalled();
    });

    it("asks for no fresh proof on invalid start input", async () => {
      const response = await POST(
        makePostRequest({ action: "start", targetUserId: TARGET_USER_ID, justification: "short" }),
      );

      expect(response.status).toBe(400);
      expect(requireSensitiveActionAuth).not.toHaveBeenCalled();
    });

    it("ends a session without asking for fresh proof", async () => {
      requestRpc.mockResolvedValue({ data: null, error: null });

      const response = await POST(
        makePostRequest({ action: "end", sessionId: SESSION_ID, reason: "manual" }),
      );

      expect(response.status).toBe(200);
      expect(requireSensitiveActionAuth).not.toHaveBeenCalled();
    });
  });
});
