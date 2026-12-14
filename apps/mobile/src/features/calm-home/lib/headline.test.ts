import { describe, expect, it } from "vitest";
import { addressHeadline, absenceHeadline, leftEarlyHeadline } from "./headline";

const today = (name: string, calledOff = false) =>
  absenceHeadline({ names: [name], until: null, dates: null, calledOff });
const run = (names: string[], dates: string | null = "Dec 10 - 13") =>
  absenceHeadline({ names, until: "Sunday", dates, calledOff: false });

describe("absenceHeadline", () => {
  it.each([
    ["Off", "Enjoy your day off!", "Off"],
    ["Vacation", "Enjoy your vacation!", "Vacation"],
    ["Thanksgiving", "Enjoy your holiday!", "Thanksgiving"],
    ["Paid Time Off", "You're off today", "Paid Time Off"],
    ["Sick", "You're out today", "Sick"],
    ["Bereavement", "You're off today", "Bereavement"],
    ["FMLA", "You're on leave", "FMLA"],
    ["Jury Duty", "You have jury duty today", "Jury Duty"],
    ["Training", "You're in training today", "Training"],
    ["CME", "No shift today", "CME"],
    ["Volunteer Day", "No shift today", "Volunteer Day"],
    ["", "You have the whole day free", "Unscheduled"],
  ])("reads %s", (name, headline, line) => {
    expect(today(name)).toMatchObject({ headline, line });
  });

  it("speaks for several days", () => {
    expect(run(["Off", "Off"])).toMatchObject({
      headline: "Enjoy your days off!",
      headlines: expect.arrayContaining(["All yours through Sunday", "You're off through Sunday"]),
      line: "Off · Dec 10 - 13",
    });
    expect(run(["PTO", "PTO"])).toMatchObject({
      headline: "You're off through Sunday",
      line: "PTO · Dec 10 - 13",
    });
    expect(run(["Vacation", "Off"], null)).toMatchObject({
      headline: "Enjoy your vacation!",
      line: "Vacation",
    });
  });

  it("stays quiet when any day isn't a happy one", () => {
    expect(run(["Off", "Bereavement"], null)).toMatchObject({
      headline: "No shifts through Sunday",
      line: "Off",
    });
  });

  it("never says Enjoy about a shift someone called off", () => {
    expect(today("Vacation", true)).toMatchObject({
      headline: "No shift today",
      line: "Vacation · Called off",
    });
    expect(today("Sick", true)).toMatchObject({
      headline: "You're out today",
      line: "Sick · Called off",
    });
    expect(today("", true)).toMatchObject({
      headline: "No shift today",
      line: "Called off",
    });
  });

  it("uses an exclamation mark only for Enjoy", () => {
    for (const name of ["Off", "Vacation", "Holiday", "PTO", "Sick", "FMLA", "X", ""]) {
      for (const headline of today(name).headlines ?? []) {
        expect(headline.endsWith("!")).toBe(headline.startsWith("Enjoy"));
      }
    }
  });
});

describe("leftEarlyHeadline", () => {
  it("names the absence and when it started", () => {
    expect(leftEarlyHeadline("Sick", "11:00 AM")).toEqual({
      headline: "No more shifts today",
      line: "Sick from 11:00 AM",
      reading: "sick",
    });
    expect(leftEarlyHeadline("Personal", "11:00 AM").headline).toBe("You're done for today");
    expect(leftEarlyHeadline("Blue Day", "11:00 AM").headline).toBe("No more shifts today");
    expect(leftEarlyHeadline("Funeral", "11:00 AM").headline).toBe("No more shifts today");
  });
});

describe("addressHeadline", () => {
  it("names someone only in a wish", () => {
    expect(addressHeadline("Enjoy your vacation!", "Nico")).toBe("Enjoy your vacation, Nico!");
    expect(addressHeadline("That week is all yours", "Nico")).toBe("That week is all yours");
  });

  it("stands alone with no name", () => {
    expect(addressHeadline("You're free today", null)).toBe("You're free today");
    expect(addressHeadline("Enjoy your vacation!", " ")).toBe("Enjoy your vacation!");
  });
});
