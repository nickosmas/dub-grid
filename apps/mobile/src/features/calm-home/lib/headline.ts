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
