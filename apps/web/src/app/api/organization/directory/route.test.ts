import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireOrgPermissions = vi.fn();
const rpc = vi.fn();

vi.mock("@/app/api/shared/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/api/shared/permissions")>()),
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
}));

import { GET } from "./route";
import { INTERNAL_IDS, VIEWERS, internalProfilesFrom } from "@/__tests__/helpers/internal-people";

const ORG_ID = "11111111-1111-4111-8111-111111111111";

function makeRequest(query: Record<string, string>) {
  const url = new URL("http://localhost/api/organization/directory");
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }
  return new NextRequest(url);
}

function makeRow(personId: string) {
  return {
    person_id: personId,
    source: "user_only",
    employee_id: null,
    employee_number: null,
    user_id: personId,
    first_name: "First",
    last_name: "Last",
    email: "person@example.com",
    phone: "",
    employee_status: null,
    org_role: "user",
    has_app_access: true,
    focus_area_ids: [],
    certification_id: null,
    role_ids: [],
    seniority: null,
    last_sign_in_at: null,
    invitation_status: null,
    scheduled_department_ids: [],
    scheduled_dept_admin_ids: [],
    management_department_ids: [],
    management_dept_admin_ids: [],
    membership_updated_at: null,
    membership_admin_permissions: null,
  };
}

describe("GET /api/organization/directory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireOrgPermissions.mockResolvedValue({
      orgId: ORG_ID,
      actor: VIEWERS.client.actor,
      serviceClient: { rpc, from: internalProfilesFrom([]) },
      permissions: { isGridmaster: false, isSuperAdmin: true, canManageEmployees: true },
    });
  });

  describe("internal accounts", () => {
    const rows = [makeRow("member-1"), makeRow("qa-person"), makeRow("qa-viewer")];

    async function directoryFor(viewer: (typeof VIEWERS)[keyof typeof VIEWERS]) {
      requireOrgPermissions.mockResolvedValue({
        orgId: ORG_ID,
        actor: viewer.actor,
        serviceClient: { rpc, from: internalProfilesFrom(INTERNAL_IDS) },
        permissions: { isGridmaster: viewer.isGridmaster, isSuperAdmin: true },
      });
      rpc.mockResolvedValue({ data: rows, error: null });
      const body = await (await GET(makeRequest({ orgId: ORG_ID, limit: "3" }))).json();
      return body as { directory: Array<{ userId: string }>; hasMore: boolean; nextOffset: number };
    }

    it("leaves them out for a client, paging by the function's rows", async () => {
      const body = await directoryFor(VIEWERS.client);
      expect(body.directory.map((person) => person.userId)).toEqual(["member-1"]);
      expect(body.hasMore).toBe(true);
      expect(body.nextOffset).toBe(3);
    });

    it("keeps them for an internal viewer and a Gridmaster", async () => {
      for (const viewer of [VIEWERS.internal, VIEWERS.gridmaster]) {
        const body = await directoryFor(viewer);
        expect(body.directory.map((person) => person.userId)).toEqual([
          "member-1",
          "qa-person",
          "qa-viewer",
        ]);
      }
    });
  });

  describe("a regular member", () => {
    async function directoryForMember(rows: Record<string, unknown>[]) {
      requireOrgPermissions.mockResolvedValue({
        orgId: ORG_ID,
        actor: { id: "viewer-1" },
        serviceClient: { rpc, from: internalProfilesFrom([]) },
        permissions: {
          isGridmaster: false,
          isSuperAdmin: false,
          canViewStaff: true,
          canViewEmployeeDetails: false,
          canManageEmployees: false,
        },
      });
      rpc.mockResolvedValue({ data: rows, error: null });
      const body = await (await GET(makeRequest({ orgId: ORG_ID }))).json();
      return body.directory as Array<Record<string, unknown>>;
    }

    it("sees no one's status, invitation or account", async () => {
      const directory = await directoryForMember([
        {
          ...makeRow("away-1"),
          source: "employee",
          employee_status: "inactive",
          management_department_ids: [4],
          management_dept_admin_ids: [4],
          membership_updated_at: "2026-11-01T00:00:00.000Z",
        },
        {
          ...makeRow("invite-1"),
          source: "pending_invite",
          user_id: null,
          has_app_access: false,
          invitation_status: "pending",
        },
      ]);

      expect(directory).toHaveLength(1);
      expect(directory[0]).toMatchObject({
        personId: "away-1",
        employeeStatus: "active",
        userId: null,
        hasAppAccess: false,
        invitationStatus: null,
        email: "",
        managementDepartmentIds: [4],
        managementDeptAdminIds: [],
        membershipUpdatedAt: null,
        // Their administrative teams still make them an Admin to see.
        isManagementUser: true,
      });
    });

    it("keeps their own account on their own row", async () => {
      const directory = await directoryForMember([makeRow("viewer-1")]);
      expect(directory[0]).toMatchObject({ userId: "viewer-1", hasAppAccess: true });
    });

    it("sees no colleague's employee number, but the seniority that orders the roster", async () => {
      const directory = await directoryForMember([
        { ...makeRow("colleague-1"), source: "employee", employee_number: 1042, seniority: 3 },
        { ...makeRow("viewer-1"), source: "employee", employee_number: 7, seniority: 1 },
      ]);

      expect(directory[0]).toMatchObject({ employeeNumber: null, seniority: 3 });
      expect(directory[1]).toMatchObject({ employeeNumber: 7, seniority: 1 });
    });

    it("sees each colleague's avatar color, as their avatar shows it everywhere", async () => {
      const directory = await directoryForMember([
        { ...makeRow("colleague-1"), source: "employee", avatar_color: 4 },
        { ...makeRow("viewer-1"), source: "employee", avatar_color: 0 },
      ]);

      expect(directory.map((person) => person.avatarColor)).toEqual([4, 0]);
    });
  });

  it("gives a staff manager every colleague's employee number", async () => {
    requireOrgPermissions.mockResolvedValue({
      orgId: ORG_ID,
      actor: { id: "manager-1" },
      serviceClient: { rpc, from: internalProfilesFrom([]) },
      permissions: {
        isGridmaster: false,
        isSuperAdmin: false,
        canViewStaff: true,
        canViewEmployeeDetails: true,
        canManageEmployees: true,
      },
    });
    rpc.mockResolvedValue({
      data: [{ ...makeRow("colleague-1"), source: "employee", employee_number: 1042 }],
      error: null,
    });

    const body = await (await GET(makeRequest({ orgId: ORG_ID }))).json();

    expect(body.directory[0]).toMatchObject({ employeeNumber: 1042 });
  });

  it("defaults to a 50-row page and requests it from the RPC", async () => {
    rpc.mockResolvedValue({ data: [], error: null });

    await GET(makeRequest({ orgId: ORG_ID }));

    expect(rpc).toHaveBeenCalledWith("get_org_directory", {
      p_org_id: ORG_ID,
      p_limit: 50,
      p_offset: 0,
    });
  });

  it("passes explicit limit/offset through to the RPC", async () => {
    rpc.mockResolvedValue({ data: [], error: null });

    await GET(makeRequest({ orgId: ORG_ID, limit: "25", offset: "75" }));

    expect(rpc).toHaveBeenCalledWith("get_org_directory", {
      p_org_id: ORG_ID,
      p_limit: 25,
      p_offset: 75,
    });
  });

  it("reports hasMore + nextOffset when a full page comes back", async () => {
    rpc.mockResolvedValue({
      data: Array.from({ length: 50 }, (_, i) => makeRow(`u:${i}`)),
      error: null,
    });

    const response = await GET(makeRequest({ orgId: ORG_ID }));
    const body = await response.json();

    expect(body.directory).toHaveLength(50);
    expect(body.hasMore).toBe(true);
    expect(body.nextOffset).toBe(50);
  });

  it("reports hasMore: false and nextOffset: null on a short page", async () => {
    rpc.mockResolvedValue({
      data: Array.from({ length: 12 }, (_, i) => makeRow(`u:${i}`)),
      error: null,
    });

    const response = await GET(makeRequest({ orgId: ORG_ID, offset: "100" }));
    const body = await response.json();

    expect(body.directory).toHaveLength(12);
    expect(body.hasMore).toBe(false);
    expect(body.nextOffset).toBeNull();
  });

  it("rejects a limit above 200", async () => {
    const response = await GET(makeRequest({ orgId: ORG_ID, limit: "500" }));
    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
});
