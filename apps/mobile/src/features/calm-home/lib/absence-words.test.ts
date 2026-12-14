import { describe, expect, it } from "vitest";
import {
  absenceDetail,
  absenceKind,
  aheadOn,
  calmLines,
  dealLine,
  dealSaid,
  isLongWeekend,
  timeFrame,
  type AbsenceKind,
  type Span,
  type TimeFrame,
} from "./absence-words";

const TODAY = "2026-12-12"; // a Saturday

describe("absenceKind", () => {
  it.each<[string, AbsenceKind]>([
    ["Off", "off"],
    ["OFF", "off"],
    ["Day off", "off"],
    ["Regular Day Off", "off"],
    ["RDO", "off"],
    ["Vacation", "vacation"],
    ["Thanksgiving", "holiday"],
    ["PTO", "timeoff"],
    ["Personal", "timeoff"],
    ["Sick", "sick"],
    ["Bereavement", "bereavement"],
    ["FMLA", "leave"],
    ["Jury Duty", "jury"],
    ["In-Service Training", "training"],
    ["CME", "neutral"],
    ["Blue Day", "neutral"],
    ["Vacation Denied", "neutral"],
    ["", "free"],
  ])("reads %s as %s", (name, kind) => {
    expect(absenceKind([name], false)).toBe(kind);
  });

  it("keeps a call-off from being cheered, but not from being a sick day", () => {
    expect(absenceKind(["Vacation"], true)).toBe("neutral");
    expect(absenceKind([""], true)).toBe("neutral");
    expect(absenceKind(["Sick"], true)).toBe("sick");
  });

  it("is light only when every name beside it is", () => {
    expect(absenceKind(["Off", "Vacation"], false)).toBe("off");
    expect(absenceKind(["Off", "Bereavement"], false)).toBe("neutral");
  });
});

describe("timeFrame", () => {
  it("looks back, is in the moment, or looks ahead; a span holding today is the moment", () => {
    expect(timeFrame({ startDate: "2026-12-11", endDate: "2026-12-11" }, TODAY)).toBe("past");
    expect(timeFrame({ startDate: TODAY, endDate: TODAY }, TODAY)).toBe("present");
    expect(timeFrame({ startDate: "2026-12-06", endDate: TODAY }, TODAY)).toBe("present");
    expect(timeFrame({ startDate: "2026-12-13", endDate: "2026-12-19" }, TODAY)).toBe("future");
  });
});

const KINDS: AbsenceKind[] = [
  "free",
  "off",
  "vacation",
  "holiday",
  "timeoff",
  "sick",
  "bereavement",
  "leave",
  "jury",
  "training",
  "neutral",
];
const FRAMES: TimeFrame[] = ["past", "present", "future"];
const SPANS: Span[] = [
  { unit: "day" },
  { unit: "run", until: "Sunday" },
  { unit: "week", when: "next week", days: 3 },
];
const AHEAD = { on: "Friday", daysUntil: 6, starts: true, longWeekend: true };

const linesFor = (kind: AbsenceKind, frame: TimeFrame, span: Span) =>
  calmLines({ kind, frame, span, ahead: frame === "future" ? AHEAD : null });

describe("calmLines", () => {
  it("gives every kind several lines in each frame, and its own voice in each", () => {
    for (const kind of ["off", "vacation", "timeoff", "sick"] as const) {
      const said = FRAMES.map((frame) => linesFor(kind, frame, { unit: "day" }));
      for (const lines of said) expect(lines.length).toBeGreaterThan(1);
      expect(new Set(said.map((lines) => lines[0])).size).toBe(3);
    }
  });

  it("has plenty to say about every kind of time off, in every frame, never twice", () => {
    for (const kind of KINDS.filter((kind) => kind !== "neutral")) {
      for (const frame of FRAMES) {
        for (const span of SPANS) {
          const lines = linesFor(kind, frame, span);
          expect(lines.length, `${kind} ${frame} ${span.unit}`).toBeGreaterThanOrEqual(3);
          expect(new Set(lines).size).toBe(lines.length);
        }
      }
    }
    expect(linesFor("neutral", "present", { unit: "day" }).length).toBeGreaterThan(1);
  });

  it("jokes about light time off, never about sickness, grief, leave or a day it can't read", () => {
    const JOKE = /couch|snooze|plot twist|soup|sunscreen|leftovers|agenda|leveled|nap|order in/i;
    expect(linesFor("off", "present", { unit: "day" }).some((line) => JOKE.test(line))).toBe(true);
    for (const kind of ["sick", "bereavement", "leave", "neutral"] as const) {
      for (const frame of FRAMES) {
        for (const span of SPANS) {
          for (const line of linesFor(kind, frame, span)) expect(line).not.toMatch(JOKE);
        }
      }
    }
  });

  it("looks back warmly", () => {
    expect(linesFor("off", "past", { unit: "day" })).toContain("You had the day to yourself");
    expect(linesFor("off", "past", { unit: "day" })).toContain("Hope the rest did you good");
  });

  it("looks ahead, counting the days and spotting a long weekend", () => {
    expect(linesFor("vacation", "future", { unit: "day" })).toEqual([
      "Vacation starts Friday",
      "Coming up: a long weekend",
      "6 days until your vacation",
      "Your vacation begins on Friday",
      "Vacation countdown: 6 days",
      "Vacation is on the horizon",
      "Time to find your sunglasses",
      "Start practicing your out-of-office",
    ]);
    expect(linesFor("sick", "future", { unit: "day" })[0]).toBe("You're out on Friday");
  });

  it("never says back or an em dash, and is glad only about happy time off", () => {
    for (const kind of KINDS) {
      for (const frame of FRAMES) {
        for (const span of SPANS) {
          for (const line of linesFor(kind, frame, span)) {
            expect(line).not.toMatch(/\bback\b|—/i);
            expect(line.endsWith("!")).toBe(line.startsWith("Enjoy"));
            if (line.startsWith("Enjoy")) {
              expect(["off", "vacation", "holiday"]).toContain(kind);
              expect(frame).not.toBe("past");
            }
          }
        }
      }
    }
  });

  it("lets a holiday to come take over a happy time or a free today, never a sick one", () => {
    const holiday = { enjoy: "Enjoy a merry little Christmas!", gentle: "this Christmas" };
    const day: Span = { unit: "day" };
    expect(calmLines({ kind: "vacation", frame: "present", span: day, holiday })).toEqual([
      holiday.enjoy,
    ]);
    expect(calmLines({ kind: "free", frame: "present", span: day, holiday })).toEqual([
      holiday.enjoy,
    ]);
    // A day ahead with nothing scheduled yet may still fill.
    expect(calmLines({ kind: "free", frame: "future", span: day, holiday })[0]).toBe(
      "Nothing scheduled that day yet",
    );
    expect(calmLines({ kind: "sick", frame: "present", span: day, holiday })[0]).toBe(
      "You're out today",
    );
    expect(calmLines({ kind: "vacation", frame: "past", span: day, holiday })[0]).toBe(
      "Hope your vacation was a good one",
    );
  });
});

describe("dealLine", () => {
  it("deals the quiet line that belongs to the sentence it deals", () => {
    const said = {
      headline: "Enjoy your day off!",
      headlines: ["Enjoy your day off!", "Today is all yours"],
      line: null,
      lines: [null, "Off"],
    };
    const dealt = Array.from({ length: 12 }, (_, deal) => dealSaid(said, deal));
    for (const { headline, line } of dealt) {
      expect(line).toBe(headline === "Today is all yours" ? "Off" : null);
    }
    expect(new Set(dealt.map(({ headline }) => headline)).size).toBe(2);
    expect(dealSaid({ headline: "You're away", line: "Until Dec 20" }, 5)).toEqual({
      headline: "You're away",
      line: "Until Dec 20",
    });
  });

  it("reaches every line, however far the deal moves between visits", () => {
    const lines = ["a", "b", "c"];
    for (const step of [1, 2, 3]) {
      const dealt = new Set(Array.from({ length: 12 }, (_, at) => dealLine(lines, at * step)));
      expect(dealt).toEqual(new Set(lines));
    }
    const two = new Set(Array.from({ length: 12 }, (_, at) => dealLine(["a", "b"], at * 2)));
    expect(two).toEqual(new Set(["a", "b"]));
  });
});

describe("absenceDetail", () => {
  it("names the absence as the organization spells it, unless every sentence says it", () => {
    expect(
      absenceDetail({
        names: [{ name: "Off", dates: "Oct 26 - 27" }],
        sentences: ["You had the day to yourself", "Hope the rest did you good"],
        calledOff: false,
      }),
    ).toBe("Off · Oct 26 - 27");
    expect(
      absenceDetail({
        names: [{ name: "Vacation", dates: "Dec 14 - 18" }],
        sentences: ["Enjoy your vacation!", "You'll be on vacation next week"],
        calledOff: false,
      }),
    ).toBe("Dec 14 - 18");
  });

  it("names a day off unless the sentence says a day off, since every absence is off", () => {
    const off = (sentence: string) =>
      absenceDetail({
        names: [{ name: "Off", dates: "Nov 29 - Dec 1" }],
        sentences: [sentence],
        calledOff: false,
      });
    expect(off("You had that week off")).toBe("Off · Nov 29 - Dec 1");
    expect(off("Enjoy your days off!")).toBe("Nov 29 - Dec 1");
    expect(off("Enjoy your day off!")).toBe("Nov 29 - Dec 1");
    expect(
      absenceDetail({
        names: [{ name: "Ill", dates: null }],
        sentences: ["You will be out"],
        calledOff: false,
      }),
    ).toBe("Ill");
  });

  it("says a call-off, and nothing at all when there's nothing to add", () => {
    expect(
      absenceDetail({
        names: [{ name: "Sick", dates: null }],
        sentences: ["Take care"],
        calledOff: true,
      }),
    ).toBe("Sick · Called off");
    expect(absenceDetail({ names: [], sentences: ["You're free today"], calledOff: false })).toBe(
      null,
    );
  });
});

describe("aheadOn", () => {
  it("says tomorrow, the weekday within a week, else the date", () => {
    expect(aheadOn("2026-12-13", TODAY)).toBe("tomorrow");
    expect(aheadOn("2026-12-18", TODAY)).toBe("Friday");
    expect(aheadOn("2026-12-21", TODAY)).toBe("Dec 21");
  });
});

describe("isLongWeekend", () => {
  it("is a Friday or a Monday off, or both, and nothing longer", () => {
    expect(isLongWeekend(["2026-12-18"])).toBe(true);
    expect(isLongWeekend(["2026-12-21"])).toBe(true);
    expect(isLongWeekend(["2026-12-16"])).toBe(false);
    expect(isLongWeekend(["2026-12-17", "2026-12-18"])).toBe(false);
  });
});
