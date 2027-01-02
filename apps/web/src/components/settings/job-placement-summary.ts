import { capitalizeFirst } from "@dubgrid/domain";
import { formatScheduleTimeRange } from "@dubgrid/schedule-core";

interface Named {
  id: number;
  name: string;
}

function uniqueNames(items: readonly Pick<Named, "name">[]): string[] {
  return [...new Set(items.map((item) => item.name))];
}

/** "Skilled Nursing, Assisted Living". Names count once: each area has its own "Day Shift". */
export function describePlaces(items: readonly Pick<Named, "name">[]): string {
  return uniqueNames(items).join(", ");
}

/** "a role", "an area". Goes by the first letter, as an organization's own label may be anything. */
export function withArticle(noun: string): string {
  return `${/^[aeiou]/i.test(noun) ? "an" : "a"} ${noun}`;
}

/** "No wings", the name when there is one, "All wings", or "2 wings". */
function countPlaces(chosen: readonly Named[], all: readonly Named[], plural: string): string {
  const names = uniqueNames(chosen);
  if (names.length === 0) return `No ${plural}`;
  if (names.length === 1) return names[0];
  return chosen.length === all.length ? `All ${plural}` : `${names.length} ${plural}`;
}

/**
 * "Nursing · 2 wings · All shifts". A department with one area is that area, so
 * it isn't said twice. The line stops at the first thing missing ("Nursing · No
 * wings").
 */
export function describePlacement({
  departments,
  areas,
  shifts,
  chosen,
  nouns,
}: {
  departments: readonly Named[];
  areas: readonly (Named & { departmentId?: number | null })[];
  /** The shifts in the chosen areas. */
  shifts: readonly Named[];
  chosen: {
    departmentIds: readonly number[];
    focusAreaIds: readonly number[];
    applicableShiftIds: readonly number[];
  };
  nouns: { departments: string; areas: string };
}): string {
  const inDepartments = departments.filter((item) => chosen.departmentIds.includes(item.id));
  if (inDepartments.length === 0) return "Not set up yet";
  const parts = [countPlaces(inDepartments, departments, nouns.departments)];
  const onOffer = areas.filter(
    (area) => area.departmentId != null && chosen.departmentIds.includes(area.departmentId),
  );
  const inAreas = onOffer.filter((area) => chosen.focusAreaIds.includes(area.id));
  const isOnlyArea = (area: (typeof areas)[number]) =>
    areas.filter((other) => other.departmentId === area.departmentId).length === 1;
  if (inAreas.length === 0 || !inAreas.every(isOnlyArea)) {
    parts.push(countPlaces(inAreas, onOffer, nouns.areas));
  }
  if (inAreas.length > 0) {
    const onShifts = shifts.filter((shift) => chosen.applicableShiftIds.includes(shift.id));
    parts.push(countPlaces(onShifts, shifts, "shifts"));
  }
  return parts.join(" · ");
}

function joinWithOr(names: readonly string[]): string {
  return names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

/** The names behind a list's ids. One whose item is gone still limits the job, so it is still said. */
function namesOf(ids: readonly number[], items: readonly Named[], noun: string): string[] {
  const nameById = new Map(items.map((item) => [item.id, item.name]));
  return uniqueNames(
    ids.map((id) => ({ name: nameById.get(id) ?? `${withArticle(noun)} that was archived` })),
  );
}

export interface JobEligibility {
  eligibleRoleIds: readonly number[];
  requiredCertificationIds: readonly number[];
  eligibilityMode: "and" | "or";
}

/**
 * Who can work a job: "Anyone", "Supervisor or Mentor", "Anyone certified as
 * JLCSN", or "Supervisor, or anyone certified as JLCSN". A list with nothing in
 * it asks for nothing, whichever rule the job keeps.
 */
export function describeWho(
  job: JobEligibility,
  org: {
    roles: readonly Named[];
    certifications: readonly Named[];
    /** The organization's words for one of each, in lower case. */
    roleNoun: string;
    certificationNoun: string;
  },
): string {
  const roles = joinWithOr(namesOf(job.eligibleRoleIds, org.roles, org.roleNoun));
  const certifications = joinWithOr(
    namesOf(job.requiredCertificationIds, org.certifications, org.certificationNoun),
  );
  if (!certifications) return capitalizeFirst(roles) || "Anyone";
  // An organization that calls them licenses or credentials isn't "certified".
  const holding = `${/certif/i.test(org.certificationNoun) ? "certified as" : "with"} ${certifications}`;
  if (!roles) return `Anyone ${holding}`;
  return job.eligibilityMode === "and"
    ? `${capitalizeFirst(roles)}, and ${holding}`
    : `${capitalizeFirst(roles)}, or anyone ${holding}`;
}

/** A general job's default timing, as the settings form holds it. */
export interface GeneralJobTiming {
  defaultStartTime: string | null;
  defaultEndTime: string | null;
  defaultDurationHours: number | null;
  defaultDurationMinutes: number | null;
}

function formatDuration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const hourPart = hours > 0 ? `${hours} ${hours === 1 ? "hour" : "hours"}` : null;
  const minutePart = minutes > 0 ? `${minutes} min` : null;
  return [hourPart, minutePart].filter(Boolean).join(" ");
}

function durationMinutes(timing: GeneralJobTiming): number {
  return (timing.defaultDurationHours ?? 0) * 60 + (timing.defaultDurationMinutes ?? 0);
}

/**
 * A general job has no shift to take its hours from, so without a full start
 * and end time or a duration above zero it would count 0 hours.
 */
export function hasGeneralJobTiming(timing: GeneralJobTiming): boolean {
  return Boolean(timing.defaultStartTime && timing.defaultEndTime) || durationMinutes(timing) > 0;
}

/** "9:00 AM - 5:00 PM", "8 hours", "3 hours 30 min", or "No set hours". */
export function summarizeGeneralJobTiming(timing: GeneralJobTiming): string {
  const range = formatScheduleTimeRange(timing.defaultStartTime, timing.defaultEndTime);
  if (range) return range;
  const totalMinutes = durationMinutes(timing);
  if (totalMinutes > 0) return formatDuration(totalMinutes);
  return "No set hours";
}
