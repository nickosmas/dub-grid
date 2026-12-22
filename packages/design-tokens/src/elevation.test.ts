import { describe, expect, it } from "vitest";
import { getMobileElevation, getMobileElevationExtent } from "./elevation";

describe("getMobileElevationExtent", () => {
  it("reaches nowhere for a flat level", () => {
    expect(getMobileElevationExtent("flat", false)).toEqual({ top: 0, bottom: 0, horizontal: 0 });
    expect(getMobileElevationExtent("flat", true)).toEqual({ top: 0, bottom: 0, horizontal: 0 });
  });

  it("follows the widest layer of the light card, which leans down", () => {
    expect(getMobileElevationExtent("card", false)).toEqual({
      top: 24,
      bottom: 40,
      horizontal: 32,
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
  const layers = getMobileElevation("card", false).boxShadow!;
  const alpha = (color: string) => Number(color.match(/([\d.]+)\)$/)![1]);

  it("never draws a line: no layer is tight enough to read as a border", () => {
    for (const layer of layers) expect(layer.blurRadius).toBeGreaterThanOrEqual(12);
  });

  it("puts its weight underneath, spread wide and light", () => {
    for (const layer of layers) {
      expect(layer.offsetY).toBeGreaterThan(0);
      expect(layer.blurRadius).toBeGreaterThanOrEqual(layer.offsetY * 4);
      expect(alpha(layer.color)).toBeLessThanOrEqual(0.08);
    }
  });
});
