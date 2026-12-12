import { describe, expect, it } from "vitest";
import { nextLinesScale } from "./FitLines";
import { MIN_FIT_SCALE } from "./FitText";

describe("nextLinesScale", () => {
  it("leaves text that fits its lines alone", () => {
    expect(nextLinesScale([200, 120], 298, 2, 1)).toBeNull();
    expect(nextLinesScale([280], 298, 1, 1)).toBeNull();
  });

  it("shrinks by how far over the lines run", () => {
    // Three lines' worth in a two-line slot: about two thirds.
    expect(nextLinesScale([290, 290, 290], 298, 2, 1)).toBe(0.68);
  });

  it("keeps shrinking while a word still spills onto another line", () => {
    expect(nextLinesScale([290, 290, 40], 298, 2, 1)).toBe(0.96);
    expect(nextLinesScale([280, 280, 20], 298, 2, 0.96)).toBeLessThanOrEqual(0.93);
  });

  it("stops at the floor", () => {
    expect(nextLinesScale([300, 300, 300, 300, 300], 100, 2, 1)).toBe(MIN_FIT_SCALE);
    expect(nextLinesScale([300, 300, 300], 100, 2, MIN_FIT_SCALE)).toBeNull();
  });

  it("steps when the slot isn't known yet", () => {
    expect(nextLinesScale([200, 200, 200], null, 2, 1)).toBe(0.97);
  });
});
