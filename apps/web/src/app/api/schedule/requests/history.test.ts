import { describe, expect, it } from "vitest";
import {
  hiddenStaffList,
  historyCursorClause,
  historyMonthKey,
  historyMonthRange,
  isValidTimeZone,
} from "./history";

const ID = "00000000-0000-4000-8000-000000000007";

describe("historyCursorClause", () => {
  it("continues after a dated row: older decisions, then same-instant rows by id", () => {
    expect(historyCursorClause({ resolvedAt: "2026-12-06T21:54:00.123456+00:00", id: ID })).toBe(
      `resolved_at.lt."2026-12-06T21:54:00.123456+00:00",` +
        `and(resolved_at.eq."2026-12-06T21:54:00.123456+00:00",id.lt.${ID})`,
    );
  });

  it("keeps the database's microseconds, so rows in the same millisecond aren't skipped", () => {
    expect(historyCursorClause({ resolvedAt: "2026-12-06 21:54:00.123456+00", id: ID })).toContain(
      '"2026-12-06 21:54:00.123456+00"',
    );
  });

  it("continues after an undated row: the rest of them, then every dated row", () => {
    expect(historyCursorClause({ resolvedAt: null, id: ID })).toBe(
      `resolved_at.not.is.null,and(resolved_at.is.null,id.lt.${ID})`,
    );
  });

  it("continues the other way when the oldest decisions come first, undated rows still last", () => {
    expect(historyCursorClause({ resolvedAt: "2026-12-06T21:54:00+00:00", id: ID }, "oldest")).toBe(
      `resolved_at.gt."2026-12-06T21:54:00+00:00",` +
        `and(resolved_at.eq."2026-12-06T21:54:00+00:00",id.gt.${ID}),` +
        `resolved_at.is.null`,
    );
    expect(historyCursorClause({ resolvedAt: null, id: ID }, "oldest")).toBe(
      `and(resolved_at.is.null,id.gt.${ID})`,
    );
  });

  it("refuses a cursor that isn't a timestamp", () => {
    expect(() =>
      historyCursorClause({ resolvedAt: '2026-12-06",status.eq.open', id: ID }),
    ).toThrow();
    expect(() => historyCursorClause({ resolvedAt: "2026-12-06T00:00:00Z", id: "a,b" })).toThrow();
  });
});

describe("hiddenStaffList", () => {
  it("is null when nobody is hidden", () => {
    expect(hiddenStaffList(new Set())).toBeNull();
  });

  it("lists hidden staff for an in filter", () => {
    expect(hiddenStaffList(new Set(["emp-b", "emp-a"]))).toBe("(emp-a,emp-b)");
  });

  it("refuses an id that could change the filter", () => {
    expect(() => hiddenStaffList(new Set(["emp-a),status.eq.open"]))).toThrow();
  });
});

describe("history months", () => {
  it("reads the month on the viewer's calendar", () => {
    // 05:30 UTC on Dec 1 is still Nov 30 in Los Angeles.
    expect(historyMonthKey("2026-12-01T05:30:00Z", "America/Los_Angeles")).toBe("2026-11");
    expect(historyMonthKey("2026-12-01T05:30:00Z", "UTC")).toBe("2026-12");
  });

  it("spans the viewer's month, from its first midnight to the next month's", () => {
    expect(historyMonthRange("2026-11", "America/Los_Angeles")).toEqual({
      start: "2026-11-01T07:00:00.000Z",
      end: "2026-12-01T08:00:00.000Z",
    });
  });

  it("rolls December into the next year", () => {
    expect(historyMonthRange("2026-12", "UTC")).toEqual({
      start: "2026-12-01T00:00:00.000Z",
      end: "2027-01-01T00:00:00.000Z",
    });
  });

  it("accepts real time zones only", () => {
    expect(isValidTimeZone("America/Chicago")).toBe(true);
    expect(isValidTimeZone("Not/AZone")).toBe(false);
  });
});
