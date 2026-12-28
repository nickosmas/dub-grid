import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePlatformPermission = vi.fn();
const eq = vi.fn();
const select = vi.fn();

vi.mock("@/lib/api-auth", () => ({
  requirePlatformPermission: (...args: unknown[]) => requirePlatformPermission(...args),
}));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({ from: () => ({ select }) }),
}));

import { GET } from "./route";

const call = () => GET(new NextRequest("http://localhost/api/gridmaster/organizations/names"));

describe("GET /api/gridmaster/organizations/names", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePlatformPermission.mockResolvedValue({ user: { id: "gm" } });
    select.mockReturnValue({ eq });
    eq.mockReturnValue({
      order: async () => ({ data: [{ id: "o-1", name: "Calm Haven" }], error: null }),
    });
  });

  it("reads nothing for someone whose role has no list to narrow", async () => {
    requirePlatformPermission.mockResolvedValueOnce({
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });
    expect((await call()).status).toBe(403);
    expect(select).not.toHaveBeenCalled();
  });

  it("answers real organizations by name alone, for Security too", async () => {
    const response = await call();
    expect(await response.json()).toEqual({ organizations: [{ id: "o-1", name: "Calm Haven" }] });
    expect(select).toHaveBeenCalledWith("id, name");
    expect(eq).toHaveBeenCalledWith("workspace_kind", "real");
    expect(requirePlatformPermission.mock.calls[0][1]).toEqual(
      expect.arrayContaining(["activity.read", "sessions.read", "impersonation.history"]),
    );
  });
});
