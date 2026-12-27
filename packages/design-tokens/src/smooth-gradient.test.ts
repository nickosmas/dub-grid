import { describe, expect, it } from "vitest";
import { smoothCurve, smoothGradient } from "./smooth-gradient";

const red = (color: string) => Number.parseInt(color.slice(1, 3), 16);

describe("smoothGradient", () => {
  const colors = ["#2D5BE3", "#4B76EC", "#A6BDF6", "#E4EBFC", "#FFFFFF"];
  const locations = [0, 0.28, 0.48, 0.62, 1];

  it("keeps every key color where it was", () => {
    const smooth = smoothGradient(colors, locations);
    expect(smooth.colors).toHaveLength(smooth.locations.length);
    colors.forEach((color, i) => {
      expect(smooth.colors[smooth.locations.indexOf(locations[i]!)]).toBe(color);
    });
  });

  it("never turns back on the way from one color to the next", () => {
    const reds = smoothGradient(colors, locations).colors.map(red);
    expect([...reds].sort((a, b) => a - b)).toEqual(reds);
  });

  it("holds a color between two stops of that color", () => {
    const smooth = smoothGradient(["#102030", "#102030", "#FFFFFF"], [0, 0.5, 1]);
    expect(smooth.colors.slice(0, 2)).toEqual(["#102030", "#102030"]);
    expect(smooth.locations.slice(0, 2)).toEqual([0, 0.5]);
  });

  it("fades a color to clear without greying it", () => {
    const smooth = smoothGradient(["rgba(37,99,235,0.14)", "rgba(37,99,235,0.00)"], [0, 1]);
    for (const color of smooth.colors) expect(color).toMatch(/^rgba\(37,99,235,/);
    expect(smooth.colors.at(-1)).toBe("rgba(37,99,235,0.00)");
  });

  it("says which color it can't read", () => {
    expect(() => smoothGradient(["transparent", "#FFFFFF"], [0, 1])).toThrow("transparent");
  });
});

describe("smoothCurve", () => {
  // The corner this exists to remove: how much the speed changes from one piece to the next.
  const sharpest = (points: { at: number; value: readonly number[] }[]) => {
    const speeds = points
      .slice(1)
      .map((point, i) => (point.value[0]! - points[i]!.value[0]!) / (point.at - points[i]!.at));
    return Math.max(...speeds.slice(1).map((speed, i) => Math.abs(speed - speeds[i]!)));
  };

  it("turns a corner little by little", () => {
    const keys = [
      { at: 0, value: [0] },
      { at: 0.5, value: [1] },
      { at: 1, value: [1] },
    ];
    expect(sharpest(smoothCurve(keys, { startsFlat: true }))).toBeLessThan(sharpest(keys) * 0.6);
  });

  it("starts slowly only when asked", () => {
    const keys = [
      { at: 0, value: [0] },
      { at: 1, value: [1] },
    ];
    expect(smoothCurve(keys, { startsFlat: true })[1]!.value[0]).toBeLessThan(
      smoothCurve(keys)[1]!.value[0]!,
    );
  });
});
