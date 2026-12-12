import { describe, expect, it } from "vitest";
import { clampMeterPercent, meterStartScale } from "./AnimatedMeterFill";

describe("clampMeterPercent", () => {
  it("keeps a fill inside its track", () => {
    expect(clampMeterPercent(64)).toBe(64);
    expect(clampMeterPercent(-5)).toBe(0);
    expect(clampMeterPercent(140)).toBe(100);
  });

  it("draws an unknown value as empty rather than breaking the layout", () => {
    expect(clampMeterPercent(Number.NaN)).toBe(0);
    expect(clampMeterPercent(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("meterStartScale", () => {
  it("starts a fill at the width it showed before, as a share of its new width", () => {
    expect(meterStartScale(0, 64)).toBe(0);
    expect(meterStartScale(32, 64)).toBe(0.5);
    expect(meterStartScale(90, 30)).toBe(3);
  });

  it("leaves an empty fill unscaled", () => {
    expect(meterStartScale(40, 0)).toBe(1);
  });
});
