import {
  ORG_ROLE_PRIVILEGE_ORDER,
  countStaffByCertification,
  getEffectiveOrgRole,
  summarizeStaffByCredential,
  type StaffCertificationCount,
} from "@dubgrid/domain";
import type { DirectoryPerson, Employee, NamedItem, OrganizationRole } from "@/types";
import {
  STAFF_ACCOUNT_STATES,
  getDirectoryAccountState,
  getStaffAccountState,
  type StaffAccountState,
} from "./staff-account-state";

export type AccessCounts = Readonly<Record<StaffAccountState, number>>;

export interface AwayEntry {
  employee: Employee;
  /** Null while they are away now; the day it starts while it is only planned. */
  startsOn: string | null;
  returnsOn: string | null;
}

export interface ScheduleStats {
  /** Everyone who can be scheduled, which every card but Away counts from. */
  total: number;
  fullTime: number;
  partTime: number;
  certified: number;
  uncertified: number;
  certifications: StaffCertificationCount[];
  awayNow: number;
  awayPlanned: number;
  /** Away now first, soonest back at the top, then planned, soonest first. */
  away: AwayEntry[];
  access: AccessCounts;
}

export interface TeamStats {
  total: number;
  /** One entry per team, in the organization's order. Someone on two teams counts in both. */
  teams: { id: number; name: string; count: number }[];
  roles: { role: OrganizationRole; count: number }[];
  access: AccessCounts;
}

function countStates(states: readonly StaffAccountState[]): AccessCounts {
  const counts = Object.fromEntries(STAFF_ACCOUNT_STATES.map((state) => [state, 0])) as Record<
    StaffAccountState,
    number
  >;
  for (const state of states) counts[state] += 1;
  return counts;
}

/** Soonest first, with an unknown date last. */
function byDate(left: string | null, right: string | null): number {
  if (left === right) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return left < right ? -1 : 1;
}

export function summarizeSchedule({
  employees,
  awayEmployees,
  certifications,
  hasPendingInvite,
}: {
  employees: readonly Employee[];
  awayEmployees: readonly Employee[];
  certifications: readonly NamedItem[];
  hasPendingInvite: (employeeId: string) => boolean;
}): ScheduleStats {
  const active = employees.filter((employee) => employee.status === "active");
  const now = awayEmployees
    .map((employee): AwayEntry => ({
      employee,
      startsOn: null,
      returnsOn: employee.awayUntil ?? null,
    }))
    .sort((left, right) => byDate(left.returnsOn, right.returnsOn));
  const planned = active
    .flatMap((employee): AwayEntry[] =>
      employee.plannedStatus === "away" && employee.plannedFrom
        ? [
            {
              employee,
              startsOn: employee.plannedFrom,
              returnsOn: employee.plannedUntil ?? null,
            },
          ]
        : [],
    )
    .sort((left, right) => byDate(left.startsOn, right.startsOn));

  return {
    total: active.length,
    fullTime: active.filter((employee) => employee.employmentType === "full_time").length,
    partTime: active.filter((employee) => employee.employmentType === "part_time").length,
    ...summarizeStaffByCredential(active),
    certifications: countStaffByCertification(active, certifications),
    awayNow: now.length,
    awayPlanned: planned.length,
    away: [...now, ...planned],
    access: countStates(
      active.map((employee) => getStaffAccountState(employee, hasPendingInvite(employee.id))),
    ),
  };
}

export function summarizeTeams(
  people: readonly DirectoryPerson[],
  teams: readonly { id: number; name: string }[],
): TeamStats {
  return {
    total: people.length,
    teams: teams.map(({ id, name }) => ({
      id,
      name,
      count: people.filter((person) => person.managementDepartmentIds.includes(id)).length,
    })),
    roles: ORG_ROLE_PRIVILEGE_ORDER.map((role) => ({
      role,
      count: people.filter((person) => getEffectiveOrgRole(person.orgRole) === role).length,
    })),
    access: countStates(people.map(getDirectoryAccountState)),
  };
}
