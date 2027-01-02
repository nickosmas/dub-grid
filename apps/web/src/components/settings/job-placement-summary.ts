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
