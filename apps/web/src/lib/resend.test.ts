import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: async () => true }));

const noteEmailSend = vi.hoisted(() => vi.fn(async (_event: object) => undefined));
vi.mock("@/lib/email-deliveries", () => ({ noteEmailSend }));

import { sendResendEmail } from "./resend";

const email = {
  apiKey: "re_test",
  from: "DubGrid <notifications@dubgrid.com>",
  to: "person@example.com",
  subject: "Schedule published",
  html: "<p>Hi</p>",
};

function answers(...statuses: number[]) {
  const fetchMock = vi.fn();
  for (const status of statuses) {
    fetchMock.mockResolvedValueOnce({
      ok: status < 300,
      status,
      text: async () => "failed",
      json: async () => ({ id: "email-1" }),
    });
  }
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("sendResendEmail", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("retries a keyed send Resend couldn't take, with the same key, until it is sent", async () => {
    const fetchMock = answers(503, 429, 200);

    const sending = sendResendEmail({ ...email, idempotencyKey: "key-1" });
    await vi.runAllTimersAsync();

    await expect(sending).resolves.toEqual({ id: "email-1" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const call of fetchMock.mock.calls) {
      expect((call[1] as RequestInit).headers).toMatchObject({ "Idempotency-Key": "key-1" });
    }
  });

  it("doesn't retry a refused email", async () => {
    const fetchMock = answers(422);

    await expect(sendResendEmail({ ...email, idempotencyKey: "key-1" })).rejects.toThrow(
      "Resend email failed (422)",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("records an email that never reached Resend as failed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("socket hang up")));

    await expect(sendResendEmail(email)).rejects.toThrow();
    expect(noteEmailSend).toHaveBeenCalledWith(expect.objectContaining({ status: "failed" }));
  });

  it("tries an unkeyed send once, since a retry could send it twice", async () => {
    const fetchMock = answers(503);

    await expect(sendResendEmail(email)).rejects.toThrow("Resend email failed (503)");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0]![1] as RequestInit).headers).not.toHaveProperty(
      "Idempotency-Key",
    );
  });

  it("gives up on a send that gets no answer", async () => {
    const fetchMock = answers(200);
    await sendResendEmail(email);
    expect((fetchMock.mock.calls[0]![1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  });

  it("records what it sent, and who it was about", async () => {
    answers(200);
    await sendResendEmail({ ...email, orgId: "org-1", invitationId: "invitation-1" });
    expect(noteEmailSend).toHaveBeenLastCalledWith(
      expect.objectContaining({
        providerId: "email-1",
        recipient: "person@example.com",
        status: "sent",
        orgId: "org-1",
        invitationId: "invitation-1",
      }),
    );
  });

  it("records an email Resend refused, with the reason", async () => {
    answers(422);
    await expect(sendResendEmail(email)).rejects.toThrow();
    expect(noteEmailSend).toHaveBeenLastCalledWith(
      expect.objectContaining({
        providerId: null,
        status: "failed",
        problem: "Resend refused it (422): failed",
      }),
    );
  });
});
