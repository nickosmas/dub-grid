import { describe, expect, it } from "vitest";
import { momentParts } from "./request-moment";

const LA = "America/Los_Angeles";

describe("momentParts", () => {
  it("leaves the year off a day from last month, across New Year", () => {
    expect(momentParts("2026-12-30T17:00:00Z", LA, new Date("2027-01-02T17:00:00Z"))).toEqual({
      date: "Dec 30",
      time: "9:00 AM",
    });
  });

  it("keeps the year on a day long past", () => {
    expect(momentParts("2025-12-30T17:00:00Z", LA, new Date("2027-01-02T17:00:00Z")).date).toBe(
      "Dec 30, 2025",
    );
  });
});
