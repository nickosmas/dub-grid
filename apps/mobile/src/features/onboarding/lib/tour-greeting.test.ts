import { describe, expect, it } from "vitest";
import { getTourGreeting } from "./tour-greeting";

// 2026-12-15 is a Tuesday, so no weekday or holiday greeting is in the draw.
const TUESDAY = "2026-12-15";

describe("getTourGreeting", () => {
  it("greets by the hour, as Home does", () => {
    expect(getTourGreeting(TUESDAY, 2, null).greeting).toBe("Hello");
    expect(getTourGreeting(TUESDAY, 8, null).greeting).toBe("Good morning");
    expect(getTourGreeting(TUESDAY, 14, null).greeting).toBe("Good afternoon");
    expect(getTourGreeting(TUESDAY, 19, null).greeting).toBe("Good evening");
  });

  it("never names anyone the phone doesn't know", () => {
    expect(getTourGreeting(TUESDAY, 19, null)).toEqual({
      greeting: "Good evening",
      firstName: null,
    });
    expect(getTourGreeting(TUESDAY, 19, "  ")).toEqual({
      greeting: "Good evening",
      firstName: null,
    });
  });

  it("uses only the first name when the invite gives one", () => {
    expect(getTourGreeting(TUESDAY, 19, "Nico Kosmas")).toEqual({
      greeting: "Good evening,",
      firstName: "Nico",
    });
  });

  // A Friday or a holiday wears its own words on Home, with its own colors;
  // the tour draws the everyday blue, so it keeps the everyday words.
  it("keeps to the everyday greeting on a Friday or a holiday", () => {
    expect(getTourGreeting("2026-12-18", 19, null).greeting).toBe("Good evening");
    expect(getTourGreeting("2026-12-25", 9, null).greeting).toBe("Good morning");
  });
});
