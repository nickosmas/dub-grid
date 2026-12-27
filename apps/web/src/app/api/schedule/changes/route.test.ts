// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const requireOrgPermissions = vi.fn();
const loadScheduleChanges = vi.fn();
const markScheduleChangesSeen = vi.fn();
const validateCsrfOrigin = vi.fn();

vi.mock("@/app/api/shared/permissions", () => ({ requireOrgPermissions }));
vi.mock("@/features/schedule/server/schedule-changes", () => ({
  loadScheduleChanges,
  markScheduleChangesSeen,
}));
vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));

const REQUESTED_ORG = "11111111-1111-4111-8111-111111111111";
const SANDBOX_ORG = "22222222-2222-4222-8222-222222222222";

function authorized() {
  return {
    serviceClient: {},
    orgId: SANDBOX_ORG,
    actor: { id: "user-1" },
    scheduleVisibility: { showChangeDetails: true, showPublisher: false },
  };
}

describe("/api/schedule/changes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    validateCsrfOrigin.mockReturnValue(null);
    requireOrgPermissions.mockResolvedValue(authorized());
  });

  it("reads the summary for the effective organization and the viewer's visibility", async () => {
    loadScheduleChanges.mockResolvedValue({ seenAt: "2026-12-04T00:00:00.000Z", entries: [] });
    const { GET } = await import("./route");
    const response = await GET(
      new NextRequest(`http://localhost/api/schedule/changes?orgId=${REQUESTED_ORG}`),
    );
    expect(response.status).toBe(200);
    expect(loadScheduleChanges).toHaveBeenCalledWith(
      {},
      {
        orgId: SANDBOX_ORG,
        userId: "user-1",
        visibility: { showChangeDetails: true, showPublisher: false },
        readOnly: false,
      },
    );
  });

  it("leaves no trace when a DubGrid view follows the person", async () => {
    requireOrgPermissions.mockResolvedValue({ ...authorized(), viewing: {} });
    loadScheduleChanges.mockResolvedValue({ seenAt: "2026-12-04T00:00:00.000Z", entries: [] });
    const { GET } = await import("./route");
    await GET(new NextRequest(`http://localhost/api/schedule/changes?orgId=${REQUESTED_ORG}`));
    expect(loadScheduleChanges).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ readOnly: true }),
    );
  });

  it("marks seen up to what was shown, in the effective organization", async () => {
    markScheduleChangesSeen.mockResolvedValue("2026-12-04T17:44:00.000Z");
    const { POST } = await import("./route");
    const response = await POST(
      new NextRequest("http://localhost/api/schedule/changes", {
        method: "POST",
        body: JSON.stringify({ orgId: REQUESTED_ORG, through: "2026-12-04T17:44:00.000Z" }),
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ seenAt: "2026-12-04T17:44:00.000Z" });
    expect(markScheduleChangesSeen).toHaveBeenCalledWith(
      {},
      { orgId: SANDBOX_ORG, userId: "user-1" },
      "2026-12-04T17:44:00.000Z",
    );
  });

  it("refuses a mark with no time or from another site", async () => {
    const { POST } = await import("./route");
    const bad = await POST(
      new NextRequest("http://localhost/api/schedule/changes", {
        method: "POST",
        body: JSON.stringify({ orgId: REQUESTED_ORG }),
      }),
    );
    expect(bad.status).toBe(400);

    validateCsrfOrigin.mockReturnValue(new Response(null, { status: 403 }));
    const crossSite = await POST(
      new NextRequest("http://localhost/api/schedule/changes", {
        method: "POST",
        body: JSON.stringify({ orgId: REQUESTED_ORG, through: "2026-12-04T17:44:00.000Z" }),
      }),
    );
    expect(crossSite.status).toBe(403);
    expect(markScheduleChangesSeen).not.toHaveBeenCalled();
  });
});
