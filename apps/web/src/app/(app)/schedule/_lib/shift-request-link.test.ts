import { describe, expect, it } from "vitest";
import { parseShiftRequestParam, shiftRequestHref } from "./shift-request-link";

describe("shift request link", () => {
  it("reads only drop and swap", () => {
    expect(parseShiftRequestParam("drop")).toBe("drop");
    expect(parseShiftRequestParam("swap")).toBe("swap");
    expect(parseShiftRequestParam("calloff")).toBeNull();
    expect(parseShiftRequestParam(null)).toBeNull();
  });

  it("links to the day with the panel to open", () => {
    expect(shiftRequestHref("2026-12-03", "drop")).toBe("/schedule?date=2026-12-03&request=drop");
    expect(shiftRequestHref("2026-12-03", "swap")).toBe("/schedule?date=2026-12-03&request=swap");
  });
});
