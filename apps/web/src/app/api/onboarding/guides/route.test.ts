import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireOrgPermissions = vi.fn();
const maybeSingle = vi.fn();
const readOrganization = vi.fn();
const update = vi.fn();
const filters: string[][] = [];
vi.mock("@/app/api/shared/permissions", () => ({
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
}));
vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: () => null }));

import { POST } from "./route";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const EFFECTIVE_ORG_ID = "22222222-2222-4222-8222-222222222222";
const post = (body: unknown) =>
  POST(
    new NextRequest("http://localhost/api/onboarding/guides", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );

describe("POST /api/onboarding/guides", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    filters.length = 0;
    maybeSingle.mockResolvedValue({
      data: { tooltip_tours_completed: { earlier: "2026-12-01T00:00:00.000Z" } },
      error: null,
    });
    readOrganization.mockResolvedValue({ data: { sandbox_source_org_id: null }, error: null });
    const rows = {
      eq: (column: string, value: string) => {
        filters.push([column, value]);
        return rows;
      },
      maybeSingle,
      error: null,
    };
    update.mockReturnValue(rows);
    requireOrgPermissions.mockResolvedValue({
      actor: { id: "user-1" },
      orgId: EFFECTIVE_ORG_ID,
      serviceClient: {
        from: (table: string) =>
          table === "organizations"
            ? { select: () => ({ eq: () => ({ maybeSingle: readOrganization }) }) }
            : { select: () => rows, update },
      },
    });
  });

  it("records the guide beside earlier ones, on the caller's own membership", async () => {
    expect((await post({ orgId: ORG_ID, guide: "schedule-tour" })).status).toBe(200);
    expect(update).toHaveBeenCalledWith({
      tooltip_tours_completed: {
        earlier: "2026-12-01T00:00:00.000Z",
        "schedule-tour": expect.any(String),
      },
    });
    // Both the read and the write are the caller's own membership.
    expect(filters).toEqual([
      ["org_id", EFFECTIVE_ORG_ID],
      ["user_id", "user-1"],
      ["org_id", EFFECTIVE_ORG_ID],
      ["user_id", "user-1"],
    ]);
  });

  it("keeps what was learned in a sandbox in the organization it came from", async () => {
    readOrganization.mockResolvedValue({ data: { sandbox_source_org_id: ORG_ID }, error: null });
    expect((await post({ orgId: ORG_ID, guide: "auto-build" })).status).toBe(200);
    expect(filters.filter(([column]) => column === "org_id")).toEqual([
      ["org_id", ORG_ID],
      ["org_id", ORG_ID],
    ]);
  });

  it("refuses a guide that doesn't exist", async () => {
    expect((await post({ orgId: ORG_ID, guide: "anything" })).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it("returns the permission check's refusal", async () => {
    requireOrgPermissions.mockResolvedValue({
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });
    expect((await post({ orgId: ORG_ID, guide: "schedule-tour" })).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });
});
