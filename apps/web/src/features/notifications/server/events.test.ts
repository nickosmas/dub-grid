import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  accessLockedBody,
  paymentsReturnedBody,
  emailBlockedBody,
  dispatchNotificationEvent,
  trialExpiredBody,
} from "./events";
import { sendNotification } from "./sender";

const fromMock = vi.fn();

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    from: fromMock,
  }),
}));

vi.mock("@/lib/logger", () => ({
  default: {
    error: vi.fn(),
  },
}));

vi.mock("./sender", () => ({
  sendNotification: vi.fn(),
}));

function makeShiftRequestBuilder(data: Record<string, unknown>) {
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
  };
  return builder;
}

function makeMembershipBuilder(input: {
  superAdmins?: Array<{ user_id: string }>;
  admins?: Array<{ user_id: string; admin_permissions: Record<string, boolean> | null }>;
}) {
  let selectedRole: string | null = null;
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn((column: string, value: string) => {
      if (column === "org_role") {
        selectedRole = value;
      }
      return builder;
    }),
    is: vi.fn().mockImplementation(() =>
      Promise.resolve({
        data: selectedRole === "super_admin" ? (input.superAdmins ?? []) : (input.admins ?? []),
      }),
    ),
  };
  return builder;
}

describe("dispatchNotificationEvent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("tells each admin once about everyone added together, and each person about themselves", async () => {
    const people = [
      { id: "e1", user_id: null, first_name: "Ana", last_name: "Smith" },
      { id: "e2", user_id: "ben-user", first_name: "Ben", last_name: "Ortiz" },
    ];
    fromMock.mockImplementation((table: string) => {
      if (table === "organization_memberships") {
        return makeMembershipBuilder({
          superAdmins: [{ user_id: "super-admin-user" }, { user_id: "actor-1" }],
        });
      }
      const row = { name: "Sunrise", first_name: "Dana", last_name: "Cole" };
      const builder: Record<string, unknown> = {
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve({ data: people, error: null }).then(resolve),
      };
      for (const method of ["select", "eq", "in", "is", "order"]) builder[method] = () => builder;
      for (const method of ["single", "maybeSingle"]) {
        builder[method] = async () => ({ data: row, error: null });
      }
      return builder;
    });

    const result = await dispatchNotificationEvent("actor-1", {
      action: "employees_created",
      orgId: "org-1",
      empIds: ["e1", "e2"],
    });

    expect(result.success).toBe(true);
    const sent = vi.mocked(sendNotification).mock.calls.map((call) => [call[0], call[4]]);
    expect(sent).toEqual([
      ["super-admin-user", "Dana Cole added Ana Smith and Ben Ortiz to Sunrise."],
      ["ben-user", "Dana Cole added you to Sunrise."],
    ]);
  });

  it("reports a failure when the request can't be read, instead of telling nobody", async () => {
    const builder = makeShiftRequestBuilder({});
    builder.maybeSingle.mockResolvedValue({ data: null, error: { message: "denied" } });
    fromMock.mockImplementation(() => builder);

    const result = await dispatchNotificationEvent("requester-user", {
      action: "shift_request_created",
      orgId: "org-1",
      requestId: "request-1",
      requestType: "swap",
    });

    expect(result.success).toBe(false);
  });

  it("gives approvers a request's shifts and tells them to go to the app", async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === "shift_requests") {
        return makeShiftRequestBuilder({
          status: "pending_approval",
          type: "swap",
          requester_shift_date: "2026-11-13",
          target_shift_date: "2026-11-15",
          expires_at: "2026-11-12T20:00:00.000Z",
          requester: { user_id: "requester-user", first_name: "Alex", last_name: "North" },
          target: { user_id: "target-user", first_name: "Bri", last_name: "Shaw" },
        });
      }
      return makeMembershipBuilder({ superAdmins: [{ user_id: "super-admin-user" }] });
    });

    await dispatchNotificationEvent("requester-user", {
      action: "shift_request_created",
      orgId: "org-1",
      requestId: "request-1",
      requestType: "swap",
    });

    const options = vi.mocked(sendNotification).mock.calls[0]?.[6];
    expect(options?.email?.closing).toBe("Go to the app to approve or decline it.");
    expect(options?.email?.details?.map((detail) => detail.label)).toEqual([
      "Alex North's shift",
      "Bri Shaw's shift",
      "Expires",
    ]);
    expect(options?.email?.details?.[0]?.value).toBe("Fri, Nov 13");
  });

  it("names who is picking up, with only the date when names can't be read", async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === "shift_requests") {
        return makeShiftRequestBuilder({
          status: "pending_approval",
          type: "pickup",
          requester_shift_date: "2026-11-13",
          requester: { user_id: "requester-user", first_name: "Alex", last_name: "North" },
          target: { user_id: "target-user", first_name: "Bri", last_name: "Shaw" },
        });
      }
      return makeMembershipBuilder({ superAdmins: [{ user_id: "super-admin-user" }] });
    });

    await dispatchNotificationEvent("target-user", {
      action: "shift_request_claimed",
      orgId: "org-1",
      requestId: "request-1",
      requestType: "pickup",
    });

    const options = vi.mocked(sendNotification).mock.calls[0]?.[6];
    expect(options?.email?.details).toEqual([
      { label: "Alex North's shift", value: "Fri, Nov 13" },
      { label: "Picking up", value: "Bri Shaw" },
    ]);
  });

  it("doesn't ask an approver to decide a swap they asked for", async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === "shift_requests") {
        return makeShiftRequestBuilder({
          status: "pending_approval",
          type: "swap",
          requester_shift_date: "2026-11-13",
          requester: { user_id: "super-admin-user", first_name: "Alex", last_name: "North" },
          target: { user_id: "target-user", first_name: "Bri", last_name: "Shaw" },
        });
      }
      return makeMembershipBuilder({
        superAdmins: [{ user_id: "super-admin-user" }, { user_id: "other-admin-user" }],
      });
    });

    await dispatchNotificationEvent("target-user", {
      action: "shift_request_responded",
      orgId: "org-1",
      requestId: "request-1",
      requestType: "swap",
      accepted: true,
    });

    expect(vi.mocked(sendNotification).mock.calls.map((call) => [call[0], call[4]])).toEqual([
      ["other-admin-user", "Bri Shaw accepted Alex North's swap request."],
    ]);
  });

  it.each([
    [
      "asks an approver to decide a claim on the shift they called off",
      "call-off-1",
      {
        "super-admin-user": "Bri Shaw offered to pick up the shift you called off.",
        "other-admin-user": "Bri Shaw offered to pick up Alex North's shift.",
      },
    ],
    [
      "doesn't ask an approver to decide a claim on a shift they offered",
      null,
      { "other-admin-user": "Bri Shaw offered to pick up Alex North's shift." },
    ],
  ])("%s", async (_, parentRequestId, expected) => {
    fromMock.mockImplementation((table: string) => {
      if (table === "shift_requests") {
        return makeShiftRequestBuilder({
          status: "pending_approval",
          type: "pickup",
          parent_request_id: parentRequestId,
          requester_shift_date: "2026-11-13",
          requester: { user_id: "super-admin-user", first_name: "Alex", last_name: "North" },
          target: { user_id: "target-user", first_name: "Bri", last_name: "Shaw" },
        });
      }
      return makeMembershipBuilder({
        superAdmins: [{ user_id: "super-admin-user" }, { user_id: "other-admin-user" }],
      });
    });

    await dispatchNotificationEvent("target-user", {
      action: "shift_request_claimed",
      orgId: "org-1",
      requestId: "request-1",
      requestType: "pickup",
    });

    const messages = Object.fromEntries(
      vi.mocked(sendNotification).mock.calls.map((call) => [call[0], call[4]]),
    );
    expect(messages).toEqual(expected);
  });

  it("lists every permission that changed in the email", async () => {
    fromMock.mockImplementation(() =>
      makeSingleRowBuilder({ first_name: "Jordan", last_name: "Lee" }),
    );
    await dispatchNotificationEvent("admin-user", {
      action: "admin_permissions_changed",
      orgId: "org-1",
      targetUserId: "target-user",
      before: { canEditShifts: true },
      after: { canEditShifts: false, canPublishSchedule: true },
    });

    const options = vi.mocked(sendNotification).mock.calls[0]?.[6];
    expect(options?.email?.details?.map((detail) => detail.label)).toEqual(["Added", "Removed"]);
  });

  it("notifies the targeted teammate when a swap needs their response", async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === "shift_requests") {
        return makeShiftRequestBuilder({
          status: "open",
          type: "swap",
          requester: {
            user_id: "requester-user",
            first_name: "Alex",
            last_name: "North",
          },
          target: {
            user_id: "target-user",
            first_name: "Bri",
            last_name: "Shaw",
          },
        });
      }
      return makeMembershipBuilder({});
    });

    await dispatchNotificationEvent("requester-user", {
      action: "shift_request_created",
      orgId: "org-1",
      requestId: "request-1",
      requestType: "swap",
    });

    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect(sendNotification).toHaveBeenCalledWith(
      "target-user",
      "org-1",
      "shift_request_new",
      "Swap request for you",
      "Alex North sent you a swap request.",
      {
        requestId: "request-1",
        requestType: "swap",
        action: "respond_to_request",
        tab: "mine",
      },
      expect.anything(),
    );
  });

  it("notifies shift request approvers when a request needs approval", async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === "shift_requests") {
        return makeShiftRequestBuilder({
          status: "pending_approval",
          type: "calloff",
          requester: {
            user_id: "requester-user",
            first_name: "Alex",
            last_name: "North",
          },
          target: null,
        });
      }
      return makeMembershipBuilder({
        superAdmins: [{ user_id: "super-admin-user" }],
        admins: [
          {
            user_id: "approver-user",
            admin_permissions: { canApproveShiftRequests: true },
          },
          {
            user_id: "schedule-only-user",
            admin_permissions: { canApproveShiftRequests: false },
          },
        ],
      });
    });

    await dispatchNotificationEvent("requester-user", {
      action: "shift_request_created",
      orgId: "org-1",
      requestId: "request-1",
      requestType: "calloff",
    });

    expect(sendNotification).toHaveBeenCalledTimes(2);
    expect(sendNotification).toHaveBeenCalledWith(
      "super-admin-user",
      "org-1",
      "shift_request_new",
      "Call-off request to approve",
      "Alex North sent a call-off request.",
      {
        requestId: "request-1",
        requestType: "calloff",
        action: "approve_request",
        tab: "approval",
      },
      expect.anything(),
    );
    expect(sendNotification).toHaveBeenCalledWith(
      "approver-user",
      "org-1",
      "shift_request_new",
      "Call-off request to approve",
      "Alex North sent a call-off request.",
      {
        requestId: "request-1",
        requestType: "calloff",
        action: "approve_request",
        tab: "approval",
      },
      expect.anything(),
    );
    expect(sendNotification).not.toHaveBeenCalledWith(
      "schedule-only-user",
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
    );
  });

  // ── New PR2 events ────────────────────────────────────────────────────

  function makeSingleRowBuilder(row: Record<string, unknown> | null) {
    const builder = {
      select: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      in: vi.fn(() => builder),
      not: vi.fn(() => builder),
      is: vi.fn(() => builder),
      maybeSingle: vi.fn().mockResolvedValue({ data: row }),
    };
    return builder;
  }

  it("tells the other super_admins on membership_removed, never the removed user", async () => {
    let call = 0;
    fromMock.mockImplementation((table: string) => {
      if (table === "organizations") {
        return makeSingleRowBuilder({ name: "Acme" });
      }
      if (table === "organization_memberships") {
        call++;
        // Return super-admins list
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                is: vi.fn().mockResolvedValue({
                  data: [{ user_id: "super-1" }, { user_id: "super-2" }],
                }),
              })),
            })),
          })),
        };
      }
      return makeSingleRowBuilder(null);
    });
    void call;

    await dispatchNotificationEvent("super-1", {
      action: "membership_removed",
      orgId: "org-1",
      removedUserId: "removed-user",
    });

    // super-1 is the actor and the removed user can't sign in here (51j).
    expect(sendNotification).toHaveBeenCalledTimes(1);
    const calls = (sendNotification as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[0]?.[0]).toBe("super-2");
    expect(calls[0]?.[3]).toBe("Member removed");
  });

  it("tells the other Super Admins when someone deletes their own account", async () => {
    fromMock.mockImplementation((table: string) =>
      table === "organization_memberships"
        ? {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  is: async () => ({ data: [{ user_id: "super-1" }, { user_id: "gone" }] }),
                }),
              }),
            }),
          }
        : makeSingleRowBuilder({ name: "Acme" }),
    );

    await dispatchNotificationEvent("gone", {
      action: "member_deleted_account",
      orgId: "org-1",
      name: "Dana Reed",
      stillActiveStaff: true,
    });

    expect(sendNotification).toHaveBeenCalledExactlyOnceWith(
      "super-1",
      "org-1",
      "membership_removed",
      "Account deleted",
      "Dana Reed deleted their account and can no longer sign in to Acme. Their staff record is still active. Offboard them if they've left.",
      { removedUserId: "gone" },
    );
  });

  it("uses friendly role names in the role_changed message", async () => {
    fromMock.mockImplementation(() => makeSingleRowBuilder({ first_name: "Nic", last_name: "K" }));

    await dispatchNotificationEvent("actor-1", {
      action: "role_changed",
      orgId: "org-1",
      targetUserId: "target-1",
      fromRole: "user",
      toRole: "super_admin",
    });

    expect(sendNotification).toHaveBeenCalledWith(
      "target-1",
      "org-1",
      "system",
      "Your role changed",
      "Nic K changed your role from User to Super Admin.",
      expect.anything(),
      expect.anything(),
    );
  });

  it("does not notify the actor when admin_permissions_changed targets themselves", async () => {
    await dispatchNotificationEvent("self-user", {
      action: "admin_permissions_changed",
      orgId: "org-1",
      targetUserId: "self-user",
      before: { canApproveShiftRequests: true },
      after: { canApproveShiftRequests: false },
    });

    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("skips employee_profile_changed when the affected employee has no linked user", async () => {
    fromMock.mockImplementation(() => makeSingleRowBuilder({ user_id: null }));

    await dispatchNotificationEvent("admin-user", {
      action: "employee_profile_changed",
      orgId: "org-1",
      empId: "emp-1",
      fields: ["firstName"],
    });

    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("names three changed profile fields and counts the rest", async () => {
    fromMock.mockImplementation(() => makeSingleRowBuilder({ user_id: "emp-user" }));

    await dispatchNotificationEvent("admin-user", {
      action: "employee_profile_changed",
      orgId: "org-1",
      empId: "emp-1",
      fields: ["firstName", "lastName", "phone", "email", "roleIds", "certificationId"],
    });

    expect(sendNotification).toHaveBeenCalledWith(
      "emp-user",
      "org-1",
      "employee_profile_changed",
      "Your profile was updated",
      "First name, last name, phone number, and 3 more were updated.",
      expect.anything(),
      expect.anything(),
    );
  });

  // ── Security (account-level) ──────────────────────────────────────────

  function mockOrgTimeZone(timezone: string | null) {
    fromMock.mockImplementation((table: string) => {
      if (table !== "organizations") throw new Error(`unexpected table ${table}`);
      const builder = {
        select: vi.fn(() => builder),
        eq: vi.fn(() => builder),
        maybeSingle: vi.fn().mockResolvedValue({ data: { timezone } }),
      };
      return builder;
    });
  }

  it("dispatches security_new_device with writeInApp:false (email + push only)", async () => {
    mockOrgTimeZone("Africa/Nairobi");
    await dispatchNotificationEvent("user-1", {
      action: "security_new_device",
      orgId: "org-1",
      targetUserId: "user-1",
      supabaseSessionId: "session-9",
      platform: "ios",
      deviceLabel: "Pixel 8",
      ipAddress: "1.2.3.4",
      locationCity: "Nairobi",
      locationCountry: "Kenya",
      occurredAt: "2026-09-24T21:42:00.000Z",
    });

    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect(sendNotification).toHaveBeenCalledWith(
      "user-1",
      "org-1",
      "security_new_device",
      "New sign-in to your DubGrid account",
      // Where and when, in the organization's zone, so the reader can tell whether it was them.
      "There was a new sign-in to your DubGrid account on Pixel 8 (iOS device), near Nairobi, Kenya, on September 25, 2026 at 12:42 AM GMT+3. If this wasn't you, change your password, review your active sessions, and contact support@dubgrid.com.",
      expect.objectContaining({
        platform: "ios",
        deviceLabel: "Pixel 8",
        ipAddress: "1.2.3.4",
      }),
      // One alert per sign-in, however many times that sign-in is reported.
      expect.objectContaining({ writeInApp: false, dedupeKey: "security_new_device:session-9" }),
    );
  });

  it("still sends the new sign-in alert, in UTC, when the time zone lookup fails", async () => {
    fromMock.mockImplementation(() => {
      throw new Error("database unavailable");
    });
    await dispatchNotificationEvent("user-1", {
      action: "security_new_device",
      orgId: "org-1",
      targetUserId: "user-1",
      supabaseSessionId: "session-9",
      platform: "web",
      deviceLabel: null,
      ipAddress: null,
      occurredAt: "2026-09-24T21:42:00.000Z",
    });

    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendNotification).mock.calls[0]?.[4]).toContain(
      "September 24, 2026 at 9:42 PM UTC",
    );
  });

  it("gives the new sign-in email one labeled line per fact", async () => {
    await dispatchNotificationEvent("user-1", {
      action: "security_new_device",
      orgId: null,
      targetUserId: "user-1",
      supabaseSessionId: "session-9",
      platform: "web",
      deviceLabel: "Macintosh",
      browserName: "Chrome",
      ipAddress: null,
      locationCity: "Kakamega",
      locationCountry: "Kenya",
      occurredAt: "2026-09-26T08:01:00.000Z",
    });

    const options = vi.mocked(sendNotification).mock.calls[0]?.[6];
    expect(options?.email?.details).toEqual([
      { label: "App", value: "Web" },
      { label: "Time", value: "September 26, 2026 at 8:01 AM UTC" },
      { label: "Approximate location", value: "Kakamega, Kenya" },
      { label: "Device", value: "Chrome on Macintosh" },
    ]);
    expect(options?.email?.closing).toContain("If it wasn't you, change your password");
  });

  it("leaves out sign-in facts it does not know", async () => {
    await dispatchNotificationEvent("user-1", {
      action: "security_new_device",
      orgId: null,
      targetUserId: "user-1",
      supabaseSessionId: "session-9",
      platform: "android",
      deviceLabel: null,
      ipAddress: null,
      occurredAt: "2026-09-26T08:01:00.000Z",
    });

    const options = vi.mocked(sendNotification).mock.calls[0]?.[6];
    expect(options?.email?.details?.map((d) => d.label)).toEqual(["App", "Time", "Device"]);
    expect(options?.email?.details?.at(-1)?.value).toBe("Android device");
  });

  it("dispatches security_mfa_changed with writeInApp:false (email + push only)", async () => {
    await dispatchNotificationEvent("user-1", {
      action: "security_mfa_changed",
      orgId: "org-1",
      targetUserId: "user-1",
      enabled: true,
    });
    expect(sendNotification).toHaveBeenLastCalledWith(
      "user-1",
      "org-1",
      "security_mfa_changed",
      "Two-factor authentication enabled",
      // Someone else's authenticator locks the owner out of a reset (41c3).
      expect.stringContaining("If this wasn't you, contact support@dubgrid.com right away."),
      { enabled: true },
      expect.objectContaining({ writeInApp: false }),
    );

    await dispatchNotificationEvent("user-1", {
      action: "security_mfa_changed",
      orgId: "org-1",
      targetUserId: "user-1",
      enabled: false,
    });
    expect(sendNotification).toHaveBeenLastCalledWith(
      "user-1",
      "org-1",
      "security_mfa_changed",
      "Two-factor authentication disabled",
      expect.any(String),
      { enabled: false },
      expect.objectContaining({ writeInApp: false }),
    );
  });

  it("skips dispatch entirely for self-initiated security_session_revoked", async () => {
    await dispatchNotificationEvent("user-1", {
      action: "security_session_revoked",
      orgId: "org-1",
      targetUserId: "user-1",
      initiatedBy: "self",
      deviceLabel: "Chrome on macOS",
    });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("writes an in-app session_revoked alert when a gridmaster force-logs you out", async () => {
    await dispatchNotificationEvent("gridmaster-1", {
      action: "security_session_revoked",
      orgId: "org-1",
      targetUserId: "user-1",
      initiatedBy: "gridmaster",
    });
    expect(sendNotification).toHaveBeenLastCalledWith(
      "user-1",
      "org-1",
      "security_session_revoked",
      "We signed you out",
      expect.stringContaining("If you weren't expecting this, contact support@dubgrid.com."),
      { initiatedBy: "gridmaster", deviceLabel: null },
      expect.anything(),
    );
  });

  // ── Billing (super_admin-targeted) ────────────────────────────────────

  function makeBillingFromMock(input: {
    orgName?: string;
    superAdmins: Array<{ user_id: string }>;
    priorBillingRowExists: boolean;
  }) {
    return (table: string) => {
      if (table === "organizations") {
        return makeSingleRowBuilder({ name: input.orgName ?? "Acme Corp" });
      }
      if (table === "organization_memberships") {
        // super_admin lookup uses .select().eq("org_id").eq("org_role").is("archived_at")
        return makeMembershipBuilder({ superAdmins: input.superAdmins });
      }
      if (table === "notifications") {
        // hasBillingNotification: .select("id").eq().eq().eq().limit()
        const builder: Record<string, unknown> = {};
        builder.select = vi.fn(() => builder);
        builder.eq = vi.fn(() => builder);
        builder.limit = vi.fn().mockResolvedValue({
          data: input.priorBillingRowExists ? [{ id: "x" }] : [],
        });
        return builder;
      }
      return makeSingleRowBuilder(null);
    };
  }

  it("fans out billing_payment_failed to all super_admins, dedupes on stripeInvoiceId", async () => {
    fromMock.mockImplementation(
      makeBillingFromMock({
        orgName: "Sunrise Senior Living",
        superAdmins: [{ user_id: "sa-1" }, { user_id: "sa-2" }],
        priorBillingRowExists: false,
      }),
    );

    await dispatchNotificationEvent("stripe-webhook", {
      action: "billing_payment_failed",
      orgId: "org-1",
      stripeInvoiceId: "in_test_123",
      amountDue: 4900,
      currency: "usd",
    });

    expect(sendNotification).toHaveBeenCalledTimes(2);
    expect(sendNotification).toHaveBeenCalledWith(
      "sa-1",
      "org-1",
      "billing_payment_failed",
      "Payment failed",
      expect.stringContaining("Sunrise Senior Living"),
      expect.objectContaining({ stripeInvoiceId: "in_test_123" }),
      { email: { details: [{ label: "Amount due", value: "$49.00" }] } },
    );
  });

  it("skips billing_payment_failed dispatch when a prior row exists for the same invoice", async () => {
    fromMock.mockImplementation(
      makeBillingFromMock({
        superAdmins: [{ user_id: "sa-1" }],
        priorBillingRowExists: true,
      }),
    );

    await dispatchNotificationEvent("stripe-webhook", {
      action: "billing_payment_failed",
      orgId: "org-1",
      stripeInvoiceId: "in_test_456",
    });

    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("fans out billing_trial_ending_soon and skips when periodKey already alerted", async () => {
    fromMock.mockImplementation(
      makeBillingFromMock({
        superAdmins: [{ user_id: "sa-1" }],
        priorBillingRowExists: false,
      }),
    );
    await dispatchNotificationEvent("trial-expiry-cron", {
      action: "billing_trial_ending_soon",
      orgId: "org-1",
      trialEndsAt: "2026-06-11T00:00:00Z",
      periodKey: "2026-06-11",
    });
    expect(sendNotification).toHaveBeenCalledWith(
      "sa-1",
      "org-1",
      "billing_trial_ending_soon",
      "Your trial ends soon",
      expect.stringContaining("2026"),
      { trialEndsAt: "2026-06-11T00:00:00Z", periodKey: "2026-06-11" },
    );

    vi.mocked(sendNotification).mockClear();
    fromMock.mockImplementation(
      makeBillingFromMock({
        superAdmins: [{ user_id: "sa-1" }],
        priorBillingRowExists: true,
      }),
    );
    await dispatchNotificationEvent("trial-expiry-cron", {
      action: "billing_trial_ending_soon",
      orgId: "org-1",
      trialEndsAt: "2026-06-11T00:00:00Z",
      periodKey: "2026-06-11",
    });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  // ── Expiry sweepers + dept change ─────────────────────────────────────

  it("notifies the requester when a shift_request_expired fires", async () => {
    let firstCall = true;
    fromMock.mockImplementation((table: string) => {
      if (table === "shift_requests") {
        return makeShiftRequestBuilder({
          status: "expired",
          type: "pickup",
          requester: { user_id: "requester-user", first_name: "Sam", last_name: "Lee" },
          target: null,
        });
      }
      if (table === "notifications") {
        // hasExistingNotification dedup lookup → return empty first time
        const builder: Record<string, unknown> = {};
        builder.select = vi.fn(() => builder);
        builder.eq = vi.fn(() => builder);
        builder.limit = vi.fn(() => {
          const res = firstCall ? { data: [] } : { data: [{ id: "x" }] };
          firstCall = false;
          return res;
        });
        return builder;
      }
      return makeSingleRowBuilder(null);
    });

    await dispatchNotificationEvent("expire-requests-cron", {
      action: "shift_request_expired",
      orgId: "org-1",
      requestId: "req-1",
      requestType: "pickup",
    });

    expect(sendNotification).toHaveBeenCalledWith(
      "requester-user",
      "org-1",
      "shift_request_expired",
      "Pickup request expired",
      "Nobody decided on it in time. Send a new one if you still need it.",
      expect.objectContaining({ requestId: "req-1", requestType: "pickup" }),
      expect.anything(),
    );
  });

  it.each([
    [null, "Nobody picked up the shift you called off before it closed."],
    [
      { user_id: null, first_name: "Ana", last_name: "Diaz" },
      "The shift you called off closed before Ana Diaz's pickup was approved.",
    ],
  ])(
    "tells the absent person when the shift they called off closes (claimer %j)",
    async (target, message) => {
      fromMock.mockImplementation((table: string) => {
        if (table === "shift_requests") {
          return makeShiftRequestBuilder({
            status: "expired",
            type: "pickup",
            parent_request_id: "calloff-1",
            requester: { user_id: "requester-user", first_name: "Sam", last_name: "Lee" },
            target,
          });
        }
        if (table === "notifications") {
          const builder: Record<string, unknown> = {};
          builder.select = vi.fn(() => builder);
          builder.eq = vi.fn(() => builder);
          builder.limit = vi.fn(() => ({ data: [] }));
          return builder;
        }
        return makeSingleRowBuilder(null);
      });

      await dispatchNotificationEvent("expire-requests-cron", {
        action: "shift_request_expired",
        orgId: "org-1",
        requestId: "req-1",
        requestType: "pickup",
      });

      expect(sendNotification).toHaveBeenCalledWith(
        "requester-user",
        "org-1",
        "shift_request_expired",
        "Pickup request expired",
        message,
        expect.objectContaining({ requestId: "req-1" }),
        expect.anything(),
      );
    },
  );

  it("fans out invitation_expired to super_admins + inviter", async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === "invitations") {
        return makeSingleRowBuilder({
          invited_by: "inviter-user",
          email: "alex@example.com",
          org_id: "org-1",
        });
      }
      if (table === "organization_memberships") {
        return makeMembershipBuilder({
          superAdmins: [{ user_id: "sa-1" }, { user_id: "inviter-user" }],
        });
      }
      if (table === "organizations") {
        return makeSingleRowBuilder({ name: "Acme" });
      }
      if (table === "notifications") {
        const builder: Record<string, unknown> = {};
        builder.select = vi.fn(() => builder);
        builder.eq = vi.fn(() => builder);
        builder.limit = vi.fn().mockResolvedValue({ data: [] });
        return builder;
      }
      return makeSingleRowBuilder(null);
    });

    await dispatchNotificationEvent("expire-requests-cron", {
      action: "invitation_expired",
      orgId: "org-1",
      invitationId: "inv-1",
      inviteeEmail: "alex@example.com",
    });

    // sa-1 + inviter-user (deduped because inviter is also a super_admin)
    const calls = vi.mocked(sendNotification).mock.calls;
    const recipients = calls.map((c) => c[0]);
    expect(new Set(recipients)).toEqual(new Set(["sa-1", "inviter-user"]));
    expect(calls[0]).toEqual([
      expect.any(String),
      "org-1",
      "invitation_expired",
      "Invitation expired",
      expect.stringContaining("alex@example.com"),
      expect.objectContaining({ invitationId: "inv-1", inviteeEmail: "alex@example.com" }),
      expect.objectContaining({
        email: expect.objectContaining({
          closing: "Send a new invitation from People if they still need access.",
        }),
      }),
    ]);
  });

  it("dispatches member_dept_changed with added/removed list copy", async () => {
    await dispatchNotificationEvent("admin-user", {
      action: "member_dept_changed",
      orgId: "org-1",
      targetUserId: "target-user",
      addedDepartmentNames: ["Surgery"],
      removedDepartmentNames: ["Recovery"],
    });

    expect(sendNotification).toHaveBeenCalledWith(
      "target-user",
      "org-1",
      "member_dept_changed",
      "Your departments changed",
      "You were added to Surgery and removed from Recovery.",
      { added: ["Surgery"], removed: ["Recovery"] },
    );
  });

  it("names three departments at most in member_dept_changed and counts the rest", async () => {
    const added = ["Surgery", "Recovery", "Memory Care", "East Wing", "West Wing"];
    await dispatchNotificationEvent("admin-user", {
      action: "member_dept_changed",
      orgId: "org-1",
      targetUserId: "target-user",
      addedDepartmentNames: added,
      removedDepartmentNames: [],
    });

    expect(sendNotification).toHaveBeenCalledWith(
      "target-user",
      "org-1",
      "member_dept_changed",
      "Your departments changed",
      "You were added to Surgery, Recovery, Memory Care, and 2 more.",
      { added, removed: [] },
    );
  });

  it("skips member_dept_changed when actor == target or no changes", async () => {
    await dispatchNotificationEvent("self-user", {
      action: "member_dept_changed",
      orgId: "org-1",
      targetUserId: "self-user",
      addedDepartmentNames: ["A"],
      removedDepartmentNames: [],
    });
    expect(sendNotification).not.toHaveBeenCalled();

    await dispatchNotificationEvent("admin", {
      action: "member_dept_changed",
      orgId: "org-1",
      targetUserId: "target",
      addedDepartmentNames: [],
      removedDepartmentNames: [],
    });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("dates the trial-ended alert in the organization's time zone", () => {
    const trialEndsAt = "2026-10-09T06:49:00Z";
    expect(
      trialExpiredBody(trialEndsAt, "America/Los_Angeles", new Date("2026-10-10T00:00:00Z")),
    ).toBe(
      "Your free trial ended on October 8, 2026. Add a payment method by October 11, 2026 to keep your organization open.",
    );
    expect(trialExpiredBody(trialEndsAt, "UTC", new Date("2026-10-13T00:00:00Z"))).toBe(
      "Your free trial ended on October 9, 2026, so your organization is on hold. Add a payment method to reopen it.",
    );
  });

  it("fans out billing_trial_expired with trialEndsAt-based dedup", async () => {
    fromMock.mockImplementation(
      makeBillingFromMock({
        superAdmins: [{ user_id: "sa-1" }],
        priorBillingRowExists: false,
      }),
    );
    await dispatchNotificationEvent("trial-expiry-cron", {
      action: "billing_trial_expired",
      orgId: "org-1",
      trialEndsAt: "2026-06-08T00:00:00Z",
    });
    expect(sendNotification).toHaveBeenLastCalledWith(
      "sa-1",
      "org-1",
      "billing_trial_expired",
      "Your trial has ended",
      expect.any(String),
      { trialEndsAt: "2026-06-08T00:00:00Z" },
    );
  });
  it("tells Super Admins the date to pay by when payments return", async () => {
    fromMock.mockImplementation(
      makeBillingFromMock({ superAdmins: [{ user_id: "sa-1" }], priorBillingRowExists: false }),
    );
    const deadline = "2027-01-03T12:00:00.000Z";
    await dispatchNotificationEvent("gm-1", {
      action: "billing_payments_returned",
      orgId: "org-1",
      reason: "trial",
      deadline,
    });
    expect(sendNotification).toHaveBeenLastCalledWith(
      "sa-1",
      "org-1",
      "billing_trial_ending_soon",
      "Billing is working again",
      "You can pay again. Add a payment method by January 3, 2027 to keep your organization open.",
      { reason: "trial", deadline },
    );
  });

  it("asks for a new subscription where the old one ended", () => {
    expect(paymentsReturnedBody("subscription", "2027-01-03T12:00:00.000Z", "UTC")).toBe(
      "You can pay again. Start a new subscription by January 3, 2027 to keep your organization open.",
    );
    expect(accessLockedBody("subscription")).toContain("Your subscription has ended");
  });

  it("tells Super Admins their organization is on hold, once per lock", async () => {
    fromMock.mockImplementation(
      makeBillingFromMock({ superAdmins: [{ user_id: "sa-1" }], priorBillingRowExists: false }),
    );
    await dispatchNotificationEvent("trial-expiry-cron", {
      action: "billing_access_locked",
      orgId: "org-1",
      reason: "payment",
      lockedAt: "2026-06-03T12:00:00.000Z",
    });
    expect(sendNotification).toHaveBeenLastCalledWith(
      "sa-1",
      "org-1",
      "billing_access_locked",
      "Your organization is on hold",
      accessLockedBody("payment"),
      { reason: "payment", lockedAt: "2026-06-03T12:00:00.000Z" },
    );

    vi.mocked(sendNotification).mockClear();
    fromMock.mockImplementation(
      makeBillingFromMock({ superAdmins: [{ user_id: "sa-1" }], priorBillingRowExists: true }),
    );
    await dispatchNotificationEvent("trial-expiry-cron", {
      action: "billing_access_locked",
      orgId: "org-1",
      reason: "payment",
      lockedAt: "2026-06-03T12:00:00.000Z",
    });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("names who holds the address when a staff email can't follow its sign-in", () => {
    expect(emailBlockedBody("maya@example.com", "Sam Lee")).toBe(
      "They now sign in with maya@example.com, but Sam Lee's staff record already uses it. Change that record's email and theirs will update within a day.",
    );
    expect(emailBlockedBody("maya@example.com", null)).toBe(
      "They now sign in with maya@example.com, but another staff record already uses it. Change that record's email and theirs will update within a day.",
    );
    expect(emailBlockedBody("maya@example.com", null, { self: true })).toBe(
      "You now sign in with maya@example.com, but another staff record already uses it. Change that record's email and yours will update within a day.",
    );
  });

  it("says what ran out when access locks", () => {
    expect(accessLockedBody("trial")).toBe(
      "Your free trial and its extra days are over, so your organization is on hold. Add a payment method to reopen it.",
    );
    expect(accessLockedBody("payment")).toBe(
      "A payment is overdue, so your organization is on hold. Update your payment details to reopen it.",
    );
  });

  it("notifies both the requester and the claimant when a claimed pickup is rejected", async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === "shift_requests") {
        // Rejecting a claimed pickup clears target_emp_id on the row before
        // this re-fetch runs, so the target here is already gone.
        return makeShiftRequestBuilder({
          status: "open",
          type: "pickup",
          requester: { user_id: "requester-user", first_name: "Sam", last_name: "Lee" },
          target: null,
        });
      }
      if (table === "employees") {
        return makeSingleRowBuilder({ user_id: "claimant-user" });
      }
      return makeSingleRowBuilder(null);
    });

    await dispatchNotificationEvent("admin-user", {
      action: "shift_request_resolved",
      orgId: "org-1",
      requestId: "req-1",
      requestType: "pickup",
      approved: false,
      previousTargetEmpId: "claimant-emp",
    });

    expect(sendNotification).toHaveBeenCalledTimes(2);
    expect(sendNotification).toHaveBeenCalledWith(
      "requester-user",
      "org-1",
      "shift_request_rejected",
      "Claim on your shift declined",
      "A manager declined the claim on your shift. It's open for pickup again.",
      expect.objectContaining({ requestId: "req-1" }),
      expect.anything(),
    );
    expect(sendNotification).toHaveBeenCalledWith(
      "claimant-user",
      "org-1",
      "shift_request_rejected",
      "Claim declined",
      "The shift is open again.",
      expect.objectContaining({ requestId: "req-1", approved: false }),
      expect.anything(),
    );
  });

  // Build plan 34: the swap partner is affected as directly as the requester.
  it.each([
    [true, "shift_request_approved", "Swap approved", "was approved"],
    [false, "shift_request_rejected", "Swap declined", "was declined"],
  ] as const)(
    "notifies the swap partner at final resolution (approved=%s)",
    async (approved, type, title, phrase) => {
      fromMock.mockImplementation((table: string) => {
        if (table === "shift_requests") {
          return makeShiftRequestBuilder({
            status: approved ? "approved" : "rejected",
            type: "swap",
            requester: { user_id: "requester-user", first_name: "Sam", last_name: "Lee" },
            target: { user_id: "partner-user", first_name: "Ada", last_name: "Ng" },
          });
        }
        return makeSingleRowBuilder(null);
      });

      await dispatchNotificationEvent("admin-user", {
        action: "shift_request_resolved",
        orgId: "org-1",
        requestId: "req-1",
        requestType: "swap",
        approved,
        adminNote: "Covered",
      });

      expect(sendNotification).toHaveBeenCalledTimes(2);
      expect(sendNotification).toHaveBeenCalledWith(
        "requester-user",
        "org-1",
        type,
        expect.stringMatching(/^Swap request/),
        expect.anything(),
        expect.anything(),
        expect.anything(),
      );
      expect(sendNotification).toHaveBeenCalledWith(
        "partner-user",
        "org-1",
        type,
        title,
        `The swap with Sam Lee ${phrase}. Manager's note: Covered`,
        expect.objectContaining({ requestId: "req-1", requestType: "swap", approved }),
        expect.anything(),
      );
    },
  );

  it("never quotes a reason the app recorded as a manager's note", async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === "shift_requests") {
        return makeShiftRequestBuilder({
          status: "approved",
          type: "swap",
          requester: { user_id: "requester-user", first_name: "Sam", last_name: "Lee" },
          target: { user_id: "partner-user", first_name: "Ada", last_name: "Ng" },
        });
      }
      return makeSingleRowBuilder(null);
    });

    await dispatchNotificationEvent("admin-user", {
      action: "shift_request_resolved",
      orgId: "org-1",
      requestId: "req-1",
      requestType: "swap",
      approved: true,
      adminNote: "Assigned through the published schedule",
    });

    expect(sendNotification).toHaveBeenCalledWith(
      "partner-user",
      "org-1",
      "shift_request_approved",
      "Swap approved",
      "The swap with Sam Lee was approved.",
      expect.anything(),
      expect.anything(),
    );
  });

  it("tells both people, with the note, when a manager withdraws a swap awaiting its recipient", async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === "shift_requests") {
        return makeShiftRequestBuilder({
          status: "cancelled",
          type: "swap",
          requester: { user_id: "requester-user", first_name: "Sam", last_name: "Lee" },
          target: { user_id: "partner-user", first_name: "Ada", last_name: "Ng" },
        });
      }
      return makeSingleRowBuilder(null);
    });

    await dispatchNotificationEvent("admin-user", {
      action: "shift_request_cancelled",
      orgId: "org-1",
      requestId: "req-1",
      adminNote: "Covered another way",
    });

    expect(sendNotification).toHaveBeenCalledTimes(2);
    expect(sendNotification).toHaveBeenCalledWith(
      "requester-user",
      "org-1",
      "shift_request_rejected",
      "Request canceled",
      "A manager canceled your swap request. Manager's note: Covered another way",
      expect.objectContaining({ requestId: "req-1", requestType: "swap" }),
      expect.anything(),
    );
    expect(sendNotification).toHaveBeenCalledWith(
      "partner-user",
      "org-1",
      "shift_request_rejected",
      "Swap canceled",
      "Sam Lee's swap request was canceled. Manager's note: Covered another way",
      expect.objectContaining({ requestId: "req-1", requestType: "swap" }),
      expect.anything(),
    );
  });

  it("does not notify the other party when they are the actor", async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === "shift_requests") {
        return makeShiftRequestBuilder({
          status: "approved",
          type: "swap",
          requester: { user_id: "requester-user", first_name: "Sam", last_name: "Lee" },
          target: { user_id: "partner-user", first_name: "Ada", last_name: "Ng" },
        });
      }
      return makeSingleRowBuilder(null);
    });

    await dispatchNotificationEvent("partner-user", {
      action: "shift_request_resolved",
      orgId: "org-1",
      requestId: "req-1",
      requestType: "swap",
      approved: true,
    });

    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect(sendNotification).toHaveBeenCalledWith(
      "requester-user",
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
    );
  });

  it("skips the claimant notification when there is no previousTargetEmpId", async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === "shift_requests") {
        return makeShiftRequestBuilder({
          status: "rejected",
          type: "pickup",
          requester: { user_id: "requester-user", first_name: "Sam", last_name: "Lee" },
          target: null,
        });
      }
      return makeSingleRowBuilder(null);
    });

    await dispatchNotificationEvent("admin-user", {
      action: "shift_request_resolved",
      orgId: "org-1",
      requestId: "req-1",
      requestType: "pickup",
      approved: false,
    });

    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect(sendNotification).toHaveBeenCalledWith(
      "requester-user",
      "org-1",
      "shift_request_rejected",
      "Pickup request declined",
      expect.stringContaining("Your schedule stays as it was."),
      expect.anything(),
      expect.anything(),
    );
  });

  it("names who joined, and the role they joined as, on invitation_accepted", async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === "organizations") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: { name: "Calm Haven" } }),
            })),
          })),
        };
      }
      if (table === "invitations") {
        const filtered = {
          eq: vi.fn(() => filtered),
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              invited_by: null,
              email: "sarah@example.com",
              org_id: "org-1",
              role_to_assign: "admin",
            },
          }),
        };
        return { select: vi.fn(() => filtered) };
      }
      if (table === "profiles") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi
                .fn()
                .mockResolvedValue({ data: { first_name: "Sarah", last_name: "Chen" } }),
            })),
          })),
        };
      }
      return makeMembershipBuilder({ superAdmins: [{ user_id: "sa-1" }] });
    });

    await dispatchNotificationEvent("actor", {
      action: "invitation_accepted",
      orgId: "org-1",
      acceptedUserId: "new-user",
      invitationId: "inv-1",
    });

    expect(sendNotification).toHaveBeenCalledWith(
      "sa-1",
      "org-1",
      "invitation_accepted",
      "Invitation accepted",
      "Sarah Chen accepted their invitation and joined Calm Haven as Admin.",
      { acceptedUserId: "new-user", invitationId: "inv-1" },
      expect.anything(),
    );
  });

  describe("requests settled by an approver party", () => {
    function mockSettledSwap() {
      fromMock.mockImplementation((table: string) => {
        if (table === "shift_requests") {
          return makeShiftRequestBuilder({
            status: "approved",
            type: "swap",
            requester: { user_id: "approver-user", first_name: "Jane", last_name: "Doe" },
            target: { user_id: "recipient-user", first_name: "Sam", last_name: "Lee" },
          });
        }
        return makeMembershipBuilder({ superAdmins: [{ user_id: "super-admin-user" }] });
      });
    }

    it("does not ping the queue about an acceptance that already settled", async () => {
      mockSettledSwap();

      await dispatchNotificationEvent("recipient-user", {
        action: "shift_request_responded",
        orgId: "org-1",
        requestId: "request-1",
        requestType: "swap",
        accepted: true,
      });

      expect(sendNotification).not.toHaveBeenCalled();
    });

    it("does not ping the queue about a claim that already settled", async () => {
      fromMock.mockImplementation((table: string) => {
        if (table === "shift_requests") {
          return makeShiftRequestBuilder({
            status: "approved",
            type: "pickup",
            requester: { user_id: "approver-user", first_name: "Jane", last_name: "Doe" },
            target: { user_id: "claimant-user", first_name: "Sam", last_name: "Lee" },
          });
        }
        return makeMembershipBuilder({ superAdmins: [{ user_id: "super-admin-user" }] });
      });

      await dispatchNotificationEvent("claimant-user", {
        action: "shift_request_claimed",
        orgId: "org-1",
        requestId: "request-1",
        requestType: "pickup",
      });

      expect(sendNotification).not.toHaveBeenCalled();
    });

    it("tells the approver their request settled when the other party accepted", async () => {
      mockSettledSwap();

      await dispatchNotificationEvent("recipient-user", {
        action: "shift_request_resolved",
        orgId: "org-1",
        requestId: "request-1",
        requestType: "swap",
        approved: true,
        adminNote: "Auto-approved: Jane Doe can approve shift requests",
        autoApproved: true,
      });

      expect(sendNotification).toHaveBeenCalledTimes(2);
      expect(sendNotification).toHaveBeenCalledWith(
        "approver-user",
        "org-1",
        "shift_request_approved",
        "Swap request approved",
        "Sam Lee accepted your swap request. It's approved and on the schedule.",
        expect.objectContaining({ requestId: "request-1", approved: true }),
        expect.anything(),
      );
    });

    it("tells every other approver about an approval none of them made", async () => {
      mockSettledSwap();

      await dispatchNotificationEvent("recipient-user", {
        action: "shift_request_resolved",
        orgId: "org-1",
        requestId: "request-1",
        requestType: "swap",
        approved: true,
        adminNote: "Auto-approved: pickups and swaps need no approval",
        autoApproved: true,
      });

      expect(sendNotification).toHaveBeenCalledWith(
        "super-admin-user",
        "org-1",
        "shift_request_approved",
        "Swap approved automatically",
        "Jane Doe and Sam Lee swapped shifts. It's on the schedule, so you don't need to do anything.",
        expect.objectContaining({ requestId: "request-1", action: "view_request" }),
        expect.anything(),
      );
    });

    it("sends approvers nothing more when one of them decided", async () => {
      mockSettledSwap();

      await dispatchNotificationEvent("another-approver", {
        action: "shift_request_resolved",
        orgId: "org-1",
        requestId: "request-1",
        requestType: "swap",
        approved: true,
      });

      expect(vi.mocked(sendNotification).mock.calls.map(([userId]) => userId)).not.toContain(
        "super-admin-user",
      );
    });

    it("says why a claim is theirs where approval isn't required", async () => {
      fromMock.mockImplementation((table: string) => {
        if (table === "shift_requests") {
          return makeShiftRequestBuilder({
            status: "pending_approval",
            type: "pickup",
            requester: { user_id: "requester-user", first_name: "Jane", last_name: "Doe" },
            target: { user_id: "claimant-user", first_name: "Sam", last_name: "Lee" },
          });
        }
        return makeMembershipBuilder({ superAdmins: [{ user_id: "super-admin-user" }] });
      });

      await dispatchNotificationEvent("claimant-user", {
        action: "shift_request_claimed",
        orgId: "org-1",
        requestId: "request-1",
        requestType: "pickup",
        approvalReason: "work_limits",
      });

      expect(vi.mocked(sendNotification).mock.calls[0]?.[4]).toBe(
        "Sam Lee offered to pick up Jane Doe's shift. It needs your approval because someone would pass 5 days or 40 hours of work.",
      );
    });

    it("tells the absent person who picked up the shift they called off", async () => {
      fromMock.mockImplementation((table: string) => {
        if (table === "shift_requests") {
          return makeShiftRequestBuilder({
            status: "approved",
            type: "pickup",
            parent_request_id: "calloff-1",
            requester: { user_id: "absent-user", first_name: "Jane", last_name: "Doe" },
            target: { user_id: "claimant-user", first_name: "Sam", last_name: "Lee" },
          });
        }
        return makeMembershipBuilder({ superAdmins: [{ user_id: "super-admin-user" }] });
      });

      await dispatchNotificationEvent("claimant-user", {
        action: "shift_request_resolved",
        orgId: "org-1",
        requestId: "request-1",
        requestType: "pickup",
        approved: true,
        adminNote: "Auto-approved: Sam Lee can approve shift requests",
        autoApproved: true,
      });

      expect(sendNotification).toHaveBeenCalledWith(
        "absent-user",
        "org-1",
        "shift_request_approved",
        "Your shift was picked up",
        "Sam Lee picked up the shift you called off.",
        expect.objectContaining({ requestId: "request-1", approved: true }),
        expect.anything(),
      );
    });

    it("doesn't tell the absent person about a declined claim on that shift", async () => {
      fromMock.mockImplementation((table: string) =>
        table === "shift_requests"
          ? makeShiftRequestBuilder({
              status: "open",
              type: "pickup",
              parent_request_id: "calloff-1",
              requester: { user_id: "absent-user", first_name: "Jane", last_name: "Doe" },
              target: null,
            })
          : makeSingleRowBuilder({ user_id: "claimant-user" }),
      );

      await dispatchNotificationEvent("admin-user", {
        action: "shift_request_resolved",
        orgId: "org-1",
        requestId: "request-1",
        requestType: "pickup",
        approved: false,
        previousTargetEmpId: "claimant-emp",
      });

      expect(sendNotification).toHaveBeenCalledTimes(1);
      expect(vi.mocked(sendNotification).mock.calls[0]?.[0]).toBe("claimant-user");
    });
  });

  it("alerts the other Super Admins that someone is suspended, not the actor or them", async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === "employees") {
        return makeSingleRowBuilder({
          user_id: "suspended-user",
          first_name: "Priya",
          last_name: "Shah",
        });
      }
      return makeMembershipBuilder({
        superAdmins: [
          { user_id: "actor-user" },
          { user_id: "other-super-admin" },
          { user_id: "suspended-user" },
        ],
      });
    });

    await dispatchNotificationEvent("actor-user", {
      action: "employee_suspended",
      orgId: "org-1",
      empId: "emp-1",
    });

    expect(sendNotification).toHaveBeenCalledOnce();
    expect(sendNotification).toHaveBeenCalledWith(
      "other-super-admin",
      "org-1",
      "employee_status_changed",
      "Priya Shah is suspended",
      "They can't sign in. Their shifts stay on the schedule.",
      { empId: "emp-1", toStatus: "suspended" },
      expect.anything(),
    );
  });
});
