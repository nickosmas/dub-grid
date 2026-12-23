import type { CoverageRuledOut, CoverageSuggestion } from "./coverage-suggestions";
import type { CoverageStatus } from "./coverage";
import { parseLocalDateKey } from "./dates";
import { personWords, type PersonWords } from "./person-words";

export interface CoverageSuggestionTextLookups {
  personName: (employeeId: string) => string | null;
  /** The viewer's own employee, who reads "you". */
  viewerEmpId?: string | null;
  assignmentName: (assignmentId: number) => string;
  assignmentFocusAreaId: (assignmentId: number) => number | null;
  focusAreaName: (focusAreaId: number) => string | null;
  absenceName: (absenceTypeId: number) => string;
  /** A requirement row as the matrix names it, "Day Shift · Med Aide · Skilled Nursing". */
  rowLabel: (rowKey: string) => string | null;
  /** The row's focus area, so work elsewhere can be named with its own. */
  rowFocusAreaId?: (rowKey: string) => number | null;
  /** The shared short date, "Sat, Oct 24". */
  formatDate: (dateKey: string) => string;
}

export interface CoverageSuggestionText {
  /** The whole action: who, which shift, and when. */
  title: string;
  /** Why it is suggested. */
  detail: string;
  /** What applying it does; null for a pattern, which is advice. */
  outcome: string | null;
  /** What it fixes in one line; null for a pattern. */
  effect: string | null;
  /** One line per cell it changes: when, which requirement, now and after. */
  changes: string[];
}

const DRAFT_OUTCOME = "Changes the draft only. Staff see it after you publish.";
const APPROVAL_OUTCOME = "Publishes right away and replaces any draft change to that day.";

function formatNumber(value: number): string {
  return String(Number(value.toFixed(2)));
}

function personOf(lookups: CoverageSuggestionTextLookups, employeeId: string | null): PersonWords {
  const name = (employeeId == null ? null : lookups.personName(employeeId)) ?? "Someone";
  return personWords(name, employeeId != null && employeeId === lookups.viewerEmpId);
}

/** Work names joined with "and", each with its focus area when that is not `focusAreaId`. */
function describeWork(
  lookups: CoverageSuggestionTextLookups,
  assignmentIds: number[],
  focusAreaId: number,
): string {
  return assignmentIds
    .map((assignmentId) => {
      const name = lookups.assignmentName(assignmentId);
      const areaId = lookups.assignmentFocusAreaId(assignmentId);
      const area = areaId != null && areaId !== focusAreaId ? lookups.focusAreaName(areaId) : null;
      return area ? `${name} in ${area}` : name;
    })
    .join(" and ");
}

function statusWord(status: CoverageStatus): string {
  const gap = status.required - status.actual;
  if (gap > 0) return `still short ${formatNumber(gap)}`;
  if (gap < 0) return `${formatNumber(-gap)} over`;
  return "staffed";
}

function countText(status: CoverageStatus): string {
  return `${formatNumber(status.actual)}/${formatNumber(status.required)}`;
}

/** Every cell whose draft count the suggestion moves, in date order. */
function changeLines(
  suggestion: CoverageSuggestion,
  lookups: CoverageSuggestionTextLookups,
): string[] {
  return suggestion.effects
    .filter((effect) => effect.draftBefore.actual !== effect.draftAfter.actual)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.rowKey.localeCompare(b.rowKey))
    .map((effect) => {
      const row = lookups.rowLabel(effect.rowKey) ?? "This requirement";
      return `${lookups.formatDate(effect.dateKey)} · ${row}: ${countText(
        effect.draftBefore,
      )} staffed now, ${countText(effect.draftAfter)} after (${statusWord(effect.draftAfter)})`;
    });
}

/** The summary: the gaps it closes, or how much it fills when it closes none. */
function effectLine(suggestion: CoverageSuggestion): string {
  let line: string;
  if (suggestion.closes > 0) {
    line = `Closes ${suggestion.closes} ${suggestion.closes === 1 ? "gap" : "gaps"}`;
  } else {
    line = `Fills ${formatNumber(suggestion.filled)} ${suggestion.filled === 1 ? "spot" : "spots"}`;
  }
  if (suggestion.clearsOver > 0) line += `, and clears ${suggestion.clearsOver} over`;
  return line;
}

/** The lines Coverage Check shows for one suggestion. */
export function describeCoverageSuggestion(
  suggestion: CoverageSuggestion,
  lookups: CoverageSuggestionTextLookups,
): CoverageSuggestionText {
  const { subject } = suggestion;
  const who = personOf(lookups, suggestion.employeeId);
  // The shift's own focus area: two areas can each have a "Day Shift", and
  // without it their suggestions read the same.
  const shiftAreaId = lookups.assignmentFocusAreaId(subject.assignmentId) ?? subject.focusAreaId;
  const area = lookups.focusAreaName(shiftAreaId) ?? lookups.focusAreaName(subject.focusAreaId);
  const shiftName = lookups.assignmentName(subject.assignmentId);
  const shift = area ? `${shiftName} in ${area}` : shiftName;
  const date = lookups.formatDate(subject.dateKey);
  const measured = {
    outcome: suggestion.final ? APPROVAL_OUTCOME : DRAFT_OUTCOME,
    effect: effectLine(suggestion),
    changes: changeLines(suggestion, lookups),
  };

  switch (suggestion.kind) {
    case "moveBack":
      if (subject.otherDateKey) {
        return {
          title: `Move ${who.possessive} ${shift} from ${lookups.formatDate(
            subject.otherDateKey,
          )} back to ${date}`,
          detail: `It was published on ${date}, and this draft moved it.`,
          ...measured,
        };
      }
      return {
        title: `Change ${who.name} back to ${shift} on ${date}`,
        detail: `It was published as ${shiftName}, and this draft changed it to ${describeWork(
          lookups,
          subject.otherAssignmentIds,
          subject.focusAreaId,
        )}.`,
        ...measured,
      };
    case "restore":
      return {
        title: `Restore ${who.possessive} ${shift} on ${date}`,
        detail: "It was published, and this draft removed it with no absence or request recorded.",
        ...measured,
      };
    case "assign": {
      const isViewer = who.name === "you";
      const also =
        subject.otherAssignmentIds.length > 0
          ? ` ${isViewer ? "You also work" : "They also work"} ${describeWork(lookups, subject.otherAssignmentIds, subject.focusAreaId)} that day.`
          : "";
      return {
        title: `Schedule ${who.name} for ${shift} on ${date}`,
        detail: `${who.Name} ${who.is} qualified for this shift and available at that time.${also}`,
        ...measured,
      };
    }
    case "approvePickup":
      return {
        title: `Approve ${who.possessive} pickup request for ${shift} on ${date}`,
        detail: `${who.Name} asked to pick up this shift, and the request is waiting for approval.`,
        ...measured,
      };
    case "pattern": {
      const weekday = parseLocalDateKey(subject.dateKey).toLocaleDateString("en-US", {
        weekday: "long",
      });
      return {
        title: `${lookups.rowLabel(subject.rowKey) ?? shift} is short every ${weekday} in this period`,
        detail:
          "Nobody qualified is free on those days. A recurring schedule for someone would fill them each week.",
        outcome: null,
        effect: null,
        changes: [],
      };
    }
  }
}

/** The person a reason is about: a name takes "works", while "they" and "you" take "work". */
interface ReasonSubject {
  name: string;
  possessive: string;
  /** "they" or "you", for a second mention. */
  pronoun: string;
  plural: boolean;
}

/** Why someone can't take a shift, as a clause that is a whole sentence once capitalized. */
function reasonClause(
  entry: CoverageRuledOut,
  lookups: CoverageSuggestionTextLookups,
  who: ReasonSubject,
): string {
  const { reason } = entry;
  const verb = (singular: string, plural: string) =>
    `${who.name} ${who.plural ? plural : singular}`;
  switch (reason.kind) {
    case "absence":
      return `${verb("is", "are")} absent that day (${lookups.absenceName(reason.absenceTypeId)})`;
    case "restOfDayAbsence":
      return `${verb("is", "are")} absent for part of that day (${lookups.absenceName(reason.absenceTypeId)})`;
    case "overlap": {
      const rowFocusAreaId =
        lookups.rowFocusAreaId?.(entry.rowKey) ??
        lookups.assignmentFocusAreaId(reason.assignmentId);
      const shift =
        rowFocusAreaId == null
          ? lookups.assignmentName(reason.assignmentId)
          : describeWork(lookups, [reason.assignmentId], rowFocusAreaId);
      const works = `${verb("works", "work")} ${shift}`;
      if (reason.dateKey === entry.dateKey) return `${works} that day, which overlaps this shift`;
      const date = lookups.formatDate(reason.dateKey);
      return reason.dateKey < entry.dateKey
        ? `${works} on ${date}, which runs into this shift`
        : `${works} on ${date}, which starts before this shift ends`;
    }
    case "unverified":
      return `the schedule for ${lookups.formatDate(reason.dateKey)} isn't loaded, so we couldn't check whether ${verb("is", "are")} available`;
    case "request":
      return `${verb("has", "have")} a request waiting that day`;
    case "workRun":
      return `${who.name} would work ${reason.days} days in a row with this shift`;
    case "workWeek":
      return `${who.name} would work ${reason.days} days that week with this shift`;
    case "doubleShift":
      return `${verb("already works", "already work")} that day`;
    case "onlyShifts":
      return `${verb("works", "work")} only the shifts ${who.pronoun} chose, and this isn't one of them`;
    case "onlyJobs":
      return `${verb("works", "work")} only the jobs ${who.pronoun} chose, and this isn't one of them`;
    case "excluded":
      return `${verb("was", "were")} excluded from this build`;
    case "away":
      return reason.until
        ? `${verb("is", "are")} away until ${lookups.formatDate(reason.until)}`
        : `${verb("is", "are")} away`;
    case "leaving":
      return `${who.possessive} last day is ${lookups.formatDate(reason.lastDay)}, before this shift`;
    case "notStarted":
      return `${verb("doesn't", "don't")} start until ${lookups.formatDate(reason.firstDay)}`;
  }
}

const THEY: ReasonSubject = {
  name: "they",
  possessive: "their",
  pronoun: "they",
  plural: true,
};
const YOU: ReasonSubject = { name: "you", possessive: "your", pronoun: "you", plural: true };

function isViewerEntry(entry: CoverageRuledOut, lookups: CoverageSuggestionTextLookups): boolean {
  return entry.employeeId === lookups.viewerEmpId;
}

function asSentence(clause: string): string {
  return `${clause[0].toUpperCase()}${clause.slice(1)}.`;
}

/** The reason as a sentence about "they", for lists that already name the person and the date. */
export function describeCoverageRuledOutReason(
  entry: CoverageRuledOut,
  lookups: CoverageSuggestionTextLookups,
): string {
  return asSentence(reasonClause(entry, lookups, isViewerEntry(entry, lookups) ? YOU : THEY));
}

/** One "Not suggested" line: a sentence saying who, and why. */
export function describeCoverageRuledOut(
  entry: CoverageRuledOut,
  lookups: CoverageSuggestionTextLookups,
): string {
  const isViewer = isViewerEntry(entry, lookups);
  const person = personOf(lookups, entry.employeeId);
  if (entry.requestId) {
    const why = reasonClause(entry, lookups, isViewer ? YOU : THEY);
    return `${person.Possessive} pickup request can't be suggested because ${why}.`;
  }
  return asSentence(
    reasonClause(
      entry,
      lookups,
      isViewer
        ? YOU
        : { name: person.name, possessive: person.possessive, pronoun: "they", plural: false },
    ),
  );
}
