// @vitest-environment node
import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const requireOrgPermissions = vi.fn();
const loadNeedsYouCount = vi.fn();

vi.mock("@/app/api/shared/permissions", () => ({ requireOrgPermissions }));
vi.mock("@/features/dashboard/server/needs-you", () => ({ loadNeedsYouCount }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));

const REQUESTED_ORG = "11111111-1111-4111-8111-111111111111";
const SANDBOX_ORG = "22222222-2222-4222-8222-222222222222";
const PERMISSIONS = { level: 2, canApproveShiftRequests: true };

describe("/api/needs-you", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireOrgPermissions.mockResolvedValue({
      serviceClient: {},
      orgId: SANDBOX_ORG,
      actor: { id: "user-1" },
      permissions: PERMISSIONS,
    });
  });

  it("counts for the effective organization and the signed-in person", async () => {
    loadNeedsYouCount.mockResolvedValue(3);
    const { GET } = await import("./route");
    const response = await GET(
      new NextRequest(`http://localhost/api/needs-you?orgId=${REQUESTED_ORG}`),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ count: 3 });
    expect(requireOrgPermissions).toHaveBeenCalledWith(
      expect.anything(),
      REQUESTED_ORG,
      expect.any(Function),
    );
    expect(loadNeedsYouCount).toHaveBeenCalledWith(
      {},
      { orgId: SANDBOX_ORG, userId: "user-1", permissions: PERMISSIONS, asStaff: false },
    );
  });

  it("counts a manager in user view as staff", async () => {
    loadNeedsYouCount.mockResolvedValue(1);
    const { GET } = await import("./route");
    await GET(new NextRequest(`http://localhost/api/needs-you?orgId=${REQUESTED_ORG}&as=user`));
    expect(loadNeedsYouCount).toHaveBeenCalledWith({}, expect.objectContaining({ asStaff: true }));
  });

  it("refuses a malformed organization and passes on a refusal", async () => {
    const { GET } = await import("./route");
    expect((await GET(new NextRequest("http://localhost/api/needs-you?orgId=nope"))).status).toBe(
      400,
    );
    requireOrgPermissions.mockResolvedValue({
      response: NextResponse.json({ error: "no" }, { status: 403 }),
    });
    const refused = await GET(
      new NextRequest(`http://localhost/api/needs-you?orgId=${REQUESTED_ORG}`),
    );
    expect(refused.status).toBe(403);
    expect(loadNeedsYouCount).not.toHaveBeenCalled();
  });

  it("says so when the count can't be read", async () => {
    loadNeedsYouCount.mockRejectedValue(new Error("down"));
    const { GET } = await import("./route");
    const response = await GET(
      new NextRequest(`http://localhost/api/needs-you?orgId=${REQUESTED_ORG}`),
    );
    expect(response.status).toBe(500);
  });
});
