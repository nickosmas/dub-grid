import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const forbidIfSandboxCookie = vi.fn();
const requireSensitiveActionAuth = vi.fn();
const getServiceClient = vi.fn();

vi.mock("@/lib/api-auth", () => ({
  forbidIfSandboxCookie: (req: NextRequest) => forbidIfSandboxCookie(req),
  requireSensitiveActionAuth: (req: NextRequest) => requireSensitiveActionAuth(req),
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => getServiceClient(),
}));
vi.mock("@/lib/logger", () => ({
  default: { error: vi.fn() },
}));
vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));

describe("GET /api/auth/data-export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    forbidIfSandboxCookie.mockReturnValue(null);
  });

  it("returns STEP_UP_REQUIRED before reading personal data when proof is stale", async () => {
    requireSensitiveActionAuth.mockResolvedValue({
      response: NextResponse.json(
        { error: "Confirm your identity.", code: "STEP_UP_REQUIRED", method: "password" },
        { status: 403 },
      ),
    });

    const { GET } = await import("./route");
    const response = await GET(new NextRequest("https://app.test/api/auth/data-export"));

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ code: "STEP_UP_REQUIRED" });
    expect(getServiceClient).not.toHaveBeenCalled();
  });

  it("fails rather than leaving a section out when a read fails", async () => {
    requireSensitiveActionAuth.mockResolvedValue({ user: { id: "user-1" } });
    getServiceClient.mockReturnValue({
      from: (table: string) => {
        const result =
          table === "employees"
            ? { data: null, error: { message: "timeout" } }
            : { data: [], error: null };
        const query: Record<string, unknown> = {};
        for (const method of ["select", "eq", "gte", "in", "order", "limit", "insert"]) {
          query[method] = () => query;
        }
        query.single = () => Promise.resolve({ data: {}, error: null });
        query.then = (resolve: (value: unknown) => unknown) =>
          Promise.resolve(result).then(resolve);
        return query;
      },
    });

    const { GET } = await import("./route");
    const response = await GET(new NextRequest("https://app.test/api/auth/data-export"));
    expect(response.status).toBe(500);
  });

  it("exports published schedule snapshots only, never drafts or a test sandbox's rows (F-209)", async () => {
    requireSensitiveActionAuth.mockResolvedValue({
      user: { id: "user-1", email: "nurse@example.com" },
    });
    const cellFilters: unknown[][] = [];
    const selected = new Map<string, string>();
    getServiceClient.mockReturnValue({
      from: (table: string) => {
        const rows =
          table === "employees"
            ? [
                { id: "employee-1", org_id: "org-1" },
                { id: "practice-1", org_id: "sandbox-1" },
              ]
            : table === "organizations"
              ? [{ id: "sandbox-1" }]
              : [];
        const query: Record<string, unknown> = {};
        for (const method of ["select", "eq", "gte", "in", "order", "limit", "range", "insert"]) {
          query[method] = (...args: unknown[]) => {
            if (table === "schedule_cells") cellFilters.push([method, ...args]);
            if (method === "select") selected.set(table, String(args[0]));
            return query;
          };
        }
        query.single = () => Promise.resolve({ data: {}, error: null });
        query.then = (resolve: (value: unknown) => unknown) =>
          Promise.resolve({ data: rows, error: null }).then(resolve);
        return query;
      },
    });

    const { GET } = await import("./route");
    const response = await GET(new NextRequest("https://app.test/api/auth/data-export"));

    expect(response.status).toBe(200);
    expect(cellFilters).toContainEqual(["in", "emp_id", ["employee-1"]]);
    // Paged, since an unpaged read stops at the row cap without an error.
    expect(cellFilters).toContainEqual(["range", 0, 499]);
    expect(cellFilters).toContainEqual(["eq", "snapshots.snapshot_kind", "published"]);
    // What managers wrote about the person, and who acted, stay out (F-338).
    for (const table of ["profiles", "organization_memberships", "employees"]) {
      expect(selected.get(table)).not.toMatch(/\*|note|reason|_by\b|planned_|is_internal/);
    }
  });
});
