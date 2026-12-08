import { describe, expect, it } from "vitest";
import { groupHistoryByMonth } from "@/components/shift-requests/request-history";

const row = (id: string, resolvedAt: string | null, createdAt = "2026-10-01T10:00:00.000Z") => ({
  id,
  resolvedAt,
  createdAt,
});

describe("groupHistoryByMonth", () => {
  it("puts each request under the month it was decided, newest first as loaded", () => {
    const months = groupHistoryByMonth(
      [
        row("a", "2026-12-06T21:54:00.000Z"),
        row("b", "2026-11-28T10:00:00.000Z"),
        row("c", "2026-11-02T10:00:00.000Z"),
      ],
      { "2026-12": 8, "2026-11": 30 },
      "UTC",
    );

    expect(
      months.map((month) => [month.label, month.count, month.requests.map((r) => r.id)]),
    ).toEqual([
      ["December 2026", 8, ["a"]],
      // The month counts all 30, though two have loaded.
      ["November 2026", 30, ["b", "c"]],
    ]);
  });

  it("reads the month on the viewer's calendar", () => {
    const [month] = groupHistoryByMonth(
      [row("late", "2026-12-01T05:30:00.000Z")],
      {},
      "America/Los_Angeles",
    );

    expect(month.label).toBe("November 2026");
  });

  it("never counts fewer than it shows, and files an undated request by when it was made", () => {
    const [month] = groupHistoryByMonth(
      [row("undated", null, "2026-09-15T10:00:00.000Z"), row("dated", "2026-09-10T10:00:00.000Z")],
      { "2026-09": 1 },
      "UTC",
    );

    expect(month.key).toBe("2026-09");
    expect(month.count).toBe(2);
  });
});
