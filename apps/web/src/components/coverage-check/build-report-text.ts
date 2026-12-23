import { MAX_DAYS_IN_A_WEEK, type CoverageBuildPreview } from "@dubgrid/schedule-core";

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

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

/** "one shift", "12 shifts": words up to nine, then figures. */
function counted(count: number, singular: string, plural = `${singular}s`): string {
  return `${NUMBER_WORDS[count] ?? count} ${count === 1 ? singular : plural}`;
}

interface Given {
  shifts: number;
  absences: number;
  daysOff: number;
  blanks: number;
  /** Shifts nobody else could have taken. */
  onlyOption: number;
  restored: number;
  changedBack: number;
}

function capitalize(text: string): string {
  return `${text[0].toUpperCase()}${text.slice(1)}`;
}

/**
 * "assigned two shifts. Only qualified person available for one." Routine
 * reasons, such as fewer hours, are left out: a scheduler has nothing to do about them.
 */
function describeGiven(name: string, given: Given): string {
  const items = [
    given.shifts > 0 ? counted(given.shifts, "shift") : null,
    given.absences > 0 ? counted(given.absences, "absence") : null,
    given.daysOff > 0 ? counted(given.daysOff, "day off", "days off") : null,
  ].filter((item): item is string => item != null);
  const { onlyOption, restored, changedBack, blanks } = given;
  const forSome = onlyOption < given.shifts ? ` for ${NUMBER_WORDS[onlyOption] ?? onlyOption}` : "";
  return [
    // "You assigned" would say the viewer did the assigning.
    `${name === "You" ? "were assigned" : "assigned"} ${joinWords(items) || counted(0, "shift")}.`,
    onlyOption > 0 ? `Only qualified person available${forSome}.` : null,
    restored > 0
      ? `${capitalize(counted(restored, "shift"))} put back after the draft removed ${restored === 1 ? "it" : "them"}.`
      : null,
    changedBack > 0
      ? `${capitalize(counted(changedBack, "shift"))} changed back to what was published.`
      : null,
    blanks > 0
      ? `${capitalize(counted(blanks, "day"))} left blank: couldn't reach ${NUMBER_WORDS[MAX_DAYS_IN_A_WEEK]} days that week.`
      : null,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Each person a build changed: what they were assigned and anything to know about it, by name. */
export function buildReportPeople(
  preview: CoverageBuildPreview,
  words: { personName: (employeeId: string) => string },
): { key: string; employeeId: string; name: string; detail: string }[] {
  const people = new Map<string, Given>();
  const givenTo = (employeeId: string): Given => {
    const given = people.get(employeeId) ?? {
      shifts: 0,
      absences: 0,
      daysOff: 0,
      blanks: 0,
      onlyOption: 0,
      restored: 0,
      changedBack: 0,
    };
    people.set(employeeId, given);
    return given;
  };
  for (const recurring of preview.recurringPeople) {
    const given = givenTo(recurring.employeeId);
    given.shifts += recurring.shifts;
    given.absences += recurring.absences;
  }
  for (const dayOff of preview.daysOff) givenTo(dayOff.employeeId).daysOff += 1;
  // A blank day is one the build could not fill toward 5 days a week.
  for (const blank of preview.blankDays) givenTo(blank.employeeId).blanks += 1;
  const reasonOf = new Map(preview.choices.map((choice) => [choice.suggestionId, choice.reason]));
  for (const fix of preview.fixes) {
    if (!fix.employeeId) continue;
    const given = givenTo(fix.employeeId);
    const reason = reasonOf.get(fix.id);
    given.shifts += 1;
    if (fix.kind === "restore") given.restored += 1;
    else if (fix.kind === "moveBack") given.changedBack += 1;
    else if (reason === "only" || reason === "moved") given.onlyOption += 1;
  }
  return [...people.entries()]
    .map(([employeeId, given]) => {
      const name = words.personName(employeeId);
      return { key: employeeId, employeeId, name, detail: describeGiven(name, given) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
