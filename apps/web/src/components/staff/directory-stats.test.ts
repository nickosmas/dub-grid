import { describe, expect, it } from "vitest";
import type { DirectoryPerson, Employee } from "@/types";
import { summarizeSchedule, summarizeTeams } from "./directory-stats";

function employee(id: string, overrides: Partial<Employee> = {}): Employee {
  return {
    id,
    firstName: id,
    lastName: "Doe",
    employmentType: "full_time",
    status: "active",
    statusChangedAt: null,
    statusNote: "",
    certificationId: null,
    roleIds: [],
    seniority: 1,
    focusAreaIds: [1],
    phone: "",
    email: "",
    contactNotes: "",
    userId: null,
    departmentIds: [],
    deptAdminIds: [],
    version: 1,
    ...overrides,
  };
}

const RN = { id: 10, orgId: "org-1", name: "Registered Nurse", abbr: "RN", sortOrder: 0 };
const LPN = { id: 11, orgId: "org-1", name: "Licensed Nurse", abbr: "LPN", sortOrder: 1 };

function summarize(employees: Employee[], awayEmployees: Employee[] = [], invited: string[] = []) {
  return summarizeSchedule({
    employees,
    awayEmployees,
    certifications: [RN, LPN],
    hasPendingInvite: (id) => invited.includes(id),
  });
}

describe("summarizeSchedule", () => {
  it("counts only active staff, and everyone once in every split", () => {
    const stats = summarize([
      employee("a", { certificationId: 10 }),
      employee("b", { certificationId: 999, employmentType: "part_time" }),
      employee("c"),
      employee("gone", { status: "removed", certificationId: 10 }),
    ]);

    expect(stats).toMatchObject({
      total: 3,
      fullTime: 2,
      partTime: 1,
      certified: 2,
      uncertified: 1,
    });
    expect(stats.certifications).toEqual([
      { certificationId: 10, count: 1 },
      { certificationId: 11, count: 0 },
      { certificationId: "archived", count: 1 },
    ]);
    expect(Object.values(stats.access).reduce((sum, count) => sum + count)).toBe(stats.total);
  });

  it("puts who is away now first, soonest back first, then who is planned", () => {
    const stats = summarize(
      [
        employee("later", { plannedStatus: "away", plannedFrom: "2027-03-01" }),
        employee("sooner", {
          plannedStatus: "away",
          plannedFrom: "2027-02-01",
          plannedUntil: "2027-02-08",
        }),
        employee("leaving", { plannedStatus: "removed", plannedFrom: "2027-02-01" }),
      ],
      [
        employee("no date", { status: "inactive" }),
        employee("back soon", { status: "inactive", awayUntil: "2027-01-09" }),
      ],
    );

    expect(stats.away.map(({ employee: { id }, startsOn }) => [id, startsOn])).toEqual([
      ["back soon", null],
      ["no date", null],
      ["sooner", "2027-02-01"],
      ["later", "2027-03-01"],
    ]);
    expect([stats.awayNow, stats.awayPlanned]).toEqual([2, 2]);
  });

  it("reads an account before an invitation, and an invitation before an email", () => {
    const stats = summarize(
      [
        employee("joined", { userId: "user-1", email: "a@example.test" }),
        employee("invited", { email: "b@example.test" }),
        employee("uninvited", { email: "c@example.test" }),
        employee("unreachable"),
      ],
      [],
      ["joined", "invited"],
    );
    expect(stats.access).toEqual({ linked: 1, invited: 1, not_invited: 1, no_email: 1 });
  });
});

describe("summarizeTeams", () => {
  function person(id: string, overrides: Partial<DirectoryPerson>): DirectoryPerson {
    return {
      personId: id,
      source: "employee",
      employeeId: id,
      employeeNumber: null,
      userId: null,
      firstName: id,
      lastName: "",
      email: `${id}@example.test`,
      phone: "",
      employeeStatus: "active",
      orgRole: "user",
      hasAppAccess: true,
      focusAreaIds: [],
      certificationId: null,
      roleIds: [],
      seniority: null,
      lastSignInAt: null,
      invitationStatus: null,
      scheduledDepartmentIds: [],
      scheduledDeptAdminIds: [],
      managementDepartmentIds: [],
      managementDeptAdminIds: [],
      departmentIds: [],
      deptAdminIds: [],
      isManagementUser: true,
      ...overrides,
    };
  }

  it("counts someone on two teams in both, and once in the total", () => {
    const stats = summarizeTeams(
      [
        person("a", { managementDepartmentIds: [1, 2], orgRole: "super_admin" }),
        person("b", {
          managementDepartmentIds: [2],
          hasAppAccess: false,
          invitationStatus: "pending",
        }),
        person("c", {
          managementDepartmentIds: [2],
          hasAppAccess: false,
          invitationStatus: "expired",
        }),
      ],
      [
        { id: 1, name: "Office" },
        { id: 2, name: "Finance" },
        { id: 3, name: "Tech" },
      ],
    );

    expect(stats.total).toBe(3);
    expect(stats.teams.map(({ count }) => count)).toEqual([1, 3, 0]);
    expect(stats.roles.map(({ role, count }) => [role, count])).toEqual([
      ["super_admin", 1],
      ["admin", 0],
      ["user", 2],
    ]);
    expect(stats.access).toEqual({ linked: 1, invited: 1, not_invited: 1, no_email: 0 });
  });
});
