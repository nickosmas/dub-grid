import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePlatformPermission = vi.fn();
const loadHistory = vi.fn();

vi.mock("@/lib/api-auth", () => ({
  requirePlatformPermission: async (req: NextRequest, permission: unknown) => ({
    access: ["owner"],
    ...(await requirePlatformPermission(req, permission)),
  }),
  refusePlatformAction: () => null,
}));
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => ({ service: true }) }));
vi.mock("@/features/gridmaster/server/person-history", () => ({
  loadPersonHistory: (client: unknown, target: unknown) => loadHistory(client, target),
}));

import { GET } from "./route";

const ID = "44444444-4444-4444-8444-444444444444";

function call(id = ID) {
  return GET(new NextRequest(`http://localhost/api/gridmaster/staff/${id}/history`), {
    params: Promise.resolve({ employeeId: id }),
  });
}

describe("GET /api/gridmaster/staff/[employeeId]/history", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePlatformPermission.mockResolvedValue({ user: { id: "gm" } });
    loadHistory.mockResolvedValue({ entries: [], truncated: false });
  });

  it("refuses a caller who is not a Gridmaster before reading anything", async () => {
    requirePlatformPermission.mockResolvedValueOnce({
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });
    expect((await call()).status).toBe(403);
    expect(loadHistory).not.toHaveBeenCalled();
  });

  it("rejects an id that is not a UUID", async () => {
    expect((await call("nope")).status).toBe(400);
    expect(loadHistory).not.toHaveBeenCalled();
  });

  it("answers 404 when there is no such person", async () => {
    loadHistory.mockResolvedValueOnce(null);
    expect((await call()).status).toBe(404);
  });

  it("returns the history for the staff target", async () => {
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ entries: [], truncated: false });
    expect(loadHistory).toHaveBeenCalledWith({ service: true }, { kind: "staff", employeeId: ID });
  });

  it("answers 500 without detail when the read fails", async () => {
    loadHistory.mockRejectedValueOnce(new Error("db down"));
    const response = await call();
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("db down");
  });
});
