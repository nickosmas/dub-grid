import { describe, expect, it } from "vitest";
import { showsPastDayChanges, visibleDayChange } from "./past-day-changes";

describe("showsPastDayChanges", () => {
  it("keeps past days' changes for Admins and Super Admins only", () => {
    expect(showsPastDayChanges("admin")).toBe(true);
    expect(showsPastDayChanges("super_admin")).toBe(true);
    expect(showsPastDayChanges("user")).toBe(false);
    expect(showsPastDayChanges(undefined)).toBe(false);
  });
});

describe("visibleDayChange", () => {
  const today = "2026-12-01";
  const edited = { kind: "modified" };
  const added = { kind: "new" };
  const removed = { kind: "deleted" };

  it("shows every change from today on", () => {
    for (const change of [edited, added, removed]) {
      expect(visibleDayChange(change, { date: today, today, showPastChanges: false })).toBe(change);
    }
  });

  it("shows no change on a past day to staff", () => {
    const day = { date: "2026-11-30", today, showPastChanges: false };
    expect(visibleDayChange(edited, day)).toBeNull();
    expect(visibleDayChange(removed, day)).toBeNull();
  });

  it("shows an Admin a past day's edits and removals, but never New", () => {
    const day = { date: "2026-11-30", today, showPastChanges: true };
    expect(visibleDayChange(edited, day)).toBe(edited);
    expect(visibleDayChange(removed, day)).toBe(removed);
    expect(visibleDayChange(added, day)).toBeNull();
  });
});
