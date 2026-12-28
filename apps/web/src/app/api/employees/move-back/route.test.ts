import { leadRow } from "@/__tests__/helpers/platform-lead-row";
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireSensitiveActionAuth = vi.fn();
const requireAuthenticatedUser = vi.fn();
const forbidIfSandboxCookie = vi.fn();
const canManageEmployees = vi.fn();
const isOrgSuperAdminOrGridmaster = vi.fn();
const reopenAccessInOrganization = vi.fn();
const scheduleAccessReturnedNotice = vi.fn();
const findAuthUserByEmail = vi.fn();
const getUserById = vi.fn();

const ORG_ID = "2f8a4b6e-0a8d-4a58-9d3a-0f6f1f0a1b11";
const EMP_ID = "d660d308-4e0d-4daf-84fd-6753405e6740";
const ACTOR_ID = "a1111111-1111-4111-8111-111111111111";
const OLD_ID = "b2222222-2222-4222-8222-222222222222";

let employeeRow: Record<string, unknown> | null;
let movedRow: Record<string, unknown> | null;
let move: Record<string, unknown> | null;
let membership: Record<string, unknown> | null;
let profile: Record<string, unknown> | null;
let platformRole: string | null;
const employeeUpdates: Array<Record<string, unknown>> = [];
const auditRows: Array<Record<string, unknown>> = [];
const updateGuards: unknown[][] = [];

function table(name: string) {
  const chain: Record<string, unknown> = {};
  let updating = false;
  for (const method of ["select", "eq", "not", "order", "limit"]) chain[method] = () => chain;
  chain.is = (...args: unknown[]) => {
    if (updating) updateGuards.push(args);
    return chain;
  };
  chain.update = (values: Record<string, unknown>) => {
    updating = true;
    employeeUpdates.push(values);
    return chain;
  };
  chain.insert = async (values: Record<string, unknown>) => {
    auditRows.push(values);
    return { error: null };
  };
  chain.maybeSingle = async () => {
    const rows: Record<string, unknown> = {
      employees: updating ? movedRow : employeeRow,
      audit_log: move,
      organization_memberships: membership,
      profiles: profile,
      platform_leads: leadRow({ platform_role: platformRole }),
    };
    return { data: rows[name] ?? null, error: null };
  };
  chain.then = (resolve: (value: unknown) => unknown) => resolve({ data: null, error: null });
  return chain;
}

vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: () => null }));
vi.mock("@/lib/api-auth", () => ({
  forbidIfSandboxCookie: (...args: unknown[]) => forbidIfSandboxCookie(...args),
  requireAuthenticatedUser: (...args: unknown[]) => requireAuthenticatedUser(...args),
  requireSensitiveActionAuth: (...args: unknown[]) => requireSensitiveActionAuth(...args),
}));
vi.mock("@/lib/rate-limit", () => ({
  apiLimiter: {},
  checkRateLimit: async () => ({ limited: false, reset: 0, misconfigured: false }),
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({ from: table, auth: { admin: { getUserById } } }),
}));
vi.mock("@/lib/supabase-admin-users", () => ({ findAuthUserByEmail }));
vi.mock("@/app/api/shared/permissions", () => ({
  resolveEffectiveOrgId: async (_req: unknown, _user: unknown, orgId: string) => orgId,
}));
vi.mock("@/app/api/employees/shared", () => ({
  canManageEmployees: (...args: unknown[]) => canManageEmployees(...args),
  isOrgSuperAdminOrGridmaster: (...args: unknown[]) => isOrgSuperAdminOrGridmaster(...args),
}));
vi.mock("@/lib/audit/origin", () => ({ auditOrigin: async () => ({}) }));
vi.mock("@/lib/db/mappers", () => ({ rowToEmployee: (row: unknown) => row }));
vi.mock("@/features/employees/server/offboard-access", () => ({ reopenAccessInOrganization }));
vi.mock("@/features/employees/server/sign-in-moved-notice", () => ({
  scheduleAccessReturnedNotice,
}));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));

describe("/api/employees/move-back", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    employeeUpdates.length = 0;
    auditRows.length = 0;
    updateGuards.length = 0;
    employeeRow = {
      id: EMP_ID,
      userId: null,
      email: "new@dubgrid.test",
      status: "active",
      suspendedAt: null,
      version: 4,
    };
    movedRow = { ...employeeRow, userId: OLD_ID, email: "old@dubgrid.test", version: 5 };
    move = { details: { previousUserId: OLD_ID, from: { email: "old@dubgrid.test" } } };
    membership = { org_role: "user" };
    profile = { deactivated_at: null, scheduled_deletion_at: null, terminated_at: null };
    platformRole = null;
    forbidIfSandboxCookie.mockReturnValue(null);
    requireAuthenticatedUser.mockResolvedValue({ user: { id: ACTOR_ID } });
    requireSensitiveActionAuth.mockResolvedValue({ user: { id: ACTOR_ID, email: "m@x.test" } });
    canManageEmployees.mockResolvedValue(true);
    isOrgSuperAdminOrGridmaster.mockResolvedValue(false);
    reopenAccessInOrganization.mockResolvedValue(undefined);
    getUserById.mockResolvedValue({ data: { user: { email: "old@dubgrid.test" } }, error: null });
  });

  async function post(body: Record<string, unknown> = {}) {
    const { POST } = await import("./route");
    return POST(
      new NextRequest("http://localhost/api/employees/move-back", {
        method: "POST",
        body: JSON.stringify({ orgId: ORG_ID, empId: EMP_ID, expectedVersion: 4, ...body }),
      }),
    );
  }

  async function offered() {
    const { GET } = await import("./route");
    const response = await GET(
      new NextRequest(`http://localhost/api/employees/move-back?orgId=${ORG_ID}&empId=${EMP_ID}`),
    );
    return ((await response.json()) as { email?: string | null }).email;
  }

  it("returns the record to the old account, reopens its access and says so", async () => {
    expect((await post()).status).toBe(200);
    expect(employeeUpdates).toEqual([{ user_id: OLD_ID, email: "old@dubgrid.test", version: 5 }]);
    // Whoever joined with the invite first keeps the record.
    expect(updateGuards).toContainEqual(["user_id", null]);
    expect(reopenAccessInOrganization).toHaveBeenCalledWith(expect.anything(), {
      orgId: ORG_ID,
      userId: OLD_ID,
    });
    expect(auditRows[0]).toMatchObject({
      action: "employee.moved_back_to_old_email",
      details: { from: { email: "new@dubgrid.test" }, to: { email: "old@dubgrid.test" } },
    });
    expect(scheduleAccessReturnedNotice).toHaveBeenCalledWith(expect.anything(), {
      email: "old@dubgrid.test",
      orgId: ORG_ID,
    });
  });

  it("finds an earlier move's account by the address the log kept", async () => {
    move = { details: { from: { email: "old@dubgrid.test" } } };
    findAuthUserByEmail.mockResolvedValue({ id: OLD_ID });

    expect((await post()).status).toBe(200);
    expect(findAuthUserByEmail).toHaveBeenCalledWith("old@dubgrid.test");
  });

  it("puts the record back when access can't be reopened", async () => {
    reopenAccessInOrganization.mockRejectedValue(new Error("down"));

    expect((await post()).status).toBe(500);
    expect(employeeUpdates.at(-1)).toEqual({
      user_id: null,
      email: "new@dubgrid.test",
      version: 6,
    });
    expect(auditRows).toHaveLength(0);
    expect(scheduleAccessReturnedNotice).not.toHaveBeenCalled();
  });

  it("doesn't tell a suspended person they can open it", async () => {
    movedRow = { ...movedRow, suspendedAt: "2026-12-01T00:00:00Z" };

    expect((await post()).status).toBe(200);
    expect(scheduleAccessReturnedNotice).not.toHaveBeenCalled();
  });

  it("asks for fresh proof, and refuses a sandbox and someone who can't manage staff", async () => {
    requireSensitiveActionAuth.mockResolvedValueOnce({
      response: NextResponse.json({ error: "step up" }, { status: 403 }),
    });
    expect((await post()).status).toBe(403);
    forbidIfSandboxCookie.mockReturnValueOnce(NextResponse.json({}, { status: 403 }));
    expect((await post()).status).toBe(403);
    canManageEmployees.mockResolvedValue(false);
    expect((await post()).status).toBe(403);
    expect(await offered()).toBeUndefined();
    expect(employeeUpdates).toHaveLength(0);
  });

  it("lets only a Super Admin bring back an Admin", async () => {
    membership = { org_role: "admin" };
    expect((await post()).status).toBe(403);
    expect(await offered()).toBeNull();

    isOrgSuperAdminOrGridmaster.mockResolvedValue(true);
    expect(await offered()).toBe("old@dubgrid.test");
    expect((await post()).status).toBe(200);
  });

  it.each([
    ["has joined with the new email", () => (employeeRow = { ...employeeRow, userId: "other" })],
    ["was offboarded", () => (employeeRow = { ...employeeRow, status: "removed" })],
    ["was never moved", () => (move = null)],
    ["has no ended access here", () => (membership = null)],
    ["had the old account terminated", () => (profile = { ...profile, terminated_at: "x" })],
    ["is on the DubGrid team", () => (platformRole = "gridmaster")],
    [
      "deleted the old account",
      () => getUserById.mockResolvedValue({ data: { user: null }, error: { status: 404 } }),
    ],
  ])("isn't offered to, and refuses, someone who %s", async (_case, arrange) => {
    arrange();

    expect(await offered()).toBeNull();
    expect((await post()).status).toBe(409);
    expect(employeeUpdates).toHaveLength(0);
  });

  it("refuses a record that changed since it was opened, or while saving", async () => {
    expect((await post({ expectedVersion: 3 })).status).toBe(409);
    movedRow = null;
    expect((await post()).status).toBe(409);
    expect(reopenAccessInOrganization).not.toHaveBeenCalled();
  });
});
