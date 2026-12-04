export type EmployeeStatus = "active" | "inactive" | "removed";
export type EmployeeEmploymentType = "full_time" | "part_time";
/**
 * The statuses a change can be planned for (51g): Away from a date (51g1),
 * Offboarded after a last day (51g2), whose `plannedFrom` is the day after it,
 * Suspended from a date (51g3), and Active again on a return day, held by an
 * Offboarded person (51l).
 */
export type PlannedStatus = "away" | "removed" | "suspended" | "active";

export interface Employee {
  id: string;
  /** Auto-assigned by DB trigger on insert. Optional on input shapes (test fixtures, pre-insert builders) where the value isn't known yet. */
  employeeNumber?: number;
  firstName: string;
  lastName: string;
  /** Absent on a colleague's record for someone who doesn't manage staff, as is `employeeNumber`. */
  employmentType?: EmployeeEmploymentType;
  status: EmployeeStatus;
  statusChangedAt: string | null;
  statusNote: string;
  /** An Away person's first day back (YYYY-MM-DD), or null. Optional where it isn't read. */
  awayUntil?: string | null;
  /** The absence an Away person's days before their return date hold, or null. */
  awayAbsenceTypeId?: number | null;
  /** When their access was suspended (51c); they stay active and schedulable. */
  suspendedAt?: string | null;
  /** The first day a suspended person has access again (YYYY-MM-DD, 51g3), or null. */
  suspendedUntil?: string | null;
  /** A status change set for a later date (51g), or null. */
  plannedStatus?: PlannedStatus | null;
  /** The planned change's first day (YYYY-MM-DD); for a last day, the day after it. */
  plannedFrom?: string | null;
  /** The first day back from a planned Away or suspension (YYYY-MM-DD), or null. */
  plannedUntil?: string | null;
  /** The absence a planned Away's days hold, or null. */
  plannedAbsenceTypeId?: number | null;
  /** Their first day (YYYY-MM-DD, 51g4): no day before it can be scheduled. Null when not set. */
  firstDay?: string | null;
  /** Their color in the avatar palette, balanced across the organization (155). Absent where it isn't read; avatars then fall back to an id hash. */
  avatarColor?: number | null;
  certificationId: number | null;
  roleIds: number[];
  seniority: number;
  focusAreaIds: number[];
  phone: string;
  email: string;
  contactNotes: string;
  archivedAt?: string | null;
  userId: string | null;
  departmentIds: number[];
  deptAdminIds: number[];
  version: number;
  /** When the employee row was created: the person's "Date added". Optional on input shapes where the value isn't known yet. */
  createdAt?: string | null;
  /**
   * When the linked account's organization membership was created, which for
   * an invited person is the day they accepted: the People table's "Date
   * joined". Null with no linked account, and absent where it isn't read.
   */
  joinedAt?: string | null;
}

/**
 * The status details a regular member never receives about a colleague:
 * whether they are Away, suspended, leaving, returning or yet to start, and
 * when their status last changed. Status is for the people who act on it.
 * Each is blanked, not dropped, so the payload keeps its shape.
 */
export const COLLEAGUE_STATUS_BLANKS = {
  statusChangedAt: null,
  awayUntil: null,
  awayAbsenceTypeId: null,
  suspendedAt: null,
  suspendedUntil: null,
  plannedStatus: null,
  plannedFrom: null,
  plannedUntil: null,
  plannedAbsenceTypeId: null,
  firstDay: null,
} as const;

/**
 * A colleague's record with its status details blanked, for a regular member.
 * Someone Away reads as Active: to a colleague they are on staff like anyone
 * else, and their time off shows on the schedule as their absences.
 */
export function withoutColleagueStatus<T extends object>(person: T): T {
  const away = (person as { status?: unknown }).status === "inactive";
  return { ...person, ...COLLEAGUE_STATUS_BLANKS, ...(away ? { status: "active" } : {}) };
}

export interface StaffCredentialSummary {
  /** Holds a certification. In a care or medical facility these are the nurses. */
  certified: number;
  /** Holds none. Support staff carry no certification, by convention. */
  uncertified: number;
}

/** Headcounts describe who is on staff now, so inactive and removed rows never count. */
type CountableStaff = Pick<Employee, "certificationId" | "status">;

const isActive = (employee: CountableStaff) => employee.status === "active";

/**
 * Split the active roster into certified and uncertified staff.
 *
 * Holding a certification is the whole signal: certifications are issued to
 * certified staff, and support staff are given none — not a catch-all like
 * "Other", which is exactly what used to let them be counted as certified.
 *
 * Filtering to active here rather than trusting the caller keeps every surface
 * honest; an inactive nurse is not someone you can schedule.
 */
export function summarizeStaffByCredential(
  employees: readonly CountableStaff[],
): StaffCredentialSummary {
  let certified = 0;
  let uncertified = 0;
  for (const employee of employees) {
    if (!isActive(employee)) continue;
    if (employee.certificationId != null) certified += 1;
    else uncertified += 1;
  }
  return { certified, uncertified };
}

export interface StaffCertificationCount {
  /** A certification id, or the bucket for references that no longer resolve. */
  certificationId: number | "archived";
  count: number;
}

/**
 * How many active staff hold each certification.
 *
 * Returns one entry per certification in the order given, zero counts included:
 * an org seeing 0 against a credential is being told nobody holds it, which is
 * a staffing gap worth surfacing rather than hiding.
 *
 * The certification list arrives filtered to unarchived rows, so a holder of an
 * archived one resolves to nothing. Those land in a trailing "archived" entry,
 * emitted only when non-empty, so the counts always sum to `certified` from
 * `summarizeStaffByCredential`. This is a display bucket for dangling
 * references, never a catch-all certification to assign anyone to.
 */
export function countStaffByCertification(
  employees: readonly CountableStaff[],
  certifications: readonly { id: number }[],
): StaffCertificationCount[] {
  const counts = new Map<number | "archived", number>(
    certifications.map((certification) => [certification.id, 0]),
  );
  for (const employee of employees) {
    if (!isActive(employee) || employee.certificationId == null) continue;
    const key = counts.has(employee.certificationId) ? employee.certificationId : "archived";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const result: StaffCertificationCount[] = certifications.map((certification) => ({
    certificationId: certification.id,
    count: counts.get(certification.id) ?? 0,
  }));
  const archived = counts.get("archived") ?? 0;
  if (archived > 0) {
    result.push({ certificationId: "archived", count: archived });
  }
  return result;
}
