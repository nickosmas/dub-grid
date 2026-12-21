import { describe, expect, it } from "vitest";
import {
  AVATAR_STACK_MAX_FACES,
  formatAvatarStackOverflow,
  getAvatarStackCountFontSize,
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
});

describe("getAvatarStackCountFontSize", () => {
  it("sets a count of up to two digits as large as initials", () => {
    expect(getAvatarStackCountFontSize(28, 9)).toBe(11);
    expect(getAvatarStackCountFontSize(28, 24)).toBe(11);
  });

  it("shrinks a longer count so it stays inside its face", () => {
    expect(getAvatarStackCountFontSize(28, 120)).toBe(9);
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
