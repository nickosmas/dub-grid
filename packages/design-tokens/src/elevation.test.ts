import { describe, expect, it } from "vitest";
import { getMobileElevation, getMobileElevationExtent } from "./elevation";

describe("getMobileElevationExtent", () => {
  it("reaches nowhere for a flat level", () => {
    expect(getMobileElevationExtent("flat", false)).toEqual({ top: 0, bottom: 0, horizontal: 0 });
    expect(getMobileElevationExtent("flat", true)).toEqual({ top: 0, bottom: 0, horizontal: 0 });
  });

  it("follows the widest layer of the light card, which barely leans down", () => {
    expect(getMobileElevationExtent("card", false)).toEqual({
      top: 18,
      bottom: 22,
      horizontal: 20,
    });
  });

  it("reads the dark card from its single layer shadow", () => {
    expect(getMobileElevationExtent("card", true)).toEqual({ top: 24, bottom: 32, horizontal: 28 });
  });

  it("stays tight for a raised tile", () => {
    expect(getMobileElevationExtent("raised", false)).toEqual({
      top: 18,
      bottom: 26,
      horizontal: 22,
    });
  });

  it("leans upward for a sheet", () => {
    const extent = getMobileElevationExtent("sheet", false);
    expect(extent.top).toBeGreaterThan(extent.bottom);
  });
});

describe("the light card shadow", () => {
  /** Ink right at an edge: a blur of `b` is a Gaussian with a sigma of `b / 2`. */
  const inkAtEdge = (lean: -1 | 1) =>
    (getMobileElevation("card", false).boxShadow ?? []).reduce((total, layer) => {
      const alpha = Number(layer.color.match(/([\d.]+)\)$/)![1]);
      const z = (lean * layer.offsetY) / (layer.blurRadius / 2);
      return total + alpha / (1 + Math.exp(-1.7 * z));
    }, 0);

  it("draws the bottom edge barely harder than the top", () => {
    expect(inkAtEdge(1) / inkAtEdge(-1)).toBeLessThanOrEqual(1.25);
  });

  it("still draws the faintest edge on the white page", () => {
    expect(inkAtEdge(-1)).toBeGreaterThanOrEqual(0.05);
  });
});
