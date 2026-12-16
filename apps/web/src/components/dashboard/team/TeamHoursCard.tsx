"use client";

import { type CSSProperties, useState } from "react";
import {
  MAX_DAYS_IN_A_WEEK,
  WEEKLY_OVERTIME_HOURS,
  addDaysToIsoDate,
  hoursShade,
} from "@dubgrid/schedule-core";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import type { DayHours, PersonHours, WeekHours } from "./teamModel";
import { describeWeekHours, formatShortHours, formatWeekRange } from "./teamModel";
import { CardFoot, FootLink, TeamCard } from "./TeamParts";
import TeamPanel from "./TeamPanel";

const SHOWN = 5;
const SQUARE = 30;
const SQUARE_GAP = 3;
const FIGURE_WIDTH = 84;
const WEEK_WIDTH = SQUARE * 7 + SQUARE_GAP * 6 + 12 + FIGURE_WIDTH;
const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const;
const SHADES = [1, 2, 3, 4] as const;

function squareLook(day: DayHours): CSSProperties {
  if (day.hours == null) return { visibility: "hidden" };
  if (!day.worked) return { border: "1px dashed var(--dg-color-border-strong)" };
  if (day.limit) {
    return {
      background: "var(--dg-color-hours-over)",
      border: "1.5px solid var(--dg-color-danger)",
      color: "var(--dg-color-danger-text)",
    };
  }
  const shade = day.hours > 0 ? hoursShade(day.hours) : 1;
  return {
    background: `var(--dg-color-hours-${shade})`,
    color: shade === 4 ? "var(--dg-color-hours-4-text)" : "var(--dg-color-hours-text)",
  };
}

/** A day's square: its hours, darker for a longer day, red from the day a limit breaks. */
function DaySquare({ day }: { day: DayHours }) {
  return (
    <span
      aria-hidden
      className="dg-tabular-nums"
      style={{
        alignItems: "center",
        borderRadius: 5,
        boxSizing: "border-box",
        display: "flex",
        flexShrink: 0,
        fontSize: 12,
        fontWeight: 600,
        height: 28,
        justifyContent: "center",
        width: SQUARE,
        ...squareLook(day),
      }}
    >
      {day.hours ? Math.round(day.hours * 10) / 10 : null}
    </span>
  );
}

/** A week: a square for each day, then its hours (red past 40) and days (red past 5). Hover names each day. */
function WeekFigure({ week }: { week: WeekHours }) {
  const lines = describeWeekHours(week);
  return (
    <Hint content={lines.map(hint)}>
      <span
        role="img"
        aria-label={lines.join(", ")}
        style={{ alignItems: "center", display: "flex", gap: 12, width: WEEK_WIDTH }}
      >
        <span style={{ display: "flex", gap: SQUARE_GAP }}>
          {week.daily.map((day) => (
            <DaySquare key={day.date} day={day} />
          ))}
        </span>
        <span
          className="dg-tabular-nums"
          style={{
            fontSize: 14,
            textAlign: "right",
            whiteSpace: "nowrap",
            width: FIGURE_WIDTH,
          }}
        >
          <span
            style={{
              color:
                week.hours > WEEKLY_OVERTIME_HOURS
                  ? "var(--dg-color-danger-text)"
                  : "var(--dg-color-text-primary)",
              fontWeight: 600,
            }}
          >
            {formatShortHours(week.hours)}
          </span>
          <span
            style={{
              color:
                week.days > MAX_DAYS_IN_A_WEEK
                  ? "var(--dg-color-danger-text)"
                  : "var(--dg-color-text-muted)",
            }}
          >
            {` · ${week.days}d`}
          </span>
        </span>
      </span>
    </Hint>
  );
}

/** The week's range over each day's letter and date, lined up with its squares. */
function WeekHeader({ weekStart }: { weekStart: string }) {
  return (
    <span style={{ display: "flex", flexDirection: "column", gap: 6, width: WEEK_WIDTH }}>
      <span style={{ color: "var(--dg-color-text-primary)", fontSize: 13, fontWeight: 600 }}>
        {formatWeekRange(weekStart)}
      </span>
      <span aria-hidden style={{ display: "flex", gap: SQUARE_GAP }}>
        {DAY_LETTERS.map((letter, offset) => (
          <span
            key={offset}
            className="dg-tabular-nums"
            style={{
              color: "var(--dg-color-text-muted)",
              fontSize: 12,
              lineHeight: "15px",
              textAlign: "center",
              width: SQUARE,
            }}
          >
            {letter}
            <br />
            {Number(addDaysToIsoDate(weekStart, offset).slice(8))}
          </span>
        ))}
      </span>
    </span>
  );
}

function ShadeKey() {
  return (
    <span
      aria-hidden
      style={{
        alignItems: "center",
        color: "var(--dg-color-text-muted)",
        display: "flex",
        fontSize: 12,
        gap: 6,
        padding: "4px 0 12px",
      }}
    >
      <span>Fewer hours</span>
      {SHADES.map((shade) => (
        <span
          key={shade}
          style={{
            background: `var(--dg-color-hours-${shade})`,
            borderRadius: 3,
            height: 14,
            width: 16,
          }}
        />
      ))}
      <span>More</span>
    </span>
  );
}

function HoursTable({
  rows,
  weekStarts,
  nameOf,
}: {
  rows: PersonHours[];
  weekStarts: string[];
  nameOf: (empId: string) => string;
}) {
  const withTotal = weekStarts.length > 1;
  const columns = `minmax(120px, 1fr) repeat(${weekStarts.length}, ${WEEK_WIDTH}px)${withTotal ? " 64px" : ""}`;
  return (
    <div
      role="table"
      aria-label="Hours each week"
      style={{ display: "flex", flexDirection: "column" }}
    >
      <div
        role="row"
        style={{
          alignItems: "end",
          color: "var(--dg-color-text-subtle)",
          columnGap: 36,
          display: "grid",
          fontSize: 12,
          fontWeight: 500,
          gridTemplateColumns: columns,
          paddingBottom: 8,
        }}
      >
        <span role="columnheader">Name</span>
        {weekStarts.map((weekStart) => (
          <span role="columnheader" key={weekStart}>
            <WeekHeader weekStart={weekStart} />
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
            columnGap: 36,
            display: "grid",
            gridTemplateColumns: columns,
            padding: "9px 0",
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
            <span role="cell" key={week.weekStart}>
              <WeekFigure week={week} />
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
function HoursList({ rows, nameOf }: { rows: PersonHours[]; nameOf: (empId: string) => string }) {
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
                gridTemplateColumns: "92px auto",
              }}
            >
              <span
                className="dg-tabular-nums"
                style={{ color: "var(--dg-color-text-subtle)", fontSize: 12, whiteSpace: "nowrap" }}
              >
                {formatWeekRange(week.weekStart)}
              </span>
              <WeekFigure week={week} />
            </span>
          ))}
        </li>
      ))}
    </ul>
  );
}

/**
 * The period's busiest people as a table of weeks (owner, 2026-12-15): each
 * day a square holding its hours, darker for a longer day and red from the
 * day a limit breaks, then the week's hours and days and the period's total.
 * Hovering a week names each day. See everyone opens the whole team.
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
  const pastLimit = rows.filter((row) => row.pastLimit).length;
  const went =
    pastLimit > 0
      ? `${pastLimit} ${pastLimit === 1 ? "person" : "people"} went past 40 hours or 5 days in a week. `
      : "";
  const note = `${went}Darker is a longer day; red from the day a limit breaks.`;
  return (
    <TeamCard
      title={title}
      count={rows.length > SHOWN ? `${SHOWN} busiest` : null}
      testId="team-hours"
      bodyStyle={{ padding: "12px 18px 4px" }}
    >
      <div className="dg-no-scrollbar" style={{ overflowX: "auto" }}>
        <div
          style={{
            minWidth:
              120 + weekStarts.length * (WEEK_WIDTH + 36) + (weekStarts.length > 1 ? 100 : 0),
          }}
        >
          <HoursTable rows={shown} weekStarts={weekStarts} nameOf={nameOf} />
        </div>
      </div>
      <ShadeKey />
      <CardFoot>
        <span style={{ color: "var(--dg-color-text-subtle)", fontSize: 12 }}>{note}</span>
        {rows.length > SHOWN ? (
          <FootLink onClick={() => setAllOpen(true)}>See everyone</FootLink>
        ) : null}
      </CardFoot>
      {allOpen ? (
        <TeamPanel title={title} subtitle={note} onClose={() => setAllOpen(false)}>
          <HoursList rows={rows} nameOf={nameOf} />
        </TeamPanel>
      ) : null}
    </TeamCard>
  );
}
