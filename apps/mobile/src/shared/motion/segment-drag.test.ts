import { describe, expect, it } from "vitest";
import { clampToStops, nearestStop, releaseStop, thumbWidthAt } from "./segment-drag";

const STOPS = [
  { x: 0, width: 100 },
  { x: 100, width: 60 },
  { x: 160, width: 80 },
];

describe("a dragged segment thumb", () => {
  it("stays on the track", () => {
    expect(clampToStops(STOPS, -20)).toBe(0);
    expect(clampToStops(STOPS, 70)).toBe(70);
    expect(clampToStops(STOPS, 900)).toBe(160);
  });

  it("takes each segment's width as it passes over it", () => {
    expect([0, 50, 100, 130, 160].map((x) => thumbWidthAt(STOPS, x))).toEqual([
      100, 80, 60, 70, 80,
    ]);
  });

  it("is over the segment its middle is nearest", () => {
    expect([0, 45, 55, 100, 125, 135, 160].map((x) => nearestStop(STOPS, x))).toEqual([
      0, 0, 1, 1, 1, 2, 2,
    ]);
  });

  it("settles on the nearer segment when let go gently", () => {
    expect(releaseStop(STOPS, 30, 100)).toBe(0);
    expect(releaseStop(STOPS, 70, -100)).toBe(1);
  });

  it("goes the way it was flicked, one segment on", () => {
    expect(releaseStop(STOPS, 20, 900)).toBe(1);
    expect(releaseStop(STOPS, 80, -900)).toBe(0);
    expect(releaseStop(STOPS, 120, 900)).toBe(2);
  });

  it("stays at the end it was flicked against", () => {
    expect(releaseStop(STOPS, 160, 900)).toBe(2);
    expect(releaseStop(STOPS, 0, -900)).toBe(0);
  });
});
