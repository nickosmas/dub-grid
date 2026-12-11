import { describe, expect, it } from "vitest";
import { addressHeadline, absenceHeadline, leftEarlyHeadline } from "./headline";

const today = (name: string, calledOff = false) =>
  absenceHeadline({ names: [name], until: null, dates: null, calledOff });
const run = (names: string[], dates = "Dec 10 - 13") =>
  absenceHeadline({ names, until: "Sunday", dates, calledOff: false });

describe("absenceHeadline", () => {
  it.each([
    ["Off", "Enjoy your day off!", null],
    ["Vacation", "Enjoy your vacation!", null],
    ["Thanksgiving", "Enjoy your holiday!", "Thanksgiving"],
    ["Paid Time Off", "You're off today", "Paid Time Off"],
    ["Sick", "Take care today", "Sick"],
    ["Bereavement", "Take the time you need", "Bereavement"],
    ["FMLA", "You're on leave", "FMLA"],
    ["Jury Duty", "You have jury duty today", null],
    ["Training", "You're in training today", null],
    ["CME", "No shift today", "CME"],
    ["Volunteer Day", "No shift today", "Volunteer Day"],
    ["", "You're free today", null],
  ])("reads %s", (name, headline, line) => {
    expect(today(name)).toMatchObject({ headline, line });
  });

  it("speaks for several days", () => {
    expect(run(["Off", "Off"])).toMatchObject({
      headline: "Enjoy your days off!",
      line: null,
      dates: "Dec 10 - 13",
    });
    expect(run(["PTO", "PTO"])).toMatchObject({
      headline: "You're off through Sunday",
      line: "PTO",
      dates: "Dec 10 - 13",
    });
    expect(run(["Vacation", "Off"], "Dec 10")).toMatchObject({
      headline: "Enjoy your vacation!",
      line: null,
      dates: "Dec 10",
    });
  });

  it("stays quiet when any day isn't a happy one", () => {
    expect(run(["Off", "Bereavement"], "Dec 10")).toMatchObject({
      headline: "No shifts through Sunday",
      line: "Off",
      dates: "Dec 10",
    });
  });

  it("never says Enjoy about a shift someone called off", () => {
    expect(today("Vacation", true)).toMatchObject({
      headline: "You're off today",
      line: "Vacation. Your call-off was approved.",
    });
    expect(today("Sick", true)).toMatchObject({
      headline: "Take care today",
      line: "Sick. Your call-off was approved.",
    });
    expect(today("", true)).toMatchObject({
      headline: "No shift today",
      line: "Your call-off was approved.",
    });
  });

  it("uses an exclamation mark only for Enjoy", () => {
    for (const name of ["Off", "Vacation", "Holiday", "PTO", "Sick", "FMLA", "X", ""]) {
      const { headline } = today(name);
      expect(headline.endsWith("!")).toBe(headline.startsWith("Enjoy"));
    }
  });
});

describe("leftEarlyHeadline", () => {
  it("names the absence and when it started", () => {
    expect(leftEarlyHeadline("Sick", "11:00 AM")).toEqual({
      headline: "Take care today",
      line: "Sick from 11:00 AM",
      dates: null,
      reading: "sick",
    });
    expect(leftEarlyHeadline("Personal", "11:00 AM").headline).toBe("You're done for today");
    expect(leftEarlyHeadline("Blue Day", "11:00 AM").headline).toBe("No more shifts today");
    expect(leftEarlyHeadline("Funeral", "11:00 AM").headline).toBe("Take the time you need");
  });
});

describe("addressHeadline", () => {
  it("ends with the name, keeping the headline's own mark", () => {
    expect(addressHeadline("Enjoy your vacation!", "Nico")).toBe("Enjoy your vacation, Nico!");
    expect(addressHeadline("You're free today", "Nico")).toBe("You're free today, Nico");
  });

  it("stands alone with no name", () => {
    expect(addressHeadline("You're free today", null)).toBe("You're free today");
    expect(addressHeadline("Enjoy your vacation!", " ")).toBe("Enjoy your vacation!");
  });
});
