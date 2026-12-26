"use client";

import Link from "next/link";
import { Fragment } from "react";
import { EmptyState } from "@/components/EmptyState";
import { TruncationHint } from "@/components/ui/truncation-hint";
import type { SectionCoverage } from "@/lib/dashboard-stats";
import type { PublishedWindowState } from "@/lib/schedule-logic";
import { TEAM_COVERAGE_ID } from "./teamIds";
import { TEAM_EMPTY_BODY, TeamCard } from "./TeamParts";
import {
  coverageCell,
  coverageCounts,
  describeAreaNeed,
  describeScheduledOfRequired,
  describeShort,
  formatDayDate,
  orderAreasWorstFirst,
  periodWeekStarts,
} from "./teamModel";

const WEEKDAY = ["S", "M", "T", "W", "T", "F", "S"];

const CELL = {
  short: { bg: "var(--dg-color-danger-bg)", fg: "var(--dg-color-danger-text)", weight: 700 },
  staffed: { bg: "var(--dg-color-success-bg)", fg: "var(--dg-color-success-text)", weight: 500 },
  none: { bg: "var(--dg-color-bg-secondary)", fg: "var(--dg-color-text-subtle)", weight: 500 },
} as const;

function dayParts(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return { weekday: WEEKDAY[new Date(Date.UTC(year, month - 1, day)).getUTCDay()], day };
}

/**
 * Each area's staffing day by day for the period on screen, as counts: staff
 * scheduled out of staff needed in every cell, worst area first, each row
 * ending in its total. A cell opens that day on the schedule, in Day view.
 */
export default function CoverageByAreaCard({
  title,
  sections,
  dateKeys,
  todayKey,
  hasRequirements,
  canManageCoverage,
  publishedWindowState,
}: {
  title: string;
  sections: SectionCoverage[];
  dateKeys: string[];
  todayKey: string;
  hasRequirements: boolean;
  canManageCoverage: boolean;
  publishedWindowState: PublishedWindowState;
}) {
  if (!hasRequirements) {
    return (
      <TeamCard
        title={title}
        testId="team-coverage"
        id={TEAM_COVERAGE_ID}
        bodyStyle={TEAM_EMPTY_BODY}
      >
        <EmptyState
          size="inline"
          title="Coverage isn't set up"
          description="Set how many staff each shift needs to see who's short."
          action={
            canManageCoverage ? (
              <Link href="/settings?section=schedule-coverage" className="dg-btn dg-btn-secondary">
                Set up coverage
              </Link>
            ) : undefined
          }
        />
      </TeamCard>
    );
  }
  if (publishedWindowState === "unpublished") {
    return (
      <TeamCard
        title={title}
        testId="team-coverage"
        id={TEAM_COVERAGE_ID}
        bodyStyle={TEAM_EMPTY_BODY}
      >
        <EmptyState
          size="inline"
          title="Not published yet"
          description="Coverage shows here once these days are published."
        />
      </TeamCard>
    );
  }

  const counts = coverageCounts(sections);
  if (counts.required === 0) {
    return (
      <TeamCard
        title={title}
        testId="team-coverage"
        id={TEAM_COVERAGE_ID}
        bodyStyle={TEAM_EMPTY_BODY}
      >
        <EmptyState
          size="inline"
          title="Nobody needed"
          description="Coverage asks for no staff on these days."
        />
      </TeamCard>
    );
  }
  const areas = orderAreasWorstFirst(sections);
  const weeks = periodWeekStarts(dateKeys);
  const splitAfter = new Set(
    weeks.slice(1).map((weekStart) => dateKeys[dateKeys.indexOf(weekStart) - 1]),
  );
  const columns = dateKeys
    .map((key) => (splitAfter.has(key) ? "minmax(40px, 1fr) 8px" : "minmax(40px, 1fr)"))
    .join(" ");
  const subtitle = (
    <>
      {describeScheduledOfRequired(counts)} · {describeShort(counts.short)}
      {publishedWindowState === "partial" ? " · Published days only" : null}
    </>
  );

  return (
    <TeamCard
      title={title}
      count={counts.pct == null ? null : `${counts.pct}%`}
      subtitle={subtitle}
      testId="team-coverage"
      id={TEAM_COVERAGE_ID}
      bodyStyle={{ padding: "12px 0 14px" }}
    >
      <div className="dg-no-scrollbar" style={{ overflowX: "auto", padding: "0 18px" }}>
        <div
          role="table"
          aria-label={`${title}, staff scheduled out of staff needed each day`}
          style={{
            alignItems: "center",
            display: "grid",
            gap: 4,
            gridTemplateColumns: `fit-content(min(260px, 40vw)) ${columns} 84px`,
            minWidth: 820,
          }}
        >
          <div role="row" style={{ display: "contents" }}>
            <span
              role="columnheader"
              style={{
                background: "var(--dg-color-surface)",
                left: 0,
                position: "sticky",
                zIndex: 1,
                alignSelf: "stretch",
                minWidth: 120,
              }}
            >
              <span className="sr-only">Area</span>
            </span>
            {dateKeys.map((key) => {
              const { weekday, day } = dayParts(key);
              const today = key === todayKey;
              return (
                <Fragment key={key}>
                  <span
                    role="columnheader"
                    className="dg-tabular-nums"
                    style={{
                      color: "var(--dg-color-text-subtle)",
                      display: "flex",
                      flexDirection: "column",
                      fontSize: 12,
                      fontWeight: 500,
                      lineHeight: "14px",
                      textAlign: "center",
                    }}
                  >
                    {weekday}
                    <span
                      style={{
                        color: "var(--dg-color-text-muted)",
                        fontSize: 12,
                        fontWeight: 500,
                      }}
                    >
                      {today ? <span className="dg-today-number">{day}</span> : day}
                    </span>
                  </span>
                  {splitAfter.has(key) ? <span aria-hidden /> : null}
                </Fragment>
              );
            })}
            <span role="columnheader">
              <span className="sr-only">Total</span>
            </span>
          </div>
          {areas.map((area) => {
            const total = coverageCounts([area]);
            const need = describeAreaNeed(area);
            const byDay = new Map(area.daily.map((day) => [day.dateKey, day]));
            return (
              <div role="row" key={area.focusAreaId} style={{ display: "contents" }}>
                <span
                  role="rowheader"
                  style={{
                    alignSelf: "stretch",
                    background: "var(--dg-color-surface)",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    left: 0,
                    lineHeight: "17px",
                    minWidth: 0,
                    paddingRight: 8,
                    position: "sticky",
                    zIndex: 1,
                  }}
                >
                  <TruncationHint content={area.focusAreaName}>
                    <span
                      className="dg-type-content-group-heading"
                      style={{
                        color: "var(--dg-color-text-primary)",
                        fontSize: 14,
                        fontWeight: 600,
                        minWidth: 0,
                        overflowX: "clip",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {area.focusAreaName}
                    </span>
                  </TruncationHint>
                  {need ? (
                    <span style={{ color: "var(--dg-color-text-subtle)", fontSize: 12 }}>
                      {need}
                    </span>
                  ) : null}
                </span>
                {dateKeys.map((key) => {
                  const day = byDay.get(key);
                  const cell = day
                    ? coverageCell(day)
                    : { state: "none" as const, text: null, label: "No staff needed" };
                  const look = CELL[cell.state];
                  return (
                    <Fragment key={key}>
                      <Link
                        role="cell"
                        href={`/schedule?view=day&date=${key}`}
                        aria-label={`${area.focusAreaName}, ${formatDayDate(key)}: ${cell.label}`}
                        title={cell.label}
                        className="dg-tabular-nums dg-team-coverage-cell"
                        style={{
                          alignItems: "center",
                          background: look.bg,
                          borderRadius: 6,
                          color: look.fg,
                          display: "flex",
                          fontSize: 12,
                          fontWeight: look.weight,
                          height: 32,
                          justifyContent: "center",
                          opacity: key < todayKey ? 0.5 : 1,
                          textDecoration: "none",
                        }}
                      >
                        {cell.text ?? "–"}
                      </Link>
                      {splitAfter.has(key) ? <span aria-hidden /> : null}
                    </Fragment>
                  );
                })}
                <span
                  role="cell"
                  className="dg-tabular-nums"
                  style={{
                    alignItems: "flex-end",
                    display: "flex",
                    flexDirection: "column",
                    lineHeight: "17px",
                  }}
                >
                  <span
                    style={{ color: "var(--dg-color-text-primary)", fontSize: 13, fontWeight: 600 }}
                  >
                    {total.scheduled} of {total.required}
                  </span>
                  <span
                    style={{
                      color:
                        total.short > 0
                          ? "var(--dg-color-danger-text)"
                          : "var(--dg-color-success-text)",
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    {total.short > 0
                      ? `${total.short} short`
                      : total.required > 0
                        ? "Staffed"
                        : "None needed"}
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <p
        style={{
          color: "var(--dg-color-text-subtle)",
          fontSize: 12,
          margin: "12px 18px 0",
        }}
      >
        Each cell is staff scheduled out of staff needed that day. A cell opens that day on the
        schedule.
      </p>
    </TeamCard>
  );
}
