import { describe, expect, it } from "vitest";
import { countNamesThatFit } from "./OneLineNames";

describe("countNamesThatFit", () => {
  it("shows every name when they fit, with no room kept for a count", () => {
    expect(countNamesThatFit([100, 80, 60], 20, 240)).toBe(3);
  });

  it("drops whole names until the rest and their count fit", () => {
    expect(countNamesThatFit([100, 80, 60], 20, 239)).toBe(2);
    expect(countNamesThatFit([100, 80, 60], 20, 199)).toBe(1);
  });

  it("keeps the first name even when it is too long alone", () => {
    expect(countNamesThatFit([300, 80], 20, 120)).toBe(1);
  });
});
