import { describe, expect, it, vi } from "vitest";
import {
  loadMobileBootstrapPayload,
  loadMobileMeSchedulePayload,
  loadMobileOrgSchedulePayload,
  loadMobilePeoplePayload,
} from "./read";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";

describe("loadMobileBootstrapPayload", () => {
  it("preserves role certification requirements in the authenticated bootstrap payload", async () => {
    const fetchMobileRoles = vi.fn(async () => [
      {
        id: 3,
        name: "Clinical Lead",
        abbr: "CL",
        requiredCertificationIds: [8, 9],
      },
    ]);

    const payload = await loadMobileBootstrapPayload(
      {
        currentOrg: { id: ORG_ID },
        serviceClient: {},
        userClient: {},
        user: { id: USER_ID, email: "alex@example.com" },
        memberships: [],
        permissions: { role: "admin", canManageUsers: true },
      } as never,
      {
        fetchLinkedEmployeeForUser: vi.fn(async () => null),
        fetchMobileUnreadNotificationCount: vi.fn(async () => 0),
        fetchMobileAbsenceTypes: vi.fn(async () => []),
        fetchMobileFocusAreas: vi.fn(async () => []),
        fetchMobileRoles,
        fetchMobileCertifications: vi.fn(async () => []),
        fetchMobileDepartments: vi.fn(async () => []),
        fetchMobileIndicatorTypes: vi.fn(async () => []),
        fetchTermsAcceptedVersion: vi.fn(async () => null),
        fetchMfaReenrollRequired: vi.fn(async () => true),
        mapOrganizationToMobileConfig: vi.fn(() => ({ id: ORG_ID })),
      } as never,
    );

    expect(fetchMobileRoles).toHaveBeenCalledWith({}, ORG_ID);
    expect(payload.roles).toEqual([
      {
        id: 3,
        name: "Clinical Lead",
        abbr: "CL",
        requiredCertificationIds: [8, 9],
      },
    ]);
  });
});

// 42b: every member gets the organization's active indicator types.
describe("loadMobileBootstrapPayload indicator types", () => {
  const load = (fetchMobileIndicatorTypes: () => Promise<unknown[]>) =>
    loadMobileBootstrapPayload(
      {
        currentOrg: { id: ORG_ID },
        serviceClient: {},
        userClient: {},
        user: { id: USER_ID, email: "alex@example.com" },
        memberships: [],
        permissions: { role: "user", canManageUsers: false, canViewIndicatorTypes: false },
      } as never,
      {
        fetchLinkedEmployeeForUser: vi.fn(async () => null),
        fetchMobileUnreadNotificationCount: vi.fn(async () => 0),
        fetchMobileAbsenceTypes: vi.fn(async () => []),
        fetchMobileFocusAreas: vi.fn(async () => []),
        fetchMobileRoles: vi.fn(async () => []),
        fetchMobileCertifications: vi.fn(async () => []),
        fetchMobileDepartments: vi.fn(async () => []),
        fetchMobileIndicatorTypes,
        fetchTermsAcceptedVersion: vi.fn(async () => null),
        fetchMfaReenrollRequired: vi.fn(async () => false),
        mapOrganizationToMobileConfig: vi.fn(() => ({ id: ORG_ID })),
      } as never,
    );

  it("gives a regular member the types, though they cannot manage them", async () => {
    const types = [{ id: 7, name: "Float", color: "#ff0000", sortOrder: 1 }];
    const fetchTypes = vi.fn(async () => types);
    const payload = await load(fetchTypes);
    expect(payload.indicatorTypes).toEqual(types);
    expect(fetchTypes).toHaveBeenCalledWith({}, ORG_ID);
  });

  it("gives an empty list for an organization with none", async () => {
    expect((await load(async () => [])).indicatorTypes).toEqual([]);
  });
});

describe("loadMobileBootstrapPayload retired permission", () => {
  const load = (canEditNotes: boolean) =>
    loadMobileBootstrapPayload(
      {
        currentOrg: { id: ORG_ID },
        serviceClient: {},
        userClient: {},
        user: { id: USER_ID, email: "alex@example.com" },
        memberships: [],
        permissions: { role: "admin", canManageUsers: false, canEditNotes },
      } as never,
      {
        fetchLinkedEmployeeForUser: vi.fn(async () => null),
        fetchMobileUnreadNotificationCount: vi.fn(async () => 0),
        fetchMobileAbsenceTypes: vi.fn(async () => []),
        fetchMobileFocusAreas: vi.fn(async () => []),
        fetchMobileRoles: vi.fn(async () => []),
        fetchMobileCertifications: vi.fn(async () => []),
        fetchMobileDepartments: vi.fn(async () => []),
        fetchMobileIndicatorTypes: vi.fn(async () => []),
        fetchTermsAcceptedVersion: vi.fn(async () => null),
        fetchMfaReenrollRequired: vi.fn(async () => false),
        mapOrganizationToMobileConfig: vi.fn(() => ({ id: ORG_ID })),
      } as never,
    );

  // Installed builds still require canEditScheduleIndicators after 061.
  it("still sends canEditScheduleIndicators, equal to canEditNotes", async () => {
    expect((await load(true)).permissions.canEditScheduleIndicators).toBe(true);
    expect((await load(false)).permissions.canEditScheduleIndicators).toBe(false);
  });
});

describe("loadMobilePeoplePayload", () => {
  const makePerson = (overrides: Record<string, unknown>) => ({
    id: "employee-1",
    employeeNumber: 1,
    firstName: "Mina",
    lastName: "Diaz",
    employmentType: "full_time",
    phone: "555-0100",
    email: "mina@example.com",
    status: "active",
    orgRole: null,
    certificationId: 7,
    roleIds: [9],
    seniority: 1,
    focusAreaIds: [2],
    departmentIds: [4],
    deptAdminIds: [4],
    managementDepartmentIds: [],
    managementDeptAdminIds: [],
    contactNotes: "Private note",
    statusChangedAt: null,
    statusNote: "Private status",
    userId: null,
    version: 1,
    membershipUpdatedAt: null,
    pendingInvitation: null,
    ...overrides,
  });

  it("excludes self before returning a redacted regular-user directory", async () => {
    const self = makePerson({ id: "employee-self", userId: USER_ID });
    const coworker = makePerson({
      id: "employee-coworker",
      userId: "another-user",
      statusChangedAt: "2026-11-01T00:00:00.000Z",
      plannedStatus: "away",
      plannedFrom: "2026-11-15",
      suspendedAt: "2026-11-02T00:00:00.000Z",
    });
    const inactive = makePerson({ id: "employee-inactive", status: "inactive" });
    const offboarded = makePerson({ id: "employee-removed", status: "removed" });

    const fetchMobilePeople = vi.fn(async () => [self, coworker, inactive, offboarded]);
    const payload = await loadMobilePeoplePayload(
      {
        currentOrg: { id: ORG_ID },
        serviceClient: {},
        user: { id: USER_ID },
        permissions: {
          canManageEmployees: false,
          canViewStaff: true,
          canViewEmployeeDetails: false,
        },
      } as never,
      {
        fetchMobilePeople,
        mapEmployeeToMobilePerson: vi.fn((person) => person),
      } as never,
    );

    expect(fetchMobilePeople).toHaveBeenCalledWith({}, ORG_ID, { includeOffboarded: false });

    // Someone Away is still a colleague, shown to them as Active.
    expect(payload.people.map((person) => person.id)).toEqual([
      "employee-coworker",
      "employee-inactive",
    ]);
    expect(payload.people[1]).toMatchObject({ status: "active" });
    expect(payload.people[0]).toMatchObject({
      id: "employee-coworker",
      certificationId: 7,
      focusAreaIds: [2],
      roleIds: [9],
      email: "",
      phone: "",
      contactNotes: "",
      departmentIds: [4],
      deptAdminIds: [],
      statusNote: "",
      userId: null,
      // A colleague's status is for the people who act on it.
      statusChangedAt: null,
      plannedStatus: null,
      plannedFrom: null,
      suspendedAt: null,
    });
  });

  it("keeps a colleague's employee number and employment type from a regular member", async () => {
    const coworker = makePerson({
      id: "employee-coworker",
      userId: "user-coworker",
      employeeNumber: 1042,
      employmentType: "part_time",
      seniority: 3,
    });

    const payload = await loadMobilePeoplePayload(
      {
        currentOrg: { id: ORG_ID },
        serviceClient: {},
        user: { id: USER_ID },
        permissions: {
          canManageEmployees: false,
          canViewStaff: true,
          canViewEmployeeDetails: false,
        },
      } as never,
      {
        fetchMobilePeople: vi.fn(async () => [coworker]),
        mapEmployeeToMobilePerson: vi.fn((person) => person),
      } as never,
    );

    expect(payload.people[0]).not.toHaveProperty("employeeNumber");
    expect(payload.people[0]).not.toHaveProperty("employmentType");
    // Seniority sets the roster order everyone sees.
    expect(payload.people[0]).toMatchObject({ seniority: 3 });
  });

  it("gives a regular member a colleague built from named fields, never an Admin's permissions", async () => {
    const admin = makePerson({
      id: "employee-admin",
      userId: "user-admin",
      orgRole: "admin",
      managementDepartmentIds: [8],
      adminPermissions: { canManageEmployees: true },
      adminPermissionCount: { granted: 1, total: 25 },
      membershipUpdatedAt: "2026-11-01T00:00:00.000Z",
      avatarColor: 6,
      // A field added to the record later stays out until it is decided.
      undecidedField: "private",
    });

    const payload = await loadMobilePeoplePayload(
      {
        currentOrg: { id: ORG_ID },
        serviceClient: {},
        user: { id: USER_ID },
        permissions: {
          canManageEmployees: false,
          canViewStaff: true,
          canViewEmployeeDetails: false,
        },
      } as never,
      {
        fetchMobilePeople: vi.fn(async () => [admin]),
        mapEmployeeToMobilePerson: vi.fn((person) => person),
      } as never,
    );

    expect(payload.people[0]).toMatchObject({
      orgRole: "admin",
      managementDepartmentIds: [8],
      adminPermissions: null,
      adminPermissionCount: null,
      membershipUpdatedAt: null,
      // Colleagues see each other in their own avatar colors.
      avatarColor: 6,
    });
    expect(payload.people[0]).not.toHaveProperty("undecidedField");
  });

  it("keeps administrator directory data unchanged", async () => {
    const self = makePerson({ id: "employee-self", userId: USER_ID });

    const payload = await loadMobilePeoplePayload(
      {
        currentOrg: { id: ORG_ID },
        serviceClient: {},
        user: { id: USER_ID },
        permissions: {
          canManageEmployees: true,
          canViewStaff: true,
          canViewEmployeeDetails: true,
        },
      } as never,
      {
        fetchMobilePeople: vi.fn(async () => [self]),
        mapEmployeeToMobilePerson: vi.fn((person) => person),
      } as never,
    );

    expect(payload.people).toEqual([self]);
  });

  it("hands contact details to a view-only admin, matching the web People table", async () => {
    const coworker = makePerson({ id: "employee-coworker", userId: "user-coworker" });

    const payload = await loadMobilePeoplePayload(
      {
        currentOrg: { id: ORG_ID },
        serviceClient: {},
        user: { id: USER_ID },
        // Granted "View employee details" without staff management: web shows
        // them contact details, so mobile must not blank them.
        permissions: {
          canManageEmployees: false,
          canViewStaff: true,
          canViewEmployeeDetails: true,
        },
      } as never,
      {
        fetchMobilePeople: vi.fn(async () => [coworker]),
        mapEmployeeToMobilePerson: vi.fn((person) => person),
      } as never,
    );

    expect(payload.people[0]).toMatchObject({
      email: coworker.email,
      phone: coworker.phone,
      employeeNumber: coworker.employeeNumber,
      employmentType: coworker.employmentType,
    });
  });
});

describe("schedule payloads and what staff may see (46f)", () => {
  const previousPresentation = { label: "D", name: "Day Shift" };
  const entry = (publishedByName: string | null) =>
    ({
      employeeId: "employee-1",
      employeeName: "Mina Diaz",
      date: "2026-09-21",
      state: null,
      presentation: null,
      change: { kind: "modified", isNewAddition: false, previousPresentation },
      publishedAt: "2026-09-18T03:31:00Z",
      publishedByName,
    }) as never;
  const range = { startDate: "2026-09-20", endDate: "2026-09-26" };
  const fetchMobileScheduleEntries = vi.fn(async () => [entry("Nic Kosmas"), entry(null)]);
  const fetchMobileScheduleNotes = vi.fn(async () => []);
  const fetchLinkedEmployeeForUser = vi.fn(async () => ({
    id: "employee-9",
    firstName: "Alex",
    lastName: "Reed",
    status: "active",
    focusAreaIds: [],
    departmentIds: [],
  }));
  const staffPermissions = { canPublishSchedule: false, canEditShifts: false, level: 0 };
  const loadForStaff = (currentOrg: Record<string, unknown>) =>
    loadMobileMeSchedulePayload(
      {
        currentOrg: { id: ORG_ID, ...currentOrg },
        serviceClient: {},
        user: { id: USER_ID },
        permissions: staffPermissions,
      } as never,
      range,
      { fetchLinkedEmployeeForUser, fetchMobileScheduleEntries, fetchMobileScheduleNotes } as never,
    );

  it("shows staff the publisher and the earlier shift by default", async () => {
    const payload = await loadForStaff({});
    expect(payload.entries[0]!.publishedByName).toBe("Nic Kosmas");
    expect(payload.entries[0]!.change?.previousPresentation).toEqual(previousPresentation);
  });

  it("withholds each one from staff when the organization hides it, keeping the time and mark", async () => {
    const payload = await loadForStaff({ staffSeePublisher: false, staffSeeShiftChanges: false });
    expect(payload.entries.map((item) => item.publishedByName)).toEqual([null, null]);
    expect(payload.entries[0]!.publishedAt).toBe("2026-09-18T03:31:00Z");
    // What each field was and who published it are withheld too (item 62).
    expect(payload.entries[0]!.change).toEqual({
      kind: "modified",
      isNewAddition: false,
      previousPresentation: null,
      shiftChange: null,
      fields: null,
      publishedByName: null,
    });
  });

  it("leaves out a removed shift's entry when what changed is hidden, since it is the removed shift", async () => {
    const removed = {
      ...(entry(null) as object),
      change: { kind: "deleted", previousPresentation },
    } as never;
    fetchMobileScheduleEntries.mockResolvedValueOnce([entry(null), removed]);
    const payload = await loadForStaff({ staffSeeShiftChanges: false });
    expect(payload.entries).toHaveLength(1);
    expect(payload.entries[0]!.change?.kind).toBe("modified");
  });

  it("leaves removed shifts off the team schedule for everyone, and keeps them in the person's own week", async () => {
    const removed = {
      ...(entry(null) as object),
      change: { kind: "deleted", previousPresentation },
    } as never;
    const editorPermissions = {
      canViewSchedule: true,
      canEditShifts: true,
      canApproveShiftRequests: false,
      canManageEmployees: false,
      canPublishSchedule: true,
      level: 3,
    };
    fetchMobileScheduleEntries.mockResolvedValueOnce([entry(null), removed]);
    const team = await loadMobileOrgSchedulePayload(
      { currentOrg: { id: ORG_ID }, serviceClient: {}, permissions: editorPermissions } as never,
      range,
      { fetchMobileScheduleEntries, fetchMobileScheduleNotes } as never,
    );
    expect(team.entries.map((item) => item.change?.kind)).toEqual(["modified"]);

    fetchMobileScheduleEntries.mockResolvedValueOnce([entry(null), removed]);
    const own = await loadForStaff({});
    expect(own.entries.map((item) => item.change?.kind)).toEqual(["modified", "deleted"]);
  });

  it("keeps both for an editor and for a super admin whatever the organization chose", async () => {
    const hidden = { id: ORG_ID, staffSeePublisher: false, staffSeeShiftChanges: false };
    const editor = await loadMobileOrgSchedulePayload(
      {
        currentOrg: hidden,
        serviceClient: {},
        permissions: {
          canViewSchedule: true,
          canEditShifts: true,
          canApproveShiftRequests: false,
          canManageEmployees: false,
          canPublishSchedule: false,
          level: 2,
        },
      } as never,
      range,
      { fetchMobileScheduleEntries, fetchMobileScheduleNotes } as never,
    );
    expect(editor.entries[0]!.publishedByName).toBe("Nic Kosmas");
    expect(editor.entries[0]!.change?.previousPresentation).toEqual(previousPresentation);

    const superAdmin = await loadMobileOrgSchedulePayload(
      {
        currentOrg: hidden,
        serviceClient: {},
        permissions: {
          canViewSchedule: true,
          canEditShifts: false,
          canApproveShiftRequests: true,
          canManageEmployees: true,
          canPublishSchedule: false,
          level: 3,
        },
      } as never,
      range,
      { fetchMobileScheduleEntries, fetchMobileScheduleNotes } as never,
    );
    expect(superAdmin.entries[0]!.publishedByName).toBe("Nic Kosmas");
  });
});

// 42b: entries carry the indicators their viewer may see.
describe("schedule payloads and their indicators", () => {
  const range = { startDate: "2026-09-20", endDate: "2026-09-26" };
  const entry = (employeeId: string, date: string) =>
    ({ employeeId, date, publishedByName: null }) as never;
  const note = (
    employeeId: string,
    date: string,
    status: "published" | "draft" | "draft_deleted",
    indicatorTypeId = 7,
  ) => ({
    employeeId,
    date,
    indicatorTypeId,
    focusAreaId: 2,
    status,
    name: indicatorTypeId === 7 ? "Float" : "Archived training",
    color: "#ff0000",
  });
  const fetchMobileScheduleEntries = vi.fn(async () => [
    entry("employee-1", "2026-09-21"),
    entry("employee-2", "2026-09-21"),
  ]);
  const fetchMobileScheduleNotes = vi.fn(async () => [
    note("employee-1", "2026-09-21", "published"),
    note("employee-1", "2026-09-21", "draft", 8),
    note("employee-1", "2026-09-21", "draft_deleted", 9),
    // No entry that day: a draft-only shift, which mobile does not show.
    note("employee-2", "2026-09-22", "published"),
  ]);
  const orgAuth = (canEditShifts: boolean, canEditNotes: boolean) =>
    ({
      currentOrg: { id: ORG_ID },
      serviceClient: {},
      permissions: {
        canViewSchedule: true,
        canEditShifts,
        canEditNotes,
        canApproveShiftRequests: false,
        canManageEmployees: false,
        canPublishSchedule: false,
        level: 0,
      },
    }) as never;

  it("shows a viewer published indicators only, a pending removal still published", async () => {
    const payload = await loadMobileOrgSchedulePayload(orgAuth(false, false), range, {
      fetchMobileScheduleEntries,
      fetchMobileScheduleNotes,
    } as never);
    expect(payload.entries[0]!.indicators.map((i) => [i.indicatorTypeId, i.state])).toEqual([
      [7, "published"],
      [9, "published"],
    ]);
  });

  it("shows an editor the drafts with their states", async () => {
    for (const [shifts, notes] of [
      [true, false],
      [false, true],
    ] as const) {
      const payload = await loadMobileOrgSchedulePayload(orgAuth(shifts, notes), range, {
        fetchMobileScheduleEntries,
        fetchMobileScheduleNotes,
      } as never);
      expect(payload.entries[0]!.indicators.map((i) => [i.indicatorTypeId, i.state])).toEqual([
        [7, "published"],
        [8, "draft_added"],
        [9, "draft_removed"],
      ]);
    }
  });

  it("keeps each indicator's own name and colour, archived ones included", async () => {
    const payload = await loadMobileOrgSchedulePayload(orgAuth(true, false), range, {
      fetchMobileScheduleEntries,
      fetchMobileScheduleNotes,
    } as never);
    expect(payload.entries[0]!.indicators[1]).toEqual({
      indicatorTypeId: 8,
      focusAreaId: 2,
      name: "Archived training",
      color: "#ff0000",
      state: "draft_added",
    });
  });

  it("gives an entry without notes none, and drops a note with no entry", async () => {
    const payload = await loadMobileOrgSchedulePayload(orgAuth(false, false), range, {
      fetchMobileScheduleEntries,
      fetchMobileScheduleNotes,
    } as never);
    expect(payload.entries[1]!.indicators).toEqual([]);
    expect(payload.entries).toHaveLength(2);
  });

  it("shows a viewer only published indicators on their own schedule too", async () => {
    const payload = await loadMobileMeSchedulePayload(
      {
        currentOrg: { id: ORG_ID },
        serviceClient: {},
        user: { id: USER_ID },
        permissions: {
          canPublishSchedule: false,
          level: 0,
          canEditShifts: false,
          canEditNotes: false,
        },
      } as never,
      range,
      {
        fetchLinkedEmployeeForUser: vi.fn(async () => ({
          id: "employee-1",
          firstName: "Alex",
          lastName: "Reed",
          status: "active",
          focusAreaIds: [],
          departmentIds: [],
        })),
        fetchMobileScheduleEntries,
        fetchMobileScheduleNotes,
      } as never,
    );
    expect(payload.entries[0]!.indicators.map((i) => [i.indicatorTypeId, i.state])).toEqual([
      [7, "published"],
      [9, "published"],
    ]);
  });

  it("keeps a note only on a published day that has its shift", async () => {
    const worked = (shiftId: number, jobId: number) => ({
      kind: "worked",
      segments: [{ shiftId, jobId, position: 0 }],
    });
    const absence = { kind: "absence", segments: [] };
    const onShift = (date: string, shiftId: number | null, jobId: number | null) => ({
      ...note("employee-1", date, "draft"),
      shiftId,
      jobId,
    });
    const payload = await loadMobileOrgSchedulePayload(orgAuth(true, false), range, {
      fetchMobileScheduleEntries: vi.fn(async () => [
        { employeeId: "employee-1", date: "2026-09-21", publishedByName: null, state: absence },
        {
          employeeId: "employee-1",
          date: "2026-09-22",
          publishedByName: null,
          state: worked(1, 5),
        },
        {
          employeeId: "employee-1",
          date: "2026-09-23",
          publishedByName: null,
          state: worked(1, 5),
        },
      ]),
      fetchMobileScheduleNotes: vi.fn(async () => [
        // A draft shift's note over a published absence.
        onShift("2026-09-21", 2, 5),
        onShift("2026-09-22", 1, 5),
        // The draft changed the shift; the published one keeps no note.
        onShift("2026-09-23", 2, 5),
        // No shift claims it, so the worked day keeps it.
        onShift("2026-09-23", null, null),
      ]),
    } as never);
    expect(payload.entries.map((e) => e.indicators.map((i) => [i.shiftId, i.jobId]))).toEqual([
      [],
      [[1, 5]],
      [[null, null]],
    ]);
  });

  it("reads the caller's own notes in the effective organization for their schedule", async () => {
    const notes = vi.fn(async () => []);
    await loadMobileMeSchedulePayload(
      {
        currentOrg: { id: ORG_ID },
        serviceClient: {},
        user: { id: USER_ID },
        permissions: {
          canPublishSchedule: false,
          level: 0,
          canEditShifts: false,
          canEditNotes: false,
        },
      } as never,
      range,
      {
        fetchLinkedEmployeeForUser: vi.fn(async () => ({
          id: "employee-9",
          firstName: "Alex",
          lastName: "Reed",
          status: "active",
          focusAreaIds: [],
          departmentIds: [],
        })),
        fetchMobileScheduleEntries: vi.fn(async () => []),
        fetchMobileScheduleNotes: notes,
      } as never,
    );
    expect(notes).toHaveBeenCalledWith({}, { orgId: ORG_ID, employeeId: "employee-9", ...range });
  });
});
