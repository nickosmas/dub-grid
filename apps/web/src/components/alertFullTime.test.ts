import { describe, expect, it } from "vitest";

import { formatAlertFullTime } from "@/components/alertFullTime";

describe("formatAlertFullTime", () => {
  it("names the day, date, year and time", () => {
    const local = new Date(2026, 11, 18, 15, 40).toISOString();
    expect(formatAlertFullTime(local)).toBe("Fri, Dec 18, 2026, 3:40 PM");
  });

  it("is empty for a value that is not a time", () => {
    expect(formatAlertFullTime("not a date")).toBe("");
  });
});
