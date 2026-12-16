"use client";

import { useState } from "react";
import { MAX_DAYS_IN_A_WEEK, WEEKLY_OVERTIME_HOURS } from "@dubgrid/schedule-core";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import type { PersonHours, WeekHours } from "./teamModel";
import { describeWeekHours, formatShortHours, formatWeekRange } from "./teamModel";
import { CardFoot, FootLink, TeamCard } from "./TeamParts";
import TeamPanel from "./TeamPanel";

const SHOWN = 5;
/** The bar runs to 60 hours, or further when someone works more, so 40 sits two thirds along. */
const MIN_SCALE = 60;
const WEEK_COLUMN = "minmax(232px, 264px)";

function barScale(rows: readonly PersonHours[]): number {
  const most = Math.max(0, ...rows.flatMap((row) => row.weeks.map((week) => week.hours)));
  return Math.max(MIN_SCALE, Math.ceil(most / 10) * 10);
}

/** Blue up to 40 hours, red past it, against a line at 40. */
function WeekBar({ hours, scale }: { hours: number; scale: number }) {
  const pct = (value: number) => `${(Math.min(value, scale) / scale) * 100}%`;
  const over = hours > WEEKLY_OVERTIME_HOURS;
  return (
    <span aria-hidden style={{ flex: 1, height: 8, minWidth: 72, position: "relative" }}>
      <span
        style={{
          background: "var(--dg-color-bg-secondary)",
          borderRadius: 999,
          inset: 0,
          position: "absolute",
        }}
      />
      <span
        style={{
          background: "var(--dg-color-brand)",
          borderRadius: over ? "999px 0 0 999px" : 999,
          bottom: 0,
          left: 0,
          position: "absolute",
          top: 0,
          width: pct(Math.min(hours, WEEKLY_OVERTIME_HOURS)),
        }}
      />
      {over ? (
        <span
          style={{
            background: "var(--dg-color-danger)",
            borderRadius: "0 999px 999px 0",
            bottom: 0,
            left: pct(WEEKLY_OVERTIME_HOURS),
            position: "absolute",
            top: 0,
            width: `calc(${pct(hours)} - ${pct(WEEKLY_OVERTIME_HOURS)})`,
          }}
        />
      ) : null}
      <span
        style={{
          borderLeft: "1.5px solid var(--dg-color-text-subtle)",
          bottom: -5,
          left: pct(WEEKLY_OVERTIME_HOURS),
          position: "absolute",
          top: -5,
        }}
      />
    </span>
  );
}

/** A week: its hours (red past 40), the bar, and its days (red past 5). Hover lists the days worked. */
function WeekFigure({ week, scale }: { week: WeekHours; scale: number }) {
  const lines = describeWeekHours(week);
  const overDays = week.days > MAX_DAYS_IN_A_WEEK;
  return (
    <Hint content={lines.map(hint)}>
      <span
        role="img"
        aria-label={lines.join(", ")}
        className="dg-tabular-nums"
        style={{ alignItems: "center", display: "flex", gap: 12, minWidth: 0 }}
      >
        <span
          style={{
            color:
              week.hours > WEEKLY_OVERTIME_HOURS
                ? "var(--dg-color-danger-text)"
                : "var(--dg-color-text-primary)",
            flexShrink: 0,
            fontSize: 14,
            fontWeight: 600,
            width: 44,
          }}
        >
          {formatShortHours(week.hours)}
        </span>
        <WeekBar hours={week.hours} scale={scale} />
        <span
          style={{
            color: overDays ? "var(--dg-color-danger-text)" : "var(--dg-color-text-muted)",
            flexShrink: 0,
            fontSize: 13,
            whiteSpace: "nowrap",
            width: 48,
          }}
        >
          {`${week.days} ${week.days === 1 ? "day" : "days"}`}
        </span>
      </span>
    </Hint>
  );
}

function HoursTable({
  rows,
  weekStarts,
  scale,
  nameOf,
}: {
  rows: PersonHours[];
  weekStarts: string[];
  scale: number;
  nameOf: (empId: string) => string;
}) {
  const withTotal = weekStarts.length > 1;
  const columns = `minmax(120px, 1fr) repeat(${weekStarts.length}, ${WEEK_COLUMN})${withTotal ? " 64px" : ""}`;
  return (
    <div
      role="table"
      aria-label="Hours each week"
      style={{ display: "flex", flexDirection: "column" }}
    >
      <div
        role="row"
        style={{
          color: "var(--dg-color-text-subtle)",
          columnGap: 32,
          display: "grid",
          fontSize: 12,
          fontWeight: 500,
          gridTemplateColumns: columns,
          paddingBottom: 8,
        }}
      >
        <span role="columnheader">Name</span>
        {weekStarts.map((weekStart) => (
          <span role="columnheader" key={weekStart} className="dg-tabular-nums">
            {formatWeekRange(weekStart)}
          </span>
        ))}
        {withTotal ? (
          <span role="columnheader" style={{ textAlign: "right" }}>
            {`${weekStarts.length} weeks`}
          </span>
        ) : null}
      </div>
      {rows.map((row) => (
        <div
          role="row"
          key={row.empId}
          style={{
            alignItems: "center",
            borderTop: "1px solid var(--dg-color-border-light)",
            columnGap: 32,
            display: "grid",
            gridTemplateColumns: columns,
            padding: "10px 0",
          }}
        >
          <span
            role="rowheader"
            style={{
              color: "var(--dg-color-text-primary)",
              fontSize: 14,
              fontWeight: 600,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {nameOf(row.empId)}
          </span>
          {row.weeks.map((week) => (
            <span role="cell" key={week.weekStart} style={{ minWidth: 0 }}>
              <WeekFigure week={week} scale={scale} />
            </span>
          ))}
          {withTotal ? (
            <span
              role="cell"
              className="dg-tabular-nums"
              style={{
                color: "var(--dg-color-text-primary)",
                fontSize: 14,
                fontWeight: 600,
                textAlign: "right",
              }}
            >
              {formatShortHours(row.total)}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** Everyone's hours for the panel: each person and their total, then a line per week. */
function HoursList({
  rows,
  scale,
  nameOf,
}: {
  rows: PersonHours[];
  scale: number;
  nameOf: (empId: string) => string;
}) {
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {rows.map((row) => (
        <li
          key={row.empId}
          style={{
            borderTop: "1px solid var(--dg-color-border-light)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
            padding: "12px 0",
          }}
        >
          <span style={{ alignItems: "baseline", display: "flex", gap: 12 }}>
            <span
              className="dg-type-content-group-heading"
              style={{
                color: "var(--dg-color-text-primary)",
                flex: 1,
                fontSize: 14,
                fontWeight: 600,
                minWidth: 0,
                overflowWrap: "anywhere",
              }}
            >
              {nameOf(row.empId)}
            </span>
            <span
              className="dg-tabular-nums"
              style={{ color: "var(--dg-color-text-muted)", fontSize: 13, whiteSpace: "nowrap" }}
            >
              {formatShortHours(row.total)}
            </span>
          </span>
          {row.weeks.map((week) => (
            <span
              key={week.weekStart}
              style={{
                alignItems: "center",
                display: "grid",
                gap: 12,
                gridTemplateColumns: "92px minmax(0, 1fr)",
              }}
            >
              <span
                className="dg-tabular-nums"
                style={{ color: "var(--dg-color-text-subtle)", fontSize: 12, whiteSpace: "nowrap" }}
              >
                {formatWeekRange(week.weekStart)}
              </span>
              <WeekFigure week={week} scale={scale} />
            </span>
          ))}
        </li>
      ))}
    </ul>
  );
}

/**
 * The period's busiest people as a table of weeks (owner, 2026-12-15): each
 * week's hours, a bar that turns red past 40 and the days worked, red past 5,
 * then the period's total. Hovering a week lists its days. See everyone opens
 * the whole team.
 */
export default function TeamHoursCard({
  title,
  rows,
  weekStarts,
  nameOf,
}: {
  title: string;
  rows: PersonHours[];
  weekStarts: string[];
  nameOf: (empId: string) => string;
}) {
  const [allOpen, setAllOpen] = useState(false);
  if (rows.length === 0) return null;
  const shown = rows.slice(0, SHOWN);
  const scale = barScale(rows);
  const pastLimit = rows.filter((row) => row.pastLimit).length;
  const went =
    pastLimit > 0
      ? `${pastLimit} ${pastLimit === 1 ? "person" : "people"} went past 40 hours or 5 days in a week. `
      : "";
  const note = `${went}The line marks ${WEEKLY_OVERTIME_HOURS} hours.`;
  return (
    <TeamCard
      title={title}
      count={rows.length > SHOWN ? `${SHOWN} busiest` : null}
      testId="team-hours"
      bodyStyle={{ padding: "12px 18px 4px" }}
    >
      <div className="dg-no-scrollbar" style={{ overflowX: "auto" }}>
        <div style={{ minWidth: 720 }}>
          <HoursTable rows={shown} weekStarts={weekStarts} scale={scale} nameOf={nameOf} />
        </div>
      </div>
      <CardFoot>
        <span style={{ color: "var(--dg-color-text-subtle)", fontSize: 12 }}>{note}</span>
        {rows.length > SHOWN ? (
          <FootLink onClick={() => setAllOpen(true)}>See everyone</FootLink>
        ) : null}
      </CardFoot>
      {allOpen ? (
        <TeamPanel title={title} subtitle={note} onClose={() => setAllOpen(false)}>
          <HoursList rows={rows} scale={scale} nameOf={nameOf} />
        </TeamPanel>
      ) : null}
    </TeamCard>
  );
}
