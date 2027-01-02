import { formatDayList } from "@/lib/publish-day-states";
import type { Employee, ShiftMap } from "@/types";

/** Ctrl+P, or Cmd+P on a Mac. */
export function isPrintShortcut(
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">,
): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.shiftKey &&
    !event.altKey &&
    event.key.toLowerCase() === "p"
  );
}

/** Whether a panel or popup covers the page. The cookie banner doesn't. */
export function isPageCovered(): boolean {
  return document.querySelector('[aria-modal="true"], [role="alertdialog"]') !== null;
}

/**
 * What a printed page has to say about its days. Paper outlives the screen's
 * own marks: a copy on a wall must not pass a draft off as the schedule.
 */
export function printNotices({
  dateKeys,
  isEditor,
  draftDays,
  publishedDays,
  isPractice,
  isCurrent,
}: {
  dateKeys: readonly string[];
  isEditor: boolean;
  draftDays: ReadonlySet<string>;
  /** Null while it isn't known which days are published. */
  publishedDays: ReadonlySet<string> | null;
  isPractice: boolean;
  /** Whether these days are loaded and up to date. The browser's Print doesn't wait for them. */
  isCurrent: boolean;
}): string[] {
  const notices: string[] = [];
  if (isPractice) notices.push("Practice Mode, not the real schedule.");
  if (!isCurrent) notices.push("May be out of date. Print again once the schedule has loaded.");
  if (isEditor) {
    if (dateKeys.some((key) => draftDays.has(key))) {
      notices.push("Draft. Includes changes that aren't published yet.");
    }
    return notices;
  }
  const unpublished = publishedDays ? dateKeys.filter((key) => !publishedDays.has(key)) : [];
  if (unpublished.length > 0) notices.push(`Not published yet: ${formatDayList(unpublished)}.`);
  return notices;
}

/** Whether anyone on the schedule has a shift or an absence in these days. */
export function monthHasSchedule(
  shifts: ShiftMap,
  employees: readonly Pick<Employee, "id">[],
  range: { startDateKey: string; endDateKey: string },
): boolean {
  const ids = new Set(employees.map((employee) => employee.id));
  return Object.entries(shifts).some(([key, entry]) => {
    const split = key.lastIndexOf("_");
    const dateKey = key.slice(split + 1);
    return (
      dateKey >= range.startDateKey &&
      dateKey <= range.endDateKey &&
      ids.has(key.slice(0, split)) &&
      !entry.isDelete &&
      (entry.assignmentIds.length > 0 || entry.absenceTypeId != null)
    );
  });
}
