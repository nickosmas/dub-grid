// @vitest-environment node
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isSignedByResend, readResendEvent } from "./resend-webhook";

const SECRET = `whsec_${Buffer.from("a test signing key").toString("base64")}`;
const NOW = Date.parse("2026-12-28T10:00:00Z");
const BODY = '{"type":"email.delivered"}';

function signed(body = BODY, at = NOW, key = "a test signing key") {
  const timestamp = String(at / 1000);
  const signature = createHmac("sha256", Buffer.from(key))
    .update(`msg_1.${timestamp}.${body}`)
    .digest("base64");
  return { "svix-id": "msg_1", "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` };
}
const check = (headers: Record<string, string>, body = BODY) =>
  isSignedByResend(body, new Headers(headers), SECRET, NOW);

describe("a Resend signature", () => {
  it("passes for the body it signed, beside others while a secret is replaced", () => {
    const headers = signed();
    expect(check(headers)).toBe(true);
    expect(
      check({ ...headers, "svix-signature": `v1,b2xk v2,eA== ${headers["svix-signature"]}` }),
    ).toBe(true);
  });

  it("fails for a changed body, another key, an old call or a missing header", () => {
    expect(check(signed(), '{"type":"email.bounced"}')).toBe(false);
    expect(check(signed(BODY, NOW, "someone else's key"))).toBe(false);
    expect(check(signed(BODY, NOW - 6 * 60_000))).toBe(false);
    expect(check({ ...signed(), "svix-timestamp": "soon" })).toBe(false);
    expect(check({})).toBe(false);
  });

  it("never passes with an empty secret", () => {
    const headers = signed(BODY, NOW, "");
    expect(isSignedByResend(BODY, new Headers(headers), "whsec_", NOW)).toBe(false);
  });
});

const event = (type: string, data: object = {}) => ({
  type,
  created_at: "2026-12-28T10:00:05.000Z",
  data: {
    created_at: "2026-12-28 10:00:00.123+00",
    email_id: "email-1",
    from: "DubGrid <notifications@dubgrid.com>",
    to: ["person@example.com"],
    subject: "Hello",
    ...data,
  },
});

describe("a Resend event", () => {
  it("says what became of the email, and why", () => {
    expect(readResendEvent(event("email.bounced", { bounce: { message: "No mailbox" } }))).toEqual({
      providerId: "email-1",
      recipient: "person@example.com",
      subject: "Hello",
      status: "bounced",
      statusAt: "2026-12-28T10:00:05.000Z",
      sentAt: "2026-12-28T10:00:00.123Z",
      problem: "No mailbox",
    });
    expect(
      readResendEvent(event("email.suppressed", { suppressed: { message: "On the list" } })),
    ).toMatchObject({ status: "blocked", problem: "On the list" });
    expect(readResendEvent(event("email.failed", { failed: { reason: "quota" } }))).toMatchObject({
      status: "failed",
      problem: "quota",
    });
  });

  it("is ignored when it is not about an email of ours, or not one we keep", () => {
    expect(readResendEvent(event("email.opened"))).toBeNull();
    expect(readResendEvent(event("email.sent", { from: "a@other.com" }))).toBeNull();
    expect(readResendEvent(event("email.sent", { from: "a@notdubgrid.com" }))).toBeNull();
    expect(readResendEvent({ type: "contact.created" })).toBeNull();
  });
});
