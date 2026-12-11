import { isHappyReading, normalizeAbsenceName, readAbsenceName } from "./absence-name";
import type { AbsenceReading } from "./absence-name";

export type Headline = {
  headline: string;
  line: string | null;
  /** The days it covers, "Dec 10 - 13", for a page that shows the week; null for one day. */
  dates: string | null;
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
}: {
  /** Each day's absence, today first; "" for a day with nothing scheduled. */
  names: readonly string[];
  /** How the last of several days reads ("Sunday"); null for today alone. */
  until: string | null;
  /** The days the first absence covers, "Dec 10 - 13"; null for today alone. */
  dates: string | null;
  calledOff: boolean;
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
  const headline = headlines[reading];
  const saysIt =
    (reading === "off" && headline.startsWith("Enjoy")) ||
    (normalizeAbsenceName(name) !== "" &&
      normalizeAbsenceName(headline).includes(normalizeAbsenceName(name)));
  const shownName = saysIt ? null : name;
  const line = calledOff
    ? [shownName, "Your call-off was approved."].filter(Boolean).join(". ")
    : shownName;
  return { headline, line: line || null, dates: calledOff ? null : dates, reading };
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
    dates: null,
    reading,
  };
}
