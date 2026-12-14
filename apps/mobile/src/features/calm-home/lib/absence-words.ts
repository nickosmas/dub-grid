import type { Holiday } from "@dubgrid/domain";
import { isHappyReading, normalizeAbsenceName, readAbsenceName } from "./absence-name";
import type { AbsenceReading } from "./absence-name";
import type { CalmScene } from "./scene";

/**
 * What a day or week off is, read from its absence's name, for the words the
 * calm page says about it. "neutral" is any time off that can't honestly be
 * called anything warmer: a name the list doesn't know, a call-off, or a
 * happy absence beside one that isn't.
 */
export type AbsenceKind =
  | "free"
  | "off"
  | "vacation"
  | "holiday"
  | "timeoff"
  | "sick"
  | "bereavement"
  | "leave"
  | "jury"
  | "training"
  | "neutral";

/** Looking back, in the moment, or looking ahead: each has its own voice. */
export type TimeFrame = "past" | "present" | "future";

const IN_SERVICE = /training|orientation|inservice|in service/;

const isLight = (reading: AbsenceReading) => isHappyReading(reading) || reading === "plain";

/** The kind of time off `names` are, the first naming it; every name must be light for a light kind. */
export function absenceKind(names: readonly string[], calledOff: boolean): AbsenceKind {
  const name = names[0] ?? "";
  const reading = readAbsenceName(name);
  if (reading === "none") return calledOff ? "neutral" : "free";
  // A call-off is never cheered, but it may still have been for a sick day.
  if (calledOff && reading !== "sick" && reading !== "bereavement" && reading !== "leave") {
    return "neutral";
  }
  const allLight = names.map(readAbsenceName).every(isLight);
  switch (reading) {
    case "off":
    case "vacation":
    case "holiday":
      return allLight ? reading : "neutral";
    case "plain":
      return allLight ? "timeoff" : "neutral";
    case "training":
      return IN_SERVICE.test(normalizeAbsenceName(name)) ? "training" : "neutral";
    case "sick":
    case "bereavement":
    case "leave":
    case "jury":
      return reading;
    default:
      return "neutral";
  }
}

/** A kind the page may be glad about: "Enjoy" and "!" belong to these alone. */
export const isHappyKind = (kind: AbsenceKind) =>
  kind === "off" || kind === "vacation" || kind === "holiday";

export function timeFrame(
  range: { startDate: string; endDate: string },
  todayDate: string,
): TimeFrame {
  return range.endDate < todayDate ? "past" : range.startDate > todayDate ? "future" : "present";
}

/** What the words say the time is: one day, several, or a week. */
export type Span =
  | { unit: "day"; days?: number }
  /** Today and the days after it, through `until` ("Sunday"). */
  | { unit: "run"; until: string }
  /** "next week", "last week", "that week", or "this week". */
  | { unit: "week"; when: string; days: number };

export type Ahead = {
  /** When it starts: "tomorrow", "Friday" within a week, else "Dec 20". */
  on: string;
  /** Whole days from today until it starts. */
  daysUntil: number;
  /** The day or week on screen holds its first day, so it may say it "starts". */
  starts: boolean;
  /** A day or two off beside a weekend. */
  longWeekend?: boolean;
  /** A later day of time off that runs several days: which one it is. */
  dayOf?: number | null;
};

export type WordsInput = {
  kind: AbsenceKind;
  frame: TimeFrame;
  span: Span;
  /** For a future day or week: when the time off begins. */
  ahead?: Ahead | null;
  /** A day worth a word in it, still to come. */
  holiday?: Pick<Holiday, "enjoy" | "gentle"> | null;
};

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const plural = (count: number, word: string) => (count === 1 ? word : `${word}s`);

/** "tomorrow", "on Friday", "on Dec 20". */
const onDay = (on: string) => (on === "tomorrow" ? on : `on ${on}`);

type Lines = Array<string | false | null | undefined>;

function past({ kind, span }: WordsInput): Lines {
  if (span.unit === "week") {
    const { when } = span;
    const When = capitalize(when);
    const lines: Record<AbsenceKind, Lines> = {
      free: [
        `You had ${when} free`,
        `You had ${when} to yourself`,
        `Nothing was on your schedule ${when}`,
        `${When} was all yours`,
        "Hope the free time did you good",
        `${When} was a shift-free zone`,
        "Hope your alarm clock enjoyed the break too",
        "Hope you made the most of it",
      ],
      off: [
        `You had ${when} off`,
        "Hope the rest did you good",
        `You had time to yourself ${when}`,
        "Hope you made the most of it",
        "Hope you got some real rest",
        "Hope the couch missed you",
        "Hope you slept in at least once",
        `${When} was yours`,
      ],
      vacation: [
        `You were on vacation ${when}`,
        "Hope your vacation was a good one",
        "Hope the time away did you good",
        "Hope it was a vacation to remember",
        "Hope you made some good memories",
        "Hope you came home refreshed",
        "Hope the photos turned out great",
        "Hope you remembered the sunscreen",
      ],
      holiday: [
        `You were off for the holiday ${when}`,
        "Hope the holiday was a good one",
        "Hope you enjoyed the holiday",
        "Hope the holiday was a happy one",
        "Hope there were leftovers",
      ],
      timeoff: [
        `You were off ${when}`,
        "Hope the time off did you good",
        `You took time for yourself ${when}`,
        "Hope you did a whole lot of nothing",
        "Hope you made the most of it",
        `${When} was yours`,
      ],
      sick: [`You were out ${when}`, `No shifts ${when}`, `You took ${when} off`],
      bereavement: [`You were off ${when}`, `No shifts ${when}`, `You were away ${when}`],
      leave: [
        `You were on leave ${when}`,
        `You were away on leave ${when}`,
        `You had time away ${when}`,
      ],
      jury: [
        `You had jury duty ${when}`,
        `You were called for jury duty ${when}`,
        "You did your civic duty",
        "Thanks for serving your community",
        "Hope the jury room had good coffee",
      ],
      training: [
        `You were in training ${when}`,
        `You spent time learning ${when}`,
        "Hope you learned something new",
        "Hope your brain enjoyed the workout",
        `You leveled up ${when}`,
        `You built new skills ${when}`,
      ],
      neutral: [`No shifts ${when}`, `Nothing was scheduled ${when}`],
    };
    return lines[kind];
  }
  const lines: Record<AbsenceKind, Lines> = {
    free: [
      "You had a whole day free",
      "You had the day free",
      "Nothing was on your schedule",
      "That day was yours to fill",
      "Hope the free day did you good",
      "A free day, all yours",
      "Hope you did nothing, and did it well",
      "Your alarm clock got the day off too",
    ],
    off: [
      "You had the day to yourself",
      "Hope the rest did you good",
      "That day was all yours",
      "Hope you made the most of it",
      "Hope it was a slow, easy day",
      "Hope you got some real rest",
      "Hope you did a whole lot of nothing",
      "Hope the day off treated you well",
      "Hope the couch got some company",
      "Hope you slept in",
    ],
    vacation: [
      "Hope your vacation was a good one",
      "You were on vacation",
      "Hope the time away did you good",
      "Hope it was a vacation to remember",
      "Hope you made some good memories",
      "Hope you came home refreshed",
      "Hope the snacks were worth it",
      "Hope you remembered the sunscreen",
    ],
    holiday: [
      "Hope the holiday was a good one",
      "You had the holiday off",
      "Hope you enjoyed the holiday",
      "Hope the holiday was a happy one",
      "Hope there were leftovers",
    ],
    timeoff: [
      "You took the day for yourself",
      "You had the day off",
      "Hope the time off did you good",
      "Hope you made the most of it",
      "That day was yours",
      "Hope you got some real rest",
    ],
    sick: ["You were out", "You were out that day", "No shift that day"],
    bereavement: ["You were off", "You were off that day", "No shift that day"],
    leave: ["You were on leave", "You were away on leave", "You had time away"],
    jury: [
      "You had jury duty",
      "You were called for jury duty",
      "You did your civic duty",
      "Thanks for serving your community",
      "Hope the jury room had good coffee",
    ],
    training: [
      "You were in training",
      "A day of learning",
      "Hope you learned something new",
      "You spent the day building skills",
      "Hope your brain enjoyed the workout",
      "You leveled up",
    ],
    neutral: ["No shift that day", "Nothing was scheduled that day"],
  };
  return lines[kind];
}

function present({ kind, span }: WordsInput): Lines {
  if (span.unit === "week") {
    const { when } = span;
    const When = capitalize(when);
    const lines: Record<AbsenceKind, Lines> = {
      free: [
        `No shifts ${when} so far`,
        `Nothing on your schedule ${when} yet`,
        `Your schedule is clear ${when}, for now`,
        "Nothing on the books yet",
        `Plot twist: no shifts ${when}, so far`,
      ],
      off: [
        "Enjoy your days off!",
        `${When} is all yours`,
        `You're off ${when}`,
        "Time to slow down a little",
        "Rest up and recharge",
        "The couch has been notified",
        "Snooze button privileges unlocked",
      ],
      vacation: [
        "Enjoy your vacation!",
        `You're on vacation ${when}`,
        "Make the most of your time away",
        "Vacation mode: on",
        "Time to recharge",
        "Out-of-office mode: engaged",
        "Sunscreen on, worries off",
      ],
      holiday: [
        "Enjoy your holiday!",
        `You're off for the holiday ${when}`,
        "Happy holiday",
        "Second helpings encouraged",
      ],
      timeoff: [
        `You're off ${when}`,
        `${When} is yours`,
        "Time to recharge",
        "Snooze button privileges unlocked",
        "Your alarm clock is on a break too",
      ],
      sick: [`You're out ${when}`, `No shifts ${when}`, "Take it easy"],
      bereavement: [`You're off ${when}`, `No shifts ${when}`, `You're away ${when}`],
      leave: [`You're on leave ${when}`, "Your shifts can wait", `You're away ${when}`],
      jury: [
        `You have jury duty ${when}`,
        "Serving on a jury",
        "Doing your civic duty",
        "Order in the court",
      ],
      training: [
        `You're in training ${when}`,
        "A week of learning",
        "Building new skills",
        "Class is in session",
        "Brain gains in progress",
      ],
      neutral: [`No shifts ${when}`, `Nothing scheduled ${when}`],
    };
    return lines[kind];
  }
  if (span.unit === "run") {
    const through = `through ${span.until}`;
    const lines: Record<AbsenceKind, Lines> = {
      free: [
        `No shifts ${through} so far`,
        `Nothing on your schedule ${through} yet`,
        "Nothing on the books yet",
        `Your schedule is clear ${through}, for now`,
      ],
      off: [
        "Enjoy your days off!",
        `All yours ${through}`,
        `You're off ${through}`,
        "Enjoy the stretch of days off!",
        "Time to slow down a little",
        "Rest up and recharge",
        "The couch has been notified",
      ],
      vacation: [
        "Enjoy your vacation!",
        `You're on vacation ${through}`,
        `Vacation ${through}`,
        "Make the most of your time away",
        "Vacation mode: on",
        "Enjoy every minute of it!",
        "Out-of-office mode: engaged",
      ],
      holiday: [
        "Enjoy your holiday!",
        `You're off ${through}`,
        "Happy holiday",
        "Second helpings encouraged",
      ],
      timeoff: [
        `You're off ${through}`,
        `All yours ${through}`,
        "Time to recharge",
        "Snooze button privileges unlocked",
      ],
      sick: [`You're out ${through}`, `No shifts ${through}`, "Take it easy"],
      bereavement: [`You're off ${through}`, `No shifts ${through}`, `You're away ${through}`],
      leave: ["You're on leave", `You're on leave ${through}`, "Your shifts can wait"],
      jury: [
        "You have jury duty",
        `Jury duty ${through}`,
        "Doing your civic duty",
        "Order in the court",
      ],
      training: [
        "You're in training",
        `Training ${through}`,
        "Building new skills",
        "Class is in session",
      ],
      neutral: [`No shifts ${through}`, `Nothing scheduled ${through}`],
    };
    return lines[kind];
  }
  const lines: Record<AbsenceKind, Lines> = {
    free: [
      "You have the whole day free",
      "Today is all yours",
      "Nothing on your schedule today",
      "Today is wide open",
      "Your day, your way",
      "Your time is your own today",
      "Today's agenda: whatever you like",
      "Plot twist: no shifts today",
    ],
    off: [
      "Enjoy your day off!",
      "Today is all yours",
      "A day just for you",
      "Take it slow today",
      "Rest up and recharge",
      "Enjoy a slow, easy day!",
      "Your day, your pace",
      "The couch has been notified",
      "Today's agenda: absolutely nothing",
    ],
    vacation: [
      "Enjoy your vacation!",
      "You're on vacation",
      "Make the most of your vacation",
      "Vacation mode: on",
      "Enjoy every minute of it!",
      "Time to recharge",
      "Out-of-office mode: engaged",
      "Sunscreen on, worries off",
    ],
    holiday: [
      "Enjoy your holiday!",
      "You have the holiday off",
      "Happy holiday",
      "Second helpings encouraged",
    ],
    timeoff: [
      "You're off today",
      "Today is yours",
      "Time to recharge",
      "Your day, your pace",
      "Snooze button privileges unlocked",
      "Today's agenda: whatever you like",
    ],
    sick: ["You're out today", "No shift today", "Take it easy today"],
    bereavement: ["You're off today", "No shift today", "You're away today"],
    leave: ["You're on leave", "You're away on leave", "Your shifts can wait"],
    jury: [
      "You have jury duty today",
      "Jury duty today",
      "Doing your civic duty today",
      "Order in the court",
    ],
    training: [
      "You're in training today",
      "Training day",
      "A day of learning",
      "Building new skills today",
      "Class is in session",
      "Brain gains in progress",
    ],
    neutral: ["No shift today", "Nothing scheduled today"],
  };
  return lines[kind];
}

function future({ kind, span, ahead }: WordsInput): Lines {
  const on = ahead?.on ?? null;
  const count = ahead && ahead.daysUntil >= 2 ? String(ahead.daysUntil) : null;
  const soon = Boolean(ahead && ahead.daysUntil <= 3);
  const starts = Boolean(ahead?.starts && on);
  const dayOf = (what: string) => (ahead?.dayOf ? `Day ${ahead.dayOf} of your ${what}` : null);
  const longWeekend = ahead?.longWeekend ? "Coming up: a long weekend" : null;
  const longWeekendToo = ahead?.longWeekend ? "A long weekend is on the way" : null;
  if (span.unit === "week") {
    const { when, days } = span;
    const When = capitalize(when);
    const dayOff = plural(days, "day");
    const lines: Record<AbsenceKind, Lines> = {
      free: [
        `Nothing scheduled ${when} yet`,
        `No shifts ${when} so far`,
        `Your schedule is clear ${when}, for now`,
        "Nothing on the books yet",
        `${When} is a blank page, for now`,
      ],
      off: [
        `Enjoy your ${dayOff} off!`,
        longWeekend,
        longWeekendToo,
        count && `${count} days until your ${dayOff} off`,
        `Time to yourself ${when}`,
        `Something to look forward to ${when}`,
        "Start planning your nap schedule",
        "Your couch is already excited",
      ],
      vacation: [
        "Enjoy your vacation!",
        starts && `Vacation starts ${on}`,
        starts && `Your vacation begins ${onDay(on!)}`,
        count && `${count} days until your vacation`,
        count && `Vacation countdown: ${count} days`,
        soon && "Your vacation is almost here",
        `You'll be on vacation ${when}`,
        "Vacation is on the horizon",
        "Time to find your sunglasses",
        "Start practicing your out-of-office",
      ],
      holiday: [
        "Enjoy your holiday!",
        `You have the holiday off ${when}`,
        "A holiday to look forward to",
        "Save room for seconds",
      ],
      timeoff: [
        `You're off ${when}`,
        longWeekend,
        longWeekendToo,
        starts && `Time off starts ${on}`,
        count && `${count} days until your time off`,
        `Something to look forward to ${when}`,
        "Start planning your nap schedule",
      ],
      sick: [`You're out ${when}`, `No shifts ${when}`, `You're off ${when}`],
      bereavement: [`You're off ${when}`, `No shifts ${when}`, `You're away ${when}`],
      leave: [`You're on leave ${when}`, starts && `Your leave starts ${on}`, `Time away ${when}`],
      jury: [
        `You have jury duty ${when}`,
        `Jury duty ${when}`,
        `You're called to serve ${when}`,
        "Time to brush up on courtroom dramas",
      ],
      training: [
        `You're in training ${when}`,
        `Training ${when}`,
        `A week of learning ahead`,
        "Sharpen your pencils",
      ],
      neutral: [`No shifts ${when}`, `Nothing scheduled ${when}`],
    };
    return lines[kind];
  }
  const day = on ? onDay(on) : "that day";
  const lines: Record<AbsenceKind, Lines> = {
    free: [
      `Nothing scheduled ${day} yet`,
      `No shift ${day} so far`,
      `Your schedule is clear ${day}, for now`,
      "Nothing on the books yet",
      on && `${capitalize(on)} is a blank page, for now`,
    ],
    off: [
      `A day to yourself ${day}`,
      longWeekend,
      longWeekendToo,
      count && `${count} days until your day off`,
      on && `Your day off is ${on}`,
      soon && "Your day off is almost here",
      `Something to look forward to ${day}`,
      "Start planning your nap schedule",
      "Your couch is already excited",
    ],
    vacation: starts
      ? [
          `Vacation starts ${on}`,
          longWeekend,
          count && `${count} days until your vacation`,
          `Your vacation begins ${day}`,
          count && `Vacation countdown: ${count} days`,
          soon && "Your vacation is almost here",
          "Vacation is on the horizon",
          "Time to find your sunglasses",
          "Start practicing your out-of-office",
        ]
      : [
          dayOf("vacation"),
          `You'll be on vacation ${day}`,
          `Still on vacation ${day}`,
          `Still in vacation mode ${day}`,
        ],
    holiday: [
      `You have the holiday off ${day}`,
      count && `${count} days until the holiday`,
      "A holiday to look forward to",
      "Save room for seconds",
    ],
    timeoff: starts
      ? [
          `Time off starts ${on}`,
          longWeekend,
          count && `${count} days until your time off`,
          longWeekendToo,
          soon && "Your time off is almost here",
          `Something to look forward to ${day}`,
          "Start planning your nap schedule",
        ]
      : [dayOf("time off"), `You're off ${day}`, `Still off ${day}`],
    sick: [`You're out ${day}`, `No shift ${day}`, `You're off ${day}`],
    bereavement: [`You're off ${day}`, `No shift ${day}`, `You're away ${day}`],
    leave: starts
      ? [`Your leave starts ${on}`, `You'll be on leave ${day}`, `Time away starts ${on}`]
      : [dayOf("leave"), `You'll be on leave ${day}`, `Still on leave ${day}`],
    jury: [
      `Jury duty ${day}`,
      `You have jury duty ${day}`,
      `You're called to serve ${day}`,
      "Time to brush up on courtroom dramas",
    ],
    training: [
      `Training ${day}`,
      `You'll be in training ${day}`,
      `A day of learning ${day}`,
      "Sharpen your pencils",
    ],
    neutral: [`No shift ${day}`, `Nothing scheduled ${day}`],
  };
  return lines[kind];
}

/**
 * Every sentence the calm page may say about a day or week off, the plainest
 * first; one is dealt each time the page opens, like its picture. A holiday
 * still to come takes over a happy or free time, and a sick one wishes care
 * through it; past days never mention one.
 */
export function calmLines(input: WordsInput): string[] {
  const { kind, frame, holiday } = input;
  if (holiday && frame !== "past") {
    // An unscheduled day ahead may still fill, so only today's free day is wished one.
    if (isHappyKind(kind) || (kind === "free" && frame === "present")) return [holiday.enjoy];
  }
  const lines =
    frame === "past" ? past(input) : frame === "present" ? present(input) : future(input);
  return lines.filter((line): line is string => typeof line === "string" && line !== "");
}

/**
 * One of `lines` for this deal. The deal moves on by more than one between
 * visits (each calm page takes its own), so it is scrambled first: a plain
 * remainder would keep landing on the same line of two.
 */
export function dealLine(lines: readonly string[], deal: number): string {
  return lines.length === 0 ? "" : lines[dealIndex(lines.length, deal)]!;
}

/** The sentence this deal lands on, with the quiet line that goes under it. */
export function dealSaid(
  said: {
    headline: string;
    headlines?: readonly string[];
    line: string | null;
    lines?: ReadonlyArray<string | null>;
  },
  deal: number,
): { headline: string; line: string | null } {
  const headlines = said.headlines?.length ? said.headlines : [said.headline];
  const index = dealIndex(headlines.length, deal);
  return {
    headline: headlines[index]!,
    line: said.lines ? (said.lines[index] ?? null) : said.line,
  };
}

/** Which of `length` lines this deal lands on, as `dealLine` deals them. */
export function dealIndex(length: number, deal: number): number {
  let hash = Math.floor(deal) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b) >>> 0;
  hash = (hash ^ (hash >>> 16)) >>> 0;
  return length > 0 ? hash % length : 0;
}

/**
 * The quiet line under the sentence: the absence's own name, as the
 * organization spells it, and what the sentence doesn't say. A name the
 * sentence already says is left out, so the line never repeats it.
 */
export function absenceDetail({
  names,
  sentences,
  calledOff,
}: {
  /** Each absence with the days it covers, "Dec 14 - 18", or null for none to add. */
  names: ReadonlyArray<{ name: string; dates: string | null }>;
  /** Every sentence that may be dealt: a name any of them says isn't said again. */
  sentences: readonly string[];
  calledOff: boolean;
}): string | null {
  const said = sentences.map((sentence) => ` ${normalizeAbsenceName(sentence)} `);
  const parts = names.map(({ name, dates }) => {
    const normal = normalizeAbsenceName(name);
    const saysIt = normal !== "" && said.every((sentence) => namesKind(sentence, normal));
    return [saysIt ? null : name, dates].filter(Boolean).join(" · ");
  });
  const line = [parts.filter(Boolean).join(", "), calledOff ? "Called off" : null]
    .filter(Boolean)
    .join(" · ");
  return line || null;
}

/**
 * Whether a sentence says the absence by its name, as whole words. Every
 * absence is time off, so "off" alone ("You had that week off") says only
 * a day off: "Enjoy your day off!".
 */
function namesKind(sentence: string, normal: string): boolean {
  if (normal === "off") return / days? off /.test(sentence);
  return sentence.includes(` ${normal} `);
}

/** The quiet line for each sentence, so a name is left out only under a sentence that says it. */
export function absenceDetails({
  names,
  sentences,
  calledOff,
}: {
  names: ReadonlyArray<{ name: string; dates: string | null }>;
  sentences: readonly string[];
  calledOff: boolean;
}): Array<string | null> {
  return sentences.map((sentence) => absenceDetail({ names, sentences: [sentence], calledOff }));
}

const KIND_SCENES: Record<AbsenceKind, CalmScene> = {
  free: "other",
  off: "off",
  vacation: "vacation",
  holiday: "holiday",
  timeoff: "pto",
  sick: "sick",
  bereavement: "bereave",
  leave: "leave",
  jury: "other",
  training: "other",
  neutral: "other",
};

/** The pictures a kind of time off deals from, whichever time frame it's told in. */
export const kindScene = (kind: AbsenceKind): CalmScene => KIND_SCENES[kind];

const DAY_MS = 86_400_000;

const daysFrom = (fromDate: string, toDate: string) =>
  Math.round((Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / DAY_MS);

const utcDate = (isoDate: string) => new Date(`${isoDate}T00:00:00Z`);

/** "tomorrow", "Friday" within the week, else "Dec 20", with a space that never breaks. */
export function aheadOn(date: string, todayDate: string): string {
  const days = daysFrom(todayDate, date);
  if (days === 1) return "tomorrow";
  const options: Intl.DateTimeFormatOptions =
    days <= 6 ? { weekday: "long" } : { month: "short", day: "numeric" };
  return utcDate(date)
    .toLocaleDateString("en-US", { ...options, timeZone: "UTC" })
    .replace(/ /g, " ");
}

/** A day or two off that meets a weekend: a Friday, a Monday, or both around it. */
export function isLongWeekend(dates: readonly string[]): boolean {
  if (dates.length === 0 || dates.length > 2) return false;
  const weekdays = dates.map((date) => utcDate(date).getUTCDay());
  return weekdays.every((day) => day === 5 || day === 1);
}

/** When time off ahead begins, from the first of its days. */
export function aheadOf(
  dates: readonly string[],
  todayDate: string,
  starts: boolean,
  happy: boolean,
): Ahead | null {
  const first = [...dates].sort()[0];
  if (!first || first <= todayDate) return null;
  return {
    on: aheadOn(first, todayDate),
    daysUntil: daysFrom(todayDate, first),
    starts,
    longWeekend: happy && isLongWeekend(dates),
  };
}
