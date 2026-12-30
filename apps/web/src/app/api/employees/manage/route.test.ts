import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API_ERRORS } from "@dubgrid/client-errors";

const validateCsrfOrigin = vi.fn();
const requireOrgPermissions = vi.fn();
const resolveEffectiveOrgId = vi.fn();
const requireAuthenticatedUser = vi.fn();
const fetchMobileManagementMembershipRowsByUserIds = vi.fn();
const fetchMobilePendingInvitationRowByEmployeeId = vi.fn();
const rowToEmployee = vi.fn();
const forbidIfSandboxCookie = vi.fn();
const requireSensitiveActionAuth = vi.fn();
const updateUserById = vi.fn();
const followUpLinkedLoginEmailChange = vi.fn();
const employeeUpdatePayloads: unknown[] = [];
const insertPayloads: unknown[] = [];
const fetchOrgToday = vi.fn();
const membershipReads: Array<Array<[string, unknown]>> = [];
let membershipJoinedAt: string | null = null;

const belongsElsewhere = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => false));
vi.mock("@/features/employees/server/shared-membership", () => ({ belongsElsewhere }));
vi.mock("@/lib/csrf", () => ({
  validateCsrfOrigin: (req: NextRequest) => validateCsrfOrigin(req),
}));

vi.mock("@/app/api/shared/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/api/shared/permissions")>()),
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
  resolveEffectiveOrgId: (...args: unknown[]) => resolveEffectiveOrgId(...args),
}));

vi.mock("@/lib/api-auth", () => ({
  requireAuthenticatedUser: (...args: unknown[]) => requireAuthenticatedUser(...args),
  forbidIfSandboxCookie: (...args: unknown[]) => forbidIfSandboxCookie(...args),
  requireSensitiveActionAuth: (...args: unknown[]) => requireSensitiveActionAuth(...args),
}));

vi.mock("@/features/employees/server/org-today", () => ({
  fetchOrgToday: (...args: unknown[]) => fetchOrgToday(...args),
}));

const planFocusAreaShifts = vi.fn();
const clearFocusAreaShiftsAfterSave = vi.fn();
vi.mock("@/features/employees/server/focus-area-shifts", () => ({
  planFocusAreaShifts: (...args: unknown[]) => planFocusAreaShifts(...args),
  clearFocusAreaShiftsAfterSave: (...args: unknown[]) => clearFocusAreaShiftsAfterSave(...args),
}));

vi.mock("@/features/employees/server/login-email-follow-up", () => ({
  followUpLinkedLoginEmailChange: (...args: unknown[]) => followUpLinkedLoginEmailChange(...args),
}));

const checkEmployeeEmailConflict = vi.fn();
vi.mock("@/features/employees/server/contact-conflicts", () => ({
  checkEmployeeEmailConflict: (...args: unknown[]) => checkEmployeeEmailConflict(...args),
}));

vi.mock("@/app/api/shared/schedule", () => ({
  fetchAssignmentIdByPairMap: vi.fn(),
}));

vi.mock("@dubgrid/data-access", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@dubgrid/data-access")>()),
  fetchMobileManagementMembershipRowsByUserIds: (...args: unknown[]) =>
    fetchMobileManagementMembershipRowsByUserIds(...args),
  fetchMobilePendingInvitationRowByEmployeeId: (...args: unknown[]) =>
    fetchMobilePendingInvitationRowByEmployeeId(...args),
}));

const dispatchNotificationEvent = vi.fn();
vi.mock("@/features/notifications/server/events", () => ({
  dispatchNotificationEvent: (...args: unknown[]) => dispatchNotificationEvent(...args),
}));

const insertEmployees = vi.fn();
vi.mock("@/features/employees/server/insert-employees", () => ({
  MAX_EMPLOYEE_BATCH: 100,
  insertEmployees: (...args: unknown[]) => insertEmployees(...args),
}));

const reorderSeniority = vi.fn();
vi.mock("@/features/employees/server/reorder-seniority", () => ({
  reorderSeniority: (...args: unknown[]) => reorderSeniority(...args),
}));

vi.mock("@/lib/db/mappers", () => ({
  rowToAbsenceType: vi.fn((row: unknown) => row),
  employeeToRow: vi.fn(),
  rowToEmployee: (...args: unknown[]) => rowToEmployee(...args),
  rowToInvitation: vi.fn(),
}));

import { POST } from "./route";

const ORG_ID = "577a93d3-8f6a-4b45-a93d-b9731122ce11";
const EMPLOYEE_ID = "d660d308-4e0d-4daf-84fd-6753405e6740";
const VIEWER_USER_ID = "3f1c5b7e-90ab-4c3d-8e2f-6a5b4c3d2e1f";
const PERSON_USER_ID = "8af6f242-c060-4920-a7db-91b4cb66fd26";
const OTHER_ORG_USER_ID = "1b6f0c52-7d0e-4f7e-9a10-3c2d5e8f7a11";

function makeServiceClient() {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "is", "gte", "order", "limit"]) {
    chain[method] = vi.fn(() => chain);
  }
  chain.insert = vi.fn((payload: unknown) => {
    insertPayloads.push(payload);
    return chain;
  });
  chain.update = vi.fn((payload: unknown) => {
    employeeUpdatePayloads.push(payload);
    return chain;
  });
  chain.maybeSingle = vi.fn(() =>
    Promise.resolve({ data: { id: EMPLOYEE_ID, user_id: PERSON_USER_ID }, error: null }),
  );
  return {
    from: vi.fn((table: string) =>
      table === "organization_memberships"
        ? makeMembershipChain()
        : table === "focus_areas"
          ? makeFocusAreaChain()
          : chain,
    ),
    auth: { admin: { updateUserById } },
  };
}

/** The organization's live focus areas, as the staff validation reads them. */
function makeFocusAreaChain() {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "is"]) {
    chain[method] = vi.fn(() => chain);
  }
  chain.then = (resolve: (value: unknown) => unknown) =>
    Promise.resolve({ data: [{ id: 3 }], error: null }).then(resolve);
  return chain;
}

function makeMembershipChain() {
  const filters: Array<[string, unknown]> = [];
  membershipReads.push(filters);
  const chain: Record<string, unknown> = {};
  chain.select = vi.fn(() => chain);
  chain.eq = vi.fn((column: string, value: unknown) => {
    filters.push([column, value]);
    return chain;
  });
  chain.maybeSingle = vi.fn(() =>
    Promise.resolve({
      data: membershipJoinedAt ? { joined_at: membershipJoinedAt } : null,
      error: null,
    }),
  );
  return chain;
}

function makeEmployee(overrides: Record<string, unknown> = {}) {
  return {
    id: EMPLOYEE_ID,
    firstName: "Mina",
    lastName: "Diaz",
    email: "mina@dubgrid.com",
    phone: "555-0100",
    status: "active",
    contactNotes: "Weekend availability",
    statusNote: "Hold",
    employmentType: "full_time",
    certificationId: null,
    seniority: 1,
    roleIds: [],
    focusAreaIds: [],
    departmentIds: [],
    deptAdminIds: [5],
    userId: PERSON_USER_ID,
    version: 0,
    ...overrides,
  };
}

function mockAuth(permissions: Record<string, boolean>) {
  requireOrgPermissions.mockResolvedValue({
    permissions: {
      isGridmaster: false,
      isSuperAdmin: false,
      canViewStaff: true,
      canViewEmployeeDetails: false,
      canManageEmployees: false,
      ...permissions,
    },
    serviceClient: makeServiceClient(),
    actor: { id: VIEWER_USER_ID },
  });
}

function fetchEmployeeByIdRequest() {
  return new NextRequest("http://localhost/api/employees/manage", {
    method: "POST",
    body: JSON.stringify({
      action: "fetchEmployeeById",
      orgId: ORG_ID,
      employeeId: EMPLOYEE_ID,
    }),
  });
}

function updateEmployeeRequest(
  overrides: Record<string, unknown> = {},
  body: Record<string, unknown> = {},
) {
  return new NextRequest("http://localhost/api/employees/manage", {
    method: "POST",
    body: JSON.stringify({
      ...body,
      action: "updateEmployee",
      orgId: ORG_ID,
      employee: {
        id: EMPLOYEE_ID,
        firstName: "Mina",
        lastName: "Diaz",
        employmentType: "full_time",
        status: "active",
        statusChangedAt: null,
        statusNote: "",
        certificationId: null,
        roleIds: [],
        seniority: 1,
        focusAreaIds: [],
        phone: "",
        email: "mina@dubgrid.com",
        contactNotes: "",
        userId: PERSON_USER_ID,
        departmentIds: [],
        deptAdminIds: [],
        version: 0,
        ...overrides,
      },
    }),
  });
}

describe("POST /api/employees/manage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    employeeUpdatePayloads.length = 0;
    insertPayloads.length = 0;
    fetchOrgToday.mockResolvedValue("2026-10-28");
    membershipReads.length = 0;
    membershipJoinedAt = null;
    validateCsrfOrigin.mockReturnValue(null);
    requireAuthenticatedUser.mockResolvedValue({ user: { id: VIEWER_USER_ID } });
    resolveEffectiveOrgId.mockResolvedValue(ORG_ID);
    rowToEmployee.mockReturnValue(makeEmployee());
    checkEmployeeEmailConflict.mockResolvedValue({ conflict: false, conflictingEmployeeId: null });
    fetchMobileManagementMembershipRowsByUserIds.mockResolvedValue([]);
    fetchMobilePendingInvitationRowByEmployeeId.mockResolvedValue(null);
    forbidIfSandboxCookie.mockReturnValue(null);
    requireSensitiveActionAuth.mockResolvedValue({ user: { id: VIEWER_USER_ID } });
    updateUserById.mockResolvedValue({ error: null });
    planFocusAreaShifts.mockResolvedValue({ clear: [] });
    clearFocusAreaShiftsAfterSave.mockResolvedValue({ cleared: 0 });
  });

  it("rejects CSRF failures before parsing or auth", async () => {
    validateCsrfOrigin.mockReturnValueOnce(
      NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    );
    const request = new NextRequest("http://localhost/api/employees/manage", {
      method: "POST",
      body: "{",
    });

    const response = await POST(request);

    expect(response.status).toBe(403);
    expect(requireOrgPermissions).not.toHaveBeenCalled();
  });

  describe("fetchEmployeeById", () => {
    it("gives an Admin's basic profile, not their full record, to viewers without manage rights", async () => {
      // Even canViewEmployeeDetails doesn't open a management profile's full
      // record — that stays with staff managers / super admins / gridmasters.
      mockAuth({ canViewEmployeeDetails: true });
      fetchMobileManagementMembershipRowsByUserIds.mockResolvedValue([
        { user_id: PERSON_USER_ID, department_ids: [4], dept_admin_ids: [] },
      ]);

      const response = await POST(fetchEmployeeByIdRequest());

      expect(response.status).toBe(200);
      expect((await response.json()).employee).toMatchObject({
        id: EMPLOYEE_ID,
        firstName: "Mina",
        email: "",
        phone: "",
        contactNotes: "",
        userId: null,
      });
    });

    it("treats a pending management invitation the same way", async () => {
      mockAuth({ canViewEmployeeDetails: true });
      rowToEmployee.mockReturnValue(makeEmployee({ userId: null }));
      fetchMobilePendingInvitationRowByEmployeeId.mockResolvedValue({
        id: "invite-1",
        department_ids: [4],
      });

      const response = await POST(fetchEmployeeByIdRequest());

      expect(response.status).toBe(200);
      expect((await response.json()).employee).toMatchObject({ email: "", phone: "" });
    });

    it("shows a view-only caller a colleague who is Away, as Active", async () => {
      mockAuth({});
      rowToEmployee.mockReturnValue(makeEmployee({ status: "inactive", awayUntil: "2026-12-01" }));

      const payload = await (await POST(fetchEmployeeByIdRequest())).json();

      expect(payload.employee).toMatchObject({ status: "active", awayUntil: null });
    });

    it("still gives a view-only caller nothing for someone Offboarded", async () => {
      mockAuth({});
      rowToEmployee.mockReturnValue(makeEmployee({ status: "removed" }));

      const payload = await (await POST(fetchEmployeeByIdRequest())).json();

      expect(payload.employee).toBeNull();
    });

    it("returns management profiles to staff managers", async () => {
      mockAuth({ canViewEmployeeDetails: true, canManageEmployees: true });
      fetchMobileManagementMembershipRowsByUserIds.mockResolvedValue([
        { user_id: PERSON_USER_ID, department_ids: [4], dept_admin_ids: [] },
      ]);

      const response = await POST(fetchEmployeeByIdRequest());
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(payload.employee).toMatchObject({
        id: EMPLOYEE_ID,
        contactNotes: "Weekend availability",
        userId: PERSON_USER_ID,
      });
    });

    it("masks non-management employees for view-only callers", async () => {
      mockAuth({});

      const response = await POST(fetchEmployeeByIdRequest());
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(payload.employee).toMatchObject({
        id: EMPLOYEE_ID,
        contactNotes: "",
        statusNote: "",
        deptAdminIds: [],
        userId: null,
        // Personal contact details, withheld like the notes above them.
        email: "",
        phone: "",
      });
    });

    it("keeps the caller's own contact details on their own row", async () => {
      mockAuth({});
      rowToEmployee.mockReturnValue(makeEmployee({ userId: VIEWER_USER_ID }));

      const response = await POST(fetchEmployeeByIdRequest());
      const payload = await response.json();

      expect(response.status).toBe(200);
      // Withholding your own address from you would break your own profile
      // without protecting anyone.
      expect(payload.employee).toMatchObject({
        email: "mina@dubgrid.com",
        phone: "555-0100",
        userId: VIEWER_USER_ID,
      });
    });

    it("dates a linked person by their membership in this organization", async () => {
      mockAuth({ canViewEmployeeDetails: true });
      membershipJoinedAt = "2026-03-05T14:00:00.000Z";

      const response = await POST(fetchEmployeeByIdRequest());
      const payload = await response.json();

      expect(payload.employee.joinedAt).toBe("2026-03-05T14:00:00.000Z");
      expect(membershipReads).toEqual([
        [
          ["org_id", ORG_ID],
          ["user_id", PERSON_USER_ID],
        ],
      ]);
    });

    it("gives an unlinked person no joined date without reading memberships", async () => {
      mockAuth({ canViewEmployeeDetails: true });
      rowToEmployee.mockReturnValue(makeEmployee({ userId: null }));
      membershipJoinedAt = "2026-03-05T14:00:00.000Z";

      const payload = await (await POST(fetchEmployeeByIdRequest())).json();

      expect(payload.employee.joinedAt).toBeNull();
      expect(membershipReads).toEqual([]);
    });

    it("withholds a coworker's joined date from a view-only caller, but not their own", async () => {
      membershipJoinedAt = "2026-03-05T14:00:00.000Z";
      mockAuth({});
      const coworker = await (await POST(fetchEmployeeByIdRequest())).json();
      expect(coworker.employee.joinedAt).toBeNull();

      mockAuth({});
      rowToEmployee.mockReturnValue(makeEmployee({ userId: VIEWER_USER_ID }));
      const own = await (await POST(fetchEmployeeByIdRequest())).json();
      expect(own.employee.joinedAt).toBe("2026-03-05T14:00:00.000Z");
    });

    it("withholds a coworker's status from a view-only caller, but not their own", async () => {
      const statusDetails = {
        statusChangedAt: "2026-11-01T00:00:00.000Z",
        suspendedAt: "2026-11-02T00:00:00.000Z",
        suspendedUntil: "2026-11-20",
        plannedStatus: "away",
        plannedFrom: "2026-11-15",
        plannedUntil: "2026-11-22",
        plannedAbsenceTypeId: 4,
        firstDay: "2026-11-30",
      };
      mockAuth({});
      rowToEmployee.mockReturnValue(makeEmployee(statusDetails));
      const coworker = await (await POST(fetchEmployeeByIdRequest())).json();
      expect(coworker.employee).toMatchObject({
        statusChangedAt: null,
        suspendedAt: null,
        suspendedUntil: null,
        plannedStatus: null,
        plannedFrom: null,
        plannedUntil: null,
        plannedAbsenceTypeId: null,
        firstDay: null,
      });

      mockAuth({});
      rowToEmployee.mockReturnValue(makeEmployee({ ...statusDetails, userId: VIEWER_USER_ID }));
      const own = await (await POST(fetchEmployeeByIdRequest())).json();
      expect(own.employee).toMatchObject(statusDetails);
    });

    it("withholds a coworker's employee number and employment type from a view-only caller, but not their own", async () => {
      const hrFacts = { employeeNumber: 1042, employmentType: "part_time", seniority: 3 };
      mockAuth({});
      rowToEmployee.mockReturnValue(makeEmployee(hrFacts));
      const coworker = await (await POST(fetchEmployeeByIdRequest())).json();
      expect(coworker.employee).not.toHaveProperty("employeeNumber");
      expect(coworker.employee).not.toHaveProperty("employmentType");
      // Seniority sets the roster order everyone sees.
      expect(coworker.employee.seniority).toBe(3);

      mockAuth({});
      rowToEmployee.mockReturnValue(makeEmployee({ ...hrFacts, userId: VIEWER_USER_ID }));
      const own = await (await POST(fetchEmployeeByIdRequest())).json();
      expect(own.employee).toMatchObject(hrFacts);
    });

    it("gives a staff manager a coworker's employee number and employment type", async () => {
      mockAuth({ canManageEmployees: true, canViewEmployeeDetails: true });
      rowToEmployee.mockReturnValue(
        makeEmployee({ employeeNumber: 1042, employmentType: "part_time" }),
      );

      const payload = await (await POST(fetchEmployeeByIdRequest())).json();

      expect(payload.employee).toMatchObject({ employeeNumber: 1042, employmentType: "part_time" });
    });

    it("hands contact details to a viewer granted canViewEmployeeDetails", async () => {
      mockAuth({ canViewEmployeeDetails: true });

      const response = await POST(fetchEmployeeByIdRequest());
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(payload.employee).toMatchObject({
        email: "mina@dubgrid.com",
        phone: "555-0100",
      });
    });
  });

  describe("updateEmployee", () => {
    it("never names seniority or contact notes in the alert to the person", async () => {
      mockAuth({ canManageEmployees: true });
      rowToEmployee.mockReturnValue(
        makeEmployee({ seniority: 1, contactNotes: "Old", focusAreaIds: [3] }),
      );

      await POST(updateEmployeeRequest({ seniority: 7, contactNotes: "New", focusAreaIds: [3] }));

      const alertFields = dispatchNotificationEvent.mock.calls
        .map(([, event]) => event as { action: string; fields?: string[] })
        .filter((event) => event.action === "employee_profile_changed")
        .flatMap((event) => event.fields ?? []);
      expect(alertFields.length).toBeGreaterThan(0);
      expect(alertFields).not.toContain("seniority");
      expect(alertFields).not.toContain("contactNotes");
    });

    it("rejects clearing focus areas for an employee with no management access", async () => {
      mockAuth({ canManageEmployees: true });
      fetchMobileManagementMembershipRowsByUserIds.mockResolvedValue([]);

      const response = await POST(updateEmployeeRequest());

      expect(response.status).toBe(400);
      const payload = await response.json();
      expect(payload.fieldErrors.focusAreaIds).toBe("Select at least one schedule area");
    });

    it("allows clearing focus areas for an employee who also holds management access", async () => {
      mockAuth({ canManageEmployees: true });
      fetchMobileManagementMembershipRowsByUserIds.mockResolvedValue([
        { user_id: PERSON_USER_ID, department_ids: [4], dept_admin_ids: [] },
      ]);

      const response = await POST(updateEmployeeRequest());

      expect(response.status).toBe(200);
      expect(employeeUpdatePayloads).toContainEqual(expect.objectContaining({ version: 1 }));
    });

    it("refuses to make someone with no focus area inactive", async () => {
      mockAuth({ canManageEmployees: true });
      fetchMobileManagementMembershipRowsByUserIds.mockResolvedValue([
        { user_id: PERSON_USER_ID, department_ids: [4], dept_admin_ids: [] },
      ]);

      const response = await POST(updateEmployeeRequest({ status: "inactive" }));

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: "Only someone on the schedule can be marked away.",
        code: "NOT_ON_SCHEDULE",
      });
      expect(employeeUpdatePayloads).toHaveLength(0);
    });

    it("lets someone on the schedule be made inactive", async () => {
      mockAuth({ canManageEmployees: true });

      const response = await POST(updateEmployeeRequest({ status: "inactive", focusAreaIds: [3] }));

      expect(response.status).toBe(200);
      expect(employeeUpdatePayloads).toContainEqual(expect.objectContaining({ version: 1 }));
    });

    describe("focus area shifts (51i)", () => {
      const eastWing = {
        focusAreaId: 3,
        focusAreaName: "East Wing",
        count: 2,
        firstDate: "2026-11-03",
        lastDate: "2026-11-05",
      };

      it("asks the plan with the focus areas before and after and the decision", async () => {
        mockAuth({ canManageEmployees: true });
        rowToEmployee.mockReturnValue(makeEmployee({ focusAreaIds: [3, 4] }));

        await POST(updateEmployeeRequest({ focusAreaIds: [4] }, { focusAreaShifts: "keep" }));

        expect(planFocusAreaShifts).toHaveBeenCalledWith(expect.anything(), {
          orgId: ORG_ID,
          employeeId: EMPLOYEE_ID,
          before: [3, 4],
          after: [4],
          decision: "keep",
        });
      });

      it("refuses a save the plan refuses, before writing anything", async () => {
        mockAuth({ canManageEmployees: true });
        const refusal = {
          error: "Choose whether to clear or keep their 2 upcoming shifts in East Wing.",
          code: "FOCUS_AREA_SHIFTS_DECISION",
          focusAreaShifts: [eastWing],
        };
        planFocusAreaShifts.mockResolvedValue({ refuse: refusal });

        const response = await POST(
          updateEmployeeRequest({ focusAreaIds: [4], email: "new@dubgrid.com" }),
        );

        expect(response.status).toBe(409);
        await expect(response.json()).resolves.toEqual(refusal);
        expect(employeeUpdatePayloads).toHaveLength(0);
        expect(updateUserById).not.toHaveBeenCalled();
        expect(clearFocusAreaShiftsAfterSave).not.toHaveBeenCalled();
      });

      it("clears the planned areas after the save", async () => {
        mockAuth({ canManageEmployees: true });
        planFocusAreaShifts.mockResolvedValue({ clear: [eastWing] });
        clearFocusAreaShiftsAfterSave.mockResolvedValue({ cleared: 2 });

        const response = await POST(
          updateEmployeeRequest({ focusAreaIds: [4] }, { focusAreaShifts: "clear" }),
        );

        expect(response.status).toBe(200);
        expect(employeeUpdatePayloads).toContainEqual(expect.objectContaining({ version: 1 }));
        expect(clearFocusAreaShiftsAfterSave).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            orgId: ORG_ID,
            employeeId: EMPLOYEE_ID,
            firstName: "Mina",
            lastName: "Diaz",
            areas: [eastWing],
            actor: { id: VIEWER_USER_ID, email: null },
          }),
        );
        const payload = await response.json();
        expect(payload).not.toHaveProperty("focusAreaShiftsNotCleared");
      });

      it("keeps the save and says so when the clear fails", async () => {
        mockAuth({ canManageEmployees: true });
        planFocusAreaShifts.mockResolvedValue({ clear: [eastWing] });
        clearFocusAreaShiftsAfterSave.mockResolvedValue({ notCleared: "Saved, but not cleared." });

        const response = await POST(
          updateEmployeeRequest({ focusAreaIds: [4] }, { focusAreaShifts: "clear" }),
        );

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toMatchObject({
          focusAreaShiftsNotCleared: "Saved, but not cleared.",
        });
      });

      it("refuses an answer it doesn't know", async () => {
        mockAuth({ canManageEmployees: true });

        const response = await POST(
          updateEmployeeRequest({ focusAreaIds: [4] }, { focusAreaShifts: "later" }),
        );

        expect(response.status).toBe(400);
        expect(employeeUpdatePayloads).toHaveLength(0);
      });
    });

    describe("first day (51g4)", () => {
      const firstDayAudit = () =>
        insertPayloads.find(
          (payload) => (payload as { action?: string }).action === "employee.updated",
        ) as { details: { changedFields: string[]; from: object; to: object } } | undefined;

      it("refuses a new first day more than a year ahead, before writing", async () => {
        mockAuth({ canManageEmployees: true });

        const response = await POST(
          updateEmployeeRequest({ focusAreaIds: [3], firstDay: "2027-10-29" }),
        );

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toEqual({
          error: "Choose a first day from today up to a year ahead.",
          code: "FIRST_DAY_INVALID",
        });
        expect(employeeUpdatePayloads).toHaveLength(0);
      });

      it("refuses a new past first day, before writing", async () => {
        mockAuth({ canManageEmployees: true });

        const response = await POST(
          updateEmployeeRequest({ focusAreaIds: [3], firstDay: "2026-10-27" }),
        );

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ code: "FIRST_DAY_INVALID" });
        expect(employeeUpdatePayloads).toHaveLength(0);
      });

      it("takes a first day from today on and records the change", async () => {
        mockAuth({ canManageEmployees: true });

        const response = await POST(
          updateEmployeeRequest({ focusAreaIds: [3], firstDay: "2026-10-28" }),
        );

        expect(response.status).toBe(200);
        expect(firstDayAudit()?.details).toMatchObject({
          changedFields: expect.arrayContaining(["firstDay"]),
          from: { firstDay: null },
          to: { firstDay: "2026-10-28" },
        });
      });

      it("keeps a past first day the save leaves as it was", async () => {
        mockAuth({ canManageEmployees: true });
        rowToEmployee.mockReturnValue(makeEmployee({ firstDay: "2019-03-04", focusAreaIds: [3] }));

        const response = await POST(
          updateEmployeeRequest({ focusAreaIds: [3], firstDay: "2019-03-04" }),
        );

        expect(response.status).toBe(200);
        expect(fetchOrgToday).not.toHaveBeenCalled();
      });

      it("never re-checks a first day the save leaves as it was", async () => {
        mockAuth({ canManageEmployees: true });
        rowToEmployee.mockReturnValue(makeEmployee({ firstDay: "2030-01-01", focusAreaIds: [3] }));

        const response = await POST(
          updateEmployeeRequest({ focusAreaIds: [3], firstDay: "2030-01-01" }),
        );

        expect(response.status).toBe(200);
        expect(fetchOrgToday).not.toHaveBeenCalled();
        expect(firstDayAudit()?.details.changedFields ?? []).not.toContain("firstDay");
      });
    });

    describe("the linked account", () => {
      function profileRenames() {
        const serviceClient = makeServiceClient();
        const renamedIds: unknown[] = [];
        const from = serviceClient.from;
        serviceClient.from = vi.fn((table: string) =>
          table === "profiles"
            ? ({
                update: () => ({
                  eq: async (_column: string, id: unknown) => {
                    renamedIds.push(id);
                    return { error: null };
                  },
                }),
              } as unknown as ReturnType<typeof from>)
            : from(table),
        );
        mockAuth({ canManageEmployees: true });
        requireOrgPermissions.mockResolvedValue({
          permissions: { canViewStaff: true, canManageEmployees: true },
          serviceClient,
          actor: { id: VIEWER_USER_ID },
        });
        return renamedIds;
      }

      it("renames the account linked to the stored row, not one named in the request", async () => {
        const renamedIds = profileRenames();
        fetchMobileManagementMembershipRowsByUserIds.mockResolvedValue([
          { user_id: PERSON_USER_ID, department_ids: [4], dept_admin_ids: [] },
        ]);

        const response = await POST(updateEmployeeRequest({ userId: OTHER_ORG_USER_ID }));

        expect(response.status).toBe(200);
        expect(renamedIds).toEqual([PERSON_USER_ID]);
      });

      it("reads management access from the stored row's account", async () => {
        profileRenames();
        fetchMobileManagementMembershipRowsByUserIds.mockResolvedValue([]);

        await POST(updateEmployeeRequest({ userId: OTHER_ORG_USER_ID }));

        expect(fetchMobileManagementMembershipRowsByUserIds).toHaveBeenCalledWith(
          expect.anything(),
          ORG_ID,
          [PERSON_USER_ID],
        );
      });

      it("renames no account when the stored row has none", async () => {
        const renamedIds = profileRenames();
        rowToEmployee.mockReturnValue(makeEmployee({ userId: null }));

        const response = await POST(
          updateEmployeeRequest({ userId: OTHER_ORG_USER_ID, focusAreaIds: [3] }),
        );

        expect(response.status).toBe(200);
        expect(renamedIds).toEqual([]);
      });
    });

    describe("login email", () => {
      function linkedManagementUser() {
        mockAuth({ canManageEmployees: true });
        fetchMobileManagementMembershipRowsByUserIds.mockResolvedValue([
          { user_id: PERSON_USER_ID, department_ids: [4], dept_admin_ids: [] },
        ]);
      }

      it("leaves the account alone when the email is unchanged", async () => {
        linkedManagementUser();

        const response = await POST(updateEmployeeRequest({ email: "MINA@dubgrid.com" }));

        expect(response.status).toBe(200);
        expect(requireSensitiveActionAuth).not.toHaveBeenCalled();
        expect(updateUserById).not.toHaveBeenCalled();
      });

      it("leaves the account alone for a person without one", async () => {
        linkedManagementUser();
        rowToEmployee.mockReturnValue(makeEmployee({ userId: null }));

        const response = await POST(
          updateEmployeeRequest({ email: "new@dubgrid.com", userId: null, focusAreaIds: [3] }),
        );

        expect(response.status).toBe(200);
        expect(requireSensitiveActionAuth).not.toHaveBeenCalled();
        expect(updateUserById).not.toHaveBeenCalled();
      });

      // Whoever sets the sign-in email can reset the password, so a staff record
      // can't change it, whatever the editor's level.
      it("refuses to change a linked person's email", async () => {
        linkedManagementUser();

        const response = await POST(updateEmployeeRequest({ email: "new@dubgrid.com" }));

        expect(response.status).toBe(400);
        expect((await response.json()).fieldErrors.email).toBe(
          "Only users can change their own email. They can do it on their profile.",
        );
        expect(updateUserById).not.toHaveBeenCalled();
        expect(followUpLinkedLoginEmailChange).not.toHaveBeenCalled();
        expect(employeeUpdatePayloads).toHaveLength(0);
      });

      it("still saves their other details", async () => {
        linkedManagementUser();

        const response = await POST(
          updateEmployeeRequest({ email: "mina@dubgrid.com", phone: "(415) 555-0100" }),
        );

        expect(response.status).toBe(200);
        expect(updateUserById).not.toHaveBeenCalled();
      });
    });
  });

  describe("fetchEmployeeActivity", () => {
    const ADMIN_ID = "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d";
    const INVITATION_ID = "1c7b7f3e-2f1a-4b0c-9d6e-5a4b3c2d1e0f";

    function makeTableQuery(rows: unknown[], single: unknown = null) {
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "or", "order", "limit"]) {
        query[method] = vi.fn(() => query);
      }
      query.maybeSingle = vi.fn(() => Promise.resolve({ data: single, error: null }));
      query.then = (
        resolve: (value: { data: unknown[]; error: null }) => unknown,
        reject: (reason?: unknown) => unknown,
      ) => Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      return query as Record<string, ReturnType<typeof vi.fn>> & typeof query;
    }

    function makeActivityServiceClient(tables: Record<string, ReturnType<typeof makeTableQuery>>) {
      return { from: vi.fn((table: string) => tables[table] ?? makeTableQuery([])) };
    }

    function activityRequest() {
      return new NextRequest("http://localhost/api/employees/manage", {
        method: "POST",
        body: JSON.stringify({
          action: "fetchEmployeeActivity",
          orgId: ORG_ID,
          employeeId: EMPLOYEE_ID,
        }),
      });
    }

    const SUPER_ADMIN = {
      isGridmaster: false,
      isSuperAdmin: true,
      role: "super_admin",
      canViewEmployeeDetails: true,
    };

    it("opens the timeline to gridmasters, super admins, and admins who can view details", async () => {
      requireOrgPermissions.mockResolvedValue({
        response: NextResponse.json({ error: API_ERRORS.FORBIDDEN }, { status: 403 }),
      });

      const response = await POST(activityRequest());
      expect(response.status).toBe(403);

      const isAllowed = requireOrgPermissions.mock.calls[0][2] as (
        permissions: Record<string, unknown>,
      ) => boolean;
      const base = {
        isGridmaster: false,
        isSuperAdmin: false,
        role: "user",
        canViewEmployeeDetails: true,
      };
      expect(isAllowed({ ...base, isGridmaster: true })).toBe(true);
      expect(isAllowed({ ...base, isSuperAdmin: true, role: "super_admin" })).toBe(true);
      expect(isAllowed({ ...base, role: "admin" })).toBe(true);
      expect(isAllowed({ ...base, role: "admin", canViewEmployeeDetails: false })).toBe(false);
      expect(isAllowed(base)).toBe(false);
    });

    it("merges audit rows, the role ledger, and the invitation lifecycle for one person", async () => {
      const tables = {
        employees: makeTableQuery(
          [{ id: EMPLOYEE_ID, first_name: "Mina", last_name: "Diaz", email: "mina@dubgrid.com" }],
          {
            id: EMPLOYEE_ID,
            org_id: ORG_ID,
            user_id: PERSON_USER_ID,
            created_at: "2026-01-01T09:00:00.000Z",
            created_by: ADMIN_ID,
          },
        ),
        invitations: makeTableQuery([
          {
            id: INVITATION_ID,
            org_id: ORG_ID,
            invited_by: ADMIN_ID,
            email: "mina@dubgrid.com",
            role_to_assign: "user",
            expires_at: "2099-01-01T00:00:00.000Z",
            accepted_at: "2026-01-02T10:00:00.000Z",
            revoked_at: null,
            created_at: "2026-01-01T10:00:00.000Z",
            first_name: "Mina",
            last_name: "Diaz",
          },
        ]),
        audit_log: makeTableQuery([
          {
            id: 42,
            org_id: ORG_ID,
            actor_id: ADMIN_ID,
            actor_email: "alex@dubgrid.com",
            action: "employee.updated",
            resource_type: "employee",
            resource_id: EMPLOYEE_ID,
            details: { changes: [] },
            created_at: "2026-02-01T10:00:00.000Z",
          },
        ]),
        role_change_log: makeTableQuery([
          {
            id: "rcl-1",
            org_id: ORG_ID,
            target_user_id: PERSON_USER_ID,
            changed_by_id: ADMIN_ID,
            from_role: "user",
            to_role: "admin",
            change_type: "role_change",
            permissions_before: null,
            permissions_after: null,
            created_at: "2026-03-01T10:00:00.000Z",
          },
        ]),
        profiles: makeTableQuery([
          { id: ADMIN_ID, first_name: "Alex", last_name: "Admin" },
          { id: PERSON_USER_ID, first_name: "Mina", last_name: "Diaz" },
        ]),
        organizations: makeTableQuery([{ id: ORG_ID, name: "Calm Haven" }]),
      };
      requireOrgPermissions.mockResolvedValue({
        permissions: SUPER_ADMIN,
        serviceClient: makeActivityServiceClient(tables),
        actor: { id: VIEWER_USER_ID },
        orgId: ORG_ID,
      });

      const response = await POST(activityRequest());
      expect(response.status).toBe(200);
      const body = (await response.json()) as { entries: Array<Record<string, unknown>> };

      expect(body.entries.map((entry) => entry.action)).toEqual([
        "role.changed",
        "employee.updated",
        "invitation.accepted",
        "invitation.sent",
        "employee.created",
      ]);
      expect(body.entries[0]).toMatchObject({
        id: "role-change-rcl-1",
        actorName: "Alex Admin",
        targetLabel: "Mina Diaz",
        details: { fromRole: "user", toRole: "admin" },
      });
      expect(body.entries.find((entry) => entry.action === "invitation.accepted")).toMatchObject({
        actorName: "Mina Diaz",
      });
      expect(tables.audit_log.eq).toHaveBeenCalledWith("org_id", ORG_ID);
      expect(tables.role_change_log.eq).toHaveBeenCalledWith("target_user_id", PERSON_USER_ID);
    });

    it("returns an empty timeline for an employee outside the effective organization", async () => {
      requireOrgPermissions.mockResolvedValue({
        permissions: SUPER_ADMIN,
        serviceClient: makeActivityServiceClient({ employees: makeTableQuery([], null) }),
        actor: { id: VIEWER_USER_ID },
        orgId: ORG_ID,
      });

      const response = await POST(activityRequest());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ entries: [] });
    });
  });
});

describe("POST /api/employees/manage fetchEmployees joined dates", () => {
  const OTHER_USER_ID = "0b6e2a4c-1d3f-4e5a-8b7c-9d0e1f2a3b4c";
  const membershipFilters: Array<[string, unknown]> = [];

  const employeeRows = [
    { id: "emp-joined", user_id: PERSON_USER_ID },
    { id: "emp-self", user_id: VIEWER_USER_ID },
    { id: "emp-unlinked", user_id: null },
  ];
  // What the organization's membership read returns: a member for each linked
  // row, plus one whose employee is not on this list.
  const membershipRows = [
    { user_id: PERSON_USER_ID, joined_at: "2026-03-05T14:00:00.000Z" },
    { user_id: VIEWER_USER_ID, joined_at: "2026-02-01T09:30:00.000Z" },
    { user_id: OTHER_USER_ID, joined_at: "2026-01-01T00:00:00.000Z" },
  ];

  let internalIds: string[] = [];

  function makeListClient() {
    return {
      from: vi.fn((table: string) => {
        let rows: Array<{ user_id: string | null }> =
          table === "organization_memberships" ? membershipRows : employeeRows;
        const chain: Record<string, unknown> = {};
        for (const method of ["select", "is", "in", "order"]) {
          chain[method] = vi.fn(() => chain);
        }
        if (table === "profiles") {
          chain.eq = vi.fn(() => chain);
          chain.then = (resolve: (value: unknown) => unknown) =>
            Promise.resolve({ data: internalIds.map((id) => ({ id })), error: null }).then(resolve);
          return chain;
        }
        // The one `or` the route sends: keep unlinked staff, drop the listed accounts.
        chain.or = vi.fn((filter: string) => {
          const dropped = filter.match(/not\.in\.\((.*)\)$/)?.[1]?.split(",") ?? [];
          rows = rows.filter((row) => row.user_id === null || !dropped.includes(row.user_id));
          return chain;
        });
        chain.eq = vi.fn((column: string, value: unknown) => {
          if (table === "organization_memberships") membershipFilters.push([column, value]);
          return chain;
        });
        chain.range = vi.fn(() => Promise.resolve({ data: rows, error: null }));
        return chain;
      }),
    };
  }

  function fetchEmployeesRequest() {
    return new NextRequest("http://localhost/api/employees/manage", {
      method: "POST",
      body: JSON.stringify({ action: "fetchEmployees", orgId: ORG_ID }),
    });
  }

  async function employeesAs(permissions: Record<string, boolean>) {
    requireOrgPermissions.mockResolvedValue({
      permissions: {
        isGridmaster: false,
        isSuperAdmin: false,
        canViewStaff: true,
        canViewEmployeeDetails: false,
        canManageEmployees: false,
        ...permissions,
      },
      serviceClient: makeListClient(),
      actor: { id: VIEWER_USER_ID },
    });
    const response = await POST(fetchEmployeesRequest());
    expect(response.status).toBe(200);
    const { employees } = (await response.json()) as {
      employees: Array<{ id: string; joinedAt: string | null } & Record<string, unknown>>;
    };
    return new Map(employees.map((employee) => [employee.id, employee]));
  }

  async function listAs(permissions: Record<string, boolean>) {
    const employees = await employeesAs(permissions);
    return new Map([...employees].map(([id, employee]) => [id, employee.joinedAt]));
  }

  beforeEach(() => {
    vi.clearAllMocks();
    membershipFilters.length = 0;
    internalIds = [];
    validateCsrfOrigin.mockReturnValue(null);
    requireAuthenticatedUser.mockResolvedValue({ user: { id: VIEWER_USER_ID } });
    resolveEffectiveOrgId.mockResolvedValue(ORG_ID);
    rowToEmployee.mockImplementation((row: { id: string; user_id: string | null }) =>
      makeEmployee({ id: row.id, userId: row.user_id }),
    );
  });

  it("dates each linked person by their membership and leaves the rest empty", async () => {
    const joined = await listAs({ canManageEmployees: true });

    expect(joined.get("emp-joined")).toBe("2026-03-05T14:00:00.000Z");
    expect(joined.get("emp-self")).toBe("2026-02-01T09:30:00.000Z");
    // No account, or an invitation not yet accepted: no membership, no date.
    expect(joined.get("emp-unlinked")).toBeNull();
  });

  it("reads memberships from the organization the employees came from", async () => {
    await listAs({ canManageEmployees: true });

    expect(membershipFilters).toEqual([["org_id", ORG_ID]]);
  });

  it("leaves internal accounts out for a client and keeps them for a Gridmaster", async () => {
    internalIds = [PERSON_USER_ID];
    const forClient = await listAs({ canManageEmployees: true });
    expect([...forClient.keys()]).toEqual(["emp-self", "emp-unlinked"]);

    const forGridmaster = await listAs({ isGridmaster: true });
    expect([...forGridmaster.keys()]).toEqual(["emp-joined", "emp-self", "emp-unlinked"]);
  });

  it("keeps internal accounts for a viewer who is one", async () => {
    internalIds = [PERSON_USER_ID, VIEWER_USER_ID];
    const joined = await listAs({ canManageEmployees: true });
    expect([...joined.keys()]).toEqual(["emp-joined", "emp-self", "emp-unlinked"]);
  });

  it("withholds a coworker's joined date from a view-only caller, but not their own", async () => {
    const joined = await listAs({});

    expect(joined.get("emp-joined")).toBeNull();
    expect(joined.get("emp-self")).toBe("2026-02-01T09:30:00.000Z");
  });

  it("lists coworkers' employee numbers and employment types for staff managers only", async () => {
    rowToEmployee.mockImplementation((row: { id: string; user_id: string | null }) =>
      makeEmployee({
        id: row.id,
        userId: row.user_id,
        employeeNumber: 1042,
        employmentType: "part_time",
      }),
    );

    const forManager = await employeesAs({ canManageEmployees: true });
    expect(forManager.get("emp-joined")).toMatchObject({
      employeeNumber: 1042,
      employmentType: "part_time",
    });

    const forMember = await employeesAs({});
    expect(forMember.get("emp-joined")).not.toHaveProperty("employeeNumber");
    expect(forMember.get("emp-joined")).not.toHaveProperty("employmentType");
    expect(forMember.get("emp-self")).toMatchObject({
      employeeNumber: 1042,
      employmentType: "part_time",
    });
  });
});

describe("POST /api/employees/manage fetchEmployeeShifts", () => {
  const HIDDEN_EMPLOYEE_ID = "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a";

  function hiddenStaffClient() {
    const tables: string[] = [];
    const resolved = (data: unknown[]) => {
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "order", "gte", "lte"]) {
        query[method] = () => query;
      }
      query.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data, error: null }).then(resolve);
      return query;
    };
    return {
      tables,
      client: {
        from: (table: string) => {
          tables.push(table);
          if (table === "profiles") return resolved([{ id: PERSON_USER_ID }]);
          if (table === "employees") return resolved([{ id: HIDDEN_EMPLOYEE_ID }]);
          return resolved([]);
        },
      },
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    validateCsrfOrigin.mockReturnValue(null);
    requireAuthenticatedUser.mockResolvedValue({ user: { id: VIEWER_USER_ID } });
    resolveEffectiveOrgId.mockResolvedValue(ORG_ID);
  });

  it("gives a client no shifts for a staff member they are not shown", async () => {
    const { client, tables } = hiddenStaffClient();
    requireOrgPermissions.mockResolvedValue({
      permissions: { isGridmaster: false, isSuperAdmin: true },
      serviceClient: client,
      actor: { id: VIEWER_USER_ID },
      orgId: ORG_ID,
    });

    const response = await POST(
      new NextRequest("http://localhost/api/employees/manage", {
        method: "POST",
        body: JSON.stringify({
          action: "fetchEmployeeShifts",
          orgId: ORG_ID,
          employeeId: HIDDEN_EMPLOYEE_ID,
          assignmentLabels: [],
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ shifts: {} });
    expect(tables).not.toContain("schedule_cells");
  });
});

describe("POST /api/employees/manage fetchEmployeeShifts, drafts", () => {
  const snapshot = (kind: string) => ({
    snapshot_kind: kind,
    state_kind: "absence",
    absence_type_id: 7,
    custom_start_time: null,
    custom_end_time: null,
    absence_start_time: null,
    absence_end_time: null,
    segments: [],
  });
  const cell = {
    id: 1,
    emp_id: EMPLOYEE_ID,
    date: "2026-12-30",
    org_id: ORG_ID,
    version: 1,
    series_id: null,
    from_recurring: false,
    created_by: VIEWER_USER_ID,
    updated_by: VIEWER_USER_ID,
    created_at: "2026-12-30T00:00:00Z",
    updated_at: "2026-12-30T00:00:00Z",
    snapshots: [snapshot("published"), snapshot("draft")],
  };

  async function read(canEditShifts: boolean, showAbsenceNames = true) {
    const filters: unknown[][] = [];
    const from = (table: string) => {
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "is", "order", "gte", "lte", "maybeSingle"]) {
        query[method] = (...args: unknown[]) => {
          if (table === "schedule_cells" && method === "eq") filters.push(args);
          return query;
        };
      }
      query.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: table === "schedule_cells" ? [cell] : [], error: null }).then(
          resolve,
        );
      return query;
    };
    requireOrgPermissions.mockResolvedValue({
      permissions: { isGridmaster: false, isSuperAdmin: false, canEditShifts },
      scheduleVisibility: { showAbsenceNames },
      serviceClient: { from },
      actor: { id: VIEWER_USER_ID },
      orgId: ORG_ID,
    });
    const response = await POST(
      new NextRequest("http://localhost/api/employees/manage", {
        method: "POST",
        body: JSON.stringify({
          action: "fetchEmployeeShifts",
          orgId: ORG_ID,
          employeeId: EMPLOYEE_ID,
          assignmentLabels: [],
          absenceTypeLabels: [[7, "Sick"]],
        }),
      }),
    );
    expect(response.status).toBe(200);
    const { shifts } = (await response.json()) as { shifts: Record<string, { draft: unknown }> };
    return { entry: shifts[`${EMPLOYEE_ID}_2026-12-30`]!, filters };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    validateCsrfOrigin.mockReturnValue(null);
    requireAuthenticatedUser.mockResolvedValue({ user: { id: VIEWER_USER_ID } });
    resolveEffectiveOrgId.mockResolvedValue(ORG_ID);
  });

  it("gives someone who can't edit shifts only what was published", async () => {
    const { entry, filters } = await read(false);
    expect(entry.draft).toBeNull();
    expect(filters).toContainEqual(["snapshots.snapshot_kind", "published"]);
  });

  it("gives a scheduler the draft too", async () => {
    const { entry, filters } = await read(true);
    expect(entry.draft).not.toBeNull();
    expect(filters).not.toContainEqual(["snapshots.snapshot_kind", "published"]);
  });

  it("hides an absence's name where the organization does", async () => {
    expect(JSON.stringify((await read(false)).entry)).toContain("Sick");
    expect(JSON.stringify((await read(false, false)).entry)).not.toContain("Sick");
  });
});

describe("POST /api/employees/manage fetchEmployeeHasStarted", () => {
  function cellsClient(rows: unknown[]) {
    const calls: Array<[string, unknown[]]> = [];
    const query: Record<string, unknown> = {};
    for (const method of ["select", "eq", "lte", "limit"]) {
      query[method] = (...args: unknown[]) => {
        calls.push([method, args]);
        return query;
      };
    }
    query.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: rows, error: null }).then(resolve);
    return { calls, client: { from: () => query } };
  }

  async function ask(rows: unknown[]) {
    const { client, calls } = cellsClient(rows);
    requireOrgPermissions.mockResolvedValue({
      permissions: { isGridmaster: false, isSuperAdmin: false, canManageEmployees: true },
      serviceClient: client,
      actor: { id: VIEWER_USER_ID },
      orgId: ORG_ID,
    });
    const response = await POST(
      new NextRequest("http://localhost/api/employees/manage", {
        method: "POST",
        body: JSON.stringify({
          action: "fetchEmployeeHasStarted",
          orgId: ORG_ID,
          employeeId: EMPLOYEE_ID,
        }),
      }),
    );
    return { response, calls };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    validateCsrfOrigin.mockReturnValue(null);
    requireAuthenticatedUser.mockResolvedValue({ user: { id: VIEWER_USER_ID } });
    resolveEffectiveOrgId.mockResolvedValue(ORG_ID);
    fetchOrgToday.mockResolvedValue("2026-10-28");
  });

  it("says started once they have a worked shift on or before today", async () => {
    const { response, calls } = await ask([{ id: "cell-1" }]);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ started: true });
    expect(calls).toContainEqual(["lte", ["date", "2026-10-28"]]);
    expect(String(calls.find(([method]) => method === "select")?.[1][0])).toContain(
      "schedule_cell_segments!inner",
    );
  });

  it("says not started when nothing is worked yet", async () => {
    const { response } = await ask([]);

    expect(await response.json()).toEqual({ started: false });
  });

  describe("reorderSeniority", () => {
    const SECOND_ID = "1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b";

    function reorderRequest(order: Array<Record<string, unknown>>) {
      return new NextRequest("http://localhost/api/employees/manage", {
        method: "POST",
        body: JSON.stringify({ action: "reorderSeniority", orgId: ORG_ID, order }),
      });
    }

    const order = [
      { id: SECOND_ID, seniority: 1, version: 2 },
      { id: EMPLOYEE_ID, seniority: 2, version: 4 },
    ];

    it("saves the order in one go, logging each person and alerting no one", async () => {
      mockAuth({ canManageEmployees: true });
      const before = makeEmployee({ seniority: 1, version: 4 });
      const after = makeEmployee({ seniority: 2, version: 5 });
      reorderSeniority.mockResolvedValue({ kind: "saved", changed: [{ before, after }] });

      const response = await POST(reorderRequest(order));

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({ employees: [after] });
      expect(reorderSeniority).toHaveBeenCalledWith(expect.anything(), ORG_ID, order);
      expect(insertPayloads).toContainEqual([
        expect.objectContaining({
          action: "employee.updated",
          resource_id: EMPLOYEE_ID,
          details: expect.objectContaining({
            changedFields: ["seniority"],
            from: { seniority: 1 },
            to: { seniority: 2 },
          }),
        }),
      ]);
      expect(dispatchNotificationEvent).not.toHaveBeenCalled();
    });

    it("answers a stale order with the changed-elsewhere conflict", async () => {
      mockAuth({ canManageEmployees: true });
      reorderSeniority.mockResolvedValue({ kind: "conflict" });

      const response = await POST(reorderRequest(order));

      expect(response.status).toBe(409);
      await expect(response.json()).resolves.toEqual({
        error: "Someone else just changed the order. Refresh and try again.",
        code: "EMPLOYEE_CONFLICT",
      });
    });

    it("refuses people outside the organization", async () => {
      mockAuth({ canManageEmployees: true });
      reorderSeniority.mockResolvedValue({ kind: "missing" });

      expect((await POST(reorderRequest(order))).status).toBe(400);
    });

    it("needs the right to manage staff", async () => {
      requireOrgPermissions.mockResolvedValue({
        response: new Response(null, { status: 403 }),
      });

      expect((await POST(reorderRequest(order))).status).toBe(403);
      expect(reorderSeniority).not.toHaveBeenCalled();
    });
  });

  describe("insertEmployees", () => {
    function insertRequest(employees: Array<Record<string, unknown>>) {
      return new NextRequest("http://localhost/api/employees/manage", {
        method: "POST",
        body: JSON.stringify({ action: "insertEmployees", orgId: ORG_ID, employees }),
      });
    }
    const person = {
      firstName: "Mina",
      lastName: "Diaz",
      employmentType: "full_time",
      status: "active",
      statusChangedAt: null,
      statusNote: "",
      certificationId: null,
      roleIds: [],
      focusAreaIds: [3],
      phone: "",
      email: "mina@dubgrid.com",
      contactNotes: "",
      userId: null,
      departmentIds: [],
      deptAdminIds: [],
      version: 0,
    };

    it("adds everyone in one request and answers with who was added and who wasn't", async () => {
      mockAuth({ canManageEmployees: true });
      const outcome = { employees: [makeEmployee()], failed: [{ index: 1, error: "In use." }] };
      insertEmployees.mockResolvedValue(outcome);

      const response = await POST(insertRequest([person, person]));

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual(outcome);
      expect(insertEmployees).toHaveBeenCalledWith(
        expect.objectContaining({ orgId: ORG_ID, employees: [person, person] }),
      );
    });

    it("needs the right to manage staff", async () => {
      requireOrgPermissions.mockResolvedValue({
        response: new Response(null, { status: 403 }),
      });

      expect((await POST(insertRequest([person]))).status).toBe(403);
      expect(insertEmployees).not.toHaveBeenCalled();
    });
  });
});
