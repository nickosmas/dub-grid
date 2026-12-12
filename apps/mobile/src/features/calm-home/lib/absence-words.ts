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
    const lines: Record<AbsenceKind, Lines> = {
      free: [
        `You were free ${when}`,
        `You had ${when} to yourself`,
        `Nothing was on your schedule ${when}`,
      ],
      off: [
        `You had ${when} off`,
        "Hope the rest did you good",
        `You had time to yourself ${when}`,
      ],
      vacation: [
        `You were on vacation ${when}`,
        "Hope your vacation was a good one",
        "Hope the time away did you good",
      ],
      holiday: [`You were off for the holiday ${when}`, "Hope the holiday was a good one"],
      timeoff: [`You were off ${when}`, "Hope the time off did you good"],
      sick: [`You were out sick ${when}`, "Hope you're feeling better"],
      bereavement: ["You took the time you needed", "That time was set aside for you"],
      leave: [`You were on leave ${when}`, `You were away on leave ${when}`],
      jury: [`You had jury duty ${when}`, `You were called for jury duty ${when}`],
      training: [`You were in training ${when}`, `You spent time learning ${when}`],
      neutral: [`No shifts ${when}`],
    };
    return lines[kind];
  }
  const lines: Record<AbsenceKind, Lines> = {
    free: ["You were free", "You had the day free", "Nothing was on your schedule"],
    off: ["You had the day to yourself", "Hope the rest did you good", "That day was all yours"],
    vacation: [
      "Hope your vacation was a good one",
      "You were on vacation",
      "Hope the time away did you good",
    ],
    holiday: ["Hope the holiday was a good one", "You had the holiday off"],
    timeoff: [
      "You took the day for yourself",
      "You had the day off",
      "Hope the time off did you good",
    ],
    sick: ["You were out sick", "Hope you're feeling better", "You took time to get well"],
    bereavement: ["You took the time you needed", "That time was set aside for you"],
    leave: ["You were on leave", "You were away on leave"],
    jury: ["You had jury duty", "You were called for jury duty"],
    training: ["You were in training", "A day of learning"],
    neutral: ["No shift that day"],
  };
  return lines[kind];
}

function present({ kind, span }: WordsInput): Lines {
  if (span.unit === "week") {
    const { when } = span;
    return kind === "free"
      ? [
          `You're free ${when}`,
          `${capitalize(when)} is all yours`,
          `Nothing on your schedule ${when}`,
        ]
      : [`No shifts ${when}`];
  }
  if (span.unit === "run") {
    const through = `through ${span.until}`;
    const lines: Record<AbsenceKind, Lines> = {
      free: [`No shifts ${through}`],
      off: ["Enjoy your days off!", `All yours ${through}`, `You're off ${through}`],
      vacation: ["Enjoy your vacation!", `You're on vacation ${through}`, `Vacation ${through}`],
      holiday: ["Enjoy your holiday!", `You're off ${through}`],
      timeoff: [`You're off ${through}`, `All yours ${through}`],
      sick: ["Take care", `Rest up ${through}`, "Go easy on yourself"],
      bereavement: ["Take the time you need", "Be gentle with yourself"],
      leave: ["You're on leave", `You're on leave ${through}`],
      jury: ["You have jury duty", `Jury duty ${through}`],
      training: ["You're in training", `Training ${through}`],
      neutral: [`No shifts ${through}`],
    };
    return lines[kind];
  }
  const lines: Record<AbsenceKind, Lines> = {
    free: ["You're free today", "Today is all yours", "Nothing on your schedule today"],
    off: ["Enjoy your day off!", "Today is all yours", "A day just for you"],
    vacation: ["Enjoy your vacation!", "You're on vacation", "Make the most of your vacation"],
    holiday: ["Enjoy your holiday!", "You have the holiday off"],
    timeoff: ["You're off today", "Today is yours"],
    sick: ["Take care today", "Rest up today", "Go easy on yourself today"],
    bereavement: ["Take the time you need", "Be gentle with yourself"],
    leave: ["You're on leave", "You're away on leave"],
    jury: ["You have jury duty today", "Jury duty today"],
    training: ["You're in training today", "Training day", "A day of learning"],
    neutral: ["No shift today"],
  };
  return lines[kind];
}

function future({ kind, span, ahead }: WordsInput): Lines {
  const on = ahead?.on ?? null;
  const count = ahead && ahead.daysUntil >= 2 ? String(ahead.daysUntil) : null;
  const starts = Boolean(ahead?.starts && on);
  const dayOf = (what: string) => (ahead?.dayOf ? `Day ${ahead.dayOf} of your ${what}` : null);
  const longWeekend = ahead?.longWeekend ? "Coming up: a long weekend" : null;
  if (span.unit === "week") {
    const { when, days } = span;
    const dayOff = plural(days, "day");
    const lines: Record<AbsenceKind, Lines> = {
      free: [
        `You're free ${when}`,
        `${capitalize(when)} is all yours`,
        `Nothing on your schedule ${when}`,
      ],
      off: [
        `Enjoy your ${dayOff} off!`,
        longWeekend,
        count && `${count} days until your ${dayOff} off`,
        `Time to yourself ${when}`,
      ],
      vacation: [
        "Enjoy your vacation!",
        starts && `Vacation starts ${on}`,
        count && `${count} days until your vacation`,
        `You'll be on vacation ${when}`,
      ],
      holiday: ["Enjoy your holiday!", `You have the holiday off ${when}`],
      timeoff: [
        `You're off ${when}`,
        longWeekend,
        starts && `Time off starts ${on}`,
        count && `${count} days until your time off`,
      ],
      sick: ["Take care", `Time set aside ${when}`],
      bereavement: ["Take the time you need", `Time set aside ${when}`],
      leave: [`You're on leave ${when}`, starts && `Your leave starts ${on}`],
      jury: [`You have jury duty ${when}`, `Jury duty ${when}`],
      training: [`You're in training ${when}`, `Training ${when}`],
      neutral: [`No shifts ${when}`],
    };
    return lines[kind];
  }
  const day = on ? onDay(on) : "that day";
  const lines: Record<AbsenceKind, Lines> = {
    free: [
      `You're free ${day}`,
      on && `${capitalize(on)} is all yours`,
      `Nothing on your schedule ${day}`,
    ],
    off: [
      `A day to yourself ${day}`,
      longWeekend,
      count && `${count} days until your day off`,
      on && `Your day off is ${on}`,
    ],
    vacation: starts
      ? [`Vacation starts ${on}`, longWeekend, count && `${count} days until your vacation`]
      : [dayOf("vacation"), `You'll be on vacation ${day}`],
    holiday: [`You have the holiday off ${day}`, count && `${count} days until the holiday`],
    timeoff: starts
      ? [`Time off starts ${on}`, longWeekend, count && `${count} days until your time off`]
      : [dayOf("time off"), `You're off ${day}`],
    sick: [`Time set aside ${day}`, "Time set aside for your health"],
    bereavement: [`Time set aside ${day}`, "Take the time you need"],
    leave: starts
      ? [`Your leave starts ${on}`, `You'll be on leave ${day}`]
      : [dayOf("leave"), `You'll be on leave ${day}`],
    jury: [`Jury duty ${day}`, `You have jury duty ${day}`],
    training: [`Training ${day}`, `You'll be in training ${day}`],
    neutral: [`No shift ${day}`],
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
    if (isHappyKind(kind) || kind === "free") return [holiday.enjoy];
    if (kind === "sick" && holiday.gentle) return [`Take care ${holiday.gentle}`];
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
  if (lines.length === 0) return "";
  let hash = Math.floor(deal) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b) >>> 0;
  hash = (hash ^ (hash >>> 16)) >>> 0;
  return lines[hash % lines.length]!;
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
  const said = sentences.map(normalizeAbsenceName);
  const parts = names.map(({ name, dates }) => {
    const normal = normalizeAbsenceName(name);
    const saysIt = normal !== "" && said.every((sentence) => sentence.includes(normal));
    return [saysIt ? null : name, dates].filter(Boolean).join(" · ");
  });
  const line = [parts.filter(Boolean).join(", "), calledOff ? "Called off" : null]
    .filter(Boolean)
    .join(" · ");
  return line || null;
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
