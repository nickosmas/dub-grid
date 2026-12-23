"use client";

import { type CSSProperties, useMemo, useState } from "react";
import {
  MAX_DAYS_IN_A_WEEK,
  WEEKLY_OVERTIME_HOURS,
  addDaysToIsoDate,
  hoursShade,
} from "@dubgrid/schedule-core";
import type { DayHours, PersonHours, WeekHours } from "./teamModel";
import {
  describeWeekFigure,
  describeWeekHours,
  formatShortHours,
  formatWeekRange,
} from "./teamModel";
import { MaybeHint } from "@/components/ui/hint";
import { PersonAvatar, type AvatarPerson } from "@/components/ui/person-avatar";
import { TruncationHint } from "@/components/ui/truncation-hint";
import { DaySquareLink, NeedsALook } from "./HoursDayCard";
import { type DayDetail, findHoursIssues } from "./teamDayModel";
import { CardFoot, FootLink, TeamCard } from "./TeamParts";
import TeamPanel from "./TeamPanel";

const SHOWN = 5;
const FINDINGS_SHOWN = 3;
/** A face and the name beside it. */
const NAME_WIDTH = 154;
/** Narrow enough that two weeks and their total fit a 1024px window. */
const COLUMN_GAP = 28;
const SQUARE = 30;
const SQUARE_GAP = 3;
const FIGURE_WIDTH = 84;
const WEEK_WIDTH = SQUARE * 7 + SQUARE_GAP * 6 + 12 + FIGURE_WIDTH;
const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const;
const SHADES = [1, 2, 3, 4] as const;

function squareLook(day: DayHours, detail: DayDetail | undefined): CSSProperties {
  if (day.hours == null) return { visibility: "hidden" };
  if (!day.worked) return { border: "1.5px dashed var(--dg-color-hours-off)" };
  if (day.limit || detail?.rowLimit) {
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

const SQUARE_STYLE: CSSProperties = {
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
};

/**
 * A day's square: its hours, darker for a longer day, red from the day a
 * limit breaks. A day in the period opens a card of the day on hover and the
 * day on the Schedule on click.
 */
function DaySquare({
  day,
  name,
  detail,
}: {
  day: DayHours;
  name: string;
  detail: DayDetail | undefined;
}) {
  const label = day.hours ? Math.round(day.hours * 10) / 10 : null;
  if (day.hours == null)
    return <span aria-hidden style={{ ...SQUARE_STYLE, ...squareLook(day, detail) }} />;
  return (
    <DaySquareLink
      name={name}
      day={day}
      detail={detail}
      style={{ ...SQUARE_STYLE, ...squareLook(day, detail) }}
    >
      {label}
    </DaySquareLink>
  );
}

/** A week: a square for each day, then its hours (red past 40) and days (red past 5). */
function WeekFigure({
  week,
  name,
  details,
}: {
  week: WeekHours;
  name: string;
  details: ReadonlyMap<string, DayDetail>;
}) {
  const figure = describeWeekFigure(week);
  return (
    <span
      role="group"
      aria-label={describeWeekHours(week)[0]}
      style={{ alignItems: "center", display: "flex", gap: 12, width: WEEK_WIDTH }}
    >
      <span style={{ display: "flex", gap: SQUARE_GAP }}>
        {week.daily.map((day) => (
          <DaySquare key={day.date} day={day} name={name} detail={details.get(day.date)} />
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
        <MaybeHint content={figure.hours}>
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
        </MaybeHint>
        <MaybeHint content={figure.days}>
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
        </MaybeHint>
      </span>
    </span>
  );
}

/** The week's range over each day's letter and date, lined up with its squares. */
function WeekHeader({ weekStart, todayKey }: { weekStart: string; todayKey: string }) {
  return (
    <span style={{ display: "flex", flexDirection: "column", gap: 6, width: WEEK_WIDTH }}>
      <span style={{ color: "var(--dg-color-text-primary)", fontSize: 13, fontWeight: 600 }}>
        {formatWeekRange(weekStart)}
      </span>
      <span aria-hidden style={{ display: "flex", gap: SQUARE_GAP }}>
        {DAY_LETTERS.map((letter, offset) => {
          const dateKey = addDaysToIsoDate(weekStart, offset);
          const day = Number(dateKey.slice(8));
          return (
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
              {/* Every date takes the circle's height, so each week's heading lines up. */}
              <span
                className={dateKey === todayKey ? "dg-today-number" : undefined}
                style={{ alignItems: "center", display: "inline-flex", height: "1.75em" }}
              >
                {day}
              </span>
            </span>
          );
        })}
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

type DetailsOf = (empId: string) => ReadonlyMap<string, DayDetail>;
type PersonOf = (empId: string) => AvatarPerson;

function HoursTable({
  rows,
  weekStarts,
  nameOf,
  personOf,
  detailsOf,
  todayKey,
}: {
  rows: PersonHours[];
  weekStarts: string[];
  nameOf: (empId: string) => string;
  personOf: PersonOf;
  detailsOf: DetailsOf;
  todayKey: string;
}) {
  const withTotal = weekStarts.length > 1;
  const columns = `minmax(${NAME_WIDTH}px, 1fr) repeat(${weekStarts.length}, ${WEEK_WIDTH}px)${withTotal ? " 64px" : ""}`;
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
          columnGap: COLUMN_GAP,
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
            <WeekHeader weekStart={weekStart} todayKey={todayKey} />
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
            columnGap: COLUMN_GAP,
            display: "grid",
            gridTemplateColumns: columns,
            padding: "9px 0",
          }}
        >
          <span
            role="rowheader"
            style={{ alignItems: "center", display: "flex", gap: 10, minWidth: 0 }}
          >
            <PersonAvatar person={personOf(row.empId)} name={nameOf(row.empId)} size={28} />
            <TruncationHint content={nameOf(row.empId)}>
              <span
                style={{
                  color: "var(--dg-color-text-primary)",
                  fontSize: 14,
                  fontWeight: 600,
                  minWidth: 0,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {nameOf(row.empId)}
              </span>
            </TruncationHint>
          </span>
          {row.weeks.map((week) => (
            <span role="cell" key={week.weekStart}>
              <WeekFigure week={week} name={nameOf(row.empId)} details={detailsOf(row.empId)} />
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
  nameOf,
  personOf,
  detailsOf,
}: {
  rows: PersonHours[];
  nameOf: (empId: string) => string;
  personOf: PersonOf;
  detailsOf: DetailsOf;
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
          <span style={{ alignItems: "center", display: "flex", gap: 12 }}>
            <PersonAvatar person={personOf(row.empId)} name={nameOf(row.empId)} size={28} />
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
              <WeekFigure week={week} name={nameOf(row.empId)} details={detailsOf(row.empId)} />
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
 * Over it, Needs a look names each broken limit and short turnaround; a day's
 * square shows the day on hover and opens it on the Schedule (owner,
 * 2026-12-15). See all opens the whole team.
 */
export default function TeamHoursCard({
  title,
  rows,
  weekStarts,
  nameOf,
  personOf,
  detailsOf,
  todayKey,
}: {
  title: string;
  rows: PersonHours[];
  weekStarts: string[];
  nameOf: (empId: string) => string;
  personOf: PersonOf;
  detailsOf: DetailsOf;
  todayKey: string;
}) {
  const [allOpen, setAllOpen] = useState(false);
  const findings = useMemo(
    () => findHoursIssues(rows, detailsOf, todayKey),
    [rows, detailsOf, todayKey],
  );
  if (rows.length === 0) return null;
  const shown = rows.slice(0, SHOWN);
  const pastLimit = rows.filter((row) => row.pastLimit).length;
  const went =
    pastLimit > 0
      ? `${pastLimit} ${pastLimit === 1 ? "person" : "people"} went past 40 hours or 5 days in a week. `
      : "";
  const note = `${went}Darker is a longer day; red from the day a limit breaks. Point at a day to see it.`;
  return (
    <TeamCard
      title={title}
      count={rows.length > SHOWN ? `${SHOWN} of ${rows.length}` : null}
      testId="team-hours"
      bodyStyle={{ padding: "12px 18px 4px" }}
    >
      <NeedsALook
        findings={findings.slice(0, FINDINGS_SHOWN)}
        total={findings.length}
        nameOf={nameOf}
      />
      <div className="dg-no-scrollbar" style={{ overflowX: "auto" }}>
        <div
          style={{
            minWidth:
              NAME_WIDTH +
              weekStarts.length * (WEEK_WIDTH + COLUMN_GAP) +
              (weekStarts.length > 1 ? 64 + COLUMN_GAP : 0),
          }}
        >
          <HoursTable
            rows={shown}
            weekStarts={weekStarts}
            nameOf={nameOf}
            personOf={personOf}
            detailsOf={detailsOf}
            todayKey={todayKey}
          />
        </div>
      </div>
      <ShadeKey />
      <CardFoot>
        <span style={{ color: "var(--dg-color-text-subtle)", fontSize: 12 }}>{note}</span>
        {rows.length > SHOWN ? <FootLink onClick={() => setAllOpen(true)}>See all</FootLink> : null}
      </CardFoot>
      {allOpen ? (
        <TeamPanel title={title} subtitle={note} onClose={() => setAllOpen(false)}>
          <NeedsALook findings={findings} total={findings.length} nameOf={nameOf} />
          <HoursList rows={rows} nameOf={nameOf} personOf={personOf} detailsOf={detailsOf} />
        </TeamPanel>
      ) : null}
    </TeamCard>
  );
}
