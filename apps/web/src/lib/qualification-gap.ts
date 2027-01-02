import { capitalizeFirst, singularLabelNoun } from "@dubgrid/domain";
import { withArticle } from "@/lib/organization-words";

/** What keeps someone from a shift: its schedule area, its job, or both. */
export interface QualificationGap {
  areaId: number | null;
  /** The roles that would qualify them, empty when a role isn't the trouble. */
  roleIds: number[];
  certificationIds: number[];
  /** The job takes either the role or the certification, not both. */
  either: boolean;
}

export interface QualificationWords {
  /** "Night Shift". */
  shiftName: string | null;
  /** Null for a shift with no job of its own, which is then named by the shift. */
  jobName: string | null;
  areaNames: ReadonlyMap<number, string>;
  roleNames: ReadonlyMap<number, string>;
  certificationNames: ReadonlyMap<number, string>;
  /** The organization's own words: "Roles", "Licenses", "Wings". */
  labels: { role: string; certification: string; focusArea: string };
}

function namesOf(ids: number[], names: ReadonlyMap<number, string>): string[] | null {
  const known = ids.map((id) => names.get(id)?.trim() ?? "");
  return known.length > 0 && known.every(Boolean) ? known : null;
}

function orList(names: string[]): string {
  return names.length === 1
    ? names[0]!
    : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

/** "the role Supervisor", "a license (RN, LVN or CNA)". */
function requirement(ids: number[], names: ReadonlyMap<number, string>, label: string): string {
  const noun = singularLabelNoun(label);
  const known = namesOf(ids, names);
  if (!known) return withArticle(noun);
  return known.length === 1 ? `the ${noun} ${known[0]}` : `${withArticle(noun)} (${orList(known)})`;
}

/** What the job asks for that they don't have; null when the job isn't the trouble. */
function jobRequirement(gap: QualificationGap, words: QualificationWords): string | null {
  const parts = [
    gap.roleIds.length > 0 ? requirement(gap.roleIds, words.roleNames, words.labels.role) : null,
    gap.certificationIds.length > 0
      ? requirement(gap.certificationIds, words.certificationNames, words.labels.certification)
      : null,
  ].filter((part) => part != null);
  return parts.length > 0 ? parts.join(gap.either ? " or " : " and ") : null;
}

/** "the Supervising job", "Day Shift": reads well whatever the organization named it. */
function workName(words: QualificationWords): string {
  if (words.jobName) return `the ${words.jobName} job`;
  return words.shiftName ?? "this shift";
}

function areaNameOf(gap: QualificationGap, words: QualificationWords): string {
  const name = gap.areaId != null ? words.areaNames.get(gap.areaId)?.trim() : null;
  return name || `this ${singularLabelNoun(words.labels.focusArea)}`;
}

/** The shift's area, then its job, as whole sentences. */
export function qualificationGapReasons(
  gap: QualificationGap,
  words: QualificationWords,
): string[] {
  const needs = jobRequirement(gap, words);
  const sentences: string[] = [];
  if (gap.areaId != null) {
    sentences.push(`${words.shiftName ?? "This shift"} is in ${areaNameOf(gap, words)}.`);
  }
  if (needs) {
    sentences.push(
      gap.areaId != null
        ? `${capitalizeFirst(workName(words))} also requires ${needs}.`
        : `It requires ${needs}.`,
    );
  }
  return sentences;
}

/** Someone who can't take a shift, for the toast after a drop or a paste. */
export function describeQualificationGap(
  gap: QualificationGap,
  words: QualificationWords,
  person: { firstName: string; isSelf?: boolean },
): { title: string; description: string } {
  const who = person.isSelf ? "You aren't" : `${person.firstName} isn't`;
  return {
    title:
      gap.areaId != null
        ? `${who} assigned to ${areaNameOf(gap, words)}.`
        : `${who} qualified for ${workName(words)}.`,
    description: qualificationGapReasons(gap, words).join(" "),
  };
}

/** The same in a few words, beside the pointer while a shift is dragged. */
export function qualificationGapHint(gap: QualificationGap, words: QualificationWords): string {
  if (gap.areaId != null) return `Not assigned to ${areaNameOf(gap, words)}`;
  return words.jobName ? "Not qualified for this job" : "Not qualified for this shift";
}
