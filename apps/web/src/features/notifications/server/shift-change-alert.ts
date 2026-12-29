import { scheduleCellStateSchema, type ScheduleCellState } from "@dubgrid/contracts";
import { resolveAlertDestination } from "@dubgrid/domain";
import {
  formatShiftChangePlain,
  formatShiftChangeSummary,
  type ShiftChange,
  type ShiftChangeFields,
} from "@dubgrid/schedule-core";
import type { NotificationEmailDetail } from "@/emails/NotificationEmail";

/** One of a person's days that a publish changed. */
export interface ChangedDay {
  date: string;
  change: ShiftChange;
}

/** A changed day as the alert is built from it; `fields` names what moved on a one-shift day. */
export interface ChangedDayInput extends ChangedDay {
  fields?: ShiftChangeFields | null;
}

export interface ShiftChangeAlert {
  title: string;
  /**
   * The push body, and the line of a row that can't open to Before and After:
   * what changed, never the day the title names.
   */
  message: string;
  /** `changes` rides along only when staff may see what changed, so Alerts can show Before and After. */
  metadata: {
    date: string;
    dates: string[];
    publishHistoryId: string;
    changes?: ChangedDay[];
    /** What the same publish did to the notes on their shifts. */
    note?: string;
  };
  email: {
    intro: string;
    details: NotificationEmailDetail[];
    closing: string;
    action: { label: string; href: string } | undefined;
  };
}

const DAY_LABEL = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export function dayLabel(date: string): string {
  return DAY_LABEL.format(new Date(`${date}T00:00:00Z`));
}

/** A stored cell, or undefined when it doesn't parse; null is an empty cell. */
export function readCellState(state: unknown): ScheduleCellState | null | undefined {
  if (state == null) return null;
  const parsed = scheduleCellStateSchema.safeParse(state);
  return parsed.success ? parsed.data : undefined;
}

const MAX_LISTED_DAYS = 3;

/** Names at most three days; an alert is a line, and the email keeps every one. */
export function listDays(labels: string[]): string {
  if (labels.length <= 1) return labels.join("");
  if (labels.length > MAX_LISTED_DAYS) {
    const more = labels.length - MAX_LISTED_DAYS;
    return `${labels.slice(0, MAX_LISTED_DAYS).join(", ")} and ${more} more ${more === 1 ? "day" : "days"}`;
  }
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

/**
 * One labeled email line per side of a day: "Wed, Oct 22 Before" (or "New"
 * for a day that had nothing) with the
 * shift, or with every item of a multi-item day joined, its total kept in the
 * label.
 */
function emailDetails(day: ChangedDay): NotificationEmailDetail[] {
  const details: NotificationEmailDetail[] = [];
  for (const line of formatShiftChangePlain(day.change)) {
    const heading = /^(Before|After|New)(?: \(([^)]*)\))?:\s*(.*)$/.exec(line);
    if (heading) {
      const [, side, total, rest] = heading;
      details.push({
        label: `${dayLabel(day.date)} ${side}${total ? ` (${total})` : ""}`,
        value: rest ?? "",
      });
      continue;
    }
    const current = details[details.length - 1];
    if (current) current.value = current.value ? `${current.value}; ${line}` : line;
  }
  return details;
}

/**
 * The alert one person gets for one publish (item 46e): every changed day in
 * date order. Without details (item 46f) it names the days only. It never
 * names who published. Null when nothing changed.
 */
export function buildShiftChangeAlert(input: {
  days: ChangedDayInput[];
  showDetails: boolean;
  publishHistoryId: string;
}): ShiftChangeAlert | null {
  const days = input.days
    .filter((day) => day.change.kind !== "none")
    .sort((left, right) => left.date.localeCompare(right.date));
  if (days.length === 0) return null;

  const labels = days.map((day) => dayLabel(day.date));
  const title =
    days.length === 1
      ? `Your schedule for ${labels[0]} changed`
      : `Your schedule changed on ${days.length} days`;
  const summary =
    days.length === 1
      ? "Open the schedule to see what changed."
      : `On ${listDays(labels)}. Open the schedule to see what changed.`;
  // One day says only what moved; several only name the days, since the alert
  // opens to each day's Before and After and the email spells them all out.
  const message = !input.showDetails
    ? summary
    : days.length === 1
      ? formatShiftChangeSummary(days[0]!.change, days[0]!.fields)
      : `On ${listDays(labels)}.`;

  const metadata: ShiftChangeAlert["metadata"] = {
    date: days[0]!.date,
    dates: days.map((day) => day.date),
    publishHistoryId: input.publishHistoryId,
    ...(input.showDetails ? { changes: days.map(({ date, change }) => ({ date, change })) } : {}),
  };
  const action = resolveAlertDestination({ type: "shift_change", metadata }) ?? undefined;

  return {
    title,
    message,
    metadata,
    email: input.showDetails
      ? {
          intro: "The latest published schedule changed these days for you.",
          details: days.flatMap(emailDetails),
          closing: "Open the schedule in DubGrid to see your whole week.",
          action,
        }
      : { intro: summary, details: [], closing: "", action },
  };
}
