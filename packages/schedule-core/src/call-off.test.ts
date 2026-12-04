import { describe, expect, it } from "vitest";
import { callOffStretches, callOffTicks, formatCallOffClock } from "./call-off";

const sick = (startTime: string, endTime: string) => ({ name: "Sick", startTime, endTime });

describe("callOffStretches", () => {
  it("joins a left-early absence to the worked part", () => {
    expect(
      callOffStretches({ startTime: "07:00", endTime: "11:00" }, [sick("11:00", "15:30")]),
    ).toEqual([
      { kind: "worked", name: "Worked", start: 420, end: 660 },
      { kind: "absent", name: "Sick", start: 660, end: 930 },
    ]);
  });

  it("trims a shift stored with its full time", () => {
    expect(
      callOffStretches({ startTime: "07:00", endTime: "15:30" }, [sick("11:00", "15:30")])?.[0],
    ).toEqual({
      kind: "worked",
      name: "Worked",
      start: 420,
      end: 660,
    });
  });

  it("puts an arrived-late absence first", () => {
    expect(
      callOffStretches({ startTime: "09:00", endTime: "15:30" }, [sick("07:00", "09:00")])?.map(
        (s) => s.kind,
      ),
    ).toEqual(["absent", "worked"]);
  });

  it("carries an absence after midnight onto the overnight shift's next day", () => {
    expect(
      callOffStretches({ startTime: "23:00", endTime: "03:00" }, [sick("03:00", "07:00")]),
    ).toEqual([
      { kind: "worked", name: "Worked", start: 1380, end: 1620 },
      { kind: "absent", name: "Sick", start: 1620, end: 1860 },
    ]);
  });

  it("is null without a timed absence", () => {
    expect(callOffStretches({ startTime: "07:00", endTime: "15:30" }, [])).toBeNull();
    expect(callOffStretches({ startTime: "07:00", endTime: "15:30" }, [sick("", "")])).toBeNull();
  });
});

describe("callOffTicks", () => {
  it("names a shared time once, at the seam", () => {
    const stretches = callOffStretches({ startTime: "07:00", endTime: "11:00" }, [
      sick("11:00", "15:30"),
    ])!;
    expect(callOffTicks(stretches)).toEqual([
      { at: 420, align: "start" },
      { at: 660, align: "seam" },
      { at: 930, align: "end" },
    ]);
  });

  it("shows both sides of a break", () => {
    expect(
      callOffTicks([
        { kind: "worked", name: "Worked", start: 420, end: 930 },
        { kind: "absent", name: "Sick", start: 1020, end: 1380 },
      ]),
    ).toEqual([
      { at: 420, align: "start" },
      { at: 930, align: "end" },
      { at: 1020, align: "start" },
      { at: 1380, align: "end" },
    ]);
  });
});

describe("formatCallOffClock", () => {
  it("reads 12-hour time, wrapping past midnight", () => {
    expect(formatCallOffClock(660)).toBe("11:00 AM");
    expect(formatCallOffClock(1440)).toBe("12:00 AM");
    expect(formatCallOffClock(1620)).toBe("3:00 AM");
  });
});
