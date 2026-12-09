import { describe, expect, it } from "vitest";
import { isMobileAppVersionBelow } from "./app-version";

describe("isMobileAppVersionBelow", () => {
  it("compares each part as a number", () => {
    expect(isMobileAppVersionBelow("1.9.0", "1.10.0")).toBe(true);
    expect(isMobileAppVersionBelow("1.10.0", "1.9.0")).toBe(false);
    expect(isMobileAppVersionBelow("2.0.0", "2.0.0")).toBe(false);
    expect(isMobileAppVersionBelow("2.0.0", "2.0.1")).toBe(true);
  });

  it("gates an app that sends no version, since it predates the header", () => {
    expect(isMobileAppVersionBelow(null, "1.0.0")).toBe(true);
    expect(isMobileAppVersionBelow("dev", "1.0.0")).toBe(true);
  });

  it("gates nobody without a readable minimum", () => {
    expect(isMobileAppVersionBelow(null, null)).toBe(false);
    expect(isMobileAppVersionBelow("0.0.1", "")).toBe(false);
    expect(isMobileAppVersionBelow("0.0.1", "soon")).toBe(false);
  });
});
