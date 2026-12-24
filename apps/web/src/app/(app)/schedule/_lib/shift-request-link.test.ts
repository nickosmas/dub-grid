import { describe, expect, it } from "vitest";
import {
  parseRequestIdParam,
  parseShiftRequestParam,
  shiftRequestHref,
} from "./shift-request-link";

describe("shift request link", () => {
  it("reads only drop and swap", () => {
    expect(parseShiftRequestParam("drop")).toBe("drop");
    expect(parseShiftRequestParam("swap")).toBe("swap");
    expect(parseShiftRequestParam("calloff")).toBeNull();
    expect(parseShiftRequestParam(null)).toBeNull();
  });

  it("reads a request id, and nothing that isn't one", () => {
    const id = "3f2b8c1e-9d4a-4c6b-8e21-5a7d0f9b1c23";
    expect(parseRequestIdParam(id)).toBe(id);
    expect(parseRequestIdParam("1; drop")).toBeNull();
    expect(parseRequestIdParam("")).toBeNull();
    expect(parseRequestIdParam(null)).toBeNull();
  });

  it("links to the day with the panel to open", () => {
    expect(shiftRequestHref("2026-12-03", "drop")).toBe("/schedule?date=2026-12-03&request=drop");
    expect(shiftRequestHref("2026-12-03", "swap")).toBe("/schedule?date=2026-12-03&request=swap");
  });
});
