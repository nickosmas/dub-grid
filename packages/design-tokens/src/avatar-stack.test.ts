import { describe, expect, it } from "vitest";
import {
  AVATAR_STACK_MAX_FACES,
  formatAvatarStackOverflow,
  getAvatarStackGeometry,
  splitAvatarStack,
} from "./avatar-stack";

describe("getAvatarStackGeometry", () => {
  it("tucks a quarter of each face under the next", () => {
    expect(getAvatarStackGeometry(32).overlap).toBe(8);
    expect(getAvatarStackGeometry(28).overlap).toBe(7);
  });

  it("thickens the ring only for large faces", () => {
    expect(getAvatarStackGeometry(32).ring).toBe(2);
    expect(getAvatarStackGeometry(40).ring).toBe(3);
  });

  it("sets the count at half a face's height", () => {
    expect(getAvatarStackGeometry(28).countFontSize).toBe(14);
    expect(getAvatarStackGeometry(36).countFontSize).toBe(18);
  });

  it("leaves every initial in view", () => {
    for (const size of [24, 26, 28, 32, 36, 40]) {
      const { overlap } = getAvatarStackGeometry(size);
      // Two medium initials take about 0.8 of the font size each; the font is
      // 20/48 of the face. What stays in view must hold them.
      const initialsWidth = ((size * 20) / 48) * 1.6;
      expect(size - overlap).toBeGreaterThanOrEqual(initialsWidth);
    }
  });
});

describe("splitAvatarStack", () => {
  it("draws three faces and counts the rest", () => {
    expect(splitAvatarStack(["a", "b", "c", "d", "e"])).toEqual({
      faces: ["a", "b", "c"],
      overflow: 2,
    });
  });

  it("has no count when everyone fits", () => {
    expect(splitAvatarStack(["a", "b"])).toEqual({ faces: ["a", "b"], overflow: 0 });
  });

  it("counts from a total larger than the list", () => {
    expect(splitAvatarStack(["a", "b", "c"], 12).overflow).toBe(12 - AVATAR_STACK_MAX_FACES);
  });

  it("formats the count", () => {
    expect(formatAvatarStackOverflow(3)).toBe("+3");
  });
});
