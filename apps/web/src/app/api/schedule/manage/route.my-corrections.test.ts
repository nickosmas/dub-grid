import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireOrgPermissions = vi.fn();

vi.mock("@/app/api/shared/permissions", () => ({
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
  fetchHiddenStaffIds: async () => new Set<string>(),
  resolveEffectiveOrgId: async (_req: unknown, _userId: unknown, orgId: string) => orgId,
}));
vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: () => null }));
vi.mock("@/lib/api-auth", () => ({
  requireAuthenticatedUser: async () => ({ user: { id: "staff-user" } }),
}));
vi.mock("@/app/api/shared/schedule", () => ({
  fetchAssignmentIdByPairMap: vi.fn(),
  fetchAssignmentIdAndLabelMaps: vi.fn(async () => ({
    assignmentIdByPair: new Map(),
    assignmentLabelMap: new Map(),
  })),
}));

import { POST } from "./route";

const requestedOrgId = "11111111-1111-4111-8111-111111111111";
const effectiveOrgId = "33333333-3333-4333-8333-333333333333";

type Call = { table: string; select: string; filters: Array<[string, string, unknown]> };

function fakeServiceClient(results: Record<string, unknown>) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const call: Call = { table, select: "", filters: [] };
    calls.push(call);
    const builder = {
      select(columns: string) {
        call.select = columns;
        return builder;
      },
      eq(column: string, value: unknown) {
        call.filters.push(["eq", column, value]);
        return builder;
      },
      gte(column: string, value: unknown) {
        call.filters.push(["gte", column, value]);
        return builder;
      },
      lte(column: string, value: unknown) {
        call.filters.push(["lte", column, value]);
        return Promise.resolve({ data: results[table], error: null });
      },
      maybeSingle() {
        return Promise.resolve({ data: results[table], error: null });
      },
    };
    return builder;
  };
  return { client: { from }, calls };
}

function request(body: Record<string, unknown> = {}) {
  return new NextRequest("http://localhost/api/schedule/manage", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      action: "fetchMyCorrectedDates",
      orgId: requestedOrgId,
      startDate: "2026-11-29",
      endDate: "2026-12-05",
      ...body,
    }),
  });
}

describe("POST /api/schedule/manage fetchMyCorrectedDates", () => {
  let service: ReturnType<typeof fakeServiceClient>;

  beforeEach(() => {
    vi.clearAllMocks();
    service = fakeServiceClient({
      employees: { id: "emp-self" },
      schedule_cell_corrections: [
        { date: "2026-11-30" },
        { date: "2026-11-30" },
        { date: "2026-11-29" },
      ],
    });
    requireOrgPermissions.mockImplementation(async () => ({
      serviceClient: service.client,
      actor: { id: "staff-user" },
      orgId: effectiveOrgId,
      permissions: {},
    }));
  });

  it("lets any member ask, for their own days only", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    const allowed = requireOrgPermissions.mock.calls[0][2] as (p: object) => boolean;
    expect(allowed({})).toBe(true);
    expect(await response.json()).toEqual({ dates: ["2026-11-29", "2026-11-30"] });

    const [employees, corrections] = service.calls;
    expect(employees.table).toBe("employees");
    expect(employees.filters).toContainEqual(["eq", "user_id", "staff-user"]);
    expect(employees.filters).toContainEqual(["eq", "org_id", effectiveOrgId]);
    expect(corrections.table).toBe("schedule_cell_corrections");
    expect(corrections.select).toBe("date");
    expect(corrections.filters).toContainEqual(["eq", "emp_id", "emp-self"]);
    expect(corrections.filters).toContainEqual(["eq", "org_id", effectiveOrgId]);
  });

  it("ignores an employee id sent in the request", async () => {
    await POST(request({ empId: "44444444-4444-4444-8444-444444444444" }));
    const corrections = service.calls.find((call) => call.table === "schedule_cell_corrections");
    expect(corrections?.filters).toContainEqual(["eq", "emp_id", "emp-self"]);
  });

  it("returns nothing for a member without a staff record", async () => {
    service = fakeServiceClient({ employees: null });
    requireOrgPermissions.mockImplementation(async () => ({
      serviceClient: service.client,
      actor: { id: "staff-user" },
      orgId: effectiveOrgId,
      permissions: {},
    }));
    const response = await POST(request());
    expect(await response.json()).toEqual({ dates: [] });
    expect(service.calls.some((call) => call.table === "schedule_cell_corrections")).toBe(false);
  });
});
