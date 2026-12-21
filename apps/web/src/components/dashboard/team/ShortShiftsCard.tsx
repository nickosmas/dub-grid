"use client";

import { useState } from "react";
import type { OpenShift } from "@/lib/dashboard-stats";
import type { PublishedWindowState } from "@/lib/schedule-logic";
import { formatDateKey } from "@/lib/utils";
import { TEAM_SHORT_ID } from "./teamIds";
import TeamPanel from "./TeamPanel";
import { CardFoot, DayTile, FootLink, RowList, TeamCard, TileRow } from "./TeamParts";
import { describeShortShiftCounts, relativeDayWord, shortShiftsByDay } from "./teamModel";

/** Only shifts that haven't started are listed, so the title says so rather than naming the period. */
export const UPCOMING_SHORT_TITLE = "Upcoming short shifts";

const SHOWN = 4;
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dayOf(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return { weekday: WEEKDAY[new Date(Date.UTC(year, month - 1, day)).getUTCDay()], day };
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
 * The period's short shifts by day, with how short each is and how many are
 * scheduled. A shift opens its day
 * on the schedule; See all opens the whole list beside the page.
 */
export default function ShortShiftsCard({
  title,
  openShifts,
  todayKey,
  publishedWindowState,
  hasRequirements,
}: {
  title: string;
  /** Short shifts that haven't started: the ones still worth acting on. */
  openShifts: OpenShift[];
  todayKey: string;
  publishedWindowState: PublishedWindowState;
  /** Without coverage set up nothing can be short, so the card says nothing. */
  hasRequirements: boolean;
}) {
  const [allOpen, setAllOpen] = useState(false);
  if (!hasRequirements || publishedWindowState === "unpublished") return null;
  const shifts = shortShiftsByDay(openShifts);
  // Nothing ahead is short: an empty card would only say so.
  if (shifts.length === 0) return null;
  const total = shifts.reduce((sum, shift) => sum + shift.needed, 0);
  // A card showing part of its list counts what it shows out of how many (owner, 2026-12-16).
  const countLabel = shifts.length > SHOWN ? `${SHOWN} of ${shifts.length}` : `${total} staff`;

  return (
    <TeamCard
      title={title}
      count={countLabel}
      testId="team-short"
      id={TEAM_SHORT_ID}
      bodyStyle={{ padding: "12px 18px 4px" }}
    >
      <ShortRows shifts={shifts.slice(0, SHOWN)} todayKey={todayKey} />
      {shifts.length > SHOWN ? (
        <CardFoot>
          <FootLink onClick={() => setAllOpen(true)}>See all</FootLink>
        </CardFoot>
      ) : null}
      {allOpen ? (
        <TeamPanel
          title={title}
          subtitle={`${total} staff short. Each shift opens its day on the schedule.`}
          onClose={() => setAllOpen(false)}
        >
          <ShortRows shifts={shifts} todayKey={todayKey} />
        </TeamPanel>
      ) : null}
    </TeamCard>
  );
}
