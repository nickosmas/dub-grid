import { holidayDate, type HolidayId } from "./holidays";
import type { ShiftRequestStatus, ShiftRequestType } from "./requests";
import { shiftRequestAsker } from "./shift-request-copy";
import type { SectionableRequest } from "./shift-request-sections";

/**
 * One search for shift requests, read the same way on the web, the phone and
 * the server: "kenneth call-off dec 24" is a person, a kind and a day.
 */

/** Days a request's shift may fall on, both ends included, `YYYY-MM-DD`. */
export interface RequestDaySpan {
  from: string;
  to: string;
}

/** One thing typed. A request fits it when any of its readings does. */
export interface RequestSearchTerm {
  /**
   * The word as a name: the start of a word in a person's name, or in a
   * shift, job, area or absence. Null for a phrase that is only a day or kind.
   */
  word: string | null;
  types: readonly ShiftRequestType[];
  statuses: readonly ShiftRequestStatus[];
  days: readonly RequestDaySpan[];
}

/** More than any search needs; it bounds the query the server builds. */
const MAX_TERMS = 6;

const DAY_MS = 86_400_000;
const pad = (value: number) => String(value).padStart(2, "0");
const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);
const addDays = (iso: string, days: number) =>
  new Date(utc(iso).getTime() + days * DAY_MS).toISOString().slice(0, 10);
const oneDay = (iso: string): RequestDaySpan => ({ from: iso, to: iso });

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTH_PATTERN =
  "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";

// A date with no year means that date in any of these years, and a weekday
// any of these weeks, so the server gets a list it can look up.
const YEARS_BACK = 5;
const YEARS_AHEAD = 1;
const WEEKS_BACK = 52;
const WEEKS_AHEAD = 26;

const yearsAround = (today: string) => {
  const year = Number(today.slice(0, 4));
  return Array.from(
    { length: YEARS_BACK + YEARS_AHEAD + 1 },
    (_, index) => year - YEARS_BACK + index,
  );
};

function realDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? `${year}-${pad(month)}-${pad(day)}`
    : null;
}

function dateSpans(today: string, month: number, day: number, year?: number): RequestDaySpan[] {
  return (year == null ? yearsAround(today) : [year]).flatMap((candidate) => {
    const iso = realDate(candidate, month, day);
    return iso ? [oneDay(iso)] : [];
  });
}

function monthSpan(year: number, month: number): RequestDaySpan {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const last = new Date(Date.UTC(year, month, 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}

/**
 * A day of the week: every one, or the one named. "Next Friday" is the coming
 * one to some and the one after to others, so it finds both.
 */
function weekdaySpans(today: string, weekday: number, which?: string): RequestDaySpan[] {
  const nearest = addDays(today, (weekday - utc(today).getUTCDay() + 7) % 7);
  if (which === "this") return [oneDay(nearest)];
  if (which === "last") return [oneDay(addDays(nearest, -7))];
  if (which === "next") return [oneDay(nearest), oneDay(addDays(nearest, 7))];
  return Array.from({ length: WEEKS_BACK + WEEKS_AHEAD + 1 }, (_, index) =>
    oneDay(addDays(nearest, (index - WEEKS_BACK) * 7)),
  );
}

const holidaySpans = (today: string, id: HolidayId): RequestDaySpan[] =>
  yearsAround(today).flatMap((year) => {
    const iso = holidayDate(id, year);
    return iso ? [oneDay(iso)] : [];
  });

const WHICH: Record<string, number> = { last: -1, this: 0, next: 1 };

/** The weekend that is on or coming: on a Sunday, the one that is ending. */
function weekendSpan(today: string, which: number): RequestDaySpan {
  const weekday = utc(today).getUTCDay();
  const saturday = addDays(today, (weekday === 0 ? -1 : 6 - weekday) + which * 7);
  return { from: saturday, to: addDays(saturday, 1) };
}

/** Sunday to Saturday, as work limits count a week. */
function weekSpan(today: string, which: number): RequestDaySpan {
  const sunday = addDays(today, which * 7 - utc(today).getUTCDay());
  return { from: sunday, to: addDays(sunday, 6) };
}

function relativeMonthSpan(today: string, which: number): RequestDaySpan {
  const moved = new Date(
    Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 + which, 1),
  );
  return monthSpan(moved.getUTCFullYear(), moved.getUTCMonth() + 1);
}

const monthOf = (text: string) =>
  MONTHS.findIndex((month) => month.startsWith(text.slice(0, 3))) + 1;
const fullYear = (text: string | undefined) =>
  text ? Number(text.length === 2 ? `20${text}` : text) : undefined;

type Reading = Partial<Pick<RequestSearchTerm, "types" | "statuses" | "days">>;
type Phrase = [pattern: RegExp, read: (match: string[], today: string) => Reading];

const holiday =
  (id: HolidayId) =>
  (_: string[], today: string): Reading => ({ days: holidaySpans(today, id) });

// Said in more than one word, or never a name. Read first, longest first.
const PHRASES: Phrase[] = [
  [/\bcall(?:ed|ing)?[\s-]*of*s?\b/, () => ({ types: ["calloff"] })],
  [/\bpick(?:ed|ing)?[\s-]*ups?\b/, () => ({ types: ["pickup"] })],
  [/\b(?:the )?(?:fourth|4th) of july\b|\bindependence day\b/, holiday("independence_day")],
  [/\b(?:christmas|xmas) e(?:ve?)?\b/, holiday("christmas_eve")],
  [/\b(?:christmas|xmas) day\b/, holiday("christmas")],
  [/\bnew year'?s? e(?:ve?)?\b/, holiday("new_years_eve")],
  [/\bnew year'?s?(?: day)?\b/, holiday("new_years_day")],
  [/\bthanksgiving day\b/, holiday("thanksgiving")],
  [/\beaster (?:day|sunday)\b/, holiday("easter")],
  [/\blabor day\b/, holiday("labor_day")],
  [/\bvalentine'?s(?: day)?\b|\bvalentine day\b/, holiday("valentines_day")],
  [/\b(?:st\.?|saint) (?:patrick|patty)'?s?(?: day)?\b/, holiday("st_patricks_day")],
  [
    /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/,
    ([, year, month, day], today) => ({
      days: dateSpans(today, Number(month), Number(day), Number(year)),
    }),
  ],
  [
    /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\w/])/,
    ([, month, day, year], today) => ({
      days: dateSpans(today, Number(month), Number(day), fullYear(year)),
    }),
  ],
  [
    new RegExp(
      `\\b${MONTH_PATTERN}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:,?\\s+(\\d{4}))?(?![\\w/])`,
    ),
    ([, month, day, year], today) => ({
      days: dateSpans(today, monthOf(month), Number(day), fullYear(year)),
    }),
  ],
  [
    new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)?\\s+${MONTH_PATTERN}(?:,?\\s+(\\d{4}))?(?![\\w/])`,
    ),
    ([, day, month, year], today) => ({
      days: dateSpans(today, monthOf(month), Number(day), fullYear(year)),
    }),
  ],
  [
    new RegExp(`\\b${MONTH_PATTERN}\\s+(\\d{4})(?![\\w/])`),
    ([, month, year]) => ({ days: [monthSpan(Number(year), monthOf(month))] }),
  ],
  [
    /\b(?:(this|next|last) )?weekend\b/,
    ([, which], today) => ({ days: [weekendSpan(today, WHICH[which ?? "this"])] }),
  ],
  [/\b(this|next|last) week\b/, ([, which], today) => ({ days: [weekSpan(today, WHICH[which])] })],
  [
    /\b(this|next|last) month\b/,
    ([, which], today) => ({ days: [relativeMonthSpan(today, WHICH[which])] }),
  ],
  [
    new RegExp(`\\b(?:(this|next|last) )?(${WEEKDAYS.join("|")})s?\\b`),
    ([, which, weekday], today) => ({
      days: weekdaySpans(today, WEEKDAYS.indexOf(weekday), which),
    }),
  ],
];

const STATUS_WORDS: Array<[string, readonly ShiftRequestStatus[]]> = [
  ["approved", ["approved"]],
  ["rejected", ["rejected"]],
  ["declined", ["rejected"]],
  ["cancelled", ["cancelled"]],
  ["canceled", ["cancelled"]],
  ["expired", ["expired"]],
  ["open", ["open"]],
  ["waiting", ["open", "pending_approval"]],
  ["pending", ["open", "pending_approval"]],
];
const TYPE_WORDS: Array<[string, ShiftRequestType]> = [
  ["swaps", "swap"],
  ["swapped", "swap"],
  ["pickups", "pickup"],
  ["calloffs", "calloff"],
];
const RELATIVE_DAYS: Array<[string, number]> = [
  ["today", 0],
  ["tonight", 0],
  ["tomorrow", 1],
  ["yesterday", -1],
];
const HOLIDAY_WORDS: Array<[string, HolidayId]> = [
  ["christmas", "christmas"],
  ["xmas", "christmas"],
  ["thanksgiving", "thanksgiving"],
  ["halloween", "halloween"],
  ["easter", "easter"],
];

const startsWithWord = <T>(table: ReadonlyArray<[string, T]>, word: string, least: number) =>
  word.length < least
    ? []
    : table.filter(([full]) => full.startsWith(word)).map(([, value]) => value);

/** A single word, which may also be a name: "Mar" is Maria and March. */
function readWord(word: string, today: string): RequestSearchTerm {
  const month = word.length < 3 ? -1 : MONTHS.findIndex((name) => name.startsWith(word));
  const weekday = word.length < 3 ? -1 : WEEKDAYS.findIndex((name) => name.startsWith(word));
  return {
    word,
    types: [...new Set(startsWithWord(TYPE_WORDS, word, 3))],
    statuses: [...new Set(startsWithWord(STATUS_WORDS, word, 4).flat())],
    days: [
      ...startsWithWord(RELATIVE_DAYS, word, 4).map((offset) => oneDay(addDays(today, offset))),
      ...startsWithWord(HOLIDAY_WORDS, word, 4).flatMap((id) => holidaySpans(today, id)),
      ...(month < 0 ? [] : yearsAround(today).map((year) => monthSpan(year, month + 1))),
      ...(weekday < 0 ? [] : weekdaySpans(today, weekday)),
    ],
  };
}

/** Words that join a search together and name nothing on their own. */
const JOINING_WORDS = new Set(
  "a an and at by for from in of on or request requests shift shifts the this to with".split(" "),
);

/**
 * What was typed, as the terms a request must all fit; none when it is
 * blank. `today` is the reader's day. iOS types a curly apostrophe, which
 * names are not stored with.
 */
export function parseRequestSearch(
  search: string | null | undefined,
  today: string,
): RequestSearchTerm[] {
  let rest = (search ?? "")
    .toLocaleLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .trim();
  const terms: RequestSearchTerm[] = [];
  for (const [pattern, read] of PHRASES) {
    rest = rest.replace(new RegExp(pattern, "g"), (...match) => {
      terms.push({ word: null, types: [], statuses: [], days: [], ...read(match, today) });
      return " ";
    });
  }
  const words = rest
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|(?:'s)?[^\p{L}\p{N}]*$/gu, ""))
    .filter(Boolean);
  const telling = words.filter((word) => !JOINING_WORDS.has(word));
  const kept = telling.length > 0 || terms.length > 0 ? telling : words;
  return [...terms, ...kept.map((word) => readWord(word, today))].slice(0, MAX_TERMS);
}

/** Whether a word in `text` starts with `word`: "jones" finds "Smith-Jones". */
export function textHasWordStart(text: string | null | undefined, word: string): boolean {
  const lowered = text?.toLocaleLowerCase() ?? "";
  for (let at = lowered.indexOf(word); at >= 0; at = lowered.indexOf(word, at + 1)) {
    if (at === 0 || /[^\p{L}\p{N}']/u.test(lowered[at - 1])) return true;
  }
  return false;
}

/**
 * Whether a request fits every term. `names` are the names it shows: its
 * shifts, jobs, areas and absence. Words that fit nothing else must all be in
 * one person's name, so "janet patterson" never finds Janet's swap with Diane
 * Patterson.
 */
export function requestFitsSearch(
  request: SectionableRequest,
  terms: readonly RequestSearchTerm[],
  names: ReadonlyArray<string | null | undefined>,
): boolean {
  const days = [request.requesterShiftDate, request.targetShiftDate];
  const people = terms.flatMap((term) => {
    const fits =
      term.types.includes(request.type) ||
      term.statuses.includes(request.status) ||
      term.days.some(({ from, to }) =>
        days.some((day) => day != null && from <= day && day <= to),
      ) ||
      (term.word != null && names.some((name) => textHasWordStart(name, term.word!)));
    return fits ? [] : [term.word];
  });
  return (
    people.length === 0 ||
    [request.requesterName, request.targetName].some((person) =>
      people.every((word) => word != null && textHasWordStart(person, word)),
    )
  );
}

/** The requests a search finds, in the order given; every one when it is blank. */
export function searchRequests<T extends SectionableRequest>(
  rows: readonly T[],
  terms: readonly RequestSearchTerm[],
  namesOf: (request: T) => ReadonlyArray<string | null | undefined>,
): T[] {
  return terms.length === 0
    ? [...rows]
    : rows.filter((request) => requestFitsSearch(request, terms, namesOf(request)));
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

/**
 * What a search that found nothing likely meant: each word no known name
 * starts with, as the closest one that is a letter or two away. Null when
 * there is no such name. `known` are the people and shifts that could be found.
 */
export function suggestRequestSearch(
  search: string,
  known: Iterable<string | null | undefined>,
  today: string,
): string | null {
  const words = [
    ...new Set([...known].flatMap((name) => name?.split(/[^\p{L}\p{N}']+/u) ?? [])),
  ].filter((word) => word.length > 2);
  let changed = false;
  const meant = search
    .trim()
    .split(/\s+/)
    .map((typed) => {
      const word = typed.toLocaleLowerCase().replace(/[\u2018\u2019]/g, "'");
      const [term] = parseRequestSearch(word, today);
      const isKnown =
        !term?.word || term.types.length > 0 || term.statuses.length > 0 || term.days.length > 0;
      if (word.length < 4 || isKnown || JOINING_WORDS.has(word)) return typed;
      if (words.some((name) => name.toLocaleLowerCase().startsWith(word))) return typed;
      const [closest] = words
        .map((name) => ({ name, distance: editDistance(word, name.toLocaleLowerCase()) }))
        .filter(({ name, distance }) => distance <= (name.length > 5 ? 2 : 1))
        .sort((a, b) => a.distance - b.distance || a.name.localeCompare(b.name));
      if (!closest) return typed;
      changed = true;
      return closest.name;
    });
  return changed ? meant.join(" ") : null;
}

const HOLIDAY_NAMES: Array<[HolidayId, string]> = [
  ["new_years_day", "New Year's Day"],
  ["valentines_day", "Valentine's Day"],
  ["st_patricks_day", "St. Patrick's Day"],
  ["easter", "Easter"],
  ["independence_day", "Fourth of July"],
  ["labor_day", "Labor Day"],
  ["halloween", "Halloween"],
  ["thanksgiving", "Thanksgiving"],
  ["christmas_eve", "Christmas Eve"],
  ["christmas", "Christmas"],
  ["new_years_eve", "New Year's Eve"],
];

/** How far ahead a holiday is worth offering before anything is typed. */
const HOLIDAY_SUGGESTION_DAYS = 14;

/** The next holiday after tomorrow, which Today and Tomorrow already cover. */
function nextHoliday(today: string): string | null {
  const from = addDays(today, 2);
  const to = addDays(today, HOLIDAY_SUGGESTION_DAYS);
  const year = Number(today.slice(0, 4));
  const [next] = HOLIDAY_NAMES.flatMap(([id, name]) =>
    [year, year + 1].flatMap((candidate) => {
      const date = holidayDate(id, candidate);
      return date && from <= date && date <= to ? [{ date, name }] : [];
    }),
  ).sort((a, b) => a.date.localeCompare(b.date));
  return next?.name ?? null;
}

export interface RequestSearchSuggestions {
  when: string[];
  kinds: string[];
  /** Whoever has the most requests waiting on the reader, most first. */
  people: Array<{ employeeId: string; name: string; count: number }>;
}

const SUGGESTED_PEOPLE = 4;

/**
 * What to offer before anything is typed, each a search that finds something
 * among the requests still waiting.
 */
export function buildRequestSearchSuggestions(
  active: readonly SectionableRequest[],
  needsYou: readonly SectionableRequest[],
  today: string,
): RequestSearchSuggestions {
  const finds = (search: string) => {
    const terms = parseRequestSearch(search, today);
    return active.some((request) => requestFitsSearch(request, terms, []));
  };
  const people = new Map<string, RequestSearchSuggestions["people"][number]>();
  for (const request of needsYou) {
    const { employeeId, name } = shiftRequestAsker(request);
    const person = people.get(employeeId) ?? { employeeId, name, count: 0 };
    person.count += 1;
    people.set(employeeId, person);
  }
  const holidayName = nextHoliday(today);
  return {
    when: ["Today", "Tomorrow", "This weekend", ...(holidayName ? [holidayName] : [])].filter(
      finds,
    ),
    kinds: ["Call-offs", "Swaps", "Pickups"].filter(finds),
    people: [...people.values()]
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, SUGGESTED_PEOPLE),
  };
}
