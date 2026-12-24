import { describe, expect, it } from "vitest";
import { formatRequestRowWhen, requestAnsweredAt } from "./request-shift-label";

const TODAY = "2026-12-21";

describe("formatRequestRowWhen", () => {
  it("names a near day with its date where no heading does", () => {
    expect(formatRequestRowWhen("2026-12-21", TODAY)).toBe("Today, Dec 21");
    expect(formatRequestRowWhen("2026-12-22", TODAY)).toBe("Tomorrow, Dec 22");
    expect(formatRequestRowWhen("2026-12-20", TODAY)).toBe("Yesterday, Dec 20");
    expect(formatRequestRowWhen("2026-12-24", TODAY)).toBe("Thu, Dec 24");
  });

  it("gives the time under Today, and the date under a wider heading", () => {
    expect(formatRequestRowWhen("2026-12-21", TODAY, "3:00 PM")).toBe("3:00 PM");
    expect(formatRequestRowWhen("2026-12-22", TODAY, null)).toBeNull();
    expect(formatRequestRowWhen("2026-12-24", TODAY, "3:00 PM")).toBe("Thu, Dec 24");
  });
});

describe("requestAnsweredAt", () => {
  it("reads the answer on the organization's calendar", () => {
    const request = { resolvedAt: "2026-12-21T05:30:00Z", createdAt: "2026-12-01T00:00:00Z" };
    const at = requestAnsweredAt(request, "America/Los_Angeles");
    expect(at.date).toBe("2026-12-20");
    expect(at.time).toBe("9:30 PM");
  });
});
