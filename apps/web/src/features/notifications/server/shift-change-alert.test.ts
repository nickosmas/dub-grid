import { describe, expect, it } from "vitest";
import {
  describeShiftChange,
  describeShiftChangeFields,
  type ShiftChangeDayInput,
  type ShiftChangeShiftInput,
} from "@dubgrid/schedule-core";
import type { EmailDay } from "@/emails/components/EmailCard";
import { buildShiftChangeAlert } from "./shift-change-alert";

function shift(overrides: Partial<ShiftChangeShiftInput> = {}): ShiftChangeShiftInput {
  return {
    kind: "shift",
    key: "1:10",
    shiftName: "Day Shift",
    jobName: "Registered Nurse",
    focusAreaName: "Skilled Nursing",
    start: "07:00",
    end: "15:00",
    ...overrides,
  };
}

const evening = shift({ key: "2:10", shiftName: "Evening Shift", start: "15:00", end: "23:00" });
const sick = {
  kind: "absence" as const,
  key: "absence:4",
  name: "Sick",
  scope: "restOfDay" as const,
};

/** A changed day as the publish writer builds it, with the fields that moved. */
function changedDay(date: string, before: ShiftChangeDayInput, after: ShiftChangeDayInput) {
  const change = describeShiftChange(before, after, { date });
  return { date, change, fields: describeShiftChangeFields(before, after, change) };
}

const moved = changedDay(
  "2026-10-22",
  { items: [shift()] },
  { items: [shift({ focusAreaName: "Memory Care" })] },
);
const removed = {
  date: "2026-10-20",
  change: describeShiftChange({ items: [shift()] }, { items: [] }, { date: "2026-10-20" }),
};
const double = {
  date: "2026-10-24",
  change: describeShiftChange(
    { items: [shift(), evening] },
    { items: [shift({ end: "12:00" }), sick] },
    { date: "2026-10-24" },
  ),
};

/** The email's cards as text, with what changed between asterisks. */
function written(days: EmailDay[] = []): string[] {
  return days.flatMap((day) => [
    day.date,
    ...day.rows.map((row) => {
      const items = row.items.map((item) => {
        const lines = item.lines.map((parts) =>
          parts
            .map((part) => (part.changed ? `*${part.text}*` : part.text))
            .join("")
            .replaceAll("**", ""),
        );
        return [item.kicker, lines.join(" / ")].filter(Boolean).join(": ");
      });
      const label = row.label ? `${row.label}${row.total ? ` (${row.total})` : ""}: ` : "";
      return `${label}${items.join("; ")}`;
    }),
  ]);
}

describe("buildShiftChangeAlert", () => {
  it("tells one day by what moved, without its date, Before and After by email, never the publisher", () => {
    const alert = buildShiftChangeAlert({
      days: [moved],
      showDetails: true,
      publishHistoryId: "h-1",
    });

    expect(alert).toEqual({
      title: "Your schedule for Thu, Oct 22 changed",
      message: "Now Memory Care, was Skilled Nursing",
      metadata: {
        date: "2026-10-22",
        dates: ["2026-10-22"],
        publishHistoryId: "h-1",
        changes: [{ date: moved.date, change: moved.change }],
      },
      email: {
        intro: "The latest published schedule changed these days for you.",
        days: [
          {
            date: "2026-10-22",
            rows: [
              expect.objectContaining({ label: "Before", tone: "muted", total: null }),
              expect.objectContaining({ label: "After", tone: "after", total: null }),
            ],
          },
        ],
        closing: "Open the schedule in DubGrid to see your whole week.",
        action: { label: "Open schedule", href: "/schedule?date=2026-10-22" },
      },
    });
  });

  it("keeps the row short: a new start time reads as the time alone, with no arrow", () => {
    const supervisor = shift({ jobName: "Supervisor", start: "07:00", end: "15:30" });
    const alert = buildShiftChangeAlert({
      days: [
        changedDay(
          "2026-12-08",
          { items: [supervisor] },
          { items: [{ ...supervisor, start: "08:00" }] },
        ),
      ],
      showDetails: true,
      publishHistoryId: "h-1",
    });

    expect(alert?.title).toBe("Your schedule for Tue, Dec 8 changed");
    expect(alert?.message).toBe("Now 8:00 AM - 3:30 PM, was 7:00 AM - 3:30 PM");
    expect(alert?.metadata.changes?.[0]).not.toHaveProperty("fields");
  });

  it("tells a day that lost its shift as Removed", () => {
    const alert = buildShiftChangeAlert({
      days: [removed],
      showDetails: true,
      publishHistoryId: "h-1",
    });
    expect(alert?.message).toBe(
      "Removed: Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 3:00 PM (8 hrs)",
    );
  });

  it("tells a shift on a day that had nothing as New, without Before and After", () => {
    const added = {
      date: "2026-10-23",
      change: describeShiftChange({ items: [] }, { items: [shift()] }, { date: "2026-10-23" }),
    };
    const alert = buildShiftChangeAlert({
      days: [added],
      showDetails: true,
      publishHistoryId: "h-1",
    });

    expect(alert?.message).toBe(
      "New: Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 3:00 PM (8 hrs)",
    );
    expect(written(alert?.email.days)).toEqual([
      "2026-10-23",
      "New: Day Shift, Registered Nurse, Skilled Nursing / 7:00 AM - 3:00 PM (8 hrs)",
    ]);
  });

  it("names the changed days in date order, with each day's sides by email", () => {
    const alert = buildShiftChangeAlert({
      days: [moved, removed],
      showDetails: true,
      publishHistoryId: "h-1",
    });

    expect(alert?.title).toBe("Your schedule changed on 2 days");
    expect(alert?.message).toBe("On Tue, Oct 20 and Thu, Oct 22.");
    expect(alert?.metadata.date).toBe("2026-10-20");
    expect(written(alert?.email.days)).toEqual([
      "2026-10-20",
      "Removed: Day Shift, Registered Nurse, Skilled Nursing / 7:00 AM - 3:00 PM (8 hrs)",
      "2026-10-22",
      "Before: Day Shift, Registered Nurse, *Skilled Nursing* / 7:00 AM - 3:00 PM (8 hrs)",
      "After: Day Shift, Registered Nurse, *Memory Care* / 7:00 AM - 3:00 PM (8 hrs)",
    ]);
  });

  it("names three days at most, then counts the rest, while the email keeps every day", () => {
    const day = (date: string) => ({
      date,
      change: describeShiftChange({ items: [shift()] }, { items: [] }, { date }),
    });
    const dates = ["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"];
    const withDetails = buildShiftChangeAlert({
      days: dates.map(day),
      showDetails: true,
      publishHistoryId: "h-1",
    });
    const withoutDetails = buildShiftChangeAlert({
      days: dates.map(day),
      showDetails: false,
      publishHistoryId: "h-1",
    });

    expect(withDetails?.message).toBe("On Mon, Oct 19, Tue, Oct 20, Wed, Oct 21 and 2 more days.");
    expect(withDetails?.email.days).toHaveLength(5);
    expect(withoutDetails?.message).toBe(
      "On Mon, Oct 19, Tue, Oct 20, Wed, Oct 21 and 2 more days. Open the schedule to see what changed.",
    );
  });

  it("gives a double shift day its totals and labeled items by email", () => {
    const alert = buildShiftChangeAlert({
      days: [double],
      showDetails: true,
      publishHistoryId: "h-1",
    });

    expect(written(alert?.email.days)).toEqual([
      "2026-10-24",
      "Before (16 hrs): Shift 1: Day Shift, Registered Nurse, Skilled Nursing / 7:00 AM - *3:00 PM (8 hrs)*; Shift 2 (removed): Evening Shift, Registered Nurse, Skilled Nursing / 3:00 PM - 11:00 PM (8 hrs)",
      "After (5 hrs): Shift 1: Day Shift, Registered Nurse, Skilled Nursing / 7:00 AM - *12:00 PM (5 hrs)*; Absence (new): Sick (part of day)",
    ]);
  });

  it("names only the days when the organization hides what changed", () => {
    const alert = buildShiftChangeAlert({
      days: [double, moved, removed],
      showDetails: false,
      publishHistoryId: "h-1",
    });
    const summary =
      "On Tue, Oct 20, Thu, Oct 22 and Sat, Oct 24. Open the schedule to see what changed.";

    expect(alert?.message).toBe(summary);
    expect(alert?.email).toEqual({
      intro: summary,
      days: [],
      closing: "",
      action: { label: "Open schedule", href: "/schedule?date=2026-10-20" },
    });
    expect(JSON.stringify(alert)).not.toMatch(/Day Shift|Skilled Nursing/);
    expect(alert?.metadata).not.toHaveProperty("changes");
  });

  it("sends nothing when no day changed", () => {
    const same = {
      date: "2026-10-22",
      change: describeShiftChange(
        { items: [shift()] },
        { items: [shift()] },
        { date: "2026-10-22" },
      ),
    };
    expect(
      buildShiftChangeAlert({ days: [same], showDetails: true, publishHistoryId: "h-1" }),
    ).toBeNull();
  });
});
