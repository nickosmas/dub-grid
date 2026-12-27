// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  peekRateLimit: vi.fn(),
  rpc: vi.fn(),
  sendResendEmail: vi.fn(),
  afterTasks: [] as Array<() => unknown>,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => {
    mocks.afterTasks.push(task);
  },
}));
vi.mock("@/lib/rate-limit", () => ({
  apiLimiter: { kind: "source" },
  emailTargetLimiter: { kind: "target" },
  recoverySurgeLimiter: { kind: "surge" },
  hashEmail: (value: string) => `hash:${value.trim().toLowerCase()}`,
  checkRateLimit: (...args: unknown[]) => mocks.checkRateLimit(...args),
  peekRateLimit: (...args: unknown[]) => mocks.peekRateLimit(...args),
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({ rpc: mocks.rpc }),
}));
vi.mock("@/lib/resend", () => ({
  sendResendEmail: (...args: unknown[]) => mocks.sendResendEmail(...args),
}));
vi.mock("@/features/mobile/server/invitation-email", () => ({
  getInvitationEmailConfig: () => ({ apiKey: "re_test", from: "DubGrid <hello@example.com>" }),
}));
vi.mock("@/lib/email", () => ({
  emailBaseUrl: () => "https://example.com",
  emailOrgUrl: (slug: string) => `https://${slug}.example.com`,
}));
const isFeatureEnabled = vi.hoisted(() => vi.fn(async (_key: string) => true));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled }));

vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));

import { handleDomainReminderRequest } from "./domain-reminder";

async function runAfterTasks() {
  for (const task of mocks.afterTasks.splice(0)) await task();
}

function request(email: unknown = "Nurse@Example.com") {
  return new Request("https://example.com/api/domain-reminder", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.8" },
    body: JSON.stringify({ email }),
  });
}

describe("handleDomainReminderRequest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.afterTasks.length = 0;
    mocks.checkRateLimit.mockResolvedValue({ limited: false });
    mocks.peekRateLimit.mockResolvedValue({ limited: false });
    mocks.sendResendEmail.mockResolvedValue({ id: "email_1" });
    mocks.rpc.mockResolvedValue({
      data: [
        { org_name: "Calm Haven", org_slug: "calmhaven" },
        { org_name: "Maple Grove Care", org_slug: "maplegrove" },
      ],
      error: null,
    });
  });

  it("says so for every address while email is switched off", async () => {
    isFeatureEnabled.mockResolvedValueOnce(false);
    const response = await handleDomainReminderRequest(request());
    expect(response.status).toBe(503);
    expect(mocks.afterTasks).toHaveLength(0);
  });

  it("answers before looking anything up, then emails the address its organizations", async () => {
    const result = await handleDomainReminderRequest(request());

    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ success: true });
    expect(mocks.rpc).not.toHaveBeenCalled();

    await runAfterTasks();
    expect(mocks.rpc).toHaveBeenCalledWith("sign_in_organizations_for_email", {
      p_email: "nurse@example.com",
    });
    const [email] = mocks.sendResendEmail.mock.calls[0] as [
      { to: string; subject: string; html: string },
    ];
    expect(email.to).toBe("nurse@example.com");
    expect(email.subject).toBe("Your DubGrid domains");
    // Each domain is highlighted inside its organization's real address.
    expect(email.html).toMatch(/>calmhaven<\/span>\.example\.com/);
    expect(email.html).toContain('href="https://maplegrove.example.com/login"');
    expect(email.html).toContain("Maple Grove Care");
  });

  it("gives an address with no organization the same answer and sends nothing", async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });

    const result = await handleDomainReminderRequest(request("nobody@example.com"));
    await runAfterTasks();

    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ success: true });
    expect(mocks.sendResendEmail).not.toHaveBeenCalled();
  });

  it("keeps a lookup or send failure out of the response", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "boom" } });

    const result = await handleDomainReminderRequest(request());
    await runAfterTasks();

    expect(result.status).toBe(200);
    expect(mocks.sendResendEmail).not.toHaveBeenCalled();
  });

  it("layers source, normalized target and surge limits", async () => {
    await handleDomainReminderRequest(request());
    await runAfterTasks();

    expect(mocks.peekRateLimit.mock.calls.map((call) => call[1])).toEqual(["recovery:global"]);
    expect(mocks.checkRateLimit.mock.calls.map((call) => call[1])).toEqual([
      "domain-reminder:source:203.0.113.8",
      "domain-reminder:target:hash:nurse@example.com",
      "recovery:global",
    ]);
  });

  it("throttles with a retry time and does no work", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ limited: true, reset: Date.now() + 5_000 });

    const result = await handleDomainReminderRequest(request());

    expect(result.status).toBe(429);
    expect(result.headers.get("retry-after")).toBeTruthy();
    expect(mocks.afterTasks).toHaveLength(0);
  });

  it("fails closed when rate limiting is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ limited: true, misconfigured: true });

    const result = await handleDomainReminderRequest(request());

    expect(result.status).toBe(503);
    expect(mocks.afterTasks).toHaveLength(0);
  });

  it("refuses a body that isn't an email", async () => {
    expect((await handleDomainReminderRequest(request("not an email"))).status).toBe(400);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
  });
});
