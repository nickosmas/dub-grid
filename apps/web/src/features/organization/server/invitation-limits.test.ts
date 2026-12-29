import { beforeEach, describe, expect, it, vi } from "vitest";

const checkRateLimit = vi.fn();
vi.mock("@/lib/rate-limit", () => ({
  apiLimiter: "api",
  inviteLimiter: "invite",
  emailTargetLimiter: "email",
  hashEmail: (email: string) => `hash:${email}`,
  checkRateLimit: (...args: unknown[]) => checkRateLimit(...args),
}));

import { refuseInvitationOverLimit } from "./invitation-limits";

describe("refuseInvitationOverLimit (F-360)", () => {
  beforeEach(() => {
    checkRateLimit.mockReset().mockResolvedValue({ limited: false, reset: 0 });
  });

  it("counts the sender and the address, however the address is typed", async () => {
    expect(await refuseInvitationOverLimit("actor", " Mina@Example.com ")).toBeNull();
    expect(checkRateLimit.mock.calls).toEqual([
      ["invite", "actor"],
      ["email", "invite-email:hash:mina@example.com"],
    ]);
  });

  it("refuses once one address has had too many", async () => {
    checkRateLimit
      .mockResolvedValueOnce({ limited: false, reset: 0 })
      .mockResolvedValueOnce({ limited: true, reset: Date.now() + 60_000 });
    expect((await refuseInvitationOverLimit("actor", "a@example.com"))?.status).toBe(429);
  });
});
