"use client";

import { useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { OpenShift } from "@/lib/dashboard-stats";
import type { PublishedWindowState } from "@/lib/schedule-logic";
import { formatDateKey } from "@/lib/utils";
import { TEAM_COVERAGE_ID, TEAM_SHORT_ID } from "./teamIds";
import { CardFoot, DayTile, FootLink, RowList, TeamCard, TileRow } from "./TeamParts";
import {
  describeShortShiftCounts,
  periodWeekStarts,
  relativeDayWord,
  shortByDay,
  shortShiftsByDay,
} from "./teamModel";

const SHOWN = 4;
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dayOf(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return { weekday: WEEKDAY[new Date(Date.UTC(year, month - 1, day)).getUTCDay()], day };
}

/** The period's days in a strip: a short day shows how many it's short, in red. */
function DayStrip({
  dateKeys,
  short,
  todayKey,
}: {
  dateKeys: string[];
  short: Map<string, number>;
  todayKey: string;
}) {
  const weekStarts = new Set(periodWeekStarts(dateKeys).slice(1));
  return (
    <ol
      aria-label="Staff short each day"
      style={{ display: "flex", gap: 4, listStyle: "none", margin: "4px 0 12px", padding: 0 }}
    >
      {dateKeys.map((key) => {
        const { weekday, day } = dayOf(key);
        const count = short.get(key) ?? 0;
        const today = key === todayKey;
        return (
          <li
            key={key}
            aria-label={`${weekday} ${day}: ${count > 0 ? `${count} short` : "nobody short"}`}
            style={{
              alignItems: "center",
              display: "flex",
              flex: 1,
              flexDirection: "column",
              gap: 4,
              marginLeft: weekStarts.has(key) ? 10 : 0,
              minWidth: 0,
              opacity: key < todayKey ? 0.5 : 1,
            }}
          >
            <span
              aria-hidden
              style={{
                color: today ? "var(--dg-color-brand)" : "var(--dg-color-text-subtle)",
                fontSize: 12,
                fontWeight: 500,
              }}
            >
              {weekday[0]}
            </span>
            <span
              aria-hidden
              className="dg-tabular-nums"
              style={{
                alignItems: "center",
                background:
                  count > 0 ? "var(--dg-color-danger-bg)" : "var(--dg-color-bg-secondary)",
                borderRadius: 6,
                boxShadow: today ? "inset 0 0 0 1.5px var(--dg-color-brand)" : undefined,
                color: count > 0 ? "var(--dg-color-danger-text)" : "var(--dg-color-text-subtle)",
                display: "flex",
                fontSize: 13,
                fontWeight: 600,
                height: 34,
                justifyContent: "center",
                width: "100%",
              }}
            >
              {count > 0 ? `-${count}` : day}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function ShortRows({ shifts, todayKey }: { shifts: OpenShift[]; todayKey: string }) {
  return (
    <RowList>
      {shifts.map((shift) => {
        const key = formatDateKey(shift.date);
        const { weekday, day } = dayOf(key);
        const word = relativeDayWord(key, todayKey);
        const counts = describeShortShiftCounts(shift);
        const meta = [shift.timeRange, shift.focusAreaName].filter(Boolean).join(" · ");
        return (
          <TileRow
            key={shift.id}
            lead={<DayTile weekday={weekday} day={day} />}
            title={shift.assignmentLabel}
            meta={
              word ? (
                <>
                  <span style={{ color: "var(--dg-color-text-primary)", fontWeight: 600 }}>
                    {word}
                  </span>
                  {` · ${meta}`}
                </>
              ) : (
                meta
              )
            }
            href={`/schedule?view=day&date=${key}`}
            ariaLabel={`${weekday} ${day}, ${shift.assignmentLabel}, ${meta}, ${counts.short}, ${counts.counts}`}
            end={
              <span
                className="dg-tabular-nums"
                style={{
                  alignItems: "flex-end",
                  display: "flex",
                  flexDirection: "column",
                  lineHeight: "18px",
                }}
              >
                <span
                  style={{ color: "var(--dg-color-danger-text)", fontSize: 14, fontWeight: 700 }}
                >
                  {counts.short}
                </span>
                <span
                  style={{
                    color: "var(--dg-color-text-muted)",
                    fontSize: 12,
                    whiteSpace: "nowrap",
                  }}
                >
                  {counts.counts}
                </span>
              </span>
            }
          />
        );
      })}
    </RowList>
  );
}

/**
 * The period's short shifts: a strip of its days, then the short shifts by
 * day with how short each is and how many are scheduled. A shift opens its day
 * on the schedule; See all opens the whole list beside the page.
 */
export default function ShortShiftsCard({
  title,
  openShifts,
  dateKeys,
  todayKey,
  publishedWindowState,
  hasRequirements,
  coverageLinkLabel,
}: {
  title: string;
  openShifts: OpenShift[];
  dateKeys: string[];
  todayKey: string;
  publishedWindowState: PublishedWindowState;
  /** Without coverage set up nothing can be short, so the card says nothing. */
  hasRequirements: boolean;
  /** The coverage card's own title, or null when it isn't on the page. */
  coverageLinkLabel: string | null;
}) {
  const [allOpen, setAllOpen] = useState(false);
  if (!hasRequirements || publishedWindowState === "unpublished") return null;
  const shifts = shortShiftsByDay(openShifts);
  const total = shifts.reduce((sum, shift) => sum + shift.needed, 0);
  if (shifts.length === 0) {
    return (
      <TeamCard title={title} testId="team-short">
        <EmptyState size="inline" title="Every shift is staffed" />
      </TeamCard>
    );
  }
  const short = shortByDay(shifts, formatDateKey);
  const countLabel = `${total} staff`;

  return (
    <TeamCard
      title={title}
      count={countLabel}
      testId="team-short"
      id={TEAM_SHORT_ID}
      bodyStyle={{ padding: "12px 18px 4px" }}
    >
      <DayStrip dateKeys={dateKeys} short={short} todayKey={todayKey} />
      <ShortRows shifts={shifts.slice(0, SHOWN)} todayKey={todayKey} />
      {shifts.length > SHOWN || coverageLinkLabel ? (
        <CardFoot>
          {shifts.length > SHOWN ? (
            <FootLink onClick={() => setAllOpen(true)}>{`See all ${shifts.length}`}</FootLink>
          ) : (
            <span />
          )}
          {coverageLinkLabel ? (
            <FootLink href={`#${TEAM_COVERAGE_ID}`}>{coverageLinkLabel}</FootLink>
          ) : null}
        </CardFoot>
      ) : null}
      <Sheet open={allOpen} onOpenChange={setAllOpen}>
        <SheetContent
          side="right"
          className="dg-team-panel"
          style={{ maxWidth: 440, width: "100%" }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: "20px 20px 0" }}>
            <SheetTitle className="dg-modal-title">{title}</SheetTitle>
            <SheetDescription className="dg-tabular-nums">
              {`${total} staff short. Each shift opens its day on the schedule.`}
            </SheetDescription>
          </div>
          <div style={{ overflowY: "auto", padding: "0 20px 20px" }}>
            <ShortRows shifts={shifts} todayKey={todayKey} />
          </div>
        </SheetContent>
      </Sheet>
    </TeamCard>
  );
}
