import type { Holiday } from "@dubgrid/domain";
import { isHappyReading, normalizeAbsenceName, readAbsenceName } from "./absence-name";
import type { AbsenceReading } from "./absence-name";

export type Headline = {
  headline: string;
  line: string | null;
  reading: AbsenceReading;
};

const isLight = (reading: AbsenceReading) => isHappyReading(reading) || reading === "plain";

/** Says a headline to someone: "Enjoy your vacation, Nico!" */
export function addressHeadline(headline: string, firstName: string | null): string {
  const name = firstName?.trim();
  if (!name) return headline;
  return headline.endsWith("!") ? `${headline.slice(0, -1)}, ${name}!` : `${headline}, ${name}`;
}

const IN_SERVICE = /training|orientation|inservice|in service/;

/** The headline for an absence that keeps someone off all day, or for several days. */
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
  const reading = readAbsenceName(name);
  const isRun = until != null;
  const readings = names.map(readAbsenceName);
  const through = until ? `through ${until}` : "today";
  const noShift = isRun ? `No shifts ${through}` : "No shift today";
  const off = `You're off ${through}`;
  // A day among them that isn't happy keeps the whole headline quiet.
  const enjoy = (what: string) =>
    !calledOff && readings.every(isLight) ? `Enjoy your ${what}!` : calledOff ? off : noShift;

  const headlines: Record<AbsenceReading, string> = {
    none: calledOff || isRun ? noShift : "You're free today",
    unknown: noShift,
    bereavement: "Take the time you need",
    leave: "You're on leave",
    sick: isRun ? "Take care" : "Take care today",
    jury: isRun ? "You have jury duty" : "You have jury duty today",
    training: IN_SERVICE.test(normalizeAbsenceName(name))
      ? `You're in training${isRun ? "" : " today"}`
      : noShift,
    plain: readings.every(isLight) ? off : noShift,
    vacation: enjoy("vacation"),
    holiday: enjoy("holiday"),
    off: enjoy(isRun ? "days off" : "day off"),
  };
  const headline = onHoliday(headlines[reading], reading, holiday);
  const saysIt =
    (reading === "off" && headline.startsWith("Enjoy")) ||
    (normalizeAbsenceName(name) !== "" &&
      normalizeAbsenceName(headline).includes(normalizeAbsenceName(name)));
  const shownName = saysIt ? null : name;
  const line = calledOff
    ? [shownName, "Your call-off was approved."].filter(Boolean).join(". ")
    : [shownName, dates].filter(Boolean).join(" · ");
  return { headline, line: line || null, reading };
}

/**
 * A happy day, or a free one, says the holiday instead ("Enjoy a merry little Christmas!"),
 * and a sick day wishes care through it; every other day stays as it reads.
 */
function onHoliday(
  headline: string,
  reading: AbsenceReading,
  holiday: Pick<Holiday, "enjoy" | "gentle"> | null,
): string {
  if (!holiday) return headline;
  if (headline.startsWith("Enjoy") || headline === "You're free today") return holiday.enjoy;
  if (reading === "sick" && holiday.gentle) return `Take care ${holiday.gentle}`;
  return headline;
}

/** The headline once someone has left a shift early, for the absence that covers the rest. */
export function leftEarlyHeadline(name: string, from: string): Headline {
  const reading = readAbsenceName(name);
  const headlines: Partial<Record<AbsenceReading, string>> = {
    bereavement: "Take the time you need",
    leave: "You're on leave",
    sick: "Take care today",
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
