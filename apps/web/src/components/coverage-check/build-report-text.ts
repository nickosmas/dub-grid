import {
  MAX_DAYS_IN_A_WEEK,
  type CoverageBuildPreview,
  type CoverageFairChoice,
} from "@dubgrid/schedule-core";
import { pluralize } from "./coverage-check-text";

/** A build's lists name the viewer "You", which takes "work". */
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

/** Why, as words that follow "got 2 shifts". */
function reasonPhrase(reason: GivenReason, count: number, isYou: boolean): string {
  const it = count === 1 ? "it" : "them";
  switch (reason) {
    case "restored":
      return `put back after the draft removed ${it}`;
    case "movedBack":
      return "changed back to what was published";
    case "weekDays":
      return `to get closer to ${MAX_DAYS_IN_A_WEEK} days that week`;
    case "daysOff":
      return "to avoid leaving someone else a single day off";
    case "preference":
      return `as the better match for ${isYou ? "your" : "their"} preferences`;
    case "weekends":
      return "for having fewer weekend shifts than the next choice";
    case "nights":
      return "for having fewer night shifts than the next choice";
    case "hours":
      return "for having fewer hours than the next choice";
    case "tie":
      return "as one of several equally good choices";
    case "moved":
      return `because nobody else could fill ${it}`;
    case "only":
      return "as the only qualified person available";
    case "qualified":
      return "for being qualified and available";
  }
}

interface Given {
  recurringShifts: number;
  absences: number;
  daysOff: number;
  blanks: number;
  reasons: Map<GivenReason, number>;
}

/** "got 2 shifts (1 for having fewer hours than the next choice, 1 as the only ...) and 1 day off." */
function describeGiven(name: string, given: Given): string {
  const isYou = name === "You";
  const fromRecurring = `from ${isYou ? "your" : "their"} recurring schedule`;
  const reasons = [
    ...(given.recurringShifts > 0 ? [{ count: given.recurringShifts, why: fromRecurring }] : []),
    ...REASON_ORDER.flatMap((reason) => {
      const count = given.reasons.get(reason);
      return count ? [{ count, why: reasonPhrase(reason, count, isYou) }] : [];
    }),
  ];
  const shifts = reasons.reduce((sum, { count }) => sum + count, 0);
  const why =
    reasons.length === 1
      ? ` ${reasons[0].why}`
      : ` (${reasons.map((reason) => `${reason.count} ${reason.why}`).join(", ")})`;
  const items = [
    shifts > 0 ? `${pluralize(shifts, "shift")}${why}` : null,
    given.absences > 0 ? `${pluralize(given.absences, "absence")} ${fromRecurring}` : null,
    given.daysOff > 0 ? pluralize(given.daysOff, "day off", "days off") : null,
  ].filter((item): item is string => item != null);
  const got = `got ${items.length > 0 ? items.join(", and ") : "no shifts"}.`;
  if (given.blanks === 0) return got;
  const blank = pluralize(given.blanks, "day is", "days are");
  return `${got} ${blank} blank because ${isYou ? "you" : "they"} couldn't be given ${MAX_DAYS_IN_A_WEEK} days that week.`;
}

/** Each person a build changed: what they got and why, in a sentence, by name. */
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
