"use client";

import type { ActivityCategoryCount } from "@/lib/activity-log-utils";

interface ActivityPeriodStatsProps {
  total: number;
  dayCount: number;
  actorCount: number;
  categories: ActivityCategoryCount[];
  /** "this week", "in August 2026". Names the period the counts cover. */
  periodPhrase: string;
  /** The period held more events than one page. */
  truncated?: boolean;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** One line over the log: how much happened in the period, and mostly what. */
export function ActivityPeriodStats({
  total,
  dayCount,
  actorCount,
  categories,
  periodPhrase,
  truncated = false,
}: ActivityPeriodStatsProps) {
  const top = categories[0] ?? null;
  const parts = [
    `${truncated ? "Latest " : ""}${plural(total, "event")} ${periodPhrase}`,
    `on ${plural(dayCount, "day")}`,
    `by ${plural(actorCount, "person", "people")}`,
    top && categories.length > 1 ? `mostly ${top.label} (${top.count})` : null,
  ].filter(Boolean);
  return <p className="dg-activity-summary-line">{parts.join(" · ")}</p>;
}

/** The checkbox that hides what the system did on its own. */
export function AutomaticUpdatesToggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="dg-activity-automatic-toggle">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      Show automatic updates
    </label>
  );
}
