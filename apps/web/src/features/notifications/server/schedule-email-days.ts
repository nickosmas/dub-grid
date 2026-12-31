import {
  formatScheduleTimeValue,
  formatShiftChangeHours,
  isNewShiftChange,
  isRemovedShiftChange,
  type ShiftChange,
  type ShiftChangeItem,
  type ShiftChangeSide,
  type ShiftChangeTextPart,
} from "@dubgrid/schedule-core";
import type { EmailDay, EmailDayItem, EmailDayRow } from "@/emails/components/EmailCard";

const LABEL_TEXT = { shift1: "Shift 1", shift2: "Shift 2", absence: "Absence" } as const;
const FIELD_SEPARATOR = " · ";

function withCommas(parts: ShiftChangeTextPart[]): ShiftChangeTextPart[] {
  return parts.map((part) => (part.text === FIELD_SEPARATOR ? { ...part, text: ", " } : part));
}

/** "Day Shift, Med Tech, Cedar Wing" over "7:00 AM - 3:00 PM (8 hrs)". */
function itemLines(item: ShiftChangeItem): ShiftChangeTextPart[][] {
  if (item.kind === "absence") return [item.title, item.detail].filter((line) => line.length > 0);
  const split = item.detail.findIndex((part) => part.text === FIELD_SEPARATOR);
  // The detail is an area, a time, or both; only an area is a single part.
  const areaEnd = split >= 0 ? split : item.detail.length === 1 ? 1 : 0;
  const area = item.detail.slice(0, areaEnd);
  const time = item.detail.slice(split >= 0 ? split + 1 : areaEnd);
  const what = [...withCommas(item.title), ...(area.length > 0 ? [{ text: ", " }, ...area] : [])];
  return [what, time].filter((line) => line.length > 0);
}

/** One side of a day; `whole` when the row's own label already says New or Removed. */
function sideRow(
  row: Pick<EmailDayRow, "label" | "tone">,
  side: ShiftChangeSide,
  whole: boolean,
): EmailDayRow {
  const items = side.items.flatMap((item): EmailDayItem[] => {
    const status = whole
      ? ""
      : item.status === "removed"
        ? " (removed)"
        : item.status === "added"
          ? " (new)"
          : "";
    const lines = itemLines(item).map((line) =>
      whole ? line.map((part) => ({ text: part.text })) : line,
    );
    const shown: EmailDayItem = {
      kicker: item.label ? `${LABEL_TEXT[item.label]}${status}` : null,
      lines,
    };
    if (!item.breakBefore) return [shown];
    const { minutes, start, end } = item.breakBefore;
    const gap = `Break: ${formatShiftChangeHours(minutes)}, ${formatScheduleTimeValue(start)} - ${formatScheduleTimeValue(end)}`;
    return [{ kicker: gap, lines: [] }, shown];
  });
  const total = side.totalMinutes != null ? formatShiftChangeHours(side.totalMinutes) : null;
  return { ...row, total, items };
}

/** A changed day: Before and After, or one side for a day that had or has nothing. */
export function changedEmailDay(date: string, change: ShiftChange): EmailDay {
  if (isNewShiftChange(change)) {
    return { date, rows: [sideRow({ label: "New", tone: "after" }, change.after, true)] };
  }
  if (isRemovedShiftChange(change)) {
    return { date, rows: [sideRow({ label: "Removed", tone: "removed" }, change.before, true)] };
  }
  return {
    date,
    rows: [
      sideRow({ label: "Before", tone: "muted" }, change.before, false),
      sideRow({ label: "After", tone: "after" }, change.after, false),
    ],
  };
}

/** A day staff see for the first time: its shifts, with nothing to compare them to. */
export function publishedEmailDay(date: string, change: ShiftChange): EmailDay {
  return { date, rows: [sideRow({ label: null, tone: "muted" }, change.after, true)] };
}

/** One entry per date, in date order, each keeping its rows in the order given. */
export function mergeEmailDays(days: EmailDay[]): EmailDay[] {
  const byDate = new Map<string, EmailDay>();
  for (const day of days) {
    const existing = byDate.get(day.date);
    byDate.set(day.date, existing ? { ...existing, rows: [...existing.rows, ...day.rows] } : day);
  }
  return [...byDate.values()].sort((left, right) => left.date.localeCompare(right.date));
}
