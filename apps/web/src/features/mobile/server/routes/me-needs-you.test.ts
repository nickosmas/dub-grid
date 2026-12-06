// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireMobileAuth = vi.fn();
const loadNeedsYouCount = vi.fn();

vi.mock("@/features/mobile/server", () => ({ requireMobileAuth }));
vi.mock("@/features/dashboard/server/needs-you", () => ({ loadNeedsYouCount }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("./cors", () => ({
  createMobileOptionsHandler: () => () => new Response(null, { status: 204 }),
  withMobileCors: (_req: unknown, response: Response) => response,
}));

const PERMISSIONS = { level: 0, isGridmaster: false };

describe("GET /api/mobile/v1/me/needs-you", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireMobileAuth.mockResolvedValue({
      serviceClient: {},
      currentOrg: { id: "org-1" },
      user: { id: "user-1" },
      permissions: PERMISSIONS,
    });
  });

  it("counts for the signed-in person in their current organization", async () => {
    loadNeedsYouCount.mockResolvedValue(2);
    const { GET } = await import("./me-needs-you");
    const response = await GET(new NextRequest("http://localhost/api/mobile/v1/me/needs-you"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ count: 2 });
    expect(loadNeedsYouCount).toHaveBeenCalledWith(
      {},
      { orgId: "org-1", userId: "user-1", permissions: PERMISSIONS, asStaff: false },
    );
  });

  it("passes on a refused sign-in and says so when the count can't be read", async () => {
    const { GET } = await import("./me-needs-you");
    requireMobileAuth.mockResolvedValueOnce({
      response: NextResponse.json({ error: "no" }, { status: 401 }),
    });
    expect((await GET(new NextRequest("http://localhost/api/mobile/v1/me/needs-you"))).status).toBe(
      401,
    );

    loadNeedsYouCount.mockRejectedValue(new Error("down"));
    expect((await GET(new NextRequest("http://localhost/api/mobile/v1/me/needs-you"))).status).toBe(
      500,
    );
  });
});
