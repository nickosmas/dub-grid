import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePlatformPermission = vi.fn();
const loadSchedule = vi.fn();

vi.mock("@/lib/api-auth", () => ({
  requirePlatformPermission: async (req: NextRequest, permission: unknown) => ({
    access: ["owner"],
    ...(await requirePlatformPermission(req, permission)),
  }),
  refusePlatformAction: () => null,
}));
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => ({ service: true }) }));
vi.mock("@/features/gridmaster/server/person-activity", () => ({
  loadPersonSchedule: (...args: unknown[]) => loadSchedule(...args),
}));

import { GET } from "./route";

const ID = "11111111-1111-4111-8111-111111111111";

function call(id = ID, query = "") {
  return GET(new NextRequest(`http://localhost/api/gridmaster/staff/${id}/activity${query}`), {
    params: Promise.resolve({ employeeId: id }),
  });
}

describe("GET /api/gridmaster/staff/[employeeId]/activity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePlatformPermission.mockResolvedValue({ user: { id: "gm" } });
    loadSchedule.mockResolvedValue({ shifts: [] });
  });

  it("refuses a caller who is not a Gridmaster before reading anything", async () => {
    requirePlatformPermission.mockResolvedValueOnce({
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });
    expect((await call()).status).toBe(403);
    expect(loadSchedule).not.toHaveBeenCalled();
  });

  it("rejects an id that is not a UUID", async () => {
    expect((await call("nope")).status).toBe(400);
    expect(loadSchedule).not.toHaveBeenCalled();
  });

  it("answers 404 for an unknown staff record", async () => {
    loadSchedule.mockResolvedValueOnce(null);
    expect((await call()).status).toBe(404);
  });

  it("returns the schedule read with the service client", async () => {
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ schedule: { shifts: [] } });
    expect(loadSchedule).toHaveBeenCalledWith({ service: true }, ID, undefined);
  });

  it("reads the month asked for", async () => {
    expect((await call(ID, "?from=2026-12-01&to=2026-12-31")).status).toBe(200);
    expect(loadSchedule).toHaveBeenCalledWith({ service: true }, ID, {
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });

  it.each(["?from=2026-12-01", "?from=2026-12-31&to=2026-12-01", "?from=2020-01-01&to=2026-01-01"])(
    "refuses dates it can't read: %s",
    async (query) => {
      expect((await call(ID, query)).status).toBe(400);
      expect(loadSchedule).not.toHaveBeenCalled();
    },
  );

  it("answers 500 without detail when the read fails", async () => {
    loadSchedule.mockRejectedValueOnce(new Error("db down"));
    const response = await call();
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("db down");
  });
});
