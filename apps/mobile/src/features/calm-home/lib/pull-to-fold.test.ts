import { describe, expect, it } from "vitest";
import { PULL_TRAVEL, choosePull, foldsOnRelease, pulledBy } from "./pull-to-fold";

describe("pulling the opened week down to fold it", () => {
  it("takes only a downward drag that starts at the top of the page", () => {
    expect(choosePull(0, 9, 0)).toBe("take");
    expect(choosePull(2, 5, 0)).toBe("wait");
    expect(choosePull(0, 40, 120)).toBe("leave");
    expect(choosePull(0, -6, 0)).toBe("leave");
    expect(choosePull(20, 9, 0)).toBe("leave");
    expect(choosePull(10, 9, 0)).toBe("wait");
  });

  it("follows the finger down, never past either end", () => {
    expect(pulledBy(-20)).toBe(0);
    expect(pulledBy(PULL_TRAVEL / 2)).toBe(0.5);
    expect(pulledBy(PULL_TRAVEL * 2)).toBe(1);
  });

  it("folds past a fifth of the way or on a quick flick, and otherwise springs back", () => {
    expect(foldsOnRelease(0.3, 0)).toBe(true);
    expect(foldsOnRelease(0.1, 0)).toBe(false);
    expect(foldsOnRelease(0.05, 1200)).toBe(true);
    expect(foldsOnRelease(0, 1200)).toBe(false);
  });

  it("stays open when the finger flicks back up", () => {
    expect(foldsOnRelease(0.5, -1200)).toBe(false);
  });
});
