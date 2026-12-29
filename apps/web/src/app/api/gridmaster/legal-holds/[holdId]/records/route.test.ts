// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({
  permission: vi.fn(),
  assurance: vi.fn(),
  burst: vi.fn(),
  open: vi.fn(),
  may: vi.fn(),
  build: vi.fn(),
  log: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api-auth", () => ({
  requirePlatformPermission: calls.permission,
  requireSensitiveActionAuth: calls.assurance,
}));
vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: () => null }));
vi.mock("@/lib/platform-impact", () => ({ refuseActionBurst: calls.burst }));
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => ({}) }));
vi.mock("@/features/gridmaster/server/legal-holds", () => ({
  readOpenLegalHold: calls.open,
  mayHandleHold: calls.may,
}));
vi.mock("@/features/gridmaster/server/legal-hold-records", () => ({
  buildHoldRecords: calls.build,
}));
vi.mock("@/app/api/gridmaster/_lib/legal-holds", () => ({ logLegalHold: calls.log }));

import { POST } from "./route";

const HOLD = "8f0f2a52-4f0c-4a57-9c39-5a2d3c1f0a11";
const post = (holdId = HOLD) =>
  POST(new NextRequest("http://localhost/x", { method: "POST" }), {
    params: Promise.resolve({ holdId }),
  });

describe("downloading a legal hold's records", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    calls.permission.mockResolvedValue({ user: { id: "gm" }, access: ["owner"] });
    calls.assurance.mockResolvedValue({});
    calls.burst.mockResolvedValue(null);
    calls.open.mockResolvedValue({ userId: "held" });
    calls.may.mockResolvedValue(true);
    calls.build.mockResolvedValue(new TextEncoder().encode("zip"));
    calls.log.mockResolvedValue(undefined);
  });

  it("sends the file and records that it was downloaded", async () => {
    const response = await post();
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/zip");
    expect(await response.text()).toBe("zip");
    expect(calls.log.mock.calls[0]!.slice(3)).toEqual(["downloaded", { userId: "held" }]);
  });

  it("asks for the permission and fresh proof before reading anything", async () => {
    const no = { response: NextResponse.json({}, { status: 403 }) };
    calls.permission.mockResolvedValueOnce(no);
    expect((await post()).status).toBe(403);
    calls.assurance.mockResolvedValueOnce(no);
    expect((await post()).status).toBe(403);
    expect(calls.open).not.toHaveBeenCalled();
  });

  it("reads as ended for a hold the caller may not handle", async () => {
    calls.may.mockResolvedValue(false);
    expect((await post()).status).toBe(409);
    calls.open.mockResolvedValue(null);
    expect((await post()).status).toBe(409);
    expect(calls.build).not.toHaveBeenCalled();
  });

  it("sends nothing when the download can't be recorded", async () => {
    calls.log.mockRejectedValue(new Error("down"));
    expect((await post()).status).toBe(500);
  });
});
