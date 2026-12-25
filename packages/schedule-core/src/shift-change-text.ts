import { formatScheduleTimeValue } from "./dates";
import {
  formatShiftChangeHours,
  isNewShiftChange,
  type ShiftChange,
  type ShiftChangeItem,
  type ShiftChangeItemLabel,
  type ShiftChangeSide,
} from "./shift-change";
import type { ShiftChangeFields } from "./shift-change-fields";

const LABEL_TEXT: Record<ShiftChangeItemLabel, string> = {
  shift1: "Shift 1",
  shift2: "Shift 2",
  absence: "Absence",
};

const NO_SHIFT = "No shift";

function statusSuffix(item: ShiftChangeItem, isNew: boolean): string {
  if (isNew) return "";
  if (item.status === "removed") return " (removed)";
  if (item.status === "added") return " (added)";
  return "";
}

function breakLine(item: ShiftChangeItem): string | null {
  if (!item.breakBefore) return null;
  const { minutes, start, end } = item.breakBefore;
  return `Break: ${formatShiftChangeHours(minutes)}, ${formatScheduleTimeValue(start)} - ${formatScheduleTimeValue(end)}`;
}

function sideLines(
  heading: "Before" | "After" | "New",
  side: ShiftChangeSide,
  multi: boolean,
): string[] {
  const isNew = heading === "New";
  if (!multi) {
    const [item] = side.items;
    return [`${heading}: ${item ? `${item.plain}${statusSuffix(item, isNew)}` : NO_SHIFT}`];
  }
  if (side.items.length === 0) return [`${heading}: ${NO_SHIFT}`];
  const total = side.totalMinutes != null ? ` (${formatShiftChangeHours(side.totalMinutes)})` : "";
  const lines = [`${heading}${total}:`];
  for (const item of side.items) {
    const gap = breakLine(item);
    if (gap) lines.push(gap);
    const label = item.label ? `${LABEL_TEXT[item.label]}: ` : "";
    lines.push(`${label}${item.plain}${statusSuffix(item, isNew)}`);
  }
  return lines;
}

/**
 * Before and After lines for email text parts and screen readers, or one New
 * side for a day that had nothing; empty when nothing changed.
 */
export function formatShiftChangePlain(change: ShiftChange): string[] {
  if (change.kind === "none") return [];
  const multi = change.kind === "multi";
  if (isNewShiftChange(change)) return sideLines("New", change.after, multi);
  return [...sideLines("Before", change.before, multi), ...sideLines("After", change.after, multi)];
}

function compactSide(side: ShiftChangeSide): string {
  return side.items.length === 0 ? NO_SHIFT : side.items.map((item) => item.plain).join(" + ");
}

/**
 * The compact Before and After apart, for a layout that draws the arrow itself;
 * `before` is null for a day that had nothing.
 */
export function formatShiftChangeCompactSides(
  change: ShiftChange,
): { before: string | null; after: string } | null {
  if (change.kind === "none") return null;
  if (isNewShiftChange(change)) return { before: null, after: compactSide(change.after) };
  return { before: compactSide(change.before), after: compactSide(change.after) };
}

const FIELD_SEPARATOR = " · ";

function itemList(items: ShiftChangeItem[]): string {
  return items.map((item) => item.plain).join(" + ");
}

function inSentence(value: string): string {
  return value === "No schedule area" ? "no schedule area" : value;
}

/**
 * What a day's change was, in one line for a list row or a push whose title
 * already names the day: only what moved, as it is now and then what it was.
 * A one-shift day names its fields when `fields` (from
 * `describeShiftChangeFields`) is given; otherwise each shift or absence that
 * changed reads whole. Empty when nothing changed.
 */
export function formatShiftChangeSummary(
  change: ShiftChange,
  fields?: ShiftChangeFields | null,
): string {
  if (change.kind === "none") return "";
  if (isNewShiftChange(change)) return `New: ${compactSide(change.after)}`;
  if (fields && fields.fields.length > 0) {
    const now = fields.fields.map((field) => inSentence(field.now)).join(FIELD_SEPARATOR);
    const was = fields.fields.map((field) => field.was).join(FIELD_SEPARATOR);
    return `Now ${now}, was ${was}`;
  }
  const now = change.after.items.filter((item) => item.status !== "same");
  const was = change.before.items.filter((item) => item.status !== "same");
  if (now.length === 0) return `Removed: ${itemList(was)}`;
  if (was.length === 0) return `Added: ${itemList(now)}`;
  return `Now ${itemList(now)}, was ${itemList(was)}`;
}

/** One line with an arrow, for compact spaces such as push notifications. */
export function formatShiftChangeCompact(change: ShiftChange): string {
  const sides = formatShiftChangeCompactSides(change);
  if (!sides) return "";
  if (sides.before === null) return `New: ${sides.after}`;
  return `${sides.before} → ${sides.after}`;
}

/** One day a shift change alert keeps for Before and After (item 63). */
export interface ShiftChangeAlertDay {
  date: string;
  change: ShiftChange;
}

/**
 * The days a shift change alert carries for Before and After; empty for any
 * other alert, and for one whose organization hides what changed.
 */
export function shiftChangeAlertDays(alert: {
  type: string;
  metadata?: Record<string, unknown> | null;
}): ShiftChangeAlertDay[] {
  if (alert.type !== "shift_change") return [];
  const changes = alert.metadata?.changes;
  if (!Array.isArray(changes)) return [];
  return changes.filter(
    (day): day is ShiftChangeAlertDay =>
      typeof day?.date === "string" &&
      typeof day?.change === "object" &&
      day.change !== null &&
      typeof (day.change as ShiftChange).kind === "string",
  );
}
