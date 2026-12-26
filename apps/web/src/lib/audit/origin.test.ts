// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const headers = vi.fn();
vi.mock("next/headers", () => ({ headers: () => headers() }));
vi.mock("server-only", () => ({}));

import { auditOrigin } from "./origin";

const SESSION = "11111111-1111-4111-8111-111111111111";

function cookie(sessionId: string) {
  const data = {
    sessionId,
    targetUserId: "u",
    targetOrgId: "o",
    targetOrgRole: "user",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
  return `dubgrid-impersonation=${encodeURIComponent(JSON.stringify(data))}`;
}

describe("auditOrigin", () => {
  beforeEach(() => {
    headers.mockReset();
  });

  it("records the first forwarded address, the browser and the impersonation", async () => {
    headers.mockResolvedValue(
      new Headers({
        "x-forwarded-for": "203.0.113.7, 10.0.0.1",
        "user-agent": "Safari",
        cookie: cookie(SESSION),
      }),
    );
    await expect(auditOrigin()).resolves.toEqual({
      ip_address: "203.0.113.7",
      user_agent: "Safari",
      impersonation_session_id: SESSION,
    });
  });

  it("drops an address or a session id the database would refuse", async () => {
    headers.mockResolvedValue(
      new Headers({ "x-forwarded-for": "unknown", cookie: cookie("not-a-uuid") }),
    );
    await expect(auditOrigin()).resolves.toEqual({ ip_address: null, user_agent: null });
  });

  it("keeps the entry when the address has a zone, and caps the browser's text", async () => {
    headers.mockResolvedValue(
      new Headers({ "x-forwarded-for": "fe80::1%eth0", "user-agent": "x".repeat(5000) }),
    );
    const origin = await auditOrigin();
    expect(origin.ip_address).toBeNull();
    expect(origin.user_agent).toHaveLength(512);
  });

  it("adds nothing outside a request", async () => {
    headers.mockRejectedValue(new Error("outside a request scope"));
    await expect(auditOrigin()).resolves.toEqual({});
  });
});
