// @vitest-environment node
import { leadRow } from "@/__tests__/helpers/platform-lead-row";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sendResendEmail = vi.fn();
const sendMobilePushNotifications = vi.fn();
const pushEligible = vi.fn((_type: string) => false);
const state = {
  securityEmailsThisHour: 0,
  otherEmailsThisHour: 0,
  dedupeHits: 0,
  orgName: null as string | null,
  prefs: null as Record<string, { in_app?: boolean; email?: boolean }> | null,
  prefsError: null as { message: string } | null,
  profile: { platform_role: "none", deactivated_at: null, terminated_at: null } as Record<
    string,
    unknown
  > | null,
  membership: true,
  employee: { status: "active", suspended_at: null } as Record<string, unknown> | null,
  transientInsertFailures: 0,
};
const inAppInserts: unknown[] = [];

type Op = [string, ...unknown[]];

function has(ops: Op[], ...op: unknown[]) {
  return ops.some((entry) => op.every((value, index) => entry[index] === value));
}

function resolve(table: string, ops: Op[]) {
  if (table === "profiles") return { data: state.profile, error: null };
  if (table === "platform_leads") return { data: leadRow(state.profile), error: null };
  if (table === "organization_memberships") {
    return { data: state.membership ? { user_id: "user-1" } : null, error: null };
  }
  if (table === "employees") return { data: state.employee, error: null };
  if (table === "notifications" && has(ops, "insert")) {
    const row = ops.find(([name]) => name === "insert")?.[1] as { channel?: string };
    if (row?.channel === "in_app" && state.transientInsertFailures > 0) {
      state.transientInsertFailures -= 1;
      return { data: null, error: { code: "", message: "fetch failed" } };
    }
    if (row?.channel === "in_app") inAppInserts.push(row);
    return { data: { id: "notification-1" }, error: null };
  }
  if (table === "notifications" && has(ops, "select", "*")) {
    return {
      count: has(ops, "eq", "category", "security")
        ? state.securityEmailsThisHour
        : has(ops, "eq", "org_id", "org-1")
          ? state.otherEmailsThisHour
          : 0,
    };
  }
  if (table === "notification_preferences") {
    if (state.prefsError) return { data: null, error: state.prefsError };
    return { data: state.prefs ? [{ user_id: "user-1", prefs: state.prefs }] : [], error: null };
  }
  if (table === "organizations") {
    return { data: state.orgName ? { name: state.orgName, slug: "calmhaven" } : null, error: null };
  }
  if (table === "notifications" && has(ops, "eq", "metadata->>dedupe_key")) {
    return { data: Array.from({ length: state.dedupeHits }, (_, id) => ({ id })) };
  }
  return { data: null, error: null };
}

function builder(table: string) {
  const ops: Op[] = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "eq", "neq", "gte", "in", "limit", "insert", "is"]) {
    chain[name] = (...args: unknown[]) => {
      ops.push([name, ...args]);
      return chain;
    };
  }
  chain.maybeSingle = async () => resolve(table, ops);
  chain.then = (onFulfilled: (value: unknown) => unknown) =>
    Promise.resolve(resolve(table, ops)).then(onFulfilled);
  return chain;
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) => builder(table),
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "u@x.test" } } }) } },
  }),
}));
vi.mock("@/lib/supabase-keys", () => ({
  getSupabaseUrl: () => "http://supabase.test",
  getSupabaseSecretKey: () => "secret",
}));
vi.mock("@/lib/env.server", () => ({ serverEnv: { RESEND_API_KEY: "key" } }));
vi.mock("@/lib/email", () => ({
  emailBaseUrl: () => "https://app.test",
  emailOrgUrl: (slug: string) => `https://${slug}.app.test`,
}));
vi.mock("@/lib/resend", () => ({
  sendResendEmail: (...args: unknown[]) => sendResendEmail(...args),
}));
vi.mock("@/features/mobile/server", () => ({
  isPushEligibleNotificationType: (type: string) => pushEligible(type),
  isAccountWidePushType: (type: string) => type.startsWith("security_"),
  sendMobilePushNotifications: (...args: unknown[]) => sendMobilePushNotifications(...args),
}));
vi.mock("@/lib/logger", () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { sendNotification } from "./sender";

function send(type: string, dedupeKey?: string) {
  return sendNotification(
    "user-1",
    "org-1",
    type as never,
    "Title",
    "Message",
    {},
    {
      writeInApp: false,
      dedupeKey,
    },
  );
}

describe("sendNotification email", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.securityEmailsThisHour = 0;
    state.otherEmailsThisHour = 0;
    state.dedupeHits = 0;
    state.orgName = null;
    state.prefs = null;
    state.profile = { platform_role: "none", deactivated_at: null, terminated_at: null };
    state.membership = true;
    state.employee = { status: "active", suspended_at: null };
    inAppInserts.length = 0;
    state.transientInsertFailures = 0;
    sendResendEmail.mockResolvedValue({ id: "email-1" });
    pushEligible.mockReturnValue(false);
  });

  it("retries an alert the database couldn't take, and pushes it with its id", async () => {
    state.transientInsertFailures = 1;
    pushEligible.mockReturnValue(true);

    await sendNotification("user-1", "org-1", "schedule_published" as never, "Title", "Message");

    expect(inAppInserts).toHaveLength(1);
    expect(sendMobilePushNotifications).toHaveBeenCalledWith(
      "user-1",
      "org-1",
      expect.objectContaining({
        data: expect.objectContaining({ notificationId: "notification-1" }),
      }),
      expect.anything(),
    );
  });

  it("gives each email a key, so a retried send can't arrive twice", async () => {
    await send("security_new_device");

    expect(sendResendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: expect.any(String) }),
    );
  });

  // Ten unrelated emails in an hour used to suppress a sign-in warning.
  it("still sends a security alert after a burst of ordinary mail", async () => {
    state.otherEmailsThisHour = 10;

    await send("security_new_device");

    expect(sendResendEmail).toHaveBeenCalledTimes(1);
  });

  it("greets a member by first name, and anyone else without a name", async () => {
    state.profile = { ...state.profile, first_name: " Maria " };
    await send("security_new_device");
    state.profile = { ...state.profile, first_name: null };
    await send("security_new_device");

    const [first, second] = sendResendEmail.mock.calls.map(([mail]) => mail as { html: string });
    expect(first?.html).toMatch(/Hi (<!-- -->)?Maria(<!-- -->)?,/);
    expect(second?.html).toMatch(/Hi (<!-- -->)?there(<!-- -->)?,/);
  });

  it("links an alert's button into the organization's own subdomain", async () => {
    state.orgName = "Calm Haven";
    const action = { label: "Open schedule", href: "/schedule?date=2026-10-22" };
    const email = { intro: "Changed.", details: [], closing: "", action };
    state.prefs = { schedule: { email: true } };

    await sendNotification(
      "user-1",
      "org-1",
      "shift_change",
      "Title",
      "Message",
      {},
      {
        writeInApp: false,
        email,
      },
    );

    const { html } = sendResendEmail.mock.calls[0]?.[0] as { html: string };
    expect(html).toContain("https://calmhaven.app.test/schedule?date=2026-10-22");
    expect(html).toContain("Open schedule");
  });

  it("gives an alert with no email layout of its own a button to where it goes", async () => {
    state.orgName = "Calm Haven";
    state.prefs = { shift_requests: { email: true } };

    await sendNotification("user-1", "org-1", "shift_request_rejected", "Request declined", "No.");

    const { html } = sendResendEmail.mock.calls[0]?.[0] as { html: string };
    expect(html).toContain("/schedule?requests=mine");
    expect(html).toContain("Open requests");
  });

  it("leaves the button out when there's no organization to link into", async () => {
    const action = { label: "Open schedule", href: "/schedule" };
    const email = { intro: "Changed.", details: [], closing: "", action };
    state.prefs = { schedule: { email: true } };

    await sendNotification(
      "user-1",
      null,
      "shift_change",
      "Title",
      "Message",
      {},
      {
        writeInApp: false,
        email,
      },
    );

    expect((sendResendEmail.mock.calls[0]?.[0] as { html: string }).html).not.toContain(
      "Open schedule",
    );
  });

  it("emails the labeled layout while push keeps the one-sentence message", async () => {
    pushEligible.mockReturnValue(true);

    await sendNotification(
      "user-1",
      "org-1",
      "security_new_device" as never,
      "Title",
      "Message",
      {},
      {
        writeInApp: false,
        email: {
          intro: "We noticed a new sign-in.",
          details: [{ label: "Device", value: "Chrome on Macintosh" }],
          closing: "If it wasn't you, contact support@dubgrid.com.",
        },
      },
    );

    const { html } = sendResendEmail.mock.calls[0]?.[0] as { html: string };
    expect(html).toContain("We noticed a new sign-in.");
    expect(html).toMatch(/>Device<\/p>/);
    expect(html).toContain("Chrome on Macintosh");
    expect(html).toContain("If it wasn&#x27;t you");
    expect(html).not.toContain(">Message<");
    expect(sendMobilePushNotifications).toHaveBeenCalledWith(
      "user-1",
      "org-1",
      expect.objectContaining({ body: "Message" }),
      { accountWide: true },
    );
  });

  it("pushes a security alert to the whole account and other alerts to the organization", async () => {
    pushEligible.mockReturnValue(true);

    await send("security_new_device");
    await send("schedule_published");

    expect(sendMobilePushNotifications).toHaveBeenNthCalledWith(
      1,
      "user-1",
      "org-1",
      expect.any(Object),
      { accountWide: true },
    );
    expect(sendMobilePushNotifications).toHaveBeenNthCalledWith(
      2,
      "user-1",
      "org-1",
      expect.any(Object),
      { accountWide: false },
    );
  });

  it("emails a security alert even when an older save turned security email off", async () => {
    state.prefs = { security: { in_app: false, email: false } };

    await send("security_new_device");

    expect(sendResendEmail).toHaveBeenCalledTimes(1);
  });

  it("tells the reader a security alert is always on, and others how to change them", async () => {
    await send("security_new_device");
    await send("billing_payment_failed");

    const [security, billing] = sendResendEmail.mock.calls.map(
      (call) => (call[0] as { html: string }).html,
    );
    expect(security).toContain("Security alerts are always on");
    expect(security).not.toContain("manage your notification preferences");
    expect(billing).toContain("manage your notification preferences");
  });

  it("sends no email but a security one when the person's preferences can't be read", async () => {
    state.prefsError = { message: "denied" };
    try {
      await sendNotification(
        "user-1",
        "org-1",
        "billing_payment_failed" as never,
        "Swap",
        "A swap.",
      );
      expect(sendResendEmail).not.toHaveBeenCalled();
      await sendNotification(
        "user-1",
        "org-1",
        "security_password_changed" as never,
        "Password changed",
        "Your password changed.",
      );
      expect(sendResendEmail).toHaveBeenCalledTimes(1);
    } finally {
      state.prefsError = null;
    }
  });

  it("still honors an email preference for other categories", async () => {
    state.prefs = { billing: { in_app: true, email: false } };

    await send("billing_payment_failed");

    expect(sendResendEmail).not.toHaveBeenCalled();
  });

  it("still throttles ordinary mail at its own limit", async () => {
    state.otherEmailsThisHour = 10;

    await send("billing_payment_failed");

    expect(sendResendEmail).not.toHaveBeenCalled();
  });

  it("counts an organization's mail against its own cap, not another's (F-209)", async () => {
    state.otherEmailsThisHour = 10;

    await sendNotification(
      "user-1",
      "org-2",
      "billing_payment_failed" as never,
      "Title",
      "Message",
      {},
      {
        writeInApp: false,
      },
    );

    expect(sendResendEmail).toHaveBeenCalledOnce();
  });

  it("caps security alerts on their own budget", async () => {
    state.securityEmailsThisHour = 20;

    await send("security_mfa_changed");

    expect(sendResendEmail).not.toHaveBeenCalled();
  });

  it("sends one email per dedupe key", async () => {
    state.dedupeHits = 1;

    await send("security_new_device", "security_new_device:session-1");

    expect(sendResendEmail).not.toHaveBeenCalled();
  });

  it("names the organization in an organization notification's subject and body", async () => {
    state.orgName = "Calm Haven";

    await send("billing_payment_failed");

    const message = sendResendEmail.mock.calls[0]?.[0] as { subject: string; html: string };
    expect(message.subject).toBe("Calm Haven: Title");
    expect(message.html).toContain("Calm Haven");
  });

  // A security alert is about the sign-in, which the organization does not own.
  it("names the organization in a security alert but not in its subject", async () => {
    state.orgName = "Calm Haven";

    await send("security_new_device");

    const message = sendResendEmail.mock.calls[0]?.[0] as { subject: string; html: string };
    expect(message.subject).toBe("Title");
    expect(message.html).toContain("Calm Haven");
    expect(message.html).not.toContain("While signed in");
  });
});

// Item 51j: push and email reach only someone who can still sign in.
describe("sendNotification reaches only people who can sign in", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.securityEmailsThisHour = 0;
    state.otherEmailsThisHour = 0;
    state.dedupeHits = 0;
    state.orgName = null;
    state.prefs = {
      schedule: { email: true },
      shift_requests: { email: true },
      billing: { email: true },
    };
    state.profile = { platform_role: "none", deactivated_at: null, terminated_at: null };
    state.membership = true;
    state.employee = { status: "active", suspended_at: null };
    inAppInserts.length = 0;
    state.transientInsertFailures = 0;
    sendResendEmail.mockResolvedValue({ id: "email-1" });
    pushEligible.mockReturnValue(true);
  });

  function alert(type: string) {
    return sendNotification("user-1", "org-1", type as never, "Title", "Message");
  }

  const families = ["shift_change", "shift_request_approved", "billing_access_locked"];

  it.each(families)("pushes, emails and keeps %s for an active or Away person", async (type) => {
    await alert(type);
    state.employee = { status: "inactive", suspended_at: null };
    await alert(type);

    expect(inAppInserts).toHaveLength(2);
    expect(sendMobilePushNotifications).toHaveBeenCalledTimes(2);
    expect(sendResendEmail).toHaveBeenCalledTimes(2);
  });

  it.each(families)(
    "keeps %s in the app for a Suspended person, without push or email",
    async (type) => {
      state.employee = { status: "active", suspended_at: "2026-10-28T00:00:00Z" };

      await alert(type);

      expect(inAppInserts).toHaveLength(1);
      expect(sendMobilePushNotifications).not.toHaveBeenCalled();
      expect(sendResendEmail).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["Offboarded", () => (state.employee = { status: "removed", suspended_at: null })],
    ["removed from the organization", () => (state.membership = false)],
    [
      "deactivated",
      () =>
        (state.profile = {
          platform_role: "none",
          deactivated_at: "2026-10-01T00:00:00Z",
          terminated_at: null,
        }),
    ],
    [
      "terminated",
      () =>
        (state.profile = {
          platform_role: "none",
          deactivated_at: null,
          terminated_at: "2026-10-01T00:00:00Z",
        }),
    ],
  ])("sends and writes nothing for someone %s", async (_label, apply) => {
    apply();

    for (const type of families) await alert(type);

    expect(inAppInserts).toHaveLength(0);
    expect(sendMobilePushNotifications).not.toHaveBeenCalled();
    expect(sendResendEmail).not.toHaveBeenCalled();
  });

  it("delivers again once they're reinstated or restored, with nothing to switch back on", async () => {
    state.employee = { status: "active", suspended_at: "2026-10-28T00:00:00Z" };
    await alert("shift_change");
    state.employee = { status: "active", suspended_at: null };
    await alert("shift_change");
    state.employee = { status: "removed", suspended_at: null };
    await alert("shift_change");
    state.employee = { status: "active", suspended_at: null };
    await alert("shift_change");

    expect(sendMobilePushNotifications).toHaveBeenCalledTimes(2);
    expect(sendResendEmail).toHaveBeenCalledTimes(2);
  });

  it("still sends a security alert to a Suspended or Offboarded person's account", async () => {
    state.employee = { status: "removed", suspended_at: "2026-10-28T00:00:00Z" };
    state.membership = false;

    await alert("security_new_device");

    expect(sendMobilePushNotifications).toHaveBeenCalledTimes(1);
    expect(sendResendEmail).toHaveBeenCalledTimes(1);
  });

  it("sends no security alert to a deactivated account", async () => {
    state.profile = {
      platform_role: "none",
      deactivated_at: "2026-10-01T00:00:00Z",
      terminated_at: null,
    };

    await alert("security_new_device");

    expect(inAppInserts).toHaveLength(0);
    expect(sendMobilePushNotifications).not.toHaveBeenCalled();
    expect(sendResendEmail).not.toHaveBeenCalled();
  });

  it("reaches a Gridmaster about an organization they don't belong to", async () => {
    state.profile = { platform_role: "gridmaster", deactivated_at: null, terminated_at: null };
    state.membership = false;
    state.employee = null;

    await alert("shift_change");

    expect(sendMobilePushNotifications).toHaveBeenCalledTimes(1);
    expect(sendResendEmail).toHaveBeenCalledTimes(1);
  });
});

describe("sendNotification and the In-App switch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    inAppInserts.length = 0;
    state.prefs = null;
    state.prefsError = null;
    state.profile = { platform_role: "none", deactivated_at: null, terminated_at: null };
    state.membership = true;
    state.employee = { status: "active", suspended_at: null };
  });

  const alert = (type: string) =>
    sendNotification("user-1", "org-1", type as never, "Title", "Message");

  it("shows an alert until its reader turns that kind off", async () => {
    await alert("shift_request_new");
    expect(inAppInserts[0]).not.toHaveProperty("archived_at");
  });

  // Reminders look for the earlier row before they go out again.
  it("writes a turned-off alert already read and archived, never skips it", async () => {
    state.prefs = { billing: { in_app: false } };
    await alert("billing_trial_ending_soon");
    expect(inAppInserts).toEqual([
      expect.objectContaining({
        channel: "in_app",
        read_at: expect.any(String),
        archived_at: expect.any(String),
      }),
    ]);
  });

  it("always shows security alerts, and any alert whose choice can't be read", async () => {
    state.prefs = { security: { in_app: false } };
    await alert("security_password_changed");
    state.prefsError = { message: "denied" };
    await alert("shift_request_new");
    for (const row of inAppInserts) expect(row).not.toHaveProperty("archived_at");
    expect(inAppInserts).toHaveLength(2);
  });
});
