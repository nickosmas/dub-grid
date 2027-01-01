import { describe, expect, it } from "vitest";

import {
  defaultPrintChoice,
  formatPrintedAt,
  formatPrintRange,
  printDateChoices,
  PRINT_ALL_DATES,
} from "./print-dates";

const day = (year: number, month: number, date: number) => new Date(year, month - 1, date);

describe("formatPrintRange", () => {
  it("names the month and year again only where they change", () => {
    expect(formatPrintRange(day(2026, 10, 18), day(2026, 10, 31))).toBe("Oct 18 - 31, 2026");
    expect(formatPrintRange(day(2026, 10, 25), day(2026, 11, 7))).toBe("Oct 25 - Nov 7, 2026");
    expect(formatPrintRange(day(2026, 12, 27), day(2027, 1, 9))).toBe("Dec 27, 2026 - Jan 9, 2027");
  });
});

describe("formatPrintedAt", () => {
  it("reads in the organization's time zone", () => {
    const at = new Date("2027-01-01T02:05:00Z");
    expect(formatPrintedAt(at, "America/Los_Angeles")).toBe("Dec 31, 2026, 6:05 PM");
    expect(formatPrintedAt(at, "America/New_York")).toBe("Dec 31, 2026, 9:05 PM");
  });
});

describe("printDateChoices", () => {
  it("offers the period on screen alone when it is the one to print", () => {
    const choices = printDateChoices({
      viewSpan: 2,
      viewStart: day(2026, 10, 18),
      spanWeeks: 2,
    });
    expect(choices.map((choice) => choice.label)).toEqual(["Oct 18 - 31, 2026"]);
  });

  it("offers either week of two, or both", () => {
    const choices = printDateChoices({
      viewSpan: 2,
      viewStart: day(2026, 10, 18),
      spanWeeks: 1,
    });
    expect(choices.map((choice) => choice.label)).toEqual([
      "Oct 18 - 24, 2026",
      "Oct 25 - 31, 2026",
      "Both weeks",
    ]);
    expect(choices[2].starts).toEqual(["2026-10-18", "2026-10-25"]);
  });

  it("prints a week on screen as the pay period that holds it", () => {
    const week = { viewSpan: 1 as const, viewStart: day(2026, 10, 25), spanWeeks: 2 as const };
    expect(
      printDateChoices({ ...week, payPeriodStartDate: "2026-10-18" }).map((c) => c.value),
    ).toEqual(["2026-10-18"]);
    expect(printDateChoices(week).map((c) => c.value)).toEqual(["2026-10-25"]);
  });

  it("covers every day of a month on screen", () => {
    for (const spanWeeks of [1, 2] as const) {
      const choices = printDateChoices({
        viewSpan: "month",
        viewStart: day(2026, 10, 1),
        spanWeeks,
      });
      const all = choices.at(-1)!;
      expect(all.value).toBe(PRINT_ALL_DATES);
      expect(all.label).toBe("All of October");
      expect(all.starts[0] <= "2026-10-01").toBe(true);
      const last = new Date(`${all.starts.at(-1)}T00:00:00`);
      last.setDate(last.getDate() + spanWeeks * 7 - 1);
      expect(last >= day(2026, 10, 31)).toBe(true);
    }
  });
});

describe("defaultPrintChoice", () => {
  const choices = printDateChoices({
    viewSpan: "month",
    viewStart: day(2026, 10, 1),
    spanWeeks: 1,
  });

  it("opens on the week holding today, or the first", () => {
    expect(defaultPrintChoice(choices, 1, "2026-10-21").value).toBe("2026-10-18");
    expect(defaultPrintChoice(choices, 1, "2026-12-31").value).toBe(choices[0].value);
  });
});
