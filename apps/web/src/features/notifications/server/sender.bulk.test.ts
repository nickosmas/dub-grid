// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const sendResendEmail = vi.fn();
const sendMobilePushNotifications = vi.fn();

type Row = Record<string, unknown>;
const db = {
  profiles: [] as Row[],
  organization_memberships: [] as Row[],
  employees: [] as Row[],
  notification_preferences: [] as Row[],
  sentEmails: [] as Row[],
};
const queries: string[] = [];
const inserts: Row[][] = [];

function builder(table: string) {
  const filters: { in?: [string, string[]] } = {};
  let inserted: Row[] | null = null;
  const chain: Record<string, unknown> = {};
  const result = () => {
    if (inserted) {
      return {
        data: inserted.map((row, index) => ({ id: `n-${index}`, user_id: row.user_id })),
        error: null,
      };
    }
    if (table === "organizations")
      return { data: { name: "Calm Haven", slug: "calmhaven" }, error: null };
    const source = table === "notifications" ? db.sentEmails : (db[table as keyof typeof db] ?? []);
    const [column, ids] = filters.in ?? ["", []];
    return { data: source.filter((row) => ids.includes(row[column] as string)), error: null };
  };
  for (const name of ["select", "eq", "neq", "gte", "is", "order", "range"]) {
    chain[name] = () => chain;
  }
  chain.in = (column: string, ids: string[]) => {
    filters.in = [column, ids];
    return chain;
  };
  chain.insert = (rows: Row | Row[]) => {
    inserted = Array.isArray(rows) ? rows : [rows];
    inserts.push(inserted);
    return chain;
  };
  chain.maybeSingle = async () => result();
  chain.then = (onFulfilled: (value: unknown) => unknown) =>
    Promise.resolve(result()).then(onFulfilled);
  queries.push(table);
  return chain;
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) => builder(table),
    auth: {
      admin: {
        getUserById: async (id: string) => ({ data: { user: { email: `${id}@x.test` } } }),
      },
    },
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
  isPushEligibleNotificationType: (type: string) => type !== "system",
  isAccountWidePushType: () => false,
  sendMobilePushNotifications: (...args: unknown[]) => sendMobilePushNotifications(...args),
}));
vi.mock("@/lib/logger", () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { sendNotificationsToMany } from "./sender";

const ORG = "org-1";

function person(id: string, overrides: { disabled?: boolean; suspended?: boolean } = {}) {
  db.profiles.push({
    id,
    platform_role: "none",
    deactivated_at: overrides.disabled ? "2026-11-01" : null,
    terminated_at: null,
    first_name: id,
  });
  db.organization_memberships.push({ user_id: id });
  db.employees.push({
    user_id: id,
    status: "active",
    suspended_at: overrides.suspended ? "2026-11-01" : null,
  });
  // Schedule email is off by default; these people turned it on.
  db.notification_preferences.push({ user_id: id, prefs: { schedule: { email: true } } });
}

function alertFor(userId: string) {
  return {
    userId,
    title: "Your schedule changed",
    message: "Thu: Day → Night",
    metadata: { date: "2026-10-22" },
  };
}

describe("sendNotificationsToMany", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(db) as (keyof typeof db)[]) db[key] = [];
    queries.length = 0;
    inserts.length = 0;
    sendResendEmail.mockResolvedValue(undefined);
    sendMobilePushNotifications.mockResolvedValue(undefined);
  });

  it("keeps a shift change's days out of the push payload", async () => {
    person("user-0");
    await sendNotificationsToMany(ORG, "shift_change", [
      {
        ...alertFor("user-0"),
        metadata: { date: "2026-10-22", changes: [{ date: "2026-10-22", change: {} }] },
      },
    ]);

    const data = sendMobilePushNotifications.mock.calls[0]![2].data as Record<string, unknown>;
    expect(data).toMatchObject({ notificationId: "n-0", type: "shift_change", date: "2026-10-22" });
    expect(data).not.toHaveProperty("changes");
  });

  it("pushes a shared type only when asked, under the category given, with no email", async () => {
    person("user-0");
    await sendNotificationsToMany(ORG, "system", [alertFor("user-0")]);
    expect(sendMobilePushNotifications).not.toHaveBeenCalled();

    inserts.length = 0;
    sendResendEmail.mockClear();
    await sendNotificationsToMany(ORG, "system", [alertFor("user-0")], {
      category: "account",
      push: true,
      email: false,
    });
    expect(sendMobilePushNotifications).toHaveBeenCalledTimes(1);
    expect(inserts[0]).toEqual([expect.objectContaining({ category: "account" })]);
    expect(sendResendEmail).not.toHaveBeenCalled();
  });

  it("reads each fact once for everyone, however many people (F-146)", async () => {
    const ids = Array.from({ length: 40 }, (_, index) => `user-${index}`);
    for (const id of ids) person(id);

    await sendNotificationsToMany(ORG, "shift_change", ids.map(alertFor));

    // profiles twice (sign-in facts, first names), and one each of the rest.
    expect(queries.filter((table) => table !== "organizations").sort()).toEqual(
      [
        "employees",
        "notification_preferences",
        "notifications",
        "notifications",
        "notifications",
        "organization_memberships",
        "platform_leads",
        "profiles",
        "profiles",
      ].sort(),
    );
    expect(inserts[0]).toHaveLength(40);
    expect(inserts[1]).toHaveLength(40);
    expect(sendMobilePushNotifications).toHaveBeenCalledTimes(40);
    expect(sendResendEmail).toHaveBeenCalledTimes(40);
    expect(sendMobilePushNotifications.mock.calls[0]![2]).toMatchObject({
      data: { notificationId: "n-0", type: "shift_change" },
    });
  });

  it("sends at most eight people's push and email at once", async () => {
    const ids = Array.from({ length: 20 }, (_, index) => `user-${index}`);
    for (const id of ids) person(id);
    let inFlight = 0;
    let peak = 0;
    sendMobilePushNotifications.mockImplementation(async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight -= 1;
    });

    await sendNotificationsToMany(ORG, "shift_change", ids.map(alertFor));

    expect(sendMobilePushNotifications).toHaveBeenCalledTimes(20);
    expect(peak).toBeLessThanOrEqual(8);
  });

  it("keeps each person's own rules: sign-in, suspension, preference and the hourly limit", async () => {
    person("active");
    person("disabled", { disabled: true });
    person("suspended", { suspended: true });
    person("emails-off");
    db.notification_preferences = db.notification_preferences.map((row) =>
      row.user_id === "emails-off" ? { ...row, prefs: { schedule: { email: false } } } : row,
    );
    person("busy");
    db.sentEmails = Array.from({ length: 10 }, () => ({ user_id: "busy" }));

    await sendNotificationsToMany(
      ORG,
      "shift_change",
      ["active", "disabled", "suspended", "emails-off", "busy"].map(alertFor),
    );

    const inApp = inserts[0]!.map((row) => row.user_id).sort();
    expect(inApp).toEqual(["active", "busy", "emails-off", "suspended"]);
    const pushed = sendMobilePushNotifications.mock.calls.map((call) => call[0]).sort();
    expect(pushed).toEqual(["active", "busy", "emails-off"]);
    const emailed = sendResendEmail.mock.calls.map((call) => (call[0] as { to: string }).to);
    expect(emailed).toEqual(["active@x.test"]);
  });

  it("keeps an alert off the Alerts page for someone who turned In-App off, and still pushes it", async () => {
    person("shown");
    person("hidden");
    db.notification_preferences = db.notification_preferences.map((row) =>
      row.user_id === "hidden" ? { ...row, prefs: { schedule: { in_app: false } } } : row,
    );

    await sendNotificationsToMany(ORG, "shift_change", ["shown", "hidden"].map(alertFor));

    const [shown, hidden] = inserts[0]!;
    expect(shown).not.toHaveProperty("archived_at");
    expect(hidden).toMatchObject({
      channel: "in_app",
      read_at: expect.any(String),
      archived_at: expect.any(String),
    });
    expect(sendMobilePushNotifications).toHaveBeenCalledTimes(2);
  });

  it("refuses security alerts and a second alert for one person", async () => {
    await expect(sendNotificationsToMany(ORG, "security_new_device", [])).rejects.toThrow();
    await expect(
      sendNotificationsToMany(ORG, "shift_change", [alertFor("a"), alertFor("a")]),
    ).rejects.toThrow();
  });
});
