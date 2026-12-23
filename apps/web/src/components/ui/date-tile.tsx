import { getScheduleDateTileParts } from "@dubgrid/schedule-core";

/**
 * The one date tile on the web (owner, 2026-12-22), the app's
 * `ScheduleDateTile` too: the weekday or month small over the day, whose
 * number is red when it is today.
 */
export function DateTile({
  date,
  todayKey,
  monthShown = false,
}: {
  date: string;
  /** Today in the organization. */
  todayKey: string;
  /** The surface already names the month, so the tile keeps the weekday. */
  monthShown?: boolean;
}) {
  const parts = getScheduleDateTileParts(date, todayKey, { monthShown });
  return (
    <span role="img" aria-label={parts.accessibilityLabel} className="dg-date-tile">
      <span className="dg-date-tile__top">{parts.topLabel}</span>
      <span
        className={`dg-date-tile__day dg-tabular-nums${date === todayKey ? " dg-today-number" : ""}`}
      >
        {parts.dayLabel}
      </span>
      {parts.yearLabel ? (
        <span className="dg-date-tile__top dg-tabular-nums">{parts.yearLabel}</span>
      ) : null}
    </span>
  );
}
