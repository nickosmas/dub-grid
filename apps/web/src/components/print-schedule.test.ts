import { describe, expect, it } from "vitest";
import type { ShiftMap } from "@/types";

import { isPageCovered, isPrintShortcut, monthHasSchedule, printNotices } from "./print-schedule";

const dateKeys = ["2026-10-18", "2026-10-19", "2026-10-20"];
const base = {
  dateKeys,
  isEditor: false,
  draftDays: new Set<string>(),
  publishedDays: new Set(dateKeys),
  isPractice: false,
  isCurrent: true,
};

describe("printNotices", () => {
  it("says nothing about a published schedule", () => {
    expect(printNotices(base)).toEqual([]);
    expect(printNotices({ ...base, isEditor: true })).toEqual([]);
  });

  it("marks an editor's copy that holds drafts in the days printed", () => {
    const editor = { ...base, isEditor: true };
    expect(printNotices({ ...editor, draftDays: new Set(["2026-10-19"]) })).toEqual([
      "Draft. Includes changes that aren't published yet.",
    ]);
    expect(printNotices({ ...editor, draftDays: new Set(["2026-11-19"]) })).toEqual([]);
  });

  it("tells staff which days aren't published, once that is known", () => {
    expect(printNotices({ ...base, publishedDays: new Set(["2026-10-18"]) })).toEqual([
      "Not published yet: Oct 19 - 20.",
    ]);
    expect(printNotices({ ...base, publishedDays: null })).toEqual([]);
  });

  it("warns on a copy drawn before the schedule has loaded", () => {
    for (const isEditor of [true, false]) {
      expect(printNotices({ ...base, isEditor, isCurrent: false })).toEqual([
        "May be out of date. Print again once the schedule has loaded.",
      ]);
    }
  });

  it("marks a practice copy", () => {
    expect(printNotices({ ...base, isPractice: true })).toEqual([
      "Practice Mode, not the real schedule.",
    ]);
  });
});

describe("monthHasSchedule", () => {
  const range = { startDateKey: "2026-10-01", endDateKey: "2026-10-31" };
  const entry = (more: object = {}) => ({ assignmentIds: [1], isDelete: false, ...more });
  const has = (shifts: object) => monthHasSchedule(shifts as ShiftMap, [{ id: "a" }], range);

  it("counts a shift or an absence of someone on the schedule in those days", () => {
    expect(has({ "a_2026-10-31": entry() })).toBe(true);
    expect(has({ "a_2026-10-05": entry({ assignmentIds: [], absenceTypeId: 3 }) })).toBe(true);
    expect(has({ "a_2026-11-01": entry() })).toBe(false);
    expect(has({ "b_2026-10-05": entry() })).toBe(false);
    expect(has({ "a_2026-10-05": entry({ isDelete: true }) })).toBe(false);
  });
});

describe("isPrintShortcut", () => {
  const keys = { key: "p", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };
  it("is Ctrl or Cmd with P alone", () => {
    expect(isPrintShortcut({ ...keys, ctrlKey: true })).toBe(true);
    expect(isPrintShortcut({ ...keys, metaKey: true, key: "P" })).toBe(true);
    expect(isPrintShortcut(keys)).toBe(false);
    expect(isPrintShortcut({ ...keys, ctrlKey: true, shiftKey: true })).toBe(false);
  });
});

describe("isPageCovered", () => {
  it("counts a panel or a popup, not the cookie banner", () => {
    document.body.innerHTML = '<div role="dialog" aria-label="Cookie consent"></div>';
    expect(isPageCovered()).toBe(false);
    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div>';
    expect(isPageCovered()).toBe(true);
    document.body.innerHTML = "";
  });
});
