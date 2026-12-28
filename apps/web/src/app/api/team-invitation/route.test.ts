// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  csrf: vi.fn(),
  limit: vi.fn(),
  find: vi.fn(),
  accept: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: mocks.csrf }));
vi.mock("@/lib/rate-limit", () => ({ apiLimiter: {}, checkRateLimit: mocks.limit }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => ({}) }));
vi.mock("@/app/api/gridmaster/_lib/audit", () => ({ writeGridmasterAuditLog: mocks.audit }));
vi.mock("@/features/gridmaster/server/team-invitations", () => ({
  findTeamInvitation: (_db: unknown, token: string) => mocks.find(token),
  acceptTeamInvitation: (_db: unknown, token: string, password: string) =>
    mocks.accept(token, password),
}));

import { POST } from "./route";

const TOKEN = "a".repeat(43);
const PASSWORD = "Correct-Horse-9";
const PERSON = { userId: "member-1", email: "jordan@example.com" };
const post = (body: unknown) =>
  POST(
    new NextRequest("http://gridmaster.localhost/api/team-invitation", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.resetAllMocks();
  mocks.csrf.mockReturnValue(null);
  mocks.limit.mockResolvedValue({ limited: false });
  mocks.find.mockResolvedValue(PERSON);
  mocks.accept.mockResolvedValue(PERSON);
});

describe("POST /api/team-invitation", () => {
  it("says whose invitation it is, and changes nothing", async () => {
    const response = await post({ token: TOKEN });
    expect(await response.json()).toEqual({ email: PERSON.email });
    expect(mocks.accept).not.toHaveBeenCalled();
  });

  it("sets the password and records who joined", async () => {
    expect((await post({ token: TOKEN, password: PASSWORD })).status).toBe(200);
    expect(mocks.accept).toHaveBeenCalledWith(TOKEN, PASSWORD);
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "gridmaster_team.joined",
        actor: { id: PERSON.userId, email: PERSON.email },
      }),
    );
  });

  it("still succeeds when only the log failed", async () => {
    mocks.audit.mockRejectedValue(new Error("down"));
    expect((await post({ token: TOKEN, password: PASSWORD })).status).toBe(200);
  });

  it("answers a dead, a used and a malformed link the same", async () => {
    mocks.find.mockResolvedValue(null);
    mocks.accept.mockResolvedValue(null);
    const answers = await Promise.all(
      [{ token: TOKEN }, { token: TOKEN, password: PASSWORD }, { token: "short" }].map(
        async (body) => {
          const response = await post(body);
          return [response.status, await response.json()];
        },
      ),
    );
    expect(answers[0]![0]).toBe(404);
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
  });

  it("refuses a weak password before the link is used", async () => {
    expect((await post({ token: TOKEN, password: "password" })).status).toBe(400);
    expect(mocks.accept).not.toHaveBeenCalled();
  });

  it("stops at another site's request and at the limit", async () => {
    mocks.limit.mockResolvedValueOnce({ limited: true, reset: Date.now() + 1000 });
    expect((await post({ token: TOKEN })).status).toBe(429);
    mocks.csrf.mockReturnValueOnce(NextResponse.json({}, { status: 403 }));
    expect((await post({ token: TOKEN })).status).toBe(403);
    expect(mocks.find).not.toHaveBeenCalled();
  });
});
