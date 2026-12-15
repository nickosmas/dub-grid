"use client";

import { useState, type CSSProperties } from "react";
import { MAX_DAYS_IN_A_WEEK, WEEKLY_OVERTIME_HOURS } from "@dubgrid/schedule-core";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import type { DayHours, PersonHours, WeekHours } from "./teamModel";
import {
  PLAIN_DAY_HOURS,
  dayCellText,
  describeDayHours,
  formatShortHours,
  formatWeekOf,
} from "./teamModel";
import { CardFoot, FootLink, TeamCard } from "./TeamParts";
import TeamPanel from "./TeamPanel";

const SHOWN = 5;
const DAY_LETTERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Seven day cells, then the week's figure. */
const WEEK_COLUMNS = "repeat(7, minmax(24px, 1fr)) 92px";

function cellColors(day: DayHours): CSSProperties {
  if (day.hours === null) return { background: "transparent" };
  if (!day.hours) {
    return {
      background: "var(--dg-color-bg-secondary)",
      border: "1px dashed var(--dg-color-border)",
    };
  }
  if (day.limit) {
    return {
      background: "color-mix(in srgb, var(--dg-color-danger) 16%, transparent)",
      color: "var(--dg-color-danger-text)",
    };
  }
  return {
    background: "color-mix(in srgb, var(--dg-color-brand) 16%, transparent)",
    color: "var(--dg-color-brand)",
  };
}

function DayCell({ day }: { day: DayHours }) {
  const lines = describeDayHours(day);
  return (
    <Hint content={lines.map(hint)}>
      <span
        role="img"
        aria-label={lines.join(", ")}
        className="dg-tabular-nums"
        style={{
          alignItems: "center",
          borderRadius: 6,
          boxSizing: "border-box",
          display: "flex",
          fontSize: 12,
          fontWeight: 600,
          height: 26,
          justifyContent: "center",
          minWidth: 0,
          ...cellColors(day),
        }}
      >
        {dayCellText(day)}
      </span>
    </Hint>
  );
}

/** The week's figure: hours red past 40, days red past 5, each only for its own limit. */
function WeekFigure({ week }: { week: WeekHours }) {
  const overHours = week.hours > WEEKLY_OVERTIME_HOURS;
  const overDays = week.days > MAX_DAYS_IN_A_WEEK;
  return (
    <span
      className="dg-tabular-nums"
      style={{
        color: "var(--dg-color-text-muted)",
        fontSize: 13,
        textAlign: "right",
        whiteSpace: "nowrap",
      }}
    >
      <span
        style={{
          color: overHours ? "var(--dg-color-danger-text)" : "var(--dg-color-text-primary)",
          fontWeight: 600,
        }}
      >
        {formatShortHours(week.hours)}
      </span>
      <span style={overDays ? { color: "var(--dg-color-danger-text)" } : undefined}>
        {` · ${week.days} ${week.days === 1 ? "day" : "days"}`}
      </span>
    </span>
  );
}

/** A week as seven day cells and its figure. */
function WeekDays({ week }: { week: WeekHours }) {
  return (
    <span
      style={{ alignItems: "center", display: "grid", gap: 4, gridTemplateColumns: WEEK_COLUMNS }}
    >
      {week.daily.map((day) => (
        <DayCell key={day.date} day={day} />
      ))}
      <WeekFigure week={week} />
    </span>
  );
}

function DayLetters() {
  return (
    <span
      aria-hidden
      style={{ display: "grid", gap: 4, gridTemplateColumns: WEEK_COLUMNS, textAlign: "center" }}
    >
      {DAY_LETTERS.map((letter) => (
        <span key={letter}>{letter}</span>
      ))}
      <span />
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
  const columns = `minmax(120px, 160px) repeat(${weekStarts.length}, minmax(0, 1fr))`;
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
          display: "grid",
          fontSize: 12,
          fontWeight: 500,
          gap: 28,
          gridTemplateColumns: columns,
          paddingBottom: 6,
        }}
      >
        <span role="columnheader">
          <span className="sr-only">Person</span>
        </span>
        {weekStarts.map((weekStart) => (
          <span
            role="columnheader"
            key={weekStart}
            style={{ display: "flex", flexDirection: "column", gap: 4 }}
          >
            <span>{formatWeekOf(weekStart)}</span>
            <DayLetters />
          </span>
        ))}
      </div>
      {rows.map((row) => (
        <div
          role="row"
          key={row.empId}
          style={{
            alignItems: "center",
            borderTop: "1px solid var(--dg-color-border-light)",
            display: "grid",
            gap: 28,
            gridTemplateColumns: columns,
            padding: "8px 0",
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
              <WeekDays week={week} />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Everyone's hours for the panel: each person, then a line per week naming
 * the week beside its days.
 */
function HoursList({ rows, nameOf }: { rows: PersonHours[]; nameOf: (empId: string) => string }) {
  return (
    <div>
      <span
        style={{
          color: "var(--dg-color-text-subtle)",
          display: "grid",
          fontSize: 12,
          fontWeight: 500,
          gap: 12,
          gridTemplateColumns: "104px minmax(0, 1fr)",
          paddingBottom: 6,
        }}
      >
        <span />
        <DayLetters />
      </span>
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {rows.map((row) => (
          <li
            key={row.empId}
            style={{
              borderTop: "1px solid var(--dg-color-border-light)",
              display: "flex",
              flexDirection: "column",
              gap: 6,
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
                  gridTemplateColumns: "104px minmax(0, 1fr)",
                }}
              >
                <span
                  className="dg-tabular-nums"
                  style={{
                    color: "var(--dg-color-text-subtle)",
                    fontSize: 12,
                    whiteSpace: "nowrap",
                  }}
                >
                  {formatWeekOf(week.weekStart)}
                </span>
                <WeekDays week={week} />
              </span>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The period's busiest people, each week as its seven days (owner, 2026-12-15):
 * a plain 8-hour day carries no number, and a day reads red from the one that
 * breaks a limit, a sixth day or the day that passes 40 hours. Hovering a day
 * names it, its hours and why it is red. See everyone opens the whole team.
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
  const note = `${went}A day with no number is ${PLAIN_DAY_HOURS} hours.`;
  return (
    <TeamCard
      title={title}
      count={rows.length > SHOWN ? `${SHOWN} busiest` : null}
      testId="team-hours"
      bodyStyle={{ padding: "12px 18px 4px" }}
    >
      <div className="dg-no-scrollbar" style={{ overflowX: "auto" }}>
        <div style={{ minWidth: 720 }}>
          <HoursTable rows={shown} weekStarts={weekStarts} nameOf={nameOf} />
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
          <HoursList rows={rows} nameOf={nameOf} />
        </TeamPanel>
      ) : null}
    </TeamCard>
  );
}
