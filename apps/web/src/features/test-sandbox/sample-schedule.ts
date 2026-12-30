import {
  MAX_DAYS_IN_A_ROW,
  MAX_DAYS_IN_A_WEEK,
  WEEKLY_OVERTIME_HOURS,
  addDaysToIsoDate,
  computeShiftSegmentHours,
  daysInARowWith,
  daysInWeekWith,
  getMinutesSinceMidnight,
  hasEffectiveCoverageRequirements,
  parseIsoDate,
  resolveRequirementByJobShift,
} from "@dubgrid/schedule-core";
import { isEmployeeQualifiedForAssignmentDefinition } from "@/lib/assignable-shifts";
import { createsWorkWithJob, isDefaultShiftSystemJob } from "@/lib/system-jobs";
import type {
  AbsenceType,
  AssignmentDefinition,
  Employee,
  JobDefinition,
  ShiftCategory,
} from "@/types";

/**
 * The schedule a test sandbox opens with: this week staffed, next week
 * published with about one shift a day short (and on a Sunday, last week too), someone on vacation, a pickup
 * waiting for a manager, a swap waiting for the owner, and an example for every other lesson. A day without work is a day off, except where someone
 * is free to fill a short shift, so Auto-build fills those and little else. Made from the organization's own staff, shifts and requirements,
 * never from its real schedule, and the same for the same inputs.
 */

const WEEK_DAYS = 7;
const MIN_REST_MINUTES = 8 * 60;
const DAY_MINUTES = 24 * 60;
/** Shifts the owner has each week at least, so they always have one to offer or swap. */
const OWNER_DAYS_A_WEEK = 3;
/** Teammates left room for one more shift next week, to take part in requests. */
const FLEXIBLE_TEAMMATES = 3;
/** Midweek first, where a day has the most around it. */
const DAYS_FOR_PICKUP = [3, 2, 4, 5, 1, 6, 0];
const DAYS_FOR_CLAIM = [5, 4, 6, 3, 2, 1, 0];
/** The share of an area's staff a sample requirement asks for each day, leaving people free. */
const SAMPLE_STAFFED_SHARE = 0.6;
const SAMPLE_MAX_STAFF_PER_SHIFT = 5;
/** Monday to Wednesday of next week. */
const VACATION_DAYS = [1, 2, 3];

export interface SampleRequirement {
  focusAreaId: number;
  jobId: number;
  preferredShiftId: number | null;
  dayOfWeek: number | null;
  minStaff: number;
  maxStaff?: number | null;
}

export interface SampleShift {
  employeeId: string;
  dateKey: string;
  focusAreaId: number | null;
  shiftId: number | null;
  jobId: number;
}

export interface SampleAbsence {
  employeeId: string;
  dateKey: string;
  absenceTypeId: number;
}

export interface SampleSchedule {
  startDate: string;
  endDate: string;
  /**
   * Written only when the organization has no requirement of its own to be
   * short of, or none the owner could work.
   */
  addedRequirements: SampleRequirement[];
  shifts: SampleShift[];
  absences: SampleAbsence[];
  /** A teammate's shift another teammate asked to take, waiting for a manager. */
  pickup: { shift: SampleShift; claimerId: string } | null;
  /** A teammate's shift offered for one of the owner's, waiting for the owner. */
  swap: { theirs: SampleShift; owners: SampleShift } | null;
}

export type SamplePerson = Pick<
  Employee,
  | "id"
  | "userId"
  | "status"
  | "archivedAt"
  | "firstDay"
  | "plannedStatus"
  | "plannedFrom"
  | "focusAreaIds"
  | "roleIds"
  | "certificationId"
>;

export interface SampleScheduleInput {
  todayKey: string;
  ownerUserId: string;
  people: SamplePerson[];
  assignments: AssignmentDefinition[];
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  requirements: SampleRequirement[];
  absenceTypes: AbsenceType[];
  /** The absence that means a regular day off, when the organization has one. */
  dayOffAbsenceTypeId: number | null;
  defaultShiftEnabled: boolean;
}

export interface Need {
  focusAreaId: number;
  assignment: AssignmentDefinition;
  count: number;
}

interface Placed extends SampleShift {
  assignment: AssignmentDefinition;
}

function worksWholePeriod(person: SamplePerson, startDate: string, endDate: string): boolean {
  if (person.archivedAt || person.status !== "active") return false;
  if (person.firstDay && person.firstDay > startDate) return false;
  return !(
    (person.plannedStatus === "away" || person.plannedStatus === "removed") &&
    person.plannedFrom &&
    person.plannedFrom <= endDate
  );
}

/** Minutes from the start of `dateKey`; a shift with no set hours takes the working day. */
function shiftRange(assignment: AssignmentDefinition): { start: number; end: number } {
  const start = getMinutesSinceMidnight(assignment.defaultStartTime ?? "") ?? 8 * 60;
  const end = getMinutesSinceMidnight(assignment.defaultEndTime ?? "") ?? 16 * 60;
  return { start, end: end > start ? end : end + DAY_MINUTES };
}

class Roster {
  readonly placed: Placed[] = [];
  private readonly byPerson = new Map<string, Map<string, Placed>>();
  private readonly blocked = new Set<string>();
  private readonly assignmentById: Map<number, AssignmentDefinition>;
  private readonly categoryById: Map<number, ShiftCategory>;

  constructor(assignments: AssignmentDefinition[], shiftCategories: ShiftCategory[]) {
    this.assignmentById = new Map(assignments.map((assignment) => [assignment.id, assignment]));
    this.categoryById = new Map(shiftCategories.map((category) => [category.id, category]));
  }

  on(employeeId: string, dateKey: string): Placed | undefined {
    return this.byPerson.get(employeeId)?.get(dateKey);
  }

  private worked(employeeId: string) {
    return (dateKey: string) => this.on(employeeId, dateKey) !== undefined;
  }

  daysInWeek(employeeId: string, dateKey: string): number {
    const withDay = daysInWeekWith(this.worked(employeeId), dateKey);
    return this.on(employeeId, dateKey) ? withDay : withDay - 1;
  }

  private hours(assignment: AssignmentDefinition): number {
    return computeShiftSegmentHours(
      [assignment.id],
      this.assignmentById,
      null,
      null,
      this.categoryById,
    );
  }

  /** Keeps a day as it is: on vacation, or empty for an example that needs it. */
  block(employeeId: string, dateKey: string) {
    this.blocked.add(`${employeeId}:${dateKey}`);
  }

  isBlocked(employeeId: string, dateKey: string): boolean {
    return this.blocked.has(`${employeeId}:${dateKey}`);
  }

  private weekHoursWith(employeeId: string, dateKey: string, assignment: AssignmentDefinition) {
    const sunday = weekStart(dateKey);
    let hours = this.hours(assignment);
    for (let day = 0; day < WEEK_DAYS; day += 1) {
      const other = this.on(employeeId, addDaysToIsoDate(sunday, day));
      if (other) hours += this.hours(other.assignment);
    }
    return hours;
  }

  /** Whether they could take this shift and one more like it that week. */
  leavesRoom(employeeId: string, dateKey: string, assignment: AssignmentDefinition): boolean {
    return (
      daysInWeekWith(this.worked(employeeId), dateKey) < MAX_DAYS_IN_A_WEEK &&
      this.weekHoursWith(employeeId, dateKey, assignment) + this.hours(assignment) <=
        WEEKLY_OVERTIME_HOURS
    );
  }

  canTake(employeeId: string, dateKey: string, assignment: AssignmentDefinition): boolean {
    if (this.on(employeeId, dateKey) || this.isBlocked(employeeId, dateKey)) return false;
    const worked = this.worked(employeeId);
    if (daysInARowWith(worked, dateKey) > MAX_DAYS_IN_A_ROW) return false;
    if (daysInWeekWith(worked, dateKey) > MAX_DAYS_IN_A_WEEK) return false;

    if (this.weekHoursWith(employeeId, dateKey, assignment) > WEEKLY_OVERTIME_HOURS) return false;

    const range = shiftRange(assignment);
    const before = this.on(employeeId, addDaysToIsoDate(dateKey, -1));
    const after = this.on(employeeId, addDaysToIsoDate(dateKey, 1));
    return (
      (!before ||
        range.start + DAY_MINUTES - shiftRange(before.assignment).end >= MIN_REST_MINUTES) &&
      (!after || shiftRange(after.assignment).start + DAY_MINUTES - range.end >= MIN_REST_MINUTES)
    );
  }

  /** Both could work the other's shift once they had given up their own. */
  canTrade(one: Placed, other: Placed): boolean {
    const [ones, others] = [one, other].map(({ employeeId }) => this.byPerson.get(employeeId)!);
    ones!.delete(one.dateKey);
    others!.delete(other.dateKey);
    const canTrade =
      this.canTake(one.employeeId, other.dateKey, other.assignment) &&
      this.canTake(other.employeeId, one.dateKey, one.assignment);
    ones!.set(one.dateKey, one);
    others!.set(other.dateKey, other);
    return canTrade;
  }

  add(
    employeeId: string,
    dateKey: string,
    focusAreaId: number | null,
    to: AssignmentDefinition,
  ): Placed {
    const shift: Placed = {
      employeeId,
      dateKey,
      focusAreaId,
      shiftId: to.shiftId ?? null,
      jobId: to.jobId!,
      assignment: to,
    };
    this.put(shift);
    return shift;
  }

  private put(shift: Placed) {
    this.placed.push(shift);
    const days = this.byPerson.get(shift.employeeId) ?? new Map<string, Placed>();
    this.byPerson.set(shift.employeeId, days.set(shift.dateKey, shift));
  }

  /**
   * Tries something with someone off on a day, then with the days beside it off
   * too, since a late shift the night before can be what stops them. Their
   * shifts come back if nothing came of it.
   */
  withRoom<T>(
    employeeId: string,
    dateKey: string,
    taken: ReadonlySet<Placed | undefined>,
    attempt: () => T | null,
    clearings: number[][] = [[0], [-1, 0, 1]],
  ): T | null {
    for (const offsets of clearings) {
      const cleared = offsets.flatMap(
        (offset) => this.on(employeeId, addDaysToIsoDate(dateKey, offset)) ?? [],
      );
      if (cleared.some((shift) => taken.has(shift))) return null;
      for (const shift of cleared) this.remove(shift);
      const result = attempt();
      if (result !== null) return result;
      for (const shift of cleared) this.put(shift);
    }
    return null;
  }

  /** How many people work an area's shift and job on a day. */
  staffing(dateKey: string, { focusAreaId, assignment }: Need): number {
    return this.placed.filter(
      (shift) =>
        shift.dateKey === dateKey &&
        shift.focusAreaId === focusAreaId &&
        shift.assignment === assignment,
    ).length;
  }

  remove(shift: Placed) {
    this.placed.splice(this.placed.indexOf(shift), 1);
    this.byPerson.get(shift.employeeId)?.delete(shift.dateKey);
  }

  /** The assignment they worked last before a date, so a run of days keeps one shift. */
  lastAssignmentId(employeeId: string, dateKey: string): number | null {
    for (let back = 1; back <= WEEK_DAYS; back += 1) {
      const shift = this.on(employeeId, addDaysToIsoDate(dateKey, -back));
      if (shift) return shift.assignment.id;
    }
    return null;
  }
}

function weekStart(dateKey: string): string {
  return addDaysToIsoDate(dateKey, -parseIsoDate(dateKey).getUTCDay());
}

/** Compares two lists of numbers, the first that differs deciding. */
function compareRanks(left: number[], right: number[]): number {
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return left[index]! - right[index]!;
  }
  return 0;
}

function sampleRequirements(
  assignments: AssignmentDefinition[],
  people: SamplePerson[],
  jobs: JobDefinition[],
  qualified: Qualified,
): SampleRequirement[] {
  const defaultJobIds = new Set(jobs.filter(isDefaultShiftSystemJob).map((job) => job.id));
  const shiftIdsByArea = new Map<number, Set<number>>();
  for (const { focusAreaId, shiftId } of assignments) {
    if (focusAreaId == null || shiftId == null) continue;
    shiftIdsByArea.set(focusAreaId, (shiftIdsByArea.get(focusAreaId) ?? new Set()).add(shiftId));
  }

  return [...shiftIdsByArea].flatMap(([focusAreaId, shiftIds]) =>
    [...shiftIds].flatMap((shiftId) => {
      const [best] = assignments
        .filter((assignment) => assignment.shiftId === shiftId)
        .map((assignment) => ({
          assignment,
          // Someone in two areas is half a person to each.
          staff: people
            .filter((person) => qualified(person, assignment))
            .reduce((total, person) => total + 1 / Math.max(1, person.focusAreaIds.length), 0),
        }))
        .filter(({ staff }) => staff > 0)
        .sort((left, right) =>
          compareRanks(
            [defaultJobIds.has(left.assignment.jobId!) ? 0 : 1, -left.staff, left.assignment.id],
            [defaultJobIds.has(right.assignment.jobId!) ? 0 : 1, -right.staff, right.assignment.id],
          ),
        );
      if (!best) return [];
      const share = Math.floor((best.staff * SAMPLE_STAFFED_SHARE) / shiftIds.size);
      return [
        {
          focusAreaId,
          jobId: best.assignment.jobId!,
          preferredShiftId: shiftId,
          dayOfWeek: null,
          minStaff: Math.min(SAMPLE_MAX_STAFF_PER_SHIFT, Math.max(1, share)),
        },
      ];
    }),
  );
}

/** The days a sample covers: yesterday's week, so there is always a past day to correct, to next week. */
export function samplePeriod(todayKey: string) {
  const startDate = weekStart(addDaysToIsoDate(todayKey, -1));
  const endDate = addDaysToIsoDate(weekStart(todayKey), WEEK_DAYS * 2 - 1);
  const dates: string[] = [];
  for (let day = startDate; day <= endDate; day = addDaysToIsoDate(day, 1)) dates.push(day);
  // The week that opens to correct a past day is yesterday's.
  const pastDays = dates.filter((date) => date < todayKey).slice(0, WEEK_DAYS);
  return { startDate, endDate, dates, nextWeek: dates.slice(-WEEK_DAYS), pastDays };
}

/** The assignments new work may use. */
export function workableAssignments({
  assignments,
  jobs,
  defaultShiftEnabled,
}: Pick<SampleScheduleInput, "assignments" | "jobs" | "defaultShiftEnabled">) {
  const jobById = new Map(jobs.map((job) => [job.id, job]));
  return assignments.filter(
    (assignment) =>
      !assignment.archivedAt &&
      assignment.jobId != null &&
      createsWorkWithJob(jobById.get(assignment.jobId), defaultShiftEnabled),
  );
}

/** Jobs asking only for schedule roles, as the database reads them when a request is made. */
export function askingScheduleRolesOnly(
  jobs: JobDefinition[],
  scheduleRoleIds: ReadonlySet<number>,
): JobDefinition[] {
  return jobs.map((job) => ({
    ...job,
    eligibleRoleIds: job.eligibleRoleIds.filter((id) => scheduleRoleIds.has(id)),
  }));
}

export type Qualified = (
  person: Pick<SamplePerson, "focusAreaIds" | "roleIds" | "certificationId">,
  assignment: AssignmentDefinition,
) => boolean;

export function qualifiedIn({
  shiftCategories,
  jobs,
}: Pick<SampleScheduleInput, "shiftCategories" | "jobs">): Qualified {
  return (person, assignment) =>
    isEmployeeQualifiedForAssignmentDefinition(person, { assignment, shiftCategories, jobs });
}

/** The person the sandbox belongs to, when they have a row on its schedule. */
export const findOwner = ({ people, ownerUserId }: SampleScheduleInput): SamplePerson | null =>
  people.find((person) => person.userId === ownerUserId && person.focusAreaIds.length > 0) ?? null;

/** A shift the owner could be asked for, when no requirement covers one they can work. */
function ownerRequirement(
  owner: SamplePerson,
  requirements: SampleRequirement[],
  assignments: AssignmentDefinition[],
  nextWeek: string[],
  qualified: Qualified,
): SampleRequirement[] {
  const isTheirs = ({ focusAreaId, assignment }: Need) =>
    owner.focusAreaIds.includes(focusAreaId) && qualified(owner, assignment);
  if (nextWeek.some((dateKey) => needsOn(dateKey, requirements, assignments).some(isTheirs))) {
    return [];
  }
  const option = assignments.find(
    ({ shiftId, focusAreaId, jobId }, index) =>
      shiftId != null &&
      focusAreaId != null &&
      owner.focusAreaIds.includes(focusAreaId) &&
      qualified(owner, assignments[index]!) &&
      !requirements.some(
        (row) =>
          row.focusAreaId === focusAreaId &&
          row.jobId === jobId &&
          row.preferredShiftId === shiftId,
      ),
  );
  if (!option) return [];
  return [
    {
      focusAreaId: option.focusAreaId!,
      jobId: option.jobId!,
      preferredShiftId: option.shiftId!,
      dayOfWeek: null,
      minStaff: 1,
    },
  ];
}

export function buildSampleSchedule(input: SampleScheduleInput): SampleSchedule {
  const { startDate, endDate, dates, nextWeek, pastDays } = samplePeriod(input.todayKey);
  const assignments = workableAssignments(input);
  const people = input.people.filter((person) => worksWholePeriod(person, startDate, endDate));
  const owner = findOwner({ ...input, people });
  const qualified = qualifiedIn(input);

  const addedRequirements = hasEffectiveCoverageRequirements(input.requirements, assignments)
    ? []
    : sampleRequirements(assignments, people, input.jobs, qualified);
  if (owner) {
    const known = [...input.requirements, ...addedRequirements];
    addedRequirements.push(...ownerRequirement(owner, known, assignments, nextWeek, qualified));
  }
  const requirements = [...input.requirements, ...addedRequirements];

  const roster = new Roster(assignments, input.shiftCategories);
  const candidatesFor = (need: Need) =>
    people.filter(
      (person) =>
        person.focusAreaIds.includes(need.focusAreaId) && qualified(person, need.assignment),
    );

  const vacation = pickVacation(input, people, owner);
  const vacationDates = vacation ? VACATION_DAYS.map((day) => nextWeek[day]!) : [];
  for (const dateKey of vacationDates) roster.block(vacation!.person.id, dateKey);

  // One short shift is the owner's to ask for, on a day they don't work.
  const claim = owner && findClaim(owner, requirements, assignments, nextWeek, qualified);
  if (claim) roster.block(owner.id, claim.dateKey);
  const flexible = new Set(findFlexible(people, owner, assignments, qualified));

  const daysOffFrom = new Map(people.map((person, index) => [person.id, (index * 2) % WEEK_DAYS]));
  const isUsualDayOff = (person: SamplePerson, dateKey: string) => {
    const since = parseIsoDate(dateKey).getUTCDay() - daysOffFrom.get(person.id)! + WEEK_DAYS;
    return since % WEEK_DAYS < 2;
  };

  const openSlots = new Set<string>();
  for (const dateKey of dates) {
    const needs = needsOn(dateKey, requirements, assignments)
      .map((need) => ({ need, candidates: candidatesFor(need) }))
      .sort((left, right) => left.candidates.length - right.candidates.length);
    for (const { need, candidates } of needs) {
      const isClaim = claim?.dateKey === dateKey && claim.need.assignment === need.assignment;
      if (isClaim) openSlots.add(dateKey);
      for (let slot = isClaim ? 1 : 0; slot < need.count; slot += 1) {
        const rank = (person: SamplePerson) => {
          const last = roster.lastAssignmentId(person.id, dateKey);
          return [
            isUsualDayOff(person, dateKey) ? 1 : 0,
            person === owner ? 0 : 1,
            last === null || last === need.assignment.id ? 0 : 1,
            roster.daysInWeek(person.id, dateKey),
            people.indexOf(person),
          ];
        };
        const [pick] = candidates
          .filter((person) => roster.canTake(person.id, dateKey, need.assignment))
          .filter(
            (person) =>
              !flexible.has(person) ||
              !nextWeek.includes(dateKey) ||
              (roster.leavesRoom(person.id, dateKey, need.assignment) &&
                // The rest of the owner's week stays free for the shifts they're offered.
                (person !== owner || roster.daysInWeek(owner.id, dateKey) < OWNER_DAYS_A_WEEK)),
          )
          .map((person) => ({ person, rank: rank(person) }))
          .sort((left, right) => compareRanks(left.rank, right.rank));
        if (pick) roster.add(pick.person.id, dateKey, need.focusAreaId, need.assignment);
        else openSlots.add(dateKey);
      }
    }
  }

  if (owner) giveOwnerShifts(roster, owner, dates, assignments, qualified);

  if (!roster.placed.some(({ dateKey }) => pastDays.includes(dateKey))) {
    givePastShift(roster, people, owner, pastDays, assignments, qualified);
  }

  const teammates = people.filter((person) => person !== owner);
  // What the claim leaves short has to stay short.
  const requestDays = nextWeek.filter((dateKey) => dateKey !== claim?.dateKey);
  const cast: Cast = { roster, teammates, owner, nextWeek, requestDays, assignments, qualified };
  const pickup = findPickup(cast);
  const ownShifts = owner ? nextWeek.flatMap((dateKey) => roster.on(owner.id, dateKey) ?? []) : [];
  // The owner's latest one of the week that a teammate can trade for, never
  // their first, so a lesson on that one finds it without a request.
  const kept = new Set([pickup?.shift]);
  const swap = findTrade(cast, ownShifts.slice(1).reverse(), kept);
  kept.add(swap?.theirs);
  const firstTrade = findTrade(cast, ownShifts.slice(0, 1), kept);
  kept.add(firstTrade?.theirs);

  const shortOn = (dateKey: string) =>
    needsOn(dateKey, requirements, assignments).filter(
      (need) => roster.staffing(dateKey, need) < need.count,
    );
  const removableOn = (dateKey: string) =>
    roster.placed.filter(
      (shift) =>
        shift.dateKey === dateKey &&
        shift.employeeId !== owner?.id &&
        !kept.has(shift) &&
        needsOn(dateKey, requirements, assignments).some(
          (need) =>
            need.focusAreaId === shift.focusAreaId &&
            need.assignment === shift.assignment &&
            roster.staffing(dateKey, need) <= need.count,
        ),
    );
  // Taking someone off a shift leaves a gap they could fill again, so
  // Auto-build always has something it can do.
  const freeDays = new Set<string>();
  const openUp = (shift: Placed) => {
    roster.remove(shift);
    freeDays.add(`${shift.employeeId}:${shift.dateKey}`);
  };
  nextWeek.forEach((dateKey, day) => {
    if (openSlots.has(dateKey)) return;
    const removable = removableOn(dateKey);
    const removed = removable[(day * 3) % removable.length];
    if (removed) openUp(removed);
  });
  if (freeDays.size === 0) {
    const free = nextWeek.flatMap((dateKey) =>
      shortOn(dateKey).flatMap(({ focusAreaId, assignment }) =>
        people
          .filter(
            (person) =>
              person.focusAreaIds.includes(focusAreaId) &&
              qualified(person, assignment) &&
              roster.canTake(person.id, dateKey, assignment),
          )
          .map(({ id }) => `${id}:${dateKey}`),
      ),
    )[0];
    const removable = nextWeek.flatMap(removableOn)[0];
    if (free) freeDays.add(free);
    else if (removable) openUp(removable);
  }

  // One person with a shift and an empty day, to copy it to.
  const isEmptyFor = (person: SamplePerson) => (dateKey: string) =>
    !roster.on(person.id, dateKey) && !vacationDates.includes(dateKey);
  const working = people.filter(({ id }) => nextWeek.some((dateKey) => roster.on(id, dateKey)));
  const keepsEmptyDay = working.some(({ id }) =>
    nextWeek.some(
      (dateKey) =>
        freeDays.has(`${id}:${dateKey}`) ||
        (id !== vacation?.person.id && roster.isBlocked(id, dateKey)),
    ),
  );
  const [copier] = working;
  const emptyDay = copier && nextWeek.find(isEmptyFor(copier));
  if (!keepsEmptyDay && emptyDay) freeDays.add(`${copier.id}:${emptyDay}`);

  const absences: SampleAbsence[] = vacationDates.map((dateKey) => ({
    employeeId: vacation!.person.id,
    dateKey,
    absenceTypeId: vacation!.absenceTypeId,
  }));
  if (input.dayOffAbsenceTypeId !== null) {
    for (const { id: employeeId } of people) {
      for (const dateKey of dates) {
        const isFree = freeDays.has(`${employeeId}:${dateKey}`);
        if (isFree || roster.on(employeeId, dateKey) || roster.isBlocked(employeeId, dateKey)) {
          continue;
        }
        absences.push({ employeeId, dateKey, absenceTypeId: input.dayOffAbsenceTypeId });
      }
    }
  }

  return {
    startDate,
    endDate,
    addedRequirements,
    shifts: roster.placed.map(toSampleShift),
    absences,
    pickup: pickup && { shift: toSampleShift(pickup.shift), claimerId: pickup.claimerId },
    swap: swap && { theirs: toSampleShift(swap.theirs), owners: toSampleShift(swap.owners) },
  };
}

/** A teammate from the best-staffed area, whose days off leave the fewest gaps. */
function pickVacation(
  { absenceTypes, dayOffAbsenceTypeId }: SampleScheduleInput,
  people: SamplePerson[],
  owner: SamplePerson | null,
): { person: SamplePerson; absenceTypeId: number } | null {
  const types = absenceTypes.filter((type) => !type.archivedAt && type.id !== dayOffAbsenceTypeId);
  const type = types.find(({ name }) => /vacation|annual leave|paid time off/i.test(name));
  const areaStaff = (person: SamplePerson) =>
    Math.max(
      0,
      ...person.focusAreaIds.map(
        (areaId) => people.filter((other) => other.focusAreaIds.includes(areaId)).length,
      ),
    );
  const [person] = people
    .filter((candidate) => candidate !== owner && candidate.focusAreaIds.length > 0)
    .sort((left, right) => areaStaff(right) - areaStaff(left));
  return type && person ? { person, absenceTypeId: type.id } : null;
}

function toSampleShift({ assignment: _assignment, ...shift }: Placed): SampleShift {
  return shift;
}

function needsOn(
  dateKey: string,
  requirements: SampleRequirement[],
  assignments: AssignmentDefinition[],
): Need[] {
  const day = parseIsoDate(dateKey).getUTCDay();
  const seen = new Set<string>();
  return requirements.flatMap(({ focusAreaId, jobId, preferredShiftId }) => {
    const key = `${focusAreaId}:${jobId}:${preferredShiftId}`;
    const assignment = assignments.find(
      (option) => option.jobId === jobId && (option.shiftId ?? null) === preferredShiftId,
    );
    if (seen.has(key) || !assignment) return [];
    seen.add(key);
    const resolved = resolveRequirementByJobShift(
      requirements,
      focusAreaId,
      jobId,
      preferredShiftId,
      day,
    );
    return resolved && resolved.minStaff > 0
      ? [{ focusAreaId, assignment, count: resolved.minStaff }]
      : [];
  });
}

/** Someone no requirement asks for still gets shifts of their own, on top of the staffing. */
function giveOwnerShifts(
  roster: Roster,
  owner: SamplePerson,
  dates: string[],
  assignments: AssignmentDefinition[],
  qualified: Qualified,
) {
  const options = assignments.filter(
    (assignment) => assignment.shiftId != null && qualified(owner, assignment),
  );
  // From the end of each week, where shifts stay ahead of today the longest.
  for (const dateKey of [...dates].reverse()) {
    if (roster.daysInWeek(owner.id, dateKey) >= OWNER_DAYS_A_WEEK) continue;
    const option = options.find((assignment) => roster.canTake(owner.id, dateKey, assignment));
    if (option) roster.add(owner.id, dateKey, option.focusAreaId ?? null, option);
  }
}

/** The past day a correction is practiced on, when no requirement staffs one. */
function givePastShift(
  roster: Roster,
  people: SamplePerson[],
  owner: SamplePerson | null,
  pastDays: string[],
  assignments: AssignmentDefinition[],
  qualified: Qualified,
) {
  const teammatesFirst = [
    ...people.filter((person) => person !== owner),
    ...(owner ? [owner] : []),
  ];
  const give = (person: SamplePerson, dateKey: string): Placed | null => {
    const option = assignments.find(
      (assignment) =>
        assignment.shiftId != null &&
        qualified(person, assignment) &&
        roster.canTake(person.id, dateKey, assignment),
    );
    return option ? roster.add(person.id, dateKey, option.focusAreaId ?? null, option) : null;
  };
  const candidates = [...pastDays]
    .reverse()
    .flatMap((dateKey) =>
      teammatesFirst
        .filter((person) => person.focusAreaIds.length > 0)
        .map((person) => ({ person, dateKey })),
    );
  if (candidates.some(({ person, dateKey }) => give(person, dateKey))) return;
  // Everyone's week is full, so someone gives up the days after it until it fits.
  for (const { person, dateKey } of candidates) {
    const daysLeft = WEEK_DAYS - 1 - parseIsoDate(dateKey).getUTCDay();
    const clearings = Array.from({ length: daysLeft }, (_, last) =>
      Array.from({ length: last + 1 }, (_day, index) => index + 1),
    );
    if (roster.withRoom(person.id, dateKey, new Set(), () => give(person, dateKey), clearings)) {
      return;
    }
  }
}

/** The short shift the owner can ask for. */
function findClaim(
  owner: SamplePerson,
  requirements: SampleRequirement[],
  assignments: AssignmentDefinition[],
  nextWeek: string[],
  qualified: Qualified,
): { dateKey: string; need: Need } | null {
  for (const day of DAYS_FOR_CLAIM) {
    const dateKey = nextWeek[day]!;
    const need = needsOn(dateKey, requirements, assignments).find(
      ({ focusAreaId, assignment }) =>
        owner.focusAreaIds.includes(focusAreaId) && qualified(owner, assignment),
    );
    if (need) return { dateKey, need };
  }
  return null;
}

/** The owner and a few who can do the same work, so shifts can move between them. */
function findFlexible(
  people: SamplePerson[],
  owner: SamplePerson | null,
  assignments: AssignmentDefinition[],
  qualified: Qualified,
): SamplePerson[] {
  const shifts = assignments.filter(({ shiftId }) => shiftId != null);
  const canShareWork = (one: SamplePerson) => (other: SamplePerson) =>
    other !== one &&
    shifts.some((assignment) => qualified(one, assignment) && qualified(other, assignment));
  const lead = owner ?? people.find((person) => people.some(canShareWork(person)));
  if (!lead) return [];
  // Practice teammates come last, and are there to be asked.
  return [lead, ...people.filter(canShareWork(lead)).slice(-FLEXIBLE_TEAMMATES)];
}

interface Cast {
  roster: Roster;
  teammates: SamplePerson[];
  owner: SamplePerson | null;
  nextWeek: string[];
  /** The days a shift may be added on for a request. */
  requestDays: string[];
  assignments: AssignmentDefinition[];
  qualified: Qualified;
}

/** A teammate's shift another could take, added on top of the staffing if there is none. */
function findPickup(cast: Cast): { shift: Placed; claimerId: string } | null {
  const { roster, teammates, owner, nextWeek, requestDays, assignments, qualified } = cast;
  const claimerFor = (shift: Pick<Placed, "assignment" | "dateKey" | "employeeId">) =>
    teammates.find(
      (person) =>
        person.id !== shift.employeeId &&
        qualified(person, shift.assignment) &&
        roster.canTake(person.id, shift.dateKey, shift.assignment),
    );
  const days = DAYS_FOR_PICKUP.map((day) => nextWeek[day]!);
  const accept = (shift: Placed, claimer: SamplePerson) => {
    roster.block(claimer.id, shift.dateKey);
    return { shift, claimerId: claimer.id };
  };
  for (const dateKey of days) {
    for (const shift of roster.placed) {
      if (shift.dateKey !== dateKey || shift.shiftId == null || shift.employeeId === owner?.id) {
        continue;
      }
      const claimer = claimerFor(shift);
      if (claimer) return accept(shift, claimer);
    }
  }
  for (const dateKey of days.filter((day) => requestDays.includes(day))) {
    for (const assignment of assignments) {
      if (assignment.shiftId == null || assignment.focusAreaId == null) continue;
      const [holder, claimer] = teammates.filter(
        (person) => qualified(person, assignment) && roster.canTake(person.id, dateKey, assignment),
      );
      if (holder && claimer) {
        return accept(roster.add(holder.id, dateKey, assignment.focusAreaId, assignment), claimer);
      }
    }
  }
  // Everyone who could take it works that day too, so one of them gets it off.
  for (const shift of [...roster.placed]) {
    if (!nextWeek.includes(shift.dateKey) || shift.shiftId == null) continue;
    if (shift.employeeId === owner?.id) continue;
    for (const person of teammates) {
      if (person.id === shift.employeeId || !qualified(person, shift.assignment)) continue;
      const pickup = roster.withRoom(person.id, shift.dateKey, new Set(), () =>
        roster.canTake(person.id, shift.dateKey, shift.assignment) ? accept(shift, person) : null,
      );
      if (pickup) return pickup;
    }
  }
  return null;
}

interface Trade {
  theirs: Placed;
  owners: Placed;
}

/**
 * Two shifts on different days that both people could work instead: the first
 * of the owner's shifts given that a teammate can trade for. When none can, a
 * teammate gets the owner's day off, and a shift to trade if they need one.
 */
function findTrade(
  { roster, teammates, owner, nextWeek, requestDays, assignments, qualified }: Cast,
  ownShifts: Placed[],
  taken: ReadonlySet<Placed | undefined>,
): Trade | null {
  if (!owner) return null;
  const accept = (theirs: Placed, owners: Placed): Trade => {
    roster.block(owner.id, theirs.dateKey);
    roster.block(theirs.employeeId, owners.dateKey);
    return { theirs, owners };
  };
  const tradable = ownShifts.filter(({ shiftId }) => shiftId != null);
  for (const owners of tradable) {
    const theirs = roster.placed.find((shift) => {
      const teammate = teammates.find(({ id }) => id === shift.employeeId);
      return (
        teammate &&
        !taken.has(shift) &&
        shift.shiftId != null &&
        nextWeek.includes(shift.dateKey) &&
        shift.dateKey !== owners.dateKey &&
        qualified(owner, shift.assignment) &&
        qualified(teammate, owners.assignment) &&
        roster.canTrade(shift, owners)
      );
    });
    if (theirs) return accept(theirs, owners);
  }
  const makeTrade = (owners: Placed, teammate: SamplePerson): Trade | null => {
    const isTheirs = (option: AssignmentDefinition) =>
      option.shiftId != null && qualified(owner, option) && qualified(teammate, option);
    for (const dateKey of nextWeek.filter((day) => day !== owners.dateKey)) {
      const existing = roster.on(teammate.id, dateKey);
      if (existing) {
        if (taken.has(existing) || !isTheirs(existing.assignment)) continue;
        if (roster.canTrade(existing, owners)) return accept(existing, owners);
        continue;
      }
      if (!requestDays.includes(dateKey)) continue;
      for (const option of assignments) {
        if (option.focusAreaId == null || !isTheirs(option)) continue;
        if (!roster.canTake(teammate.id, dateKey, option)) continue;
        const theirs = roster.add(teammate.id, dateKey, option.focusAreaId, option);
        if (roster.canTrade(theirs, owners)) return accept(theirs, owners);
        roster.remove(theirs);
      }
    }
    return null;
  };
  for (const owners of tradable) {
    for (const teammate of teammates.filter((person) => qualified(person, owners.assignment))) {
      const trade = roster.withRoom(teammate.id, owners.dateKey, taken, () =>
        makeTrade(owners, teammate),
      );
      if (trade) return trade;
    }
  }
  return null;
}
