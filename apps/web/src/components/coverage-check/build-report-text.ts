import {
  MAX_DAYS_IN_A_WEEK,
  type CoverageBuildPreview,
  type CoverageFairChoice,
} from "@dubgrid/schedule-core";
import { pluralize } from "./coverage-check-text";

/** A build's lists name the viewer "You", which takes "were" and "work". */
export function verbFor(name: string, singular: string, plural: string): string {
  return name === "You" ? plural : singular;
}

/** "A", "A and B", "A, B and C"; parts that hold commas are parted by semicolons. */
export function joinWords(parts: ReadonlyArray<string>): string {
  if (parts.length < 2) return parts.join("");
  const separator = parts.some((part) => part.includes(",")) ? "; " : ", ";
  const last = parts[parts.length - 1];
  return `${parts.slice(0, -1).join(separator)} and ${last}`;
}

type GivenReason = CoverageFairChoice["reason"] | "restored" | "movedBack" | "qualified";

const REASON_ORDER: ReadonlyArray<GivenReason> = [
  "restored",
  "movedBack",
  "weekDays",
  "daysOff",
  "preference",
  "weekends",
  "nights",
  "hours",
  "tie",
  "moved",
  "only",
  "qualified",
];

/**
 * "this shift", "both shifts" or "all 3 shifts" when that is all of them; else
 * "2 of the shifts", then "the other shift" once the rest have been explained.
 */
function whichShifts(count: number, total: number, explained: number): string {
  if (explained > 0 && explained + count === total) {
    return count === 1 ? "the other shift" : `the other ${count} shifts`;
  }
  if (count < total) return `${count} of the shifts`;
  if (total === 1) return "this shift";
  return total === 2 ? "both shifts" : `all ${total} shifts`;
}

function reasonSentence(reason: GivenReason, which: string, count: number, isYou: boolean): string {
  const They = isYou ? "You" : "They";
  const they = isYou ? "you" : "they";
  const their = isYou ? "your" : "their";
  const them = isYou ? "you" : "them";
  const were = count === 1 ? "was" : "were";
  const Which = `${which[0].toUpperCase()}${which.slice(1)}`;
  switch (reason) {
    case "restored":
      return `${Which} ${were} put back because the draft had removed ${count === 1 ? "it" : "them"}.`;
    case "movedBack":
      return `${Which} ${were} changed back to what was published.`;
    case "weekDays":
      return `${They} got ${which} to bring ${them} closer to ${MAX_DAYS_IN_A_WEEK} days of work that week.`;
    case "daysOff":
      return `${They} got ${which} because the next best choice would have been left with a single day off.`;
    case "preference":
      return `${They} got ${which} because it suits ${their} preferences better than the next best choice's.`;
    case "weekends":
      return `${They} got ${which} because ${they} had worked fewer weekend shifts than the next best choice.`;
    case "nights":
      return `${They} got ${which} because ${they} had worked fewer night shifts than the next best choice.`;
    case "hours":
      return `${They} got ${which} because ${they} had fewer hours than the next best choice.`;
    case "tie":
      return `${They} got ${which}, but someone else available was an equally good choice.`;
    case "moved":
      return `${They} were moved to ${which} because nobody else could fill ${count === 1 ? "it" : "them"}, and someone else took ${their} earlier shift.`;
    case "only":
      return `${They} were the only qualified person available for ${which}.`;
    case "qualified":
      return `${They} were qualified and available for ${which}.`;
  }
}

interface Given {
  recurringShifts: number;
  absences: number;
  daysOff: number;
  blanks: number;
  reasons: Map<GivenReason, number>;
}

function describeGiven(name: string, given: Given): string {
  const isYou = name === "You";
  const were = verbFor(name, "was", "were");
  const fixes = [...given.reasons.values()].reduce((sum, count) => sum + count, 0);
  const shifts = given.recurringShifts + fixes;
  const items = [
    shifts > 0 ? pluralize(shifts, "shift") : null,
    given.absences > 0 ? pluralize(given.absences, "absence") : null,
    given.daysOff > 0 ? pluralize(given.daysOff, "day off", "days off") : null,
  ].filter((item): item is string => item != null);
  const sentences = [
    items.length > 0 ? `${were} given ${joinWords(items)}.` : `${were} given no shifts.`,
  ];
  const recurring = [
    given.recurringShifts > 0 ? whichShifts(given.recurringShifts, shifts, 0) : null,
    given.absences > 0 ? `the ${given.absences === 1 ? "absence" : "absences"}` : null,
  ].filter((item): item is string => item != null);
  if (recurring.length > 0) {
    const subject = joinWords(recurring);
    const one = given.recurringShifts + given.absences === 1;
    sentences.push(
      `${subject[0].toUpperCase()}${subject.slice(1)} ${one ? "comes" : "come"} from ${isYou ? "your" : "their"} recurring schedule.`,
    );
  }
  let explained = given.recurringShifts;
  for (const reason of REASON_ORDER) {
    const count = given.reasons.get(reason);
    if (!count) continue;
    const which = whichShifts(count, shifts, explained);
    sentences.push(reasonSentence(reason, which, count, isYou));
    explained += count;
  }
  if (given.blanks > 0) {
    sentences.push(
      `${pluralize(given.blanks, "day was", "days were")} left blank because Auto-build couldn't bring ${isYou ? "you" : "them"} up to ${MAX_DAYS_IN_A_WEEK} days of work that week.`,
    );
  }
  return sentences.join(" ");
}

/** Each person a build changed: what they were given and why, in full sentences, by name. */
export function buildReportPeople(
  preview: CoverageBuildPreview,
  words: { personName: (employeeId: string) => string },
): { key: string; employeeId: string; name: string; detail: string }[] {
  const people = new Map<string, Given>();
  const givenTo = (employeeId: string): Given => {
    const given = people.get(employeeId) ?? {
      recurringShifts: 0,
      absences: 0,
      daysOff: 0,
      blanks: 0,
      reasons: new Map<GivenReason, number>(),
    };
    people.set(employeeId, given);
    return given;
  };
  for (const recurring of preview.recurringPeople) {
    const given = givenTo(recurring.employeeId);
    given.recurringShifts += recurring.shifts;
    given.absences += recurring.absences;
  }
  for (const dayOff of preview.daysOff) givenTo(dayOff.employeeId).daysOff += 1;
  // A blank day is one the build could not fill toward 5 days a week.
  for (const blank of preview.blankDays) givenTo(blank.employeeId).blanks += 1;
  const reasonOf = new Map(preview.choices.map((choice) => [choice.suggestionId, choice.reason]));
  for (const fix of preview.fixes) {
    if (!fix.employeeId) continue;
    const { reasons } = givenTo(fix.employeeId);
    const reason: GivenReason =
      fix.kind === "restore"
        ? "restored"
        : fix.kind === "moveBack"
          ? "movedBack"
          : (reasonOf.get(fix.id) ?? "qualified");
    reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  }
  return [...people.entries()]
    .map(([employeeId, given]) => {
      const name = words.personName(employeeId);
      return { key: employeeId, employeeId, name, detail: describeGiven(name, given) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
