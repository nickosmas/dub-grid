import { describe, expect, it } from "vitest";
import {
  describeSwapShifts,
  formatExpiry,
  formatRequestMoment,
  formatTimeLeft,
} from "./shift-request-rows";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const inMinutes = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

describe("formatTimeLeft", () => {
  it("never says expired before the deadline", () => {
    expect(formatTimeLeft(inMinutes(1), NOW)).toBe("Under 1h left");
    expect(formatTimeLeft(inMinutes(59), NOW)).toBe("Under 1h left");
    expect(formatTimeLeft(inMinutes(0), NOW)).toBe("Expired");
  });

  it("counts whole hours, then whole days", () => {
    expect(formatTimeLeft(inMinutes(100), NOW)).toBe("1h left");
    expect(formatTimeLeft(inMinutes(23 * 60 + 59), NOW)).toBe("23h left");
    expect(formatTimeLeft(inMinutes(71 * 60), NOW)).toBe("2d left");
  });
});

describe("formatTimeLeft for a shift still days away", () => {
  it("leaves it to the row's own date until three days before", () => {
    expect(formatTimeLeft(inMinutes(72 * 60), NOW)).toBe("3d left");
    expect(formatTimeLeft(inMinutes(72 * 60 + 1), NOW)).toBeNull();
  });
});

describe("formatExpiry", () => {
  it("reads in the organization's time zone, and expires only once it has", () => {
    expect(formatExpiry(inMinutes(20), "America/Los_Angeles", NOW)).toBe("Expires Dec 24, 4:20 AM");
    expect(formatExpiry(inMinutes(-20), "America/New_York", NOW)).toBe("Expired Dec 24, 6:40 AM");
  });
});

describe("formatRequestMoment", () => {
  it("dates a moment where the organization is", () => {
    const now = new Date("2026-12-24T12:00:00Z");
    expect(formatRequestMoment("2026-12-08T04:10:00Z", "America/Los_Angeles", now)).toBe(
      "Dec 7 at 8:10 PM",
    );
    expect(formatRequestMoment("2026-01-01T04:10:00Z", "America/Los_Angeles", now)).toBe(
      "Dec 31, 2025 at 8:10 PM",
    );
  });
});

describe("describeSwapShifts", () => {
  const asker = { shift: "Night Shift", time: "11:00 PM - 7:00 AM", date: "2026-12-05" };
  const asked = { shift: "Day Shift", date: "2026-12-03" };

  it("gives each shift its own date", () => {
    expect(describeSwapShifts(asker, asked, "2026-12-01")).toBe(
      "Night Shift, 11:00 PM - 7:00 AM on Sat, Dec 5 for Day Shift on Thu, Dec 3",
    );
  });

  it("says which one is the reader's", () => {
    expect(describeSwapShifts(asker, asked, "2026-12-01", "asked")).toContain(
      "for your Day Shift on Thu, Dec 3",
    );
    expect(describeSwapShifts(asker, asked, "2026-12-01", "asker")).toMatch(/^Your Night Shift/);
  });
});
