"use client";

import { useState } from "react";
import { WEEKLY_OVERTIME_HOURS } from "@dubgrid/schedule-core";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { PersonHours, WeekHours } from "./teamModel";
import { formatShortHours, formatWeekOf } from "./teamModel";
import { CardFoot, FootLink, TeamCard } from "./TeamParts";

const SHOWN = 5;
/** The bar's full width: the 40-hour line sits at 40 of 48. */
const SCALE = 48;

function WeekBar({ week }: { week: WeekHours }) {
  const fill = week.pastLimit ? "var(--dg-color-warning)" : "var(--dg-color-brand)";
  const days = `${week.days} ${week.days === 1 ? "day" : "days"}`;
  return (
    <span style={{ alignItems: "center", display: "flex", gap: 10, minWidth: 0 }}>
      <span
        aria-hidden
        style={{
          background: "var(--dg-color-bg-secondary)",
          borderRadius: 4,
          flex: 1,
          height: 8,
          minWidth: 40,
          position: "relative",
        }}
      >
        <span
          style={{
            background: fill,
            borderRadius: 4,
            bottom: 0,
            left: 0,
            position: "absolute",
            top: 0,
            width: `${(Math.min(week.hours, SCALE) / SCALE) * 100}%`,
          }}
        />
        <span
          style={{
            background: "var(--dg-color-text-primary)",
            bottom: -3,
            left: `${(WEEKLY_OVERTIME_HOURS / SCALE) * 100}%`,
            opacity: 0.55,
            position: "absolute",
            top: -3,
            width: 2,
          }}
        />
      </span>
      <span
        className="dg-tabular-nums"
        style={{
          color: week.pastLimit
            ? "var(--dg-color-status-warning-text)"
            : "var(--dg-color-text-muted)",
          flexShrink: 0,
          fontSize: 13,
          fontWeight: week.pastLimit ? 600 : 500,
          textAlign: "right",
          whiteSpace: "nowrap",
          width: 96,
        }}
      >
        {`${formatShortHours(week.hours)} · ${days}`}
      </span>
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
          gap: 16,
          gridTemplateColumns: columns,
          paddingBottom: 6,
        }}
      >
        <span role="columnheader" className="sr-only">
          Person
        </span>
        {weekStarts.map((weekStart) => (
          <span role="columnheader" key={weekStart}>
            {formatWeekOf(weekStart)}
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
            gap: 16,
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
            <span role="cell" key={week.weekStart} style={{ minWidth: 0 }}>
              <WeekBar week={week} />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * The period's busiest people, a bar per week against the 40-hour line, with
 * days worked; amber past 40 hours or 5 days in a week, never red. See
 * everyone opens the whole team beside the page.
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
  const note =
    pastLimit > 0
      ? `${pastLimit} past 40 hours or 5 days in a week. The line marks 40 hours.`
      : "The line marks 40 hours in a week.";
  return (
    <TeamCard
      title={title}
      count={rows.length > SHOWN ? `${SHOWN} busiest` : null}
      testId="team-hours"
      bodyStyle={{ padding: "12px 18px 4px" }}
    >
      <div className="dg-no-scrollbar" style={{ overflowX: "auto" }}>
        <div style={{ minWidth: 560 }}>
          <HoursTable rows={shown} weekStarts={weekStarts} nameOf={nameOf} />
        </div>
      </div>
      <CardFoot>
        <span style={{ color: "var(--dg-color-text-subtle)", fontSize: 12 }}>{note}</span>
        {rows.length > SHOWN ? (
          <FootLink onClick={() => setAllOpen(true)}>See everyone</FootLink>
        ) : null}
      </CardFoot>
      <Sheet open={allOpen} onOpenChange={setAllOpen}>
        <SheetContent side="right" style={{ maxWidth: 640, width: "100%" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: "20px 20px 0" }}>
            <SheetTitle className="dg-modal-title">{title}</SheetTitle>
            <SheetDescription>{note}</SheetDescription>
          </div>
          <div style={{ overflowY: "auto", padding: "0 20px 20px" }}>
            <HoursTable rows={rows} weekStarts={weekStarts} nameOf={nameOf} />
          </div>
        </SheetContent>
      </Sheet>
    </TeamCard>
  );
}
