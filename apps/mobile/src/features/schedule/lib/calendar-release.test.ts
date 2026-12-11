import { describe, expect, it } from "vitest";
import { getCalendarRelease } from "./calendar-release";

const RANGE = 224;

describe("getCalendarRelease", () => {
  it("lets a flick decide, however far the month was pulled", () => {
    expect(getCalendarRelease(0, 700, RANGE).shouldOpen).toBe(true);
    expect(getCalendarRelease(1, -700, RANGE).shouldOpen).toBe(false);
  });

  it("follows a pull that is still moving when it lifts just short of halfway", () => {
    expect(getCalendarRelease(0.45, 450, RANGE).shouldOpen).toBe(true);
    expect(getCalendarRelease(0.55, -450, RANGE).shouldOpen).toBe(false);
  });

  it("goes to the nearer end when the finger is still", () => {
    expect(getCalendarRelease(0.6, 0, RANGE).shouldOpen).toBe(true);
    expect(getCalendarRelease(0.4, 0, RANGE).shouldOpen).toBe(false);
  });

  it("gives the finger's speed in progress per second", () => {
    expect(getCalendarRelease(0.5, 448, RANGE).velocity).toBe(2);
    expect(getCalendarRelease(0.5, -448, RANGE).velocity).toBe(-2);
  });
});
