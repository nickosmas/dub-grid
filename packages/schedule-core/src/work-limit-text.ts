import { addDaysToIsoDate, getDaysBetweenIsoDates, parseIsoDate, parseLocalDateKey } from "./dates";
import type { WorkLimitBreak } from "./work-limits";

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

/** "six", "12": words up to nine, then figures. */
export function numberWord(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}

const SHORT_DATE = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
});

function shortDate(dateKey: string): string {
  return SHORT_DATE.format(parseLocalDateKey(dateKey));
}

/** What someone goes past, after their name, then its dates. */
export interface WorkLimitSentence {
  /** "goes into overtime." */
  does: string;
  /** "44 hours the week of Sun, Dec 27." */
  when: string;
}

/** A week's sixth day says nothing new when a run of days already covers that week's work. */
function saidByARun(limit: WorkLimitBreak, breaks: ReadonlyArray<WorkLimitBreak>): boolean {
  if (limit.limit !== "week") return false;
  return breaks.some((run) => {
    if (run.limit !== "row") return false;
    const start = run.start > limit.start ? run.start : limit.start;
    const end = run.end < limit.end ? run.end : limit.end;
    return start <= end && getDaysBetweenIsoDates(start, end) + 1 >= limit.days;
  });
}

function capitalize(text: string): string {
  return `${text[0].toUpperCase()}${text.slice(1)}`;
}

/** Each kind of limit once, with every run or week it covers. The viewer is "You", so verbs change. */
export function workLimitSentences(
  breaks: ReadonlyArray<WorkLimitBreak>,
  isSelf = false,
): WorkLimitSentence[] {
  const works = isSelf ? "work" : "works";
  const byLimit = new Map<string, string[]>();
  const add = (does: string, when: string) =>
    byLimit.set(does, [...(byLimit.get(does) ?? []), when]);
  for (const limit of breaks) {
    if (saidByARun(limit, breaks)) continue;
    if (limit.limit === "row") {
      add(
        `${works} ${numberWord(limit.days)} days in a row.`,
        `${shortDate(limit.start)} to ${shortDate(limit.end)}`,
      );
    } else if (limit.limit === "week") {
      add(
        `${works} ${numberWord(limit.days)} days in one week.`,
        `week of ${shortDate(limit.start)}`,
      );
    } else {
      add(
        `${isSelf ? "go" : "goes"} into overtime.`,
        `${Number(limit.hours.toFixed(2))} hours the week of ${shortDate(limit.start)}`,
      );
    }
  }
  return [...byLimit].map(([does, whens]) => ({
    does,
    when: `${capitalize(whens.join(" and "))}.`,
  }));
}

/** The Sunday-to-Saturday weeks a person's limits touch, as their Sundays in order. */
export function workLimitWeeks(breaks: ReadonlyArray<WorkLimitBreak>): string[] {
  const sundays = new Set<string>();
  for (const { start, end } of breaks) {
    let sunday = addDaysToIsoDate(start, -parseIsoDate(start).getUTCDay());
    for (; sunday <= end; sunday = addDaysToIsoDate(sunday, 7)) sundays.add(sunday);
  }
  return [...sundays].sort();
}

/** "One person to check", "12 people to check". */
export function workLimitTitle(count: number): string {
  return `${capitalize(numberWord(count))} ${count === 1 ? "person" : "people"} to check`;
}

/** A day's hours in its box and read aloud. A job with no set hours is still a day worked. */
export function workLimitDayText(hours: number | null): { shown: string; spoken: string } {
  if (hours == null) return { shown: "Off", spoken: "off" };
  if (hours <= 0) return { shown: "On", spoken: "working" };
  const figure = Number(hours.toFixed(2));
  return { shown: `${figure} h`, spoken: `${figure} hours` };
}

/** Someone a change leaves past a work limit, with the weeks it touches day by day. */
export interface WorkLimitPerson {
  employeeId: string;
  breaks: WorkLimitBreak[];
  /** Whole weeks from Sunday; `hours` is null on a day not worked. */
  days: { dateKey: string; hours: number | null }[];
}
