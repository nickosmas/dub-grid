import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const validateCsrfOrigin = vi.fn();
const rpc = vi.fn();
const checkRateLimit = vi.fn();
const dispatchNotificationEvent = vi.fn();
const after = vi.fn((task: () => unknown) => {
  void task();
});

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => after(task),
}));
vi.mock("@/lib/csrf", () => ({
  validateCsrfOrigin: (request: NextRequest) => validateCsrfOrigin(request),
}));
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => ({ rpc }) }));
vi.mock("@/lib/rate-limit", () => ({
  apiLimiter: {},
  checkRateLimit: (...args: unknown[]) => checkRateLimit(...args),
}));
vi.mock("@/features/notifications/server/events", () => ({
  dispatchNotificationEvent: (...args: unknown[]) => dispatchNotificationEvent(...args),
}));

import { POST } from "./route";

const TOKEN = "6f1c2a7e-4b8d-4c1e-9a3f-2d5e7b9c1a3f";

function request(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/invitations/accept-while-locked-out", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  validateCsrfOrigin.mockReturnValue(null);
  checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false, reset: 0 });
  rpc.mockResolvedValue({
    data: {
      status: "accepted",
      org_id: "org-2",
      role: "user",
      org_slug: "harbor-health",
      invitation_id: "invite-1",
      user_id: "locked-out-user",
    },
    error: null,
  });
  dispatchNotificationEvent.mockResolvedValue({ success: true });
});

describe("POST /api/invitations/accept-while-locked-out", () => {
  it("accepts for the invited account and tells the new organization", async () => {
    const res = await POST(request({ token: TOKEN }));

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      status: "accepted",
      orgId: "org-2",
      role: "user",
      orgSlug: "harbor-health",
    });
    expect(rpc).toHaveBeenCalledWith("accept_invitation_while_locked_out", { p_token: TOKEN });
    expect(dispatchNotificationEvent).toHaveBeenCalledWith("locked-out-user", {
      action: "invitation_accepted",
      orgId: "org-2",
      acceptedUserId: "locked-out-user",
      invitationId: "invite-1",
    });
  });

  it("sends someone who can sign in back to the usual way", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "SIGN_IN_TO_ACCEPT" } });

    const res = await POST(request({ token: TOKEN }));

    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({ code: "SIGN_IN_TO_ACCEPT" });
    expect(dispatchNotificationEvent).not.toHaveBeenCalled();
  });

  it("answers a dead link the same way as the usual accept", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "INVITATION_INVALID" } });

    const res = await POST(request({ token: TOKEN }));

    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({ code: "INVITATION_INVALID" });
  });

  it("refuses a token that isn't an invitation id without asking the database", async () => {
    const res = await POST(request({ token: "not-a-token" }));

    expect(res.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("stops at a failed CSRF check or the rate limit", async () => {
    validateCsrfOrigin.mockReturnValueOnce(
      NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    );
    expect((await POST(request({ token: TOKEN }))).status).toBe(403);

    checkRateLimit.mockResolvedValueOnce({ limited: true, misconfigured: false, reset: 0 });
    expect((await POST(request({ token: TOKEN }))).status).toBe(429);
    expect(rpc).not.toHaveBeenCalled();
  });
});
