import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireMobileAuth = vi.fn();
const requireMobileSensitiveActionAuth = vi.fn();
const loadMobilePersonWithAccess = vi.fn();
const moveStaffRecordBack = vi.fn();
const readMoveBackEmail = vi.fn();

vi.mock("@/features/mobile/server", () => ({
  requireMobileAuth,
  requireMobileSensitiveActionAuth,
}));
vi.mock("@/features/mobile/server/person-access", () => ({ loadMobilePersonWithAccess }));
vi.mock("@/features/mobile/server/management-roster", () => ({
  getRequestIp: () => "203.0.113.9",
}));
vi.mock("@/features/employees/server/move-back", () => ({
  moveStaffRecordBack,
  readMoveBackEmail,
}));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));

const ORG_ID = "2f8a4b6e-0a8d-4a58-9d3a-0f6f1f0a1b11";
const EMP_ID = "d660d308-4e0d-4daf-84fd-6753405e6740";
const ACTOR_ID = "a1111111-1111-4111-8111-111111111111";

const movedPerson = {
  id: EMP_ID,
  employeeNumber: 1042,
  firstName: "Mina",
  lastName: "Diaz",
  employmentType: "full_time",
  phone: "",
  email: "old@dubgrid.test",
  status: "active",
  orgRole: null,
  certificationId: null,
  roleIds: [],
  seniority: 1,
  focusAreaIds: [2],
  departmentIds: [],
  deptAdminIds: [],
  managementDepartmentIds: [],
  managementDeptAdminIds: [],
  contactNotes: "",
  statusChangedAt: null,
  statusNote: "",
  userId: null,
  version: 4,
  membershipUpdatedAt: null,
  pendingInvitation: null,
};

function makeAuth(permissions: Record<string, boolean> = {}) {
  return {
    user: { id: ACTOR_ID, email: "manager@dubgrid.test" },
    currentOrg: { id: ORG_ID },
    serviceClient: { tag: "service" },
    permissions: {
      canManageEmployees: true,
      isSuperAdmin: false,
      isGridmaster: false,
      ...permissions,
    },
  };
}

function request(body: unknown = { expectedVersion: 3 }) {
  return new NextRequest(`http://localhost/api/mobile/v1/people/${EMP_ID}/move-back`, {
    method: "POST",
    headers: { "user-agent": "DubGrid/1.0" },
    body: JSON.stringify(body),
  });
}

async function post(body?: unknown) {
  const { POST } = await import("./person-move-back");
  return POST(request(body), { params: Promise.resolve({ id: EMP_ID }) });
}

describe("/api/mobile/v1/people/[id]/move-back", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireMobileAuth.mockResolvedValue(makeAuth());
    requireMobileSensitiveActionAuth.mockResolvedValue(makeAuth());
    moveStaffRecordBack.mockResolvedValue({ employee: { id: EMP_ID } });
    readMoveBackEmail.mockResolvedValue("old@dubgrid.test");
    loadMobilePersonWithAccess.mockResolvedValue({ person: movedPerson });
  });

  it("tells a manager which email they can go back to", async () => {
    const { GET } = await import("./person-move-back");
    const context = { params: Promise.resolve({ id: EMP_ID }) };

    expect(await (await GET(request(), context)).json()).toEqual({ email: "old@dubgrid.test" });
    expect(readMoveBackEmail).toHaveBeenCalledWith(
      expect.objectContaining({ orgId: ORG_ID, empId: EMP_ID }),
    );

    requireMobileAuth.mockResolvedValue(makeAuth({ canManageEmployees: false }));
    expect((await GET(request(), context)).status).toBe(403);
  });

  it("asks for fresh proof before anything else", async () => {
    requireMobileSensitiveActionAuth.mockResolvedValue({
      response: NextResponse.json({ code: "STEP_UP_REQUIRED" }, { status: 403 }),
    });

    expect((await post()).status).toBe(403);
    expect(moveStaffRecordBack).not.toHaveBeenCalled();
  });

  it("refuses someone who can't manage staff, and a body without a version", async () => {
    expect((await post({})).status).toBe(400);
    requireMobileSensitiveActionAuth.mockResolvedValue(makeAuth({ canManageEmployees: false }));
    expect((await post()).status).toBe(403);
    expect(moveStaffRecordBack).not.toHaveBeenCalled();
  });

  it("moves them back in the token's organization and answers with their page", async () => {
    const response = await post();

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, person: movedPerson });
    expect(moveStaffRecordBack).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: ORG_ID,
        empId: EMP_ID,
        expectedVersion: 3,
        actor: { id: ACTOR_ID, email: "manager@dubgrid.test" },
      }),
    );
  });
});
