import { describe, expect, it } from "vitest";
import {
  workLimitSentences,
  workLimitWeeks,
  workLimitDayText,
  workLimitTitle,
} from "./work-limit-text";
import type { WorkLimitBreak } from "./work-limits";

const row: WorkLimitBreak = { limit: "row", days: 6, start: "2026-12-28", end: "2027-01-02" };
const week: WorkLimitBreak = { limit: "week", days: 6, start: "2026-12-27", end: "2027-01-02" };
const hours: WorkLimitBreak = { limit: "hours", hours: 44, start: "2026-12-27", end: "2027-01-02" };

describe("workLimitSentences", () => {
  it("says what each limit is, then its dates", () => {
    expect(workLimitSentences([row])).toEqual([
      { does: "works six days in a row.", when: "Mon, Dec 28 to Sat, Jan 2." },
    ]);
    expect(workLimitSentences([week])).toEqual([
      { does: "works six days in one week.", when: "Week of Sun, Dec 27." },
    ]);
    expect(workLimitSentences([hours])).toEqual([
      { does: "goes into overtime.", when: "44 hours the week of Sun, Dec 27." },
    ]);
  });

  it("speaks to the viewer", () => {
    expect(workLimitSentences([row, hours], true).map((sentence) => sentence.does)).toEqual([
      "work six days in a row.",
      "go into overtime.",
    ]);
  });

  it("drops a week's six days when a run already covers them", () => {
    expect(workLimitSentences([row, week, hours]).map((sentence) => sentence.does)).toEqual([
      "works six days in a row.",
      "goes into overtime.",
    ]);
  });

  it("keeps a week's six days when the run covers only some of them", () => {
    const earlier: WorkLimitBreak = { ...row, start: "2026-12-24", end: "2026-12-29" };
    expect(workLimitSentences([earlier, week])).toHaveLength(2);
  });

  it("names overtime once, with every week", () => {
    const next: WorkLimitBreak = { ...hours, hours: 42.5, start: "2027-01-03", end: "2027-01-09" };
    expect(workLimitSentences([hours, next])).toEqual([
      {
        does: "goes into overtime.",
        when: "44 hours the week of Sun, Dec 27 and 42.5 hours the week of Sun, Jan 3.",
      },
    ]);
  });
});

describe("workLimitWeeks", () => {
  it("gives every week a run reaches, once", () => {
    const across: WorkLimitBreak = { ...row, start: "2026-12-31", end: "2027-01-05" };
    expect(workLimitWeeks([across, week])).toEqual(["2026-12-27", "2027-01-03"]);
  });
});

describe("the warning box's words", () => {
  it("counts people in words up to nine", () => {
    expect([1, 2, 12].map(workLimitTitle)).toEqual([
      "One person to check",
      "Two people to check",
      "12 people to check",
    ]);
  });

  it("shows a day off, a day with no set hours, and hours without trailing zeros", () => {
    expect([null, 0, 8, 8.25].map((hours) => workLimitDayText(hours).shown)).toEqual([
      "Off",
      "On",
      "8 h",
      "8.25 h",
    ]);
  });
});
