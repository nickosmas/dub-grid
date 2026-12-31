import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient, User } from "@supabase/supabase-js";

const cacheDel = vi.fn();
const deleteUserAccountWithCleanup = vi.fn();
const fetchLinkedEmployeeForUser = vi.fn();
const applyStatusChange = vi.fn();
const endAccessInOrganization = vi.fn();
const loggerError = vi.fn();

vi.mock("server-only", () => ({}));

vi.mock("@/lib/cache", () => ({
  cacheDel: (...args: unknown[]) => cacheDel(...args),
  CacheKey: {
    employees: (orgId: string) => `employees:${orgId}`,
    orgDirectory: (orgId: string) => `org-directory:${orgId}`,
    tenantStats: () => "tenant-stats",
  },
}));

vi.mock("@/features/account/server/account-deletion", () => ({
  deleteUserAccountWithCleanup: (...args: unknown[]) => deleteUserAccountWithCleanup(...args),
}));

vi.mock("@/features/employees/server/status-change", () => ({
  applyStatusChange: (...args: unknown[]) => applyStatusChange(...args),
}));

vi.mock("@/features/employees/server/offboard-access", () => ({
  endAccessInOrganization: (...args: unknown[]) => endAccessInOrganization(...args),
}));

vi.mock("@/features/mobile/server", () => ({
  fetchLinkedEmployeeForUser: (...args: unknown[]) => fetchLinkedEmployeeForUser(...args),
}));

const sendNotificationsToMany = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => undefined));
vi.mock("@/features/notifications/server", () => ({ sendNotificationsToMany }));

vi.mock("@/lib/logger", () => ({
  default: {
    error: (...args: unknown[]) => loggerError(...args),
  },
}));

const validateStaffOrgReferences = vi.fn();
vi.mock("@/lib/staff-validation", () => ({
  validateStaffOrgReferences: (...args: unknown[]) => validateStaffOrgReferences(...args),
}));

import {
  createProfileChangeRequest,
  listAdminProfileChangeRequests,
  resolveProfileChangeRequest,
} from "./profile-change-requests";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const REQUEST_ID = "22222222-2222-4222-8222-222222222222";
const EMPLOYEE_ID = "33333333-3333-4333-8333-333333333333";
const REQUESTER_USER_ID = "44444444-4444-4444-8444-444444444444";
const ACTOR_ID = "55555555-5555-4555-8555-555555555555";

function makeRequestRow(overrides: Record<string, unknown> = {}) {
  return {
    id: REQUEST_ID,
    org_id: ORG_ID,
    requester_user_id: REQUESTER_USER_ID,
    requester_employee_id: EMPLOYEE_ID,
    requester_employee_version: 7,
    requester_name: "Alex Old",
    requester_email: "alex@example.com",
    request_type: "profile_update",
    status: "pending",
    requested_changes: {
      firstName: "Alexandra",
      lastName: "Stone",
    },
    current_values: {
      firstName: "Alex",
      lastName: "Old",
      version: 7,
    },
    request_note: "Please update my legal name.",
    resolver_user_id: null,
    resolver_note: null,
    resolved_at: null,
    cancelled_at: null,
    created_at: "2026-05-01T15:00:00.000Z",
    updated_at: "2026-05-01T15:00:00.000Z",
    version: 2,
    ...overrides,
  };
}

function makeEmployeeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: EMPLOYEE_ID,
    org_id: ORG_ID,
    first_name: "Alex",
    last_name: "Old",
    employment_type: "full_time",
    status: "active",
    status_changed_at: null,
    status_note: "",
    certification_id: null,
    role_ids: [],
    seniority: 1,
    focus_area_ids: [1],
    phone: "555-0100",
    email: "alex@example.com",
    contact_notes: "",
    archived_at: null,
    user_id: REQUESTER_USER_ID,
    department_ids: [],
    dept_admin_ids: [],
    version: 7,
    ...overrides,
  };
}

function makeSelectMaybeSingleBuilder(row: Record<string, unknown> | null) {
  return {
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: row, error: null }),
        })),
        maybeSingle: vi.fn().mockResolvedValue({ data: row, error: null }),
      })),
    })),
  };
}

function makeThenableUpdateBuilder(changed: Array<{ id: string }> = [{ id: "row" }]) {
  const result = { data: changed, error: null };
  const chain = {
    eq: vi.fn(() => chain),
    select: vi.fn(() => chain),
    then: (resolve: (value: typeof result) => unknown, reject: (reason?: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  };
  return {
    update: vi.fn(() => chain),
  };
}

function makeRequestResolveBuilder(row: Record<string, unknown> | null) {
  return {
    update: vi.fn(() => ({
      eq: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            select: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: row, error: null }),
            })),
          })),
        })),
      })),
    })),
  };
}

function makeRequesterMembershipBuilder(
  membership: { org_role: string; admin_permissions: Record<string, boolean> | null } = {
    org_role: "user",
    admin_permissions: null,
  },
) {
  return {
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        eq: vi.fn(() => ({
          is: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: membership,
              error: null,
            }),
          })),
        })),
      })),
    })),
  };
}

function makeExistingRequestBuilder() {
  return {
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            })),
          })),
        })),
      })),
    })),
  };
}

function makeRequestInsertBuilder(row: Record<string, unknown>) {
  return {
    insert: vi.fn(() => ({
      select: vi.fn(() => ({
        single: vi.fn().mockResolvedValue({ data: row, error: null }),
      })),
    })),
  };
}

function makeReviewerMembershipBuilder() {
  return {
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        is: vi.fn().mockResolvedValue({
          data: [
            {
              user_id: REQUESTER_USER_ID,
              org_role: "user",
              admin_permissions: null,
            },
            {
              user_id: "66666666-6666-4666-8666-666666666666",
              org_role: "admin",
              admin_permissions: { canManageEmployees: true },
            },
            {
              user_id: "77777777-7777-4777-8777-777777777777",
              org_role: "super_admin",
              admin_permissions: null,
            },
            {
              user_id: "88888888-8888-4888-8888-888888888888",
              org_role: "admin",
              admin_permissions: { canManageEmployees: false },
            },
          ],
          error: null,
        }),
      })),
    })),
  };
}

beforeEach(() => {
  validateStaffOrgReferences.mockResolvedValue({});
});

describe("listAdminProfileChangeRequests", () => {
  function listClient(requests: unknown[]) {
    const tables: Record<string, unknown[]> = {
      profile_change_requests: requests,
      employees: [makeEmployeeRow({ first_name: "Alexis", last_name: "Real" })],
      profiles: [
        { id: "unlinked", first_name: "Una", last_name: "Linked" },
        { id: "manager", first_name: "Omar", last_name: "Haddad" },
        { id: "team", first_name: "Internal", last_name: "Person" },
      ],
      organization_memberships: [{ user_id: "manager" }],
    };
    return {
      from: (table: string) => {
        const query: Record<string, unknown> = {
          then: (resolve: (value: unknown) => unknown) =>
            Promise.resolve({ data: tables[table], error: null }).then(resolve),
        };
        for (const method of ["select", "eq", "order", "in"]) query[method] = () => query;
        return query;
      },
      auth: {
        admin: { getUserById: async () => ({ data: { user: { email: "una@example.com" } } }) },
      },
    } as unknown as SupabaseClient;
  }
  const list = (requests: unknown[]) =>
    listAdminProfileChangeRequests({
      serviceClient: listClient(requests),
      orgId: ORG_ID,
      includeAccountDeletion: true,
    });

  it("shows who really asked and what they have now, not what the row says", async () => {
    const forged = {
      requester_name: "The Boss",
      requester_email: "boss@example.com",
      current_values: { firstName: "The", lastName: "Boss" },
    };
    const [linked, unlinked, decided] = await list([
      makeRequestRow(forged),
      makeRequestRow({
        ...forged,
        requester_user_id: "unlinked",
        requester_employee_id: null,
        request_type: "account_deletion",
        requested_changes: {},
      }),
      makeRequestRow({ status: "approved" }),
    ]);

    expect(linked).toMatchObject({
      requesterName: "Alexis Real",
      requesterEmail: "alex@example.com",
      currentValues: { firstName: "Alexis", lastName: "Real", focusAreaIds: [1] },
    });
    expect(unlinked).toMatchObject({
      requesterName: "Una Linked",
      requesterEmail: "una@example.com",
      currentValues: {},
    });
    // What it was when answered is the record.
    expect(decided).toMatchObject({
      requesterName: "Alex Old",
      currentValues: { firstName: "Alex" },
    });
  });

  it("names who answered, and the DubGrid team only as DubGrid", async () => {
    const requests = await list([
      makeRequestRow({ status: "approved", resolver_user_id: "manager" }),
      makeRequestRow({ status: "rejected", resolver_user_id: "team" }),
      makeRequestRow({ status: "approved", resolver_user_id: "gone" }),
    ]);
    expect(requests.map((request) => request.resolverName)).toEqual([
      "Omar Haddad",
      "DubGrid",
      null,
    ]);
  });

  it("skips a request that can't be read and lists the rest", async () => {
    const requests = await list([
      makeRequestRow({ id: "bad", requested_changes: { firstName: 7, surprise: true } }),
      makeRequestRow(),
    ]);
    expect(requests.map((request) => request.id)).toEqual([REQUEST_ID]);
    expect(loggerError).toHaveBeenCalled();
  });
});

describe("createProfileChangeRequest", () => {
  it("refuses a role or area a direct staff edit would refuse", async () => {
    validateStaffOrgReferences.mockResolvedValue({ roleIds: "Charge Nurse requires RN" });
    const serviceClient = {
      from: vi.fn((table: string) => {
        if (table === "organization_memberships") return makeRequesterMembershipBuilder();
        throw new Error(`Unexpected table: ${table}`);
      }),
    } as unknown as SupabaseClient;

    await expect(
      createProfileChangeRequest({
        serviceClient,
        user: { id: REQUESTER_USER_ID, email: "alex@example.com" } as User,
        orgId: ORG_ID,
        type: "profile_update",
        requestedChanges: { roleIds: [9] },
      }),
    ).rejects.toThrow("Charge Nurse requires RN");
    expect(validateStaffOrgReferences).toHaveBeenCalledWith(
      serviceClient,
      ORG_ID,
      expect.objectContaining({ roleIds: [9], currentCertificationId: null }),
    );
  });

  beforeEach(() => {
    vi.clearAllMocks();
    fetchLinkedEmployeeForUser.mockResolvedValue({
      id: EMPLOYEE_ID,
      firstName: "Alex",
      lastName: "Old",
      employmentType: "full_time",
      status: "active",
      statusChangedAt: null,
      statusNote: "",
      certificationId: null,
      roleIds: [],
      seniority: 1,
      focusAreaIds: [1],
      phone: "555-0100",
      email: "alex@example.com",
      contactNotes: "",
      archivedAt: null,
      userId: REQUESTER_USER_ID,
      departmentIds: [],
      deptAdminIds: [],
      version: 7,
    });
  });

  it("notifies employee managers when a profile change request is submitted", async () => {
    const createdRequestRow = makeRequestRow({
      version: 0,
      requested_changes: { firstName: "Alexandra" },
    });
    const membershipFrom = vi
      .fn()
      .mockReturnValueOnce(makeRequesterMembershipBuilder())
      .mockReturnValueOnce(makeReviewerMembershipBuilder());
    const requestFrom = vi
      .fn()
      .mockReturnValueOnce(makeExistingRequestBuilder())
      .mockReturnValueOnce(makeRequestInsertBuilder(createdRequestRow));

    const serviceClient = {
      from: vi.fn((table: string) => {
        if (table === "organization_memberships") {
          return membershipFrom();
        }
        if (table === "profile_change_requests") {
          return requestFrom();
        }
        throw new Error(`Unexpected table: ${table}`);
      }),
    } as unknown as SupabaseClient;

    await createProfileChangeRequest({
      serviceClient,
      user: {
        id: REQUESTER_USER_ID,
        email: "alex@example.com",
      } as User,
      orgId: ORG_ID,
      type: "profile_update",
      requestedChanges: { firstName: "Alexandra" },
    });

    // Pushed as well as listed, and never by email.
    const metadata = expect.objectContaining({
      requestId: createdRequestRow.id,
      requestedBy: "Alex Old",
      Name: "Alex Old → Alexandra Old",
      note: "Please update my legal name.",
      actionUrl: `/people?section=requests&requestId=${createdRequestRow.id}`,
      actionLabel: "Open request",
    });
    const alert = {
      title: "Name change request",
      message: "Alex Old asked to change their name to Alexandra Old.",
      metadata,
    };
    expect(sendNotificationsToMany).toHaveBeenCalledWith(
      ORG_ID,
      "system",
      [
        { userId: "66666666-6666-4666-8666-666666666666", ...alert },
        { userId: "77777777-7777-4777-8777-777777777777", ...alert },
      ],
      { category: "account", push: true, email: false },
    );
  });
});

describe("createProfileChangeRequest for account deletion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchLinkedEmployeeForUser.mockResolvedValue(null);
  });

  function serviceClientFor(input: {
    membership: { org_role: string; admin_permissions: Record<string, boolean> | null };
  }) {
    const createdRequestRow = makeRequestRow({
      request_type: "account_deletion",
      requested_changes: {},
      version: 0,
    });
    const membershipFrom = vi
      .fn()
      .mockReturnValueOnce(makeRequesterMembershipBuilder(input.membership))
      .mockReturnValueOnce(makeReviewerMembershipBuilder());
    const requestFrom = vi
      .fn()
      .mockReturnValueOnce(makeExistingRequestBuilder())
      .mockReturnValueOnce(makeRequestInsertBuilder(createdRequestRow));
    return {
      from: vi.fn((table: string) => {
        if (table === "organization_memberships") return membershipFrom();
        if (table === "profile_change_requests") return requestFrom();
        throw new Error(`Unexpected table: ${table}`);
      }),
    } as unknown as SupabaseClient;
  }

  it("lets a people manager request deletion and tells only super admins", async () => {
    const serviceClient = serviceClientFor({
      membership: { org_role: "admin", admin_permissions: { canManageEmployees: true } },
    });

    await createProfileChangeRequest({
      serviceClient,
      user: { id: REQUESTER_USER_ID, email: "alex@example.com" } as User,
      orgId: ORG_ID,
      type: "account_deletion",
    });

    expect(sendNotificationsToMany).toHaveBeenCalledWith(
      ORG_ID,
      "system",
      [
        expect.objectContaining({
          userId: "77777777-7777-4777-8777-777777777777",
          title: "Account deletion request",
          message: "Alex Old asked to delete their account.",
        }),
      ],
      expect.objectContaining({ push: true }),
    );
  });

  it("sends a super admin to the direct path instead", async () => {
    const serviceClient = serviceClientFor({
      membership: { org_role: "super_admin", admin_permissions: null },
    });

    await expect(
      createProfileChangeRequest({
        serviceClient,
        user: { id: REQUESTER_USER_ID, email: "alex@example.com" } as User,
        orgId: ORG_ID,
        type: "account_deletion",
      }),
    ).rejects.toThrow("You can delete your account directly from your profile.");
  });
});

describe("resolveProfileChangeRequest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cacheDel.mockResolvedValue(undefined);
    deleteUserAccountWithCleanup.mockResolvedValue({ success: true });
  });

  it("records the approving admin email on employee update audit entries", async () => {
    const requestRow = makeRequestRow();
    const resolvedRequestRow = makeRequestRow({
      status: "approved",
      resolver_user_id: ACTOR_ID,
      resolver_note: "",
      resolved_at: "2026-05-01T15:05:00.000Z",
      updated_at: "2026-05-01T15:05:00.000Z",
      version: 3,
    });
    const employeeUpdate = makeThenableUpdateBuilder();
    const profileUpdate = makeThenableUpdateBuilder();
    const auditInsert = vi.fn().mockResolvedValue({ error: null });
    const notificationInsert = vi.fn().mockResolvedValue({ error: null });
    const profileChangeRequestFrom = vi
      .fn()
      .mockReturnValueOnce(makeSelectMaybeSingleBuilder(requestRow))
      .mockReturnValueOnce(makeRequestResolveBuilder(resolvedRequestRow));
    const employeeFrom = vi
      .fn()
      .mockReturnValueOnce(makeSelectMaybeSingleBuilder(makeEmployeeRow()))
      .mockReturnValueOnce(employeeUpdate);
    // profiles is called twice: an UPDATE in syncLinkedProfileName, then a
    // SELECT to look up the resolver's display name for the notification.
    const profileFrom = vi
      .fn()
      .mockReturnValueOnce(profileUpdate)
      .mockReturnValueOnce({
        select: () => ({
          in: async () => ({
            data: [{ id: ACTOR_ID, first_name: "Sam", last_name: "Reed" }],
            error: null,
          }),
        }),
      });
    const members = {
      select: () => members,
      eq: () => members,
      in: async () => ({ data: [{ user_id: ACTOR_ID }], error: null }),
    };

    const serviceClient = {
      from: vi.fn((table: string) => {
        if (table === "organization_memberships") return members;
        if (table === "profile_change_requests") {
          return profileChangeRequestFrom();
        }
        if (table === "employees") {
          return employeeFrom();
        }
        if (table === "profiles") {
          return profileFrom();
        }
        if (table === "organizations") {
          return makeSelectMaybeSingleBuilder({ workspace_kind: "real" });
        }
        if (table === "audit_log") {
          return { insert: auditInsert };
        }
        if (table === "notification_preferences") {
          return { select: () => ({ in: async () => ({ data: [], error: null }) }) };
        }
        if (table === "notifications") {
          return { insert: notificationInsert };
        }
        throw new Error(`Unexpected table: ${table}`);
      }),
    } as unknown as SupabaseClient;

    await resolveProfileChangeRequest({
      serviceClient,
      actor: {
        id: ACTOR_ID,
        email: "approver@example.com",
      } as User,
      orgId: ORG_ID,
      requestId: REQUEST_ID,
      action: "approve",
    });

    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        org_id: ORG_ID,
        actor_id: ACTOR_ID,
        actor_email: "approver@example.com",
        action: "employee.updated",
        resource_type: "employee",
        resource_id: EMPLOYEE_ID,
      }),
    );
    expect(notificationInsert).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringMatching(/^Sam Reed approved your /) }),
    );
  });

  it("checks the ids again at approval, and the held roles against a new certification", async () => {
    validateStaffOrgReferences.mockResolvedValue({ roleIds: "Charge Nurse requires RN" });
    const requestRow = makeRequestRow({ requested_changes: { certificationId: null } });
    const employees = makeSelectMaybeSingleBuilder(makeEmployeeRow({ role_ids: [9] }));
    const reopen = makeThenableUpdateBuilder();
    const requests = vi
      .fn()
      .mockReturnValueOnce(makeSelectMaybeSingleBuilder(requestRow))
      .mockReturnValueOnce(makeRequestResolveBuilder(makeRequestRow({ status: "approved" })))
      .mockReturnValueOnce(reopen);
    const serviceClient = {
      from: vi.fn((table: string) => {
        if (table === "profile_change_requests") return requests();
        if (table === "employees") return employees;
        throw new Error(`Unexpected table: ${table}`);
      }),
    } as unknown as SupabaseClient;

    await expect(
      resolveProfileChangeRequest({
        serviceClient,
        actor: { id: ACTOR_ID, email: "manager@example.com" } as User,
        orgId: ORG_ID,
        requestId: REQUEST_ID,
        action: "approve",
      }),
    ).rejects.toThrow("Charge Nurse requires RN");
    expect(validateStaffOrgReferences).toHaveBeenCalledWith(
      serviceClient,
      ORG_ID,
      expect.objectContaining({ certificationId: null, roleIds: [9] }),
    );
    // Nothing was changed, so it waits for an answer again.
    expect(reopen.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: "pending", resolver_user_id: null, resolved_at: null }),
    );
  });

  const approveWith = (requests: () => unknown, employees: () => unknown) =>
    resolveProfileChangeRequest({
      serviceClient: {
        from: vi.fn((table: string) => {
          if (table === "profile_change_requests") return requests();
          if (table === "employees") return employees();
          throw new Error(`Unexpected table: ${table}`);
        }),
      } as unknown as SupabaseClient,
      actor: { id: ACTOR_ID, email: "manager@example.com" } as User,
      orgId: ORG_ID,
      requestId: REQUEST_ID,
      action: "approve",
    });

  it("changes nothing when someone else answered first", async () => {
    const requests = vi
      .fn()
      .mockReturnValueOnce(makeSelectMaybeSingleBuilder(makeRequestRow()))
      .mockReturnValueOnce(makeRequestResolveBuilder(null));
    const employees = vi.fn();
    await expect(approveWith(requests, employees)).rejects.toThrow(
      "Request changed before it could be resolved.",
    );
    expect(employees).not.toHaveBeenCalled();
  });

  it("reopens the request when the person's record changed underneath it", async () => {
    validateStaffOrgReferences.mockResolvedValue({});
    const reopen = makeThenableUpdateBuilder();
    const requests = vi
      .fn()
      .mockReturnValueOnce(makeSelectMaybeSingleBuilder(makeRequestRow()))
      .mockReturnValueOnce(makeRequestResolveBuilder(makeRequestRow({ status: "approved" })))
      .mockReturnValueOnce(reopen);
    const employees = vi
      .fn()
      .mockReturnValueOnce(makeSelectMaybeSingleBuilder(makeEmployeeRow()))
      .mockReturnValueOnce(makeThenableUpdateBuilder([]));
    await expect(approveWith(requests, employees)).rejects.toThrow("changed after they asked");
    expect(reopen.update).toHaveBeenCalledWith(expect.objectContaining({ status: "pending" }));
  });

  it.each(["approve", "reject"] as const)(
    "refuses to let someone %s a request they made before they became a manager",
    async (action) => {
      const requestRow = makeRequestRow({ requester_user_id: ACTOR_ID });
      const serviceClient = {
        from: vi.fn((table: string) => {
          if (table === "profile_change_requests") return makeSelectMaybeSingleBuilder(requestRow);
          throw new Error(`Unexpected table: ${table}`);
        }),
      } as unknown as SupabaseClient;
      await expect(
        resolveProfileChangeRequest({
          serviceClient,
          actor: { id: ACTOR_ID, email: "manager@example.com" } as User,
          orgId: ORG_ID,
          requestId: REQUEST_ID,
          action,
        }),
      ).rejects.toThrow("Unauthorized: you can't answer your own request.");
    },
  );

  it("refuses an account deletion decision from anyone below super admin", async () => {
    const requestRow = makeRequestRow({ request_type: "account_deletion", requested_changes: {} });
    const serviceClient = {
      from: vi.fn((table: string) => {
        if (table === "profile_change_requests") return makeSelectMaybeSingleBuilder(requestRow);
        if (table === "organization_memberships") {
          return makeRequesterMembershipBuilder({
            org_role: "admin",
            admin_permissions: { canManageEmployees: true },
          });
        }
        if (table === "platform_leads") return makeSelectMaybeSingleBuilder(null);
        throw new Error(`Unexpected table: ${table}`);
      }),
    } as unknown as SupabaseClient;

    await expect(
      resolveProfileChangeRequest({
        serviceClient,
        actor: { id: ACTOR_ID, email: "manager@example.com" } as User,
        orgId: ORG_ID,
        requestId: REQUEST_ID,
        action: "approve",
      }),
    ).rejects.toThrow("Unauthorized: only a super admin can decide an account deletion.");
    expect(deleteUserAccountWithCleanup).not.toHaveBeenCalled();
  });

  describe("approving an account deletion", () => {
    function approvalClient(otherOrganizations: number) {
      const requestRow = makeRequestRow({
        request_type: "account_deletion",
        requested_changes: {},
      });
      const resolved = { ...requestRow, status: "approved" };
      let requestReads = 0;
      const chain = (result: unknown) => {
        const builder: Record<string, unknown> = {};
        for (const method of [
          "select",
          "eq",
          "neq",
          "in",
          "is",
          "insert",
          "update",
          "order",
          "limit",
        ]) {
          builder[method] = vi.fn(() => builder);
        }
        builder.maybeSingle = vi.fn(async () => result);
        builder.single = vi.fn(async () => result);
        builder.then = (resolve: (value: unknown) => unknown) => resolve(result);
        return builder;
      };
      const insertAlert = vi.fn(async () => ({ error: null }));
      return {
        insertAlert,
        from: vi.fn((table: string) => {
          if (table === "notifications") return { insert: insertAlert };
          if (table === "profiles") {
            return {
              ...chain({ data: null, error: null }),
              select: () => ({
                in: async () => ({
                  data: [{ id: ACTOR_ID, first_name: "Jane", last_name: "Smith" }],
                  error: null,
                }),
              }),
            };
          }
          if (table === "organization_memberships") {
            const members = chain({
              data: { org_role: "super_admin", admin_permissions: null },
              count: otherOrganizations,
              error: null,
            });
            // Whoever answers here is on the DubGrid team, not a member.
            members.in = vi.fn(async () => ({ data: [], error: null }));
            return members;
          }
          if (table === "profile_change_requests") {
            requestReads += 1;
            return chain({ data: requestReads === 1 ? requestRow : resolved, error: null });
          }
          return chain({ data: null, error: null });
        }),
      } as unknown as SupabaseClient & { insertAlert: typeof insertAlert };
    }
    const answer = (serviceClient: SupabaseClient, action: "approve" | "reject") =>
      resolveProfileChangeRequest({
        serviceClient,
        actor: { id: ACTOR_ID, email: "owner@example.com" } as User,
        orgId: ORG_ID,
        requestId: REQUEST_ID,
        action,
      });
    const approve = (serviceClient: SupabaseClient) => answer(serviceClient, "approve");

    it("tells the person when it's declined, and nobody once the account is gone", async () => {
      const declined = approvalClient(0);
      await answer(declined, "reject");
      expect(deleteUserAccountWithCleanup).not.toHaveBeenCalled();
      // Customers never read who on the DubGrid team answered.
      expect(declined.insertAlert).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          message: "DubGrid declined your account deletion request.",
          metadata: expect.objectContaining({ reviewedBy: "DubGrid" }),
        }),
      );

      const approved = approvalClient(0);
      await approve(approved);
      expect(approved.insertAlert).not.toHaveBeenCalled();
    });

    it("deletes an account only this organization uses", async () => {
      await approve(approvalClient(0));

      expect(deleteUserAccountWithCleanup).toHaveBeenCalledOnce();
      expect(applyStatusChange).not.toHaveBeenCalled();
    });

    it("offboards them here and keeps an account used elsewhere", async () => {
      fetchLinkedEmployeeForUser.mockResolvedValue({
        id: EMPLOYEE_ID,
        status: "active",
        version: 7,
      });
      applyStatusChange.mockResolvedValue({ status: 200, body: {} });

      await approve(approvalClient(1));

      expect(deleteUserAccountWithCleanup).not.toHaveBeenCalled();
      expect(applyStatusChange).toHaveBeenCalledWith(
        expect.objectContaining({ orgId: ORG_ID }),
        expect.objectContaining({ empId: EMPLOYEE_ID, action: "remove", expectedVersion: 7 }),
      );
    });

    it("leaves someone already offboarded as they are", async () => {
      fetchLinkedEmployeeForUser.mockResolvedValue({ id: EMPLOYEE_ID, status: "removed" });

      await approve(approvalClient(1));

      expect(applyStatusChange).not.toHaveBeenCalled();
      expect(deleteUserAccountWithCleanup).not.toHaveBeenCalled();
    });

    it("ends access here when they have no staff record", async () => {
      fetchLinkedEmployeeForUser.mockResolvedValue(null);

      await approve(approvalClient(1));

      expect(endAccessInOrganization).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ orgId: ORG_ID, userId: REQUESTER_USER_ID }),
      );
    });

    it("stops the approval when the offboard is refused", async () => {
      fetchLinkedEmployeeForUser.mockResolvedValue({
        id: EMPLOYEE_ID,
        status: "active",
        version: 7,
      });
      applyStatusChange.mockResolvedValue({ status: 409, body: { error: "Refused." } });

      await expect(approve(approvalClient(1))).rejects.toThrow("Refused.");
    });
  });
});
