// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const sendResendEmail = vi.fn();
const findAuthUserByEmail = vi.fn();

vi.mock("@/lib/resend", () => ({
  sendResendEmail: (...args: unknown[]) => sendResendEmail(...args),
}));
vi.mock("@/lib/supabase-admin-users", () => ({
  findAuthUserByEmail: (...args: unknown[]) => findAuthUserByEmail(...args),
}));
const serverEnv = vi.hoisted(() => ({}) as Record<string, string>);
vi.mock("@/lib/env.server", () => ({ serverEnv }));
const isFeatureEnabled = vi.hoisted(() => vi.fn(async (_key: string) => true));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled }));

const { getInvitationEmailConfig, sendInvitationEmail } = await import("./invitation-email");

const input = {
  config: { apiKey: "key", from: "DubGrid <invites@dubgrid.test>" },
  token: "tok",
  email: "ada@example.com",
  orgName: "Calm Haven",
  expiresAt: "2026-09-28T22:04:00.000Z",
  timeZone: "America/Los_Angeles",
  orgId: "org-1",
  invitationId: "invitation-1",
};

function sent() {
  return sendResendEmail.mock.calls[0]?.[0] as { subject: string; html: string };
}

describe("getInvitationEmailConfig", () => {
  it("is null without a key, or while outbound email is switched off", async () => {
    expect(await getInvitationEmailConfig()).toBeNull();
    serverEnv.RESEND_API_KEY = "key";
    expect(await getInvitationEmailConfig()).toMatchObject({ apiKey: "key" });
    isFeatureEnabled.mockResolvedValueOnce(false);
    expect(await getInvitationEmailConfig()).toBeNull();
    expect(isFeatureEnabled).toHaveBeenLastCalledWith("resend_email");
  });
});

describe("sendInvitationEmail", () => {
  beforeEach(() => {
    sendResendEmail.mockReset();
    sendResendEmail.mockResolvedValue(undefined);
    findAuthUserByEmail.mockReset();
    findAuthUserByEmail.mockResolvedValue(null);
  });

  it("asks someone new to set a password", async () => {
    await sendInvitationEmail({ ...input, kind: "new" });

    expect(sent().html).toContain("set your password");
  });

  it("tells someone with an account to sign in instead (F-196)", async () => {
    findAuthUserByEmail.mockResolvedValue({ id: "u", email: input.email, emailConfirmed: true });

    await sendInvitationEmail({ ...input, kind: "new" });

    expect(sent().html).toContain("Sign in with your password to accept.");
    expect(sent().html).not.toContain("set your password");
  });

  it("asks an abandoned, unconfirmed signup to set a password", async () => {
    findAuthUserByEmail.mockResolvedValue({ id: "u", email: input.email, emailConfirmed: false });

    await sendInvitationEmail({ ...input, kind: "new" });

    expect(sent().html).toContain("set your password");
  });

  it("sends a first invitation under the invited subject", async () => {
    await sendInvitationEmail({ ...input, kind: "new" });

    expect(sent().subject).toBe("You're invited to join Calm Haven on DubGrid");
  });

  it("sends a reissue under its own subject, so the newest email is findable", async () => {
    await sendInvitationEmail({ ...input, kind: "reissue" });

    expect(sent().subject).toBe("Your new invitation to join Calm Haven on DubGrid");
    expect(sent().html).toContain("It replaces your earlier one");
  });

  it("states the deadline in the organization's timezone", async () => {
    await sendInvitationEmail({ ...input, kind: "new" });

    expect(sent().html).toContain("Monday, September 28, 2026 at 3:04 PM Pacific Daylight Time");
  });
});
