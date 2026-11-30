import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const cells = vi.fn();
const filters: Array<[string, unknown]> = [];
const sessionOrgId = vi.fn((): string | null => "org-1");

vi.mock("@/lib/api-auth", () => ({
  requireAuthenticatedUser: vi.fn(async () => ({
    user: { id: "user-1" },
    sessionOrgId: sessionOrgId(),
  })),
  createRequestSupabaseClient: vi.fn(() => {
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => {
        filters.push([column, value]);
        return query;
      },
      gte: () => query,
      lte: async () => ({ data: cells(), error: null }),
    };
    return { from: () => query };
  }),
}));

vi.mock("@/app/api/shared/permissions", () => ({
  resolveEffectiveOrgId: vi.fn(async (_req: unknown, _userId: string, orgId: string) =>
    orgId === "org-1" ? "sandbox-org" : orgId,
  ),
}));
vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: vi.fn(() => null) }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));

import { POST } from "./route";

function countFor(dates: string[]) {
  return POST(
    new NextRequest("http://localhost/api/shifts/repeat-overwrites", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ empId: "22222222-2222-4222-8222-222222222222", dates }),
    }),
  ).then((response) => response.json());
}

const snapshot = (snapshot_kind: string, state_kind: string) => ({ snapshot_kind, state_kind });

describe("POST /api/shifts/repeat-overwrites", () => {
  beforeEach(() => {
    cells.mockReset();
    filters.length = 0;
    sessionOrgId.mockReturnValue("org-1");
  });

  it("reads only the session's effective organization", async () => {
    cells.mockReturnValue([]);
    await countFor(["2026-08-03"]);
    expect(filters).toContainEqual(["org_id", "sandbox-org"]);
  });

  it("refuses a session with no organization", async () => {
    sessionOrgId.mockReturnValue(null);
    const response = await POST(
      new NextRequest("http://localhost/api/shifts/repeat-overwrites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          empId: "22222222-2222-4222-8222-222222222222",
          dates: ["2026-08-03"],
        }),
      }),
    );
    expect(response.status).toBe(403);
    expect(cells).not.toHaveBeenCalled();
  });

  it("counts only the asked-for days an editor sees a shift or absence on", async () => {
    cells.mockReturnValue([
      { date: "2026-08-03", snapshots: [snapshot("draft", "worked")] },
      { date: "2026-08-04", snapshots: [snapshot("published", "absence")] },
      // Removed in the draft, so the day reads as empty.
      {
        date: "2026-08-05",
        snapshots: [snapshot("published", "worked"), snapshot("draft", "deleted")],
      },
      // Removed from the published schedule but given a shift again in the draft.
      {
        date: "2026-08-06",
        snapshots: [snapshot("published", "deleted"), snapshot("draft", "worked")],
      },
      { date: "2026-08-07", snapshots: [] },
      // Inside the range but not one of the series' days.
      { date: "2026-08-08", snapshots: [snapshot("draft", "worked")] },
    ]);

    await expect(
      countFor([
        "2026-08-03",
        "2026-08-04",
        "2026-08-05",
        "2026-08-06",
        "2026-08-07",
        "2026-08-09",
      ]),
    ).resolves.toEqual({ overwriteCount: 3 });
  });
});
