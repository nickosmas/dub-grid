import { describe, expect, it } from "vitest";

import heroSchedule from "./hero-schedule.json";
import { COUNT_CELLS, ROWS } from "./spreadsheet-rows";

const TYPED_TIMES: Record<string, string> = { "7-3": "D", "3-11": "E" };

/** The shifts a hand-typed cell stands for, as hero-schedule.json writes them. */
function shiftsIn(cell: string): string {
  const [text = ""] = cell.split("~");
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

  it("counts the same day and evening staff", () => {
    const count = (day: number, codes: string[]) =>
      schedule.flatMap((days) => days[day]!.split("+")).filter((code) => codes.includes(code))
        .length;
    expect(COUNT_CELLS).toEqual(
      COUNT_CELLS.map((_, day) => `${count(day, ["D", "Ds"])} / ${count(day, ["E", "Es"])}`),
    );
    expect(COUNT_CELLS).toHaveLength(14);
  });
});
