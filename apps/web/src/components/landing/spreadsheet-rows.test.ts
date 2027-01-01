import { describe, expect, it } from "vitest";

import heroSchedule from "./hero-schedule.json";
import { COUNTS, ROWS, SHORT_DAYS } from "./spreadsheet-rows";

const TYPED_TIMES: Record<string, string> = { "7-3": "D", "3-11": "E" };
const CALL_OFF = /^C\/O\b/;

/** The shifts a hand-typed cell stands for, as hero-schedule.json writes them. */
function shiftsIn(cell: string): string {
  const [text = ""] = cell.split("~");
  if (CALL_OFF.test(text)) return "S";
  return text
    .split("/")
    .map((part) => {
      const [code = ""] = part.split(" ");
      return code.startsWith("(") ? `s${code.slice(1, -1)}` : (TYPED_TIMES[code] ?? code);
    })
    .join("+");
}

const schedule = Object.values(heroSchedule).map((days) => days.split("|"));

describe("the landing page's spreadsheet", () => {
  it("has the people DubGrid shows beside it, in the same order", () => {
    const initial = (name: string) => name.charAt(0);
    expect(ROWS.map((row) => initial(row.name))).toEqual(Object.keys(heroSchedule).map(initial));
  });

  it("schedules everyone for the same shifts on the same days", () => {
    expect(ROWS.map((row) => row.days.split("|").map(shiftsIn))).toEqual(schedule);
  });

  it("shows what every crossed-out cell said before", () => {
    for (const { days, marks } of ROWS) {
      days.split("|").forEach((cell, day) => {
        const [text = ""] = cell.split("~");
        if (CALL_OFF.test(text)) expect(marks[day]?.was).toBeTruthy();
        expect(marks[day]?.was).not.toBe(text);
      });
    }
  });

  it("swaps one shift for another, never for a day off", () => {
    const kind = (text = "") => /[DE]/.exec(text)?.[0];
    const swaps = ROWS.flatMap((row, index) =>
      Object.entries(row.marks)
        .filter(([, { arrow }]) => arrow === "swap")
        .map(([day]) => [row, ROWS[index + 1]!, Number(day)] as const),
    );
    expect(swaps.length).toBeGreaterThan(0);
    for (const [first, second, day] of swaps) {
      const [mine, theirs] = [first, second].map((row) => ({
        now: kind(row.days.split("|")[day]!.split("~")[0]),
        was: kind(row.marks[day]?.was),
      }));
      expect(mine!.now).toBeTruthy();
      expect(theirs!.now).toBeTruthy();
      expect([mine!.was, theirs!.was]).toEqual([theirs!.now, mine!.now]);
      expect(mine!.now).not.toBe(theirs!.now);
    }
  });

  it("miscounts some days, and gets the ones corrected by pen right", () => {
    const count = (day: number, codes: string[]) =>
      schedule.flatMap((days) => days[day]!.split("+")).filter((code) => codes.includes(code))
        .length;
    const actual = COUNTS.map((_, day) => `${count(day, ["D", "Ds"])}/${count(day, ["E", "Es"])}`);
    const isWrong = ({ typed }: { typed: string }, day: number) =>
      typed.replaceAll(" ", "") !== actual[day];

    expect(COUNTS).toHaveLength(14);
    expect(COUNTS.filter(isWrong).length).toBeGreaterThan(5);
    COUNTS.forEach((entry, day) => {
      if (!entry.fixed) return;
      expect(isWrong(entry, day)).toBe(true);
      expect(entry.fixed.replace(/[?!]$/, "")).toBe(actual[day]);
    });
  });

  it("is short of people on Christmas evening and no other day", () => {
    const count = (day: number, codes: string[]) =>
      schedule.flatMap((days) => days[day]!.split("+")).filter((code) => codes.includes(code))
        .length;
    const short = COUNTS.map((_, day) => day).filter(
      (day) => count(day, ["D", "Ds"]) < 2 || count(day, ["E", "Es"]) < 2,
    );
    expect(short).toEqual(SHORT_DAYS);
  });
});
