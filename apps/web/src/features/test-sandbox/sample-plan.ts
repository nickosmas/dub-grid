import { resolveRequirementByJobShift, parseIsoDate } from "@dubgrid/schedule-core";
import type { AssignmentDefinition, JobDefinition, ShiftCategory } from "@/types";
import type { LessonId } from "@/features/guides/guides";
import { shouldShowJobOnGrid } from "@/lib/job-placement";
import { isDefaultShiftSystemJob } from "@/lib/system-jobs";
import {
  buildSampleSchedule,
  findOwner,
  qualifiedIn,
  samplePeriod,
  workableAssignments,
  type SamplePerson,
  type SampleRequirement,
  type SampleSchedule,
  type SampleScheduleInput,
  type SampleShift,
} from "./sample-schedule";

/** Two people can ask each other for shifts, a third is free, and two more cover rest days on a full week. */
const MAX_PRACTICE_TEAMMATES = 5;

type Qualifications = Pick<SamplePerson, "focusAreaIds" | "roleIds" | "certificationId">;

export interface SamplePlan {
  sample: SampleSchedule;
  /** Made-up staff the sample needs, whose ids are the ones it schedules. */
  practiceTeammates: SamplePerson[];
  /** Of the lessons asked for, the ones the sample still has no example for. */
  missingLessons: LessonId[];
}

/** Requirements whose shift and job ask for nobody on any day. */
export function idleRequirements<Row extends SampleRequirement>(requirements: Row[]): Row[] {
  const keyFor = ({ focusAreaId, jobId, preferredShiftId }: SampleRequirement) =>
    `${focusAreaId}:${jobId}:${preferredShiftId}`;
  const asked = new Set(requirements.filter(({ minStaff }) => minStaff > 0).map(keyFor));
  return requirements.filter((requirement) => !asked.has(keyFor(requirement)));
}

/** An assignment a lesson can use: a real shift, with hours, in one of the areas. */
const isShiftIn = (areaIds: readonly number[] | null, shiftCategories: ShiftCategory[]) => {
  const timed = new Set(
    shiftCategories.filter((shift) => shift.startTime && shift.endTime).map(({ id }) => id),
  );
  return ({ shiftId, focusAreaId }: AssignmentDefinition) =>
    shiftId != null &&
    timed.has(shiftId) &&
    focusAreaId != null &&
    (areaIds === null || areaIds.includes(focusAreaId));
};

/** Someone who could work an assignment, by the least it asks for. */
function qualificationsFor(
  assignment: AssignmentDefinition,
  jobs: JobDefinition[],
  qualified: ReturnType<typeof qualifiedIn>,
): Qualifications | null {
  const job = jobs.find(({ id }) => id === assignment.jobId);
  const roles = [[], ...(job?.eligibleRoleIds ?? []).map((id) => [id])];
  const certifications = [null, ...(job?.requiredCertificationIds ?? [])];
  for (const roleIds of roles) {
    for (const certificationId of certifications) {
      const person = { focusAreaIds: [assignment.focusAreaId!], roleIds, certificationId };
      if (qualified(person, assignment)) return person;
    }
  }
  return null;
}

export type MissingSetup = "shifts" | "job" | null;

/** What an organization still lacks before anyone, or the owner, can be given a shift. */
export function missingSetup(input: SampleScheduleInput): MissingSetup {
  const areaIds = findOwner(input)?.focusAreaIds ?? null;
  const isUsable = isShiftIn(areaIds, input.shiftCategories);
  const hasShift = input.shiftCategories.some(
    (shift) =>
      !shift.archivedAt &&
      shift.startTime &&
      shift.endTime &&
      shift.focusAreaId != null &&
      (areaIds === null || areaIds.includes(shift.focusAreaId)),
  );
  if (!hasShift) return "shifts";
  const owner = findOwner(input);
  const qualified = qualifiedIn(input);
  // Two lessons choose a shift by hand, and the picker leaves out jobs hidden on the grid.
  const offered = new Set(
    input.jobs
      .filter((job) => shouldShowJobOnGrid(job) || isDefaultShiftSystemJob(job))
      .map(({ id }) => id),
  );
  const canWork = workableAssignments(input).some(
    (assignment) =>
      isUsable(assignment) &&
      offered.has(assignment.jobId!) &&
      (owner
        ? qualified(owner, assignment)
        : qualificationsFor(assignment, input.jobs, qualified) !== null),
  );
  return canWork ? null : "job";
}

/** What a practice teammate can work: the owner's own shifts, or the first that anyone could. */
function practiceQualifications(input: SampleScheduleInput): Qualifications | null {
  const owner = findOwner(input);
  if (owner) {
    const { focusAreaIds, roleIds, certificationId } = owner;
    return { focusAreaIds, roleIds, certificationId };
  }
  const qualified = qualifiedIn(input);
  for (const assignment of workableAssignments(input).filter(
    isShiftIn(null, input.shiftCategories),
  )) {
    const qualifications = qualificationsFor(assignment, input.jobs, qualified);
    if (qualifications) return qualifications;
  }
  return null;
}

/**
 * The sample with an example for every lesson asked for, adding as few practice
 * teammates as that takes. Any lesson still without one is named, so it can be
 * left out instead of stopping halfway.
 */
export function planSampleSchedule(
  input: SampleScheduleInput,
  lessons: readonly LessonId[],
): SamplePlan {
  const qualifications = practiceQualifications(input);
  const planWith = (count: number): SamplePlan => {
    const practiceTeammates = Array.from({ length: count }, (_, index) => ({
      ...qualifications!,
      id: `practice-${index + 1}`,
      userId: null,
      status: "active" as const,
      archivedAt: null,
      firstDay: null,
      plannedStatus: null,
      plannedFrom: null,
    }));
    const people = [...input.people, ...practiceTeammates];
    const sample = buildSampleSchedule({ ...input, people });
    const missingLessons = lessonsWithoutExample({ ...input, people }, sample, lessons);
    return { sample, practiceTeammates, missingLessons };
  };

  let best = planWith(0);
  if (!qualifications) return best;
  for (let count = 1; count <= MAX_PRACTICE_TEAMMATES; count += 1) {
    if (best.missingLessons.length === 0) break;
    const plan = planWith(count);
    if (plan.missingLessons.length < best.missingLessons.length) best = plan;
  }
  return best;
}

/**
 * Checks the finished sample the way each lesson looks for its example, rather
 * than trusting how the sample was made.
 */
export function lessonsWithoutExample(
  input: SampleScheduleInput,
  sample: SampleSchedule,
  lessons: readonly LessonId[],
): LessonId[] {
  const { nextWeek, pastDays } = samplePeriod(input.todayKey);
  const assignments = workableAssignments(input);
  const qualified = qualifiedIn(input);
  const personById = new Map(input.people.map((person) => [person.id, person]));
  const owner = findOwner(input);
  const requirements = [...input.requirements, ...sample.addedRequirements];

  const shiftOn = new Map(sample.shifts.map((shift) => [keyOf(shift), shift]));
  const absent = new Set(sample.absences.map(keyOf));
  const dayOf = (employeeId: string, dateKey: string) => `${employeeId}:${dateKey}`;
  const isEmpty = (employeeId: string, dateKey: string) =>
    !shiftOn.has(dayOf(employeeId, dateKey)) && !absent.has(dayOf(employeeId, dateKey));
  const assignmentOf = (shift: SampleShift) =>
    assignments.find(
      ({ shiftId, jobId }) => (shiftId ?? null) === shift.shiftId && jobId === shift.jobId,
    );
  const couldWork = (employeeId: string, shift: SampleShift) => {
    const person = personById.get(employeeId);
    const assignment = assignmentOf(shift);
    return Boolean(
      person &&
      assignment &&
      (shift.focusAreaId === null || person.focusAreaIds.includes(shift.focusAreaId)) &&
      qualified(person, assignment),
    );
  };

  const shiftsNextWeek = sample.shifts.filter(({ dateKey }) => nextWeek.includes(dateKey));
  const ownShifts = shiftsNextWeek
    .filter(({ employeeId }) => employeeId === owner?.id)
    .sort((left, right) => left.dateKey.localeCompare(right.dateKey));
  const [firstShift] = ownShifts;
  const isAsked = (shift: SampleShift | undefined) =>
    shift !== undefined && sample.swap !== null && keyOf(sample.swap.owners) === keyOf(shift);
  /** Already in a request, so it can't be in another. */
  const isWaiting = (shift: SampleShift) =>
    [sample.swap?.theirs, sample.pickup?.shift].some(
      (asked) => asked && keyOf(asked) === keyOf(shift),
    );
  const couldTrade = (theirs: SampleShift, owners: SampleShift) =>
    theirs.employeeId !== owners.employeeId &&
    theirs.dateKey !== owners.dateKey &&
    couldWork(owners.employeeId, theirs) &&
    couldWork(theirs.employeeId, owners) &&
    isEmpty(owners.employeeId, theirs.dateKey) &&
    isEmpty(theirs.employeeId, owners.dateKey);
  const hasOwnShift = firstShift !== undefined && !isAsked(firstShift);

  /** The areas' shifts still short on a day, as open shifts show. */
  const shortOn = (dateKey: string) =>
    requirements.flatMap(({ focusAreaId, jobId, preferredShiftId }) => {
      const need = resolveRequirementByJobShift(
        requirements,
        focusAreaId,
        jobId,
        preferredShiftId,
        parseIsoDate(dateKey).getUTCDay(),
      );
      const working = sample.shifts.filter(
        (shift) =>
          shift.dateKey === dateKey &&
          shift.focusAreaId === focusAreaId &&
          shift.jobId === jobId &&
          shift.shiftId === preferredShiftId,
      ).length;
      return need && need.minStaff > working
        ? [{ employeeId: "", dateKey, focusAreaId, shiftId: preferredShiftId, jobId }]
        : [];
    });
  const canFill = (employeeId: string) => (dateKey: string) =>
    isEmpty(employeeId, dateKey) && shortOn(dateKey).some((shift) => couldWork(employeeId, shift));

  const hasReason = input.absenceTypes.some(
    (type) => !type.archivedAt && type.id !== input.dayOffAbsenceTypeId,
  );
  const hasTeammate = input.people.some(
    (person) => person !== owner && person.status === "active" && !person.archivedAt,
  );
  const hasShiftBesideEmptyDay = shiftsNextWeek.some(({ employeeId }) =>
    nextWeek.some((dateKey) => isEmpty(employeeId, dateKey)),
  );

  const hasExample: Record<LessonId, () => boolean> = {
    "auto-build": () => input.people.some(({ id }) => nextWeek.some(canFill(id))),
    "change-day": () => sample.shifts.length > 0,
    "fill-day": () => shiftsNextWeek.length > 0 && hasReason,
    "copy-shift": () => hasShiftBesideEmptyDay,
    "fill-week": () => shiftsNextWeek.length > 0,
    "publish-changes": () => hasShiftBesideEmptyDay,
    "correct-day": () => sample.shifts.some(({ dateKey }) => pastDays.includes(dateKey)),
    "answer-requests": () =>
      sample.pickup !== null &&
      couldWork(sample.pickup.claimerId, sample.pickup.shift) &&
      isEmpty(sample.pickup.claimerId, sample.pickup.shift.dateKey),
    "offer-shift": () => hasOwnShift,
    "swap-shift": () =>
      hasOwnShift &&
      shiftsNextWeek.some((theirs) => !isWaiting(theirs) && couldTrade(theirs, firstShift)),
    "pick-up-shift": () => owner !== null && nextWeek.some(canFill(owner.id)),
    "call-off": () => hasOwnShift && hasReason,
    "answer-teammate": () =>
      sample.swap !== null && couldTrade(sample.swap.theirs, sample.swap.owners),
    "add-person": () => true,
    "change-status": () => hasTeammate,
  };
  return lessons.filter((lesson) => !hasExample[lesson]());
}

const keyOf = ({ employeeId, dateKey }: { employeeId: string; dateKey: string }) =>
  `${employeeId}:${dateKey}`;
