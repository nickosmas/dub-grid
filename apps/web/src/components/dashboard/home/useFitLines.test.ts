import { describe, expect, it } from "vitest";
import { firstFitScale, MIN_FIT_SCALE } from "./useFitLines";

describe("firstFitScale", () => {
  it("keeps text that fits its lines at full size", () => {
    expect(firstFitScale(1, 2)).toBe(1);
    expect(firstFitScale(2, 2)).toBe(1);
  });

  it("shrinks by how far over the lines run", () => {
    expect(firstFitScale(3, 2)).toBe(0.66);
    expect(firstFitScale(4, 2)).toBe(0.5);
  });

  it("stops at the floor", () => {
    expect(firstFitScale(9, 2)).toBe(MIN_FIT_SCALE);
  });
});
