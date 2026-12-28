import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { POST as webPost } from "@/app/api/account/mfa-lifecycle/route";
import { POST as mobilePost } from "@/app/api/mobile/v1/profile/mfa-lifecycle/route";

const mocks = vi.hoisted(() => ({
  live: vi.fn(),
  sensitive: vi.fn(),
  mobileLive: vi.fn(),
  mobileSensitive: vi.fn(),
  enroll: vi.fn(),
  unenroll: vi.fn(),
  signIn: vi.fn(),
  challenge: vi.fn(),
  refresh: vi.fn(),
  signOut: vi.fn(),
  rpc: vi.fn(),
  scoped: vi.fn(),
  verify: vi.fn(),
  rate: vi.fn(),
  csrf: vi.fn(),
  audit: vi.fn(),
  recordMfaOff: vi.fn(),
  alert: vi.fn(),
  adminList: vi.fn(),
  adminDelete: vi.fn(),
}));
// Runs each after() task at once, so its writes can be asserted on return.
const after = vi.hoisted(() =>
  vi.fn((task: () => unknown) => {
    void task();
  }),
);
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => after(task),
}));
vi.mock("@/lib/api-auth", () => ({
  forbidIfSandboxCookie: () => null,
  requireLiveAuthenticatedSession: mocks.live,
  requireSensitiveActionAuth: mocks.sensitive,
  createTokenScopedClient: mocks.scoped,
  createAnonClient: () => ({
    auth: {
      signInWithPassword: mocks.signIn,
      mfa: { challengeAndVerify: mocks.challenge },
      refreshSession: mocks.refresh,
      signOut: mocks.signOut,
    },
  }),
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    auth: {
      admin: { mfa: { listFactors: mocks.adminList, deleteFactor: mocks.adminDelete } },
    },
  }),
}));
vi.mock("@/features/mobile/server/auth", () => ({
  requireMobileStepUpSession: mocks.mobileLive,
  requireMobileSensitiveActionAuth: mocks.mobileSensitive,
}));
vi.mock("@/lib/auth/verify-token", () => ({ verifyAccessToken: mocks.verify }));
vi.mock("@/lib/rate-limit", () => ({
  apiLimiter: {},
  loginLimiter: {},
  checkRateLimit: mocks.rate,
}));
vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: mocks.csrf }));
vi.mock("@/lib/auth/security-audit", () => ({ writeSecurityAuditEvent: mocks.audit }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/features/account/server/profile", () => ({ recordSelfMfaOff: mocks.recordMfaOff }));
vi.mock("@/features/account/server/security-alerts", () => ({
  scheduleSecurityAlert: mocks.alert,
}));

const factorId = "00000000-0000-4000-8000-000000000001";
const user = { id: "user-1", email: "test@example.com", factors: [] as object[] };
const session = { access_token: "password-session", refresh_token: "test-refresh" };
const identity = () => ({
  user,
  claims: { org_id: "org-1" },
  accessToken: "original-session",
  session: { access_token: "original-session" },
});
function request(body: unknown) {
  return new NextRequest("http://localhost:3000/api/account/mfa-lifecycle", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  user.factors = [];
  for (const gate of [mocks.live, mocks.sensitive, mocks.mobileLive, mocks.mobileSensitive])
    gate.mockImplementation(async () => identity());
  mocks.csrf.mockReturnValue(null);
  mocks.rate.mockResolvedValue({ limited: false });
  mocks.recordMfaOff.mockResolvedValue(true);
  mocks.scoped.mockReturnValue({
    auth: { mfa: { enroll: mocks.enroll, unenroll: mocks.unenroll } },
    rpc: mocks.rpc,
  });
  mocks.enroll.mockResolvedValue({
    data: {
      id: factorId,
      totp: { qr_code: "data:image/svg+xml,test", secret: "test-only", uri: "otpauth://test" },
    },
    error: null,
  });
  mocks.unenroll.mockResolvedValue({ error: null });
  mocks.adminList.mockImplementation(async () => ({
    data: { factors: user.factors },
    error: null,
  }));
  mocks.adminDelete.mockResolvedValue({ data: { id: factorId }, error: null });
  mocks.signIn.mockResolvedValue({ data: { user, session }, error: null });
  mocks.refresh.mockResolvedValue({ data: { session }, error: null });
  mocks.signOut.mockResolvedValue({ error: null });
  mocks.rpc.mockResolvedValue({ error: null });
  mocks.verify.mockResolvedValue({
    userId: user.id,
    sessionId: "replacement-session",
    claims: { org_id: "org-1" },
  });
});

describe.each([
  ["web", webPost],
  ["mobile", mobilePost],
] as const)("%s MFA lifecycle", (surface, post) => {
  it.each(["enroll", "remove"])("rejects stale assurance before %s", async (action) => {
    const denial = () => ({
      response: NextResponse.json({ code: "STEP_UP_REQUIRED", method: "totp" }, { status: 403 }),
    });
    mocks.sensitive.mockImplementation(denial);
    mocks.mobileSensitive.mockImplementation(denial);
    const response = await post(request({ action, factorId }));
    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.enroll).not.toHaveBeenCalled();
    expect(mocks.unenroll).not.toHaveBeenCalled();
  });

  it("enrolls with a user token and preserves the existing issuer/label", async () => {
    expect((await post(request({ action: "enroll" }))).status).toBe(200);
    expect(after).toHaveBeenCalledOnce();
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({ reason: "factor_enrollment_started" }),
    );
    expect(mocks.scoped).toHaveBeenCalledWith("original-session");
    expect(mocks.enroll).toHaveBeenCalledWith(
      surface === "web"
        ? { factorType: "totp", friendlyName: "DubGrid Authenticator", issuer: "DubGrid" }
        : { factorType: "totp", friendlyName: "Mobile App Authenticator" },
    );
  });

  it("does not enroll when another session already verified a factor", async () => {
    user.factors = [{ id: factorId, factor_type: "totp", status: "verified" }];
    expect((await post(request({ action: "enroll" }))).status).toBe(409);
    expect(mocks.enroll).not.toHaveBeenCalled();
  });

  it("cleanup cannot remove a verified factor", async () => {
    user.factors = [{ id: factorId, factor_type: "totp", status: "verified" }];
    expect((await post(request({ action: "cleanup", factorId }))).status).toBe(409);
    expect(mocks.unenroll).not.toHaveBeenCalled();
    expect(mocks.adminDelete).not.toHaveBeenCalled();
  });

  // Unenrolling as the person makes Supabase email that a verification method
  // was removed, whether or not setup was ever finished.
  it.each(["cleanup", "remove"])(
    "drops an unfinished setup on %s without unenrolling it",
    async (action) => {
      user.factors = [{ id: factorId, factor_type: "totp", status: "unverified" }];
      expect((await post(request({ action, factorId }))).status).toBe(200);
      expect(mocks.adminDelete).toHaveBeenCalledExactlyOnceWith({ id: factorId, userId: "user-1" });
      expect(mocks.unenroll).not.toHaveBeenCalled();
      expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ reason: "factor_enrollment_cancelled" }),
      );
      expect(mocks.recordMfaOff).not.toHaveBeenCalled();
    },
  );

  it("never accepts an arbitrary path as a factor", async () => {
    expect((await post(request({ action: "remove", factorId: "../user" }))).status).toBe(400);
    expect(mocks.unenroll).not.toHaveBeenCalled();
    expect(mocks.adminDelete).not.toHaveBeenCalled();
  });

  it("keeps a factor that was verified while its setup was being cancelled", async () => {
    user.factors = [{ id: factorId, factor_type: "totp", status: "unverified" }];
    mocks.adminList.mockResolvedValue({
      data: { factors: [{ id: factorId, factor_type: "totp", status: "verified" }] },
      error: null,
    });
    expect((await post(request({ action: "cleanup", factorId }))).status).toBe(409);
    expect(mocks.adminDelete).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("records nothing when the unfinished setup is already gone", async () => {
    user.factors = [{ id: factorId, factor_type: "totp", status: "unverified" }];
    mocks.adminList.mockResolvedValue({ data: { factors: [] }, error: null });
    expect((await post(request({ action: "cleanup", factorId }))).status).toBe(200);
    expect(mocks.adminDelete).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it.each(["adminList", "adminDelete"] as const)(
    "reports a cancel that failed at %s and records nothing",
    async (step) => {
      user.factors = [{ id: factorId, factor_type: "totp", status: "unverified" }];
      mocks[step].mockResolvedValue({ data: null, error: new Error("private provider detail") });
      const response = await post(request({ action: "cleanup", factorId }));
      expect(response.status).toBe(502);
      expect(await response.text()).not.toContain("private provider detail");
      expect(mocks.audit).not.toHaveBeenCalled();
    },
  );

  it("removes verified factors only through the sensitive gate", async () => {
    user.factors = [{ id: factorId, factor_type: "totp", status: "verified" }];
    expect((await post(request({ action: "remove", factorId }))).status).toBe(200);
    expect(surface === "web" ? mocks.sensitive : mocks.mobileSensitive).toHaveBeenCalledOnce();
    expect(mocks.unenroll).toHaveBeenCalledWith({ factorId });
    expect(mocks.adminDelete).not.toHaveBeenCalled();
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ reason: "factor_removed" }));
  });

  // The alert used to wait for the client's follow-up status call (41c1).
  it("alerts from the server when the last verified factor is removed", async () => {
    user.factors = [{ id: factorId, factor_type: "totp", status: "verified" }];
    expect((await post(request({ action: "remove", factorId }))).status).toBe(200);
    expect(mocks.recordMfaOff).toHaveBeenCalledWith("user-1");
    expect(mocks.alert).toHaveBeenCalledExactlyOnceWith("user-1", {
      action: "security_mfa_changed",
      orgId: "org-1",
      targetUserId: "user-1",
      enabled: false,
    });
  });

  it("stays quiet while another verified factor still protects the account", async () => {
    user.factors = [
      { id: factorId, factor_type: "totp", status: "verified" },
      { id: "00000000-0000-4000-8000-000000000002", factor_type: "totp", status: "verified" },
    ];
    expect((await post(request({ action: "remove", factorId }))).status).toBe(200);
    expect(mocks.recordMfaOff).not.toHaveBeenCalled();
    expect(mocks.alert).not.toHaveBeenCalled();
  });

  it("stays quiet when cancelling an unfinished setup or when already recorded off", async () => {
    user.factors = [{ id: factorId, factor_type: "totp", status: "unverified" }];
    await post(request({ action: "cleanup", factorId }));
    expect(mocks.alert).not.toHaveBeenCalled();

    user.factors = [{ id: factorId, factor_type: "totp", status: "verified" }];
    mocks.recordMfaOff.mockResolvedValueOnce(false);
    await post(request({ action: "remove", factorId }));
    expect(mocks.recordMfaOff).toHaveBeenCalledWith("user-1");
    expect(mocks.alert).not.toHaveBeenCalled();
  });

  it("still reports a completed removal when the follow-up fails", async () => {
    user.factors = [{ id: factorId, factor_type: "totp", status: "verified" }];
    mocks.recordMfaOff.mockRejectedValueOnce(new Error("write failed"));
    expect((await post(request({ action: "remove", factorId }))).status).toBe(200);
    expect(mocks.alert).not.toHaveBeenCalled();
  });

  it("reauthenticates the live identity and retains its signed organization", async () => {
    const response = await post(
      request({
        action: "reauthenticate",
        password: "test-password",
        email: "someone-else@example.com",
        orgId: "other-org",
      }),
    );
    expect(response.status).toBe(200);
    expect(mocks.signIn).toHaveBeenCalledWith({ email: user.email, password: "test-password" });
    expect(mocks.rpc).toHaveBeenCalledWith("switch_org", { target_org_id: "org-1" });
    expect(await response.json()).toEqual(session);
    // The replacement session is marked, so it never also counts as a sign-in.
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: "reauthenticated",
        metadata: expect.objectContaining({ sessionHash: expect.stringMatching(/^[0-9a-f]{64}$/) }),
      }),
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("re-signs a TOTP account in only with its code, answered on the new session (F-62)", async () => {
    const totpUser = {
      ...user,
      factors: [{ id: factorId, factor_type: "totp", status: "verified" }],
    };
    user.factors = totpUser.factors;
    mocks.signIn.mockResolvedValue({ data: { user: totpUser, session }, error: null });
    mocks.challenge.mockResolvedValue({
      data: { access_token: "totp-session", refresh_token: "totp-refresh" },
      error: null,
    });

    const response = await post(
      request({ action: "reauthenticate", password: "test-password", code: "123456" }),
    );

    expect(response.status).toBe(200);
    expect(mocks.challenge).toHaveBeenCalledWith({ factorId, code: "123456" });
    // The organization is restored on the verified session, not the password-only one.
    expect(mocks.scoped).toHaveBeenCalledWith("totp-session");
    expect(mocks.refresh).toHaveBeenCalledWith({ refresh_token: "totp-refresh" });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: expect.objectContaining({ method: "totp" }) }),
    );
  });

  it("refuses a wrong code and keeps the original session (F-62)", async () => {
    const totpUser = {
      ...user,
      factors: [{ id: factorId, factor_type: "totp", status: "verified" }],
    };
    user.factors = totpUser.factors;
    mocks.signIn.mockResolvedValue({ data: { user: totpUser, session }, error: null });
    mocks.challenge.mockResolvedValue({ data: null, error: new Error("invalid code detail") });

    const response = await post(
      request({ action: "reauthenticate", password: "test-password", code: "000000" }),
    );

    expect(response.status).toBe(403);
    const body = await response.text();
    expect(body).not.toMatch(/invalid code detail/);
    expect(JSON.parse(body)).toMatchObject({ code: "WRONG_CODE" });
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("says it was the password that was wrong", async () => {
    mocks.signIn.mockResolvedValue({
      data: { user: null, session: null },
      error: Object.assign(new Error("Invalid login credentials"), {
        status: 400,
        code: "invalid_credentials",
      }),
    });
    const response = await post(request({ action: "reauthenticate", password: "test-password" }));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "WRONG_PASSWORD" });
  });

  it("does not downgrade a TOTP account to password", async () => {
    user.factors = [{ factor_type: "totp", status: "verified" }];
    const response = await post(request({ action: "reauthenticate", password: "test-password" }));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "STEP_UP_REQUIRED", method: "totp" });
    expect(mocks.signIn).not.toHaveBeenCalled();
  });

  it.each(["password", "identity", "organization", "refresh", "claims"])(
    "preserves the original session on %s failure",
    async (failure) => {
      if (failure === "password")
        mocks.signIn.mockResolvedValue({ data: {}, error: new Error("provider detail") });
      if (failure === "identity")
        mocks.signIn.mockResolvedValue({
          data: { session, user: { ...user, id: "other-user" } },
          error: null,
        });
      if (failure === "organization")
        mocks.rpc.mockResolvedValue({ error: new Error("membership detail") });
      if (failure === "refresh")
        mocks.refresh.mockResolvedValue({ data: {}, error: new Error("refresh detail") });
      if (failure === "claims")
        mocks.verify.mockResolvedValue({ userId: user.id, claims: { org_id: "other-org" } });
      const response = await post(request({ action: "reauthenticate", password: "test-password" }));
      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
      expect(await response.text()).not.toMatch(
        /provider detail|membership detail|refresh detail|test-password|test-refresh/,
      );
    },
  );

  it("fails closed on malformed factors and provider/rate-limit outages", async () => {
    user.factors = [{ status: "verified" }];
    expect((await post(request({ action: "enroll" }))).status).toBe(503);
    user.factors = [];
    mocks.rate.mockResolvedValueOnce({ misconfigured: true });
    expect((await post(request({ action: "enroll" }))).status).toBe(503);
    mocks.rate.mockResolvedValueOnce({ limited: true });
    expect((await post(request({ action: "enroll" }))).status).toBe(429);
    mocks.enroll.mockRejectedValue(new Error("private provider detail"));
    const response = await post(request({ action: "enroll" }));
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private provider detail");
  });
});

it("retains web CSRF rejection before authentication", async () => {
  mocks.csrf.mockReturnValue(NextResponse.json({ error: "Invalid origin" }, { status: 403 }));
  expect((await webPost(request({ action: "enroll" }))).status).toBe(403);
  expect(mocks.sensitive).not.toHaveBeenCalled();
});
