import { describe, expect, it } from "vitest";
import { calcTimeDuration } from "@/lib/utils";

describe("calcTimeDuration", () => {
  it("reads the clock length without a break", () => {
    expect(calcTimeDuration("07:00", "15:30")).toBe("8h 30m");
  });

  // F-256: the shift editor reads the same hours as the hover card and reports.
  it("takes an unpaid break off", () => {
    expect(calcTimeDuration("07:00", "15:30", undefined, 30)).toBe("8h");
    expect(calcTimeDuration("23:00", "07:30", undefined, 45)).toBe("7h 45m");
  });

  it("never reads below zero", () => {
    expect(calcTimeDuration("09:00", "09:20", undefined, 30)).toBe("0h");
  });
});
