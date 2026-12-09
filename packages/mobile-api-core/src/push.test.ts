import { describe, expect, it, vi } from "vitest";
import {
  deliverMobilePushNotifications,
  isAccountWidePushType,
  isRetryablePushStatus,
  readPushReceipts,
  type MobileExpoPushMessage,
} from "./push";

const payload = { title: "New sign-in", body: "A new device signed in.", data: {} };

function deps(rows: string[]) {
  return {
    fetchPushTokens: vi.fn(async () => rows.map((expo_push_token) => ({ expo_push_token }))),
    sendMessages: vi.fn(async (_messages: MobileExpoPushMessage[]) => ({ ok: true, status: 200 })),
  };
}

describe("deliverMobilePushNotifications", () => {
  it("treats every security type as account-wide and nothing else", () => {
    expect(isAccountWidePushType("security_new_device")).toBe(true);
    expect(isAccountWidePushType("security_mfa_changed")).toBe(true);
    expect(isAccountWidePushType("schedule_published")).toBe(false);
  });

  it("reaches every device on the account once, even with no organization", async () => {
    const d = deps(["token-a", "token-b", "token-a"]);

    await deliverMobilePushNotifications(
      { userId: "user-1", orgId: null, payload, accountWide: true },
      d,
    );

    expect(d.fetchPushTokens).toHaveBeenCalledWith({ userId: "user-1", orgId: null });
    const sent = d.sendMessages.mock.calls[0]?.[0] ?? [];
    expect(sent.map((message) => message.to)).toEqual(["token-a", "token-b"]);
  });

  it("ignores the event's organization for an account-wide push", async () => {
    const d = deps(["token-a"]);

    await deliverMobilePushNotifications(
      { userId: "user-1", orgId: "org-1", payload, accountWide: true },
      d,
    );

    expect(d.fetchPushTokens).toHaveBeenCalledWith({ userId: "user-1", orgId: null });
  });

  it("keeps other pushes scoped to the event's organization", async () => {
    const d = deps(["token-a"]);

    await deliverMobilePushNotifications({ userId: "user-1", orgId: "org-1", payload }, d);
    expect(d.fetchPushTokens).toHaveBeenCalledWith({ userId: "user-1", orgId: "org-1" });

    d.fetchPushTokens.mockClear();
    await deliverMobilePushNotifications({ userId: "user-1", orgId: null, payload }, d);
    expect(d.fetchPushTokens).not.toHaveBeenCalled();
  });
});

describe("what Expo answers", () => {
  it("keeps each ticket to check later and names the tokens that no longer reach a device", async () => {
    const d = deps(["token-a", "token-b", "token-c"]);
    d.sendMessages.mockResolvedValueOnce({
      ok: true,
      status: 200,
      tickets: [
        { status: "ok", id: "ticket-a" },
        { status: "error", message: "gone", details: { error: "DeviceNotRegistered" } },
        { status: "error", message: "too big", details: { error: "MessageTooBig" } },
      ],
    } as never);

    const result = await deliverMobilePushNotifications(
      { userId: "user-1", orgId: "org-1", payload },
      d,
    );

    expect(result).toEqual({
      receipts: [{ ticketId: "ticket-a", token: "token-a" }],
      unregisteredTokens: ["token-b"],
    });
  });

  it("reads receipts: a gone device, another error, and a receipt not ready yet", () => {
    const result = readPushReceipts(
      [
        { ticketId: "t1", token: "token-a" },
        { ticketId: "t2", token: "token-b" },
        { ticketId: "t3", token: "token-c" },
      ],
      {
        t1: { status: "error", details: { error: "DeviceNotRegistered" } },
        t2: { status: "error", details: { error: "MessageRateExceeded" } },
      },
    );

    expect(result).toEqual({
      unregisteredTokens: ["token-a"],
      errors: ["MessageRateExceeded"],
      answeredTicketIds: ["t1", "t2"],
    });
  });

  it("retries only a failure Expo says will pass", () => {
    expect(isRetryablePushStatus(null)).toBe(true);
    expect(isRetryablePushStatus(429)).toBe(true);
    expect(isRetryablePushStatus(503)).toBe(true);
    expect(isRetryablePushStatus(400)).toBe(false);
  });
});
