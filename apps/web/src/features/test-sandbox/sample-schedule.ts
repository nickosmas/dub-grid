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
 * waiting for a manager, and a swap waiting for the owner. A day without work is a day off, except where someone
 * is free to fill a short shift, so Auto-build fills those and little else. Made from the organization's own staff, shifts and requirements,
 * never from its real schedule, and the same for the same inputs.
 */

const WEEK_DAYS = 7;
const MIN_REST_MINUTES = 8 * 60;
const DAY_MINUTES = 24 * 60;
/** Shifts the owner has each week at least, so they always have one to offer or swap. */
const OWNER_DAYS_A_WEEK = 3;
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
  /** Written only when the organization has no requirement of its own to be short of. */
  addedRequirements: SampleRequirement[];
  shifts: SampleShift[];
  absences: SampleAbsence[];
  /** A teammate's shift another teammate asked to take, waiting for a manager. */
  pickup: { shift: SampleShift; claimerId: string } | null;
  /** A teammate's shift offered for one of the owner's, waiting for the owner. */
  swap: { theirs: SampleShift; owners: SampleShift } | null;
}

type SamplePerson = Pick<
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

interface Need {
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
  private readonly away = new Set<string>();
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

  setAway(employeeId: string, dateKey: string) {
    this.away.add(`${employeeId}:${dateKey}`);
  }

  isAway(employeeId: string, dateKey: string): boolean {
    return this.away.has(`${employeeId}:${dateKey}`);
  }

  canTake(employeeId: string, dateKey: string, assignment: AssignmentDefinition): boolean {
    if (this.on(employeeId, dateKey) || this.isAway(employeeId, dateKey)) return false;
    const worked = this.worked(employeeId);
    if (daysInARowWith(worked, dateKey) > MAX_DAYS_IN_A_ROW) return false;
    if (daysInWeekWith(worked, dateKey) > MAX_DAYS_IN_A_WEEK) return false;

    const sunday = weekStart(dateKey);
    let hours = this.hours(assignment);
    for (let day = 0; day < WEEK_DAYS; day += 1) {
      const other = this.on(employeeId, addDaysToIsoDate(sunday, day));
      if (other) hours += this.hours(other.assignment);
    }
    if (hours > WEEKLY_OVERTIME_HOURS) return false;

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

  add(employeeId: string, dateKey: string, focusAreaId: number | null, to: AssignmentDefinition) {
    const shift: Placed = {
      employeeId,
      dateKey,
      focusAreaId,
      shiftId: to.shiftId ?? null,
      jobId: to.jobId!,
      assignment: to,
    };
    this.placed.push(shift);
    const days = this.byPerson.get(employeeId) ?? new Map<string, Placed>();
    this.byPerson.set(employeeId, days.set(dateKey, shift));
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
  qualified: (person: SamplePerson, assignment: AssignmentDefinition) => boolean,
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

export function buildSampleSchedule(input: SampleScheduleInput): SampleSchedule {
  // Yesterday's week, so there is always a past day to correct.
  const startDate = weekStart(addDaysToIsoDate(input.todayKey, -1));
  const endDate = addDaysToIsoDate(weekStart(input.todayKey), WEEK_DAYS * 2 - 1);
  const dates: string[] = [];
  for (let day = startDate; day <= endDate; day = addDaysToIsoDate(day, 1)) dates.push(day);
  const nextWeek = dates.slice(-WEEK_DAYS);

  const jobById = new Map(input.jobs.map((job) => [job.id, job]));
  const assignments = input.assignments.filter(
    (assignment) =>
      !assignment.archivedAt &&
      assignment.jobId != null &&
      createsWorkWithJob(jobById.get(assignment.jobId), input.defaultShiftEnabled),
  );
  const people = input.people.filter((person) => worksWholePeriod(person, startDate, endDate));
  const owner = people.find((person) => person.userId === input.ownerUserId) ?? null;
  const qualified = (person: SamplePerson, assignment: AssignmentDefinition) =>
    isEmployeeQualifiedForAssignmentDefinition(person, {
      assignment,
      shiftCategories: input.shiftCategories,
      jobs: input.jobs,
    });

  const addedRequirements = hasEffectiveCoverageRequirements(input.requirements, assignments)
    ? []
    : sampleRequirements(assignments, people, input.jobs, qualified);
  const requirements = addedRequirements.length > 0 ? addedRequirements : input.requirements;

  const roster = new Roster(assignments, input.shiftCategories);
  const candidatesFor = (need: Need) =>
    people.filter(
      (person) =>
        person.focusAreaIds.includes(need.focusAreaId) && qualified(person, need.assignment),
    );

  const vacation = pickVacation(input, people, owner);
  const vacationDates = vacation ? VACATION_DAYS.map((day) => nextWeek[day]!) : [];
  for (const dateKey of vacationDates) roster.setAway(vacation!.person.id, dateKey);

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
      for (let slot = 0; slot < need.count; slot += 1) {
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
          .map((person) => ({ person, rank: rank(person) }))
          .sort((left, right) => compareRanks(left.rank, right.rank));
        if (pick) roster.add(pick.person.id, dateKey, need.focusAreaId, need.assignment);
        else openSlots.add(dateKey);
      }
    }
  }

  if (owner) giveOwnerShifts(roster, owner, dates, assignments, qualified);

  const pickup = findPickup(roster, people, owner, nextWeek, qualified);
  const swap = owner && findSwap(roster, people, owner, nextWeek, qualified, pickup);

  // Taking someone off a shift leaves a gap they could fill again, so
  // Auto-build always has something it can do.
  const freeDays = new Set<string>();
  if (pickup) freeDays.add(`${pickup.claimerId}:${pickup.shift.dateKey}`);
  if (swap) {
    freeDays.add(`${swap.owners.employeeId}:${swap.theirs.dateKey}`);
    freeDays.add(`${swap.theirs.employeeId}:${swap.owners.dateKey}`);
  }
  nextWeek.forEach((dateKey, day) => {
    if (openSlots.has(dateKey)) return;
    const removable = roster.placed.filter(
      (shift) =>
        shift.dateKey === dateKey &&
        shift.employeeId !== owner?.id &&
        shift !== pickup?.shift &&
        shift !== swap?.theirs,
    );
    const removed = removable[(day * 3) % removable.length];
    if (!removed) return;
    roster.remove(removed);
    freeDays.add(`${removed.employeeId}:${dateKey}`);
    // The owner can ask for a short shift they're free to work.
    if (owner && roster.canTake(owner.id, dateKey, removed.assignment)) {
      if (qualified(owner, removed.assignment)) freeDays.add(`${owner.id}:${dateKey}`);
    }
  });

  const absences: SampleAbsence[] = vacationDates.map((dateKey) => ({
    employeeId: vacation!.person.id,
    dateKey,
    absenceTypeId: vacation!.absenceTypeId,
  }));
  if (input.dayOffAbsenceTypeId !== null) {
    for (const { id: employeeId } of people) {
      for (const dateKey of dates) {
        const isFree = freeDays.has(`${employeeId}:${dateKey}`);
        if (isFree || roster.on(employeeId, dateKey) || roster.isAway(employeeId, dateKey)) {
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
  qualified: (person: SamplePerson, assignment: AssignmentDefinition) => boolean,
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

function findPickup(
  roster: Roster,
  people: SamplePerson[],
  owner: SamplePerson | null,
  nextWeek: string[],
  qualified: (person: SamplePerson, assignment: AssignmentDefinition) => boolean,
): { shift: Placed; claimerId: string } | null {
  const midweekFirst = [3, 2, 4, 5, 1, 6, 0].map((day) => nextWeek[day]!);
  for (const dateKey of midweekFirst) {
    for (const shift of roster.placed) {
      if (shift.dateKey !== dateKey || shift.shiftId == null || shift.employeeId === owner?.id) {
        continue;
      }
      const claimer = people.find(
        (person) =>
          person !== owner &&
          qualified(person, shift.assignment) &&
          roster.canTake(person.id, dateKey, shift.assignment),
      );
      if (claimer) return { shift, claimerId: claimer.id };
    }
  }
  return null;
}

/**
 * Two shifts on different days that both people could work instead. The owner's
 * latest one of the week that a teammate can trade for, never their first, so a
 * lesson on that one finds it without a request.
 */
function findSwap(
  roster: Roster,
  people: SamplePerson[],
  owner: SamplePerson,
  nextWeek: string[],
  qualified: (person: SamplePerson, assignment: AssignmentDefinition) => boolean,
  pickup: ReturnType<typeof findPickup>,
): { theirs: Placed; owners: Placed } | null {
  const ownShifts = nextWeek.flatMap((dateKey) => roster.on(owner.id, dateKey) ?? []);
  for (const owners of ownShifts.slice(1).reverse()) {
    if (owners.shiftId == null) continue;
    const theirs = roster.placed.find((shift) => {
      const teammate = people.find(({ id }) => id === shift.employeeId);
      return (
        teammate &&
        teammate !== owner &&
        teammate.id !== pickup?.claimerId &&
        shift !== pickup?.shift &&
        shift.shiftId != null &&
        nextWeek.includes(shift.dateKey) &&
        shift.dateKey !== owners.dateKey &&
        qualified(owner, shift.assignment) &&
        qualified(teammate, owners.assignment) &&
        roster.canTrade(shift, owners)
      );
    });
    if (theirs) return { theirs, owners };
  }
  return null;
}
