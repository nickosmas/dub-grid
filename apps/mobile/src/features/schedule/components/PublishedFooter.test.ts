import { describe, expect, it } from "vitest";
import { formatPublishedFooterTime } from "./PublishedFooter";

describe("formatPublishedFooterTime", () => {
  it("reads the organization's local date and time without the year or zone", () => {
    expect(formatPublishedFooterTime("2026-12-03T18:31:00.000Z", "America/Los_Angeles")).toBe(
      "Dec 3, 10:31 AM",
    );
  });

  it("gives nothing for a time it can't read", () => {
    expect(formatPublishedFooterTime("not a time", "America/Los_Angeles")).toBeNull();
  });
});
