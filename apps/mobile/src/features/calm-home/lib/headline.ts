import type { Holiday } from "@dubgrid/domain";
import { readAbsenceName } from "./absence-name";
import type { AbsenceReading } from "./absence-name";
import { absenceDetails, absenceKind, calmLines } from "./absence-words";

export type Headline = {
  /** The plainest of `headlines`. */
  headline: string;
  /** Every sentence that may be dealt, one each time the page opens. */
  headlines?: readonly string[];
  /** The plainest headline's quiet line. */
  line: string | null;
  /** The quiet line under each of `headlines`, which says what that sentence doesn't. */
  lines?: ReadonlyArray<string | null>;
  reading: AbsenceReading;
};

/**
 * Says a wish to someone: "Enjoy your vacation, Nico!". Only a wish takes the
 * name; on a plain statement every visit it reads stilted.
 */
export function addressHeadline(headline: string, firstName: string | null): string {
  const name = firstName?.trim();
  if (!name || !headline.endsWith("!")) return headline;
  return `${headline.slice(0, -1)}, ${name}!`;
}

/** Today's headline for an absence that keeps someone off all day, or for several days. */
export function absenceHeadline({
  names,
  until,
  dates,
  calledOff,
  holiday = null,
}: {
  /** Each day's absence, today first; "" for a day with nothing scheduled. */
  names: readonly string[];
  /** How the last of several days reads ("Sunday"); null for today alone. */
  until: string | null;
  /** The days the first absence covers, "Dec 10 - 13"; null when that is today alone. */
  dates: string | null;
  calledOff: boolean;
  /** The day today is worth a word for, which a happy or sick day says. */
  holiday?: Pick<Holiday, "enjoy" | "gentle"> | null;
}): Headline {
  const name = names[0] ?? "";
  const kind = absenceKind(names, calledOff);
  const headlines = calmLines({
    kind,
    frame: "present",
    span: until ? { unit: "run", until } : { unit: "day" },
    holiday,
  });
  const lines = absenceDetails({
    names: name ? [{ name, dates }] : [],
    sentences: headlines,
    calledOff,
  });
  return {
    headline: headlines[0]!,
    headlines,
    line: lines[0] ?? null,
    lines,
    reading: readAbsenceName(name),
  };
}

/** The headline once someone has left a shift early, for the absence that covers the rest. */
export function leftEarlyHeadline(name: string, from: string): Headline {
  const reading = readAbsenceName(name);
  const headlines: Partial<Record<AbsenceReading, string>> = {
    bereavement: "No more shifts today",
    leave: "You're on leave",
    sick: "No more shifts today",
    jury: "You have jury duty today",
    training: "You're in training today",
    unknown: "No more shifts today",
    none: "No more shifts today",
  };
  return {
    headline: headlines[reading] ?? "You're done for today",
    line: `${name} from ${from}`,
    reading,
  };
}

/**
 * Every sentence for the rest of a day whose work is done: a free today, in
 * its voice, with a holiday's wish when today is one.
 */
const WORK_DONE = [
  "You're done for today",
  "That's a wrap for today",
  "Shift done, the rest of the day is yours",
  "All done for today",
  "Off the clock for today",
  "Your work today is done",
  "The rest of today is yours",
];

/** The headline once today's last shift has ended. */
export function workDoneHeadline({
  endedAt,
  shifts,
  holiday = null,
}: {
  /** When the last shift ended, "3:30 PM". */
  endedAt: string;
  /** How many shifts today held. */
  shifts: number;
  holiday?: Pick<Holiday, "enjoy"> | null;
}): Headline {
  const headlines = holiday ? [holiday.enjoy] : WORK_DONE;
  const line = `Your ${shifts > 1 ? "last shift" : "shift"} ended at ${endedAt}`;
  return {
    headline: headlines[0]!,
    headlines,
    line,
    lines: headlines.map(() => line),
    reading: "none",
  };
}
