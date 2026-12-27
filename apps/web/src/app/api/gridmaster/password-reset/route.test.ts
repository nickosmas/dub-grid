import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePlatformPermission = vi.fn();
const requireSensitiveActionAuth = vi.fn();
const validateCsrfOrigin = vi.fn();
const checkRateLimit = vi.fn();
const resetPasswordForEmail = vi.fn();
const generateLink = vi.fn();
const writeGridmasterAuditLog = vi.fn();

vi.mock("@/lib/platform-team", () => ({
  platformActorCan: async () => false,
  readTeamAccess: async (_client: unknown, id: string) => (id === "team-1" ? ["support"] : []),
}));

const findAuthUserByEmail = vi.fn();
vi.mock("@/lib/supabase-admin-users", () => ({
  findAuthUserByEmail: (email: string) => findAuthUserByEmail(email),
}));

vi.mock("@/lib/api-auth", () => ({
  createAnonClient: () => ({ auth: { resetPasswordForEmail } }),
  requirePlatformPermission: async (req: NextRequest, permission: unknown) => ({
    access: ["owner"],
    ...(await requirePlatformPermission(req, permission)),
  }),
  refusePlatformAction: () => null,
  requireSensitiveActionAuth: (req: NextRequest) => requireSensitiveActionAuth(req),
}));

vi.mock("@/lib/csrf", () => ({
  validateCsrfOrigin: (req: NextRequest) => validateCsrfOrigin(req),
}));

vi.mock("@/lib/rate-limit", () => ({
  passwordResetLimiter: { kind: "actor" },
  emailTargetLimiter: { kind: "target" },
  hashEmail: (value: string) => `hash:${value}`,
  checkRateLimit: (...args: unknown[]) => checkRateLimit(...args),
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({ auth: { admin: { generateLink } } }),
}));

vi.mock("@/app/api/gridmaster/_lib/audit", () => ({
  writeGridmasterAuditLog: (...args: unknown[]) => writeGridmasterAuditLog(...args),
}));

vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));

import { POST } from "./route";

function makeRequest(body: unknown) {
  return new NextRequest("https://gridmaster.dubgrid.app/api/gridmaster/password-reset", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

describe("POST /api/gridmaster/password-reset", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    validateCsrfOrigin.mockReturnValue(null);
    requirePlatformPermission.mockResolvedValue({ user: { id: "gm-1" } });
    requireSensitiveActionAuth.mockResolvedValue({ user: { id: "gm-1" } });
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    resetPasswordForEmail.mockResolvedValue({ error: null });
    findAuthUserByEmail.mockResolvedValue({ id: "user-1" });
    writeGridmasterAuditLog.mockResolvedValue(undefined);
  });

  it("sends the recovery email and only then records the audit row", async () => {
    const response = await POST(makeRequest({ email: "user@example.com" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(resetPasswordForEmail).toHaveBeenCalledWith("user@example.com", {
      redirectTo: "https://gridmaster.dubgrid.app/reset-password",
    });
    expect(generateLink).not.toHaveBeenCalled();
    expect(writeGridmasterAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "user.password_reset_sent",
        details: { target_email: "user@example.com" },
      }),
    );
  });

  // Sending a reset to any account is a platform credential action (41b3).
  it("returns the step-up challenge without sending anything", async () => {
    const challenge = { code: "STEP_UP_REQUIRED", method: "totp", error: "Confirm your identity." };
    requireSensitiveActionAuth.mockResolvedValueOnce({
      response: NextResponse.json(challenge, { status: 403 }),
    });

    const response = await POST(makeRequest({ email: "user@example.com" }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual(challenge);
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
    expect(writeGridmasterAuditLog).not.toHaveBeenCalled();
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it("reports failure and writes no audit row when the send fails", async () => {
    resetPasswordForEmail.mockResolvedValue({ error: { message: "smtp down", status: 500 } });

    const response = await POST(makeRequest({ email: "user@example.com" }));

    expect(response.status).toBe(500);
    expect(writeGridmasterAuditLog).not.toHaveBeenCalled();
  });

  it("caps sends per target address", async () => {
    checkRateLimit.mockImplementation(async (_limiter: unknown, key: string) => ({
      limited: key.startsWith("pwreset-email:"),
      misconfigured: false,
      reset: Date.now() + 30_000,
    }));

    const response = await POST(makeRequest({ email: "user@example.com" }));

    expect(response.status).toBe(429);
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });
});

describe("a reset link asked for by Support", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    validateCsrfOrigin.mockReturnValue(null);
    requirePlatformPermission.mockResolvedValue({ user: { id: "staff" }, access: ["support"] });
    requireSensitiveActionAuth.mockResolvedValue({ user: { id: "staff" } });
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    resetPasswordForEmail.mockResolvedValue({ error: null });
  });

  it("never goes to a team account, or to an account that couldn't be checked", async () => {
    findAuthUserByEmail.mockResolvedValueOnce({ id: "team-1" });
    expect((await POST(makeRequest({ email: "team@example.com" }))).status).toBe(403);
    findAuthUserByEmail.mockResolvedValueOnce(null);
    expect((await POST(makeRequest({ email: "nobody@example.com" }))).status).toBe(404);
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("goes to a team account when someone above it asks", async () => {
    requirePlatformPermission.mockResolvedValue({
      user: { id: "admin" },
      access: ["administrator"],
    });
    findAuthUserByEmail.mockResolvedValueOnce({ id: "team-1" });
    expect((await POST(makeRequest({ email: "team@example.com" }))).status).toBe(200);
  });

  it("goes to anyone else", async () => {
    findAuthUserByEmail.mockResolvedValueOnce({ id: "user-1" });
    expect((await POST(makeRequest({ email: "user@example.com" }))).status).toBe(200);
  });
});
