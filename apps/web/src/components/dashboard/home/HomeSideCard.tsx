"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getHeroBackgroundCss } from "@dubgrid/design-tokens";
import Link from "next/link";
import { ScrollOverflowCue } from "@/components/ui/ScrollOverflowCue";
import { NoteDots, type ScheduleNoteMark } from "@/components/schedule-grid/noteDots";
import type { IndicatorType } from "@/types";
import { scheduleNoteMarksLabel } from "../dashboardScheduleNotes";
import {
  homeDayTileHint,
  homePeriodStepLabel,
  pickableHomeDate,
  toHomeDayTile,
  type HomeTeamFigure,
} from "./homeCardModel";
import { Hint } from "@/components/ui/hint";
import { JobPill } from "@/components/ui/job-pill";
import { hint } from "@/components/ui/hint.types";
import { TruncationHint } from "@/components/ui/truncation-hint";
import { TEAM_COVERAGE_ID, TEAM_SHORT_ID } from "../team/teamIds";
import { RequestResultIcon } from "@/components/request-result/RequestResultIcon";
import { useFitLines } from "./useFitLines";
import { HOME_CARD_PERIOD } from "./homeCardCollapse";
import { homeCardVar, useHomeCardCollapse } from "./useHomeCardCollapse";
import type { HomeWeekRow, HomeWeekRowTone } from "./homeWeekRows";

/** Wide enough for the longest period name, "Dec 27, 2026 - Jan 2, 2027", beside Today and the arrows. */
export const HOME_SIDE_CARD_WIDTH = 384;

export type HomeViewMode = "week" | "2weeks" | "month";

/** "338 of 344 staff scheduled · 6 short", the short count opening the Short card. */
function TeamCounts({ team, lead = true }: { team: HomeTeamFigure; lead?: boolean }) {
  return (
    <span className="dg-tabular-nums">
      {lead ? " · " : ""}
      <a href={`#${TEAM_COVERAGE_ID}`} style={{ color: "inherit", textDecoration: "none" }}>
        {team.caption}
      </a>
      {team.short ? (
        <>
          {" · "}
          <a
            href={`#${TEAM_SHORT_ID}`}
            style={{ color: "inherit", textDecoration: "underline", textUnderlineOffset: 3 }}
          >
            {team.short}
          </a>
        </>
      ) : null}
    </span>
  );
}

/** Managers' way to the Schedule's Day view on today (item 64a). */
function WorkingTodayLink() {
  return (
    <Link
      href="/schedule?view=day"
      style={{
        color: "inherit",
        display: "inline-block",
        fontSize: 13,
        fontWeight: 600,
        marginTop: 6,
        textDecoration: "underline",
        textUnderlineOffset: 3,
      }}
    >
      {"See who's working today"}
    </Link>
  );
}

export interface HomeSideCardProps {
  dateLine: string;
  greeting: string;
  name: string | null;
  periodLabel: string;
  hoursWhole: string;
  hoursRest: string;
  hoursLabel: string;
  caption: string;
  rows: readonly HomeWeekRow[];
  isCurrentPeriod: boolean;
  viewMode: HomeViewMode;
  isDark: boolean;
  /** Names the notes in a row; colors their dots on a tile. */
  indicatorTypes: IndicatorType[];
  /** Stacked above the page on a narrow screen instead of floating beside it. */
  stacked?: boolean;
  onPrev: () => void;
  onNext: () => void;
  onThisWeek: () => void;
  /** A manager's team coverage, shown beside Your hours (61d). */
  team?: HomeTeamFigure | null;
  /** The day the shift card shows; its row gets the only wash. */
  pickedDate?: string | null;
  /** Days before it can't be picked: the card shows today and what's ahead. */
  todayKey?: string;
  onPickDate?: (dateKey: string) => void;
  /** The 2 Weeks | Month switch (61f). */
  onViewModeChange?: (mode: HomeViewMode) => void;
  /** In Month, the card lists the month's shifts and absences instead of the days. */
  legend?: {
    heading: string;
    rows: ReadonlyArray<{
      key: string;
      name: string;
      area?: string | null;
      fill: string;
      count: string;
    }>;
    next: string | null;
  } | null;
}

const WASH_LIGHT = getHeroBackgroundCss(false);
const WASH_DARK = getHeroBackgroundCss(true);
const INK_MUTED = "rgba(255, 255, 255, 0.78)";
const INK_FAINT = "rgba(255, 255, 255, 0.5)";
const CONTROL_BORDER = "1px solid rgba(255, 255, 255, 0.28)";
const CONTROL_FILL = "rgba(255, 255, 255, 0.12)";
/** A changed or new day reads as a dot in the Month legend's colors, not a chip. */

/** A double shift can carry the same note twice; the day names it once. */
function uniqueMarks(marks: readonly ScheduleNoteMark[]): ScheduleNoteMark[] {
  const seen = new Set<string>();
  return marks.filter((mark) => {
    const key = `${mark.indicatorTypeId}_${mark.state}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const TAG_DOT: Record<HomeWeekRowTone, string> = {
  green: "#4ADE80",
  amber: "#FBBF24",
  red: "#F87171",
  slate: INK_FAINT,
  white: "var(--dg-color-on-brand-text)",
};

const controlStyle: CSSProperties = {
  alignItems: "center",
  background: CONTROL_FILL,
  border: CONTROL_BORDER,
  borderRadius: 6,
  color: "var(--dg-color-on-brand-text)",
  display: "inline-flex",
  font: "500 13px var(--font-sans)",
  height: 34,
  justifyContent: "center",
};

function RowLine({
  line,
  indicatorTypes,
}: {
  line: HomeWeekRow["lines"][number];
  indicatorTypes: IndicatorType[];
}) {
  if (line.kind === "absence") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <span
          style={{
            alignSelf: "flex-start",
            alignItems: "center",
            border: "1px solid rgba(255, 255, 255, 0.4)",
            borderRadius: 10,
            display: "inline-flex",
            fontSize: 12,
            fontWeight: 600,
            height: 19,
            padding: "0 8px",
            whiteSpace: "nowrap",
          }}
        >
          {line.title}
        </span>
        {line.time ? (
          <span className="dg-tabular-nums" style={{ color: INK_MUTED, fontSize: 12 }}>
            {line.time}
          </span>
        ) : null}
      </div>
    );
  }
  if (line.kind === "empty") {
    return <span style={{ color: INK_MUTED, fontSize: 14 }}>{line.title}</span>;
  }
  // A shift that's gone keeps its job as crossed-out text, with no color.
  const where = [line.struck ? line.job?.name : null, line.detail].filter(Boolean).join(" · ");
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          textDecoration: line.struck ? "line-through" : undefined,
        }}
      >
        <span
          style={{
            alignItems: "center",
            display: "flex",
            flexWrap: "wrap",
            gap: "2px 8px",
            minWidth: 0,
          }}
        >
          <span
            style={{
              fontSize: 14,
              fontWeight: 600,
              overflowWrap: "anywhere",
            }}
          >
            {line.struck ? <span className="sr-only">Removed: </span> : null}
            {line.title}
          </span>
          {line.job && !line.struck ? <JobPill job={line.job.name} tone={line.job.tone} /> : null}
        </span>
        <span
          className="dg-tabular-nums"
          style={{
            color: INK_MUTED,
            fontSize: 12,
            overflowWrap: "anywhere",
          }}
        >
          {line.time}
        </span>
        {where ? (
          <span
            style={{
              color: INK_MUTED,
              fontSize: 12,
              overflowWrap: "anywhere",
            }}
          >
            {where}
          </span>
        ) : null}
        {line.noteMarks?.length ? (
          <span style={{ color: INK_MUTED, fontSize: 12, lineHeight: "16px", marginTop: 2 }}>
            {line.noteMarks.length > 1 ? "Schedule notes" : "Schedule note"}:{" "}
            {scheduleNoteMarksLabel(uniqueMarks(line.noteMarks), indicatorTypes)}
          </span>
        ) : null}
      </div>
      {line.result ? (
        <span
          data-home-row-result={line.result.kind}
          style={{
            alignItems: "center",
            alignSelf: "flex-start",
            background: "rgba(255, 255, 255, 0.16)",
            borderRadius: 8,
            display: "flex",
            fontSize: 12,
            fontWeight: 600,
            gap: 6,
            marginTop: 4,
            maxWidth: "100%",
            padding: "4px 8px",
          }}
        >
          <RequestResultIcon kind={line.result.kind} size={14} />
          <TruncationHint content={line.result.title}>
            <span
              style={{
                minWidth: 0,
                overflowX: "clip",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {line.result.title}
            </span>
          </TruncationHint>
        </span>
      ) : null}
    </div>
  );
}

const LONG_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const LONG_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "Thursday, December 3, Evening Shift, Changed" for the row's button. */
function rowLabel(row: HomeWeekRow): string {
  const date = new Date(`${row.dateKeys[0]}T00:00:00Z`);
  const day = `${LONG_DAYS[date.getUTCDay()]}, ${LONG_MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
  const more = row.dateKeys.length > 1 ? ` to ${row.head.split(" - ")[1] ?? ""}` : "";
  return [
    day + more,
    ...row.lines.flatMap((line) =>
      line.kind === "shift"
        ? [line.title, line.job?.name ?? "", line.detail ?? "", line.result?.title ?? ""]
        : [line.title],
    ),
    ...row.tags.map((tag) => tag.label),
  ]
    .filter(Boolean)
    .join(", ");
}

function WeekRow({
  row,
  picked,
  pickDate,
  onPick,
  indicatorTypes,
}: {
  row: HomeWeekRow;
  indicatorTypes: IndicatorType[];
  picked: boolean;
  /** The day a click picks; null on a row that has passed. */
  pickDate: string | null;
  onPick?: (dateKey: string) => void;
}) {
  // Only the shift the card shows is lit: the current or next one by default.
  const wash = picked ? "rgba(255, 255, 255, 0.24)" : "transparent";
  const pickable = Boolean(onPick && pickDate);
  // Today's number is the red circle every date uses; a run reaching today
  // starts on another day, so it keeps its bold white instead.
  const markedToday = row.isToday && row.dateKeys.length === 1;
  return (
    <li
      aria-current={row.isToday ? "date" : undefined}
      data-testid={row.isToday ? "home-week-row-today" : "home-week-row"}
      style={{
        display: "flex",
        // Each row is as tall as its content and takes an equal share of
        // what is left, so the period fills the card.
        flex: "1 0 auto",
        margin: "1px -10px",
      }}
    >
      <button
        type="button"
        aria-label={rowLabel(row)}
        aria-pressed={pickable ? picked : undefined}
        className="dg-home-week-row"
        disabled={!pickable}
        onClick={() => pickDate && onPick?.(pickDate)}
        style={{
          // A row stretched to fill the card keeps its spare space even above and below.
          alignItems: "center",
          background: wash,
          border: row.claimOutline
            ? "1.5px dashed rgba(251, 191, 36, 0.85)"
            : picked
              ? "1.5px solid rgba(255, 255, 255, 0.45)"
              : "1.5px solid transparent",
          borderRadius: 10,
          color: "inherit",
          cursor: pickable ? "pointer" : "default",
          minWidth: 0,
          overflow: "hidden",
          display: "flex",
          flex: 1,
          font: "inherit",
          gap: 14,
          opacity: row.isPast && !picked ? 0.6 : 1,
          padding: "8px 10px",
          textAlign: "left",
        }}
      >
        <div
          className="dg-tabular-nums"
          style={{
            color: row.isToday ? "var(--dg-color-on-brand-text)" : INK_MUTED,
            flexShrink: 0,
            fontSize: 12,
            fontWeight: row.isToday ? 700 : 600,
            lineHeight: "15px",
            // The weekday sits centered over its day, on one axis.
            textAlign: "center",
            width: 34,
          }}
        >
          <span
            style={{
              color: row.isToday && !markedToday ? "var(--dg-color-on-brand-text)" : INK_FAINT,
              display: "block",
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: "0.04em",
              lineHeight: "14px",
            }}
          >
            {row.weekday}
          </span>
          {markedToday ? (
            <span style={{ display: "flex", justifyContent: "center", marginTop: 1 }}>
              <span className="dg-today-mark dg-today-mark--on-brand" style={{ fontSize: 16 }}>
                {row.day}
              </span>
            </span>
          ) : (
            <span
              style={{
                color: "var(--dg-color-on-brand-text)",
                display: "block",
                fontSize: 20,
                fontWeight: row.isToday ? 700 : 600,
                letterSpacing: "-0.01em",
                lineHeight: "24px",
              }}
            >
              {row.day}
            </span>
          )}
        </div>
        <div style={{ display: "flex", flex: 1, flexDirection: "column", gap: 3, minWidth: 0 }}>
          {row.lines.map((line, index) => (
            <RowLine key={index} line={line} indicatorTypes={indicatorTypes} />
          ))}
          {row.tags.length > 0 ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
              {row.tags.map((tag) => (
                <span
                  key={tag.label}
                  style={{
                    alignItems: "center",
                    background: "rgba(255, 255, 255, 0.16)",
                    borderRadius: 10,
                    display: "inline-flex",
                    fontSize: 12,
                    fontWeight: 600,
                    gap: 5,
                    height: 20,
                    padding: "0 8px",
                    whiteSpace: "nowrap",
                  }}
                >
                  <span
                    aria-hidden
                    style={{
                      background: TAG_DOT[tag.tone],
                      borderRadius: 3,
                      height: 6,
                      width: 6,
                    }}
                  />
                  {tag.label}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </button>
    </li>
  );
}

function ViewSwitch({
  viewMode,
  onChange,
}: {
  viewMode: HomeViewMode;
  onChange?: (mode: HomeViewMode) => void;
}) {
  if (!onChange) return null;
  const options: Array<[HomeViewMode, string]> = [
    ["week", "1 Week"],
    ["2weeks", "2 Weeks"],
    ["month", "Month"],
  ];
  return (
    <div
      role="radiogroup"
      aria-label="Home view"
      style={{
        background: "rgba(255, 255, 255, 0.14)",
        borderRadius: 8,
        display: "grid",
        gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
        padding: 3,
      }}
    >
      {options.map(([mode, label]) => {
        const on = viewMode === mode;
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(mode)}
            style={{
              background: on ? "var(--dg-color-on-brand-text)" : "transparent",
              border: "none",
              borderRadius: 6,
              boxShadow: on ? "0 1px 2px rgba(0, 0, 0, 0.18)" : "none",
              color: on ? "var(--dg-color-brand)" : "rgba(255, 255, 255, 0.88)",
              cursor: "pointer",
              font: `${on ? 600 : 500} 13px var(--font-sans)`,
              height: `calc(${homeCardVar("switchHeight", "36px")} - 6px)`,
            }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function Legend({ legend }: { legend: NonNullable<HomeSideCardProps["legend"]> }) {
  return (
    <div data-testid="home-month-legend" style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ color: INK_MUTED, fontSize: 13, fontWeight: 500, marginBottom: 4 }}>
        {legend.heading}
      </div>
      {legend.rows.length === 0 ? (
        <div style={{ color: INK_MUTED, fontSize: 14 }}>Nothing scheduled</div>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {legend.rows.map((row) => (
            <li
              key={row.key}
              style={{
                alignItems: "center",
                display: "flex",
                gap: 10,
                minHeight: 32,
                padding: "3px 0",
              }}
            >
              <span
                aria-hidden
                style={{
                  background: row.fill,
                  borderRadius: 3,
                  flexShrink: 0,
                  height: 12,
                  width: 12,
                }}
              />
              <span style={{ display: "flex", flex: 1, flexDirection: "column", minWidth: 0 }}>
                <span style={{ fontSize: 14, fontWeight: 500 }}>{row.name}</span>
                {row.area ? (
                  <span style={{ color: INK_MUTED, fontSize: 12 }}>{row.area}</span>
                ) : null}
              </span>
              <span className="dg-tabular-nums" style={{ color: INK_MUTED, fontSize: 13 }}>
                {row.count}
              </span>
            </li>
          ))}
        </ul>
      )}
      {legend.next ? (
        <>
          <div style={{ background: "rgba(255, 255, 255, 0.18)", height: 1, margin: "10px 0" }} />
          <div style={{ color: INK_MUTED, fontSize: 13, fontWeight: 500 }}>Next shift</div>
          <div style={{ fontSize: 15, fontWeight: 600, marginTop: 2 }}>{legend.next}</div>
        </>
      ) : null}
    </div>
  );
}

function Figure({
  label,
  whole,
  rest,
  aria,
  size,
}: {
  label: string;
  whole: string;
  rest: string;
  aria: string;
  size: number;
}) {
  return (
    <div>
      <div style={{ color: INK_MUTED, fontSize: 13, fontWeight: 500 }}>{label}</div>
      <div
        aria-label={aria}
        className="dg-tabular-nums"
        style={{ fontSize: size, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1.15 }}
      >
        {whole}
        <span style={{ color: INK_FAINT }}>{rest}</span>
      </div>
    </div>
  );
}

/** Below 1024px the card is a band across the top, like the phone's header (61e). */
function HomeBand(props: HomeSideCardProps) {
  const bandGreetingRef = useFitLines<HTMLHeadingElement>(
    `${props.greeting} ${props.name ?? ""}`,
    2,
    30,
  );
  const wash = props.isDark ? WASH_DARK : WASH_LIGHT;
  const strip = useRef<HTMLUListElement>(null);
  const todayKey = props.rows.find((row) => row.isToday)?.key;
  useEffect(() => {
    const list = strip.current;
    const today = list?.querySelector<HTMLElement>('[data-today="true"]');
    if (today && list) {
      // Measured against the strip itself: offsetLeft counts from the band, which put
      // today's tile under the band's edge.
      const inset = parseFloat(getComputedStyle(list).paddingLeft) || 0;
      const shift = today.getBoundingClientRect().left - list.getBoundingClientRect().left - inset;
      list.scrollLeft = Math.max(0, list.scrollLeft + shift);
    }
  }, [todayKey]);
  return (
    <section
      aria-label="Your week"
      data-testid="home-side-card"
      data-tour="home-week"
      style={{
        ...wash,
        borderRadius: 16,
        boxSizing: "border-box",
        color: "var(--dg-color-on-brand-text)",
        display: "flex",
        flexDirection: "column",
        gap: 12,
        // Nothing on the band may widen the page at narrow, zoomed widths.
        overflowX: "hidden",
        padding: "18px 16px 14px",
        width: "100%",
      }}
    >
      <div style={{ alignItems: "flex-start", display: "flex", gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ color: INK_MUTED, fontSize: 13, fontWeight: 500 }}>{props.dateLine}</div>
          <h1
            ref={bandGreetingRef}
            style={{
              fontSize: "calc(24px * var(--fit-scale, 1))",
              fontWeight: 600,
              lineHeight: "calc(30px * var(--fit-scale, 1))",
              margin: "2px 0 0",
              overflowWrap: "anywhere",
            }}
          >
            {props.greeting}
            {props.name ? (
              <>
                {" "}
                <br data-fit-break="" />
                {props.name}
              </>
            ) : null}
          </h1>
        </div>
        <div style={{ display: "flex", flexShrink: 0, gap: 6 }}>
          <Hint content={hint(homePeriodStepLabel(props.viewMode, "previous"))}>
            <button
              type="button"
              aria-label="Go to previous period"
              onClick={props.onPrev}
              style={{ ...controlStyle, width: 34 }}
            >
              <ChevronLeft size={14} strokeWidth={2.5} aria-hidden />
            </button>
          </Hint>
          <Hint content={hint(homePeriodStepLabel(props.viewMode, "next"))}>
            <button
              type="button"
              aria-label="Go to next period"
              onClick={props.onNext}
              style={{ ...controlStyle, width: 34 }}
            >
              <ChevronRight size={14} strokeWidth={2.5} aria-hidden />
            </button>
          </Hint>
        </div>
      </div>
      <ViewSwitch viewMode={props.viewMode} onChange={props.onViewModeChange} />
      <div style={{ alignItems: "flex-end", display: "flex", flexWrap: "wrap", gap: "8px 24px" }}>
        <Figure
          label={props.team ? "Your hours" : props.periodLabel}
          whole={props.hoursWhole}
          rest={props.hoursRest}
          aria={props.hoursLabel}
          size={40}
        />
        {props.team ? (
          props.team.value != null ? (
            <Figure
              label="Team coverage"
              whole={props.team.value}
              rest="%"
              aria={props.team.label}
              size={40}
            />
          ) : (
            <div>
              <div style={{ color: INK_MUTED, fontSize: 13, fontWeight: 500 }}>Team coverage</div>
              <div style={{ fontSize: 18, fontWeight: 600, lineHeight: "46px" }}>
                {props.team.setupHref ? (
                  <Link
                    href={props.team.setupHref}
                    style={{ color: "inherit", textDecoration: "underline" }}
                  >
                    Set up
                  </Link>
                ) : (
                  props.team.caption
                )}
              </div>
            </div>
          )
        ) : null}
        <div
          className="dg-tabular-nums"
          style={{ color: INK_MUTED, fontSize: 13, fontWeight: 500, paddingBottom: 6 }}
        >
          {props.team ? `${props.periodLabel} · ` : ""}
          {props.caption}
          {props.team?.value != null ? <TeamCounts team={props.team} /> : null}
        </div>
        {props.team ? <WorkingTodayLink /> : null}
        {props.isCurrentPeriod ? null : (
          <button
            type="button"
            onClick={props.onThisWeek}
            style={{ ...controlStyle, marginBottom: 2, padding: "0 12px" }}
          >
            Today
          </button>
        )}
      </div>
      {props.legend ? null : (
        <ul
          ref={strip}
          aria-label="Days"
          className="dg-no-scrollbar"
          style={{
            display: "flex",
            gap: 6,
            listStyle: "none",
            margin: "0 -16px",
            overflowX: "auto",
            padding: "0 16px 2px",
            scrollbarWidth: "none",
          }}
        >
          {props.rows.map((row) => {
            const tile = toHomeDayTile(row);
            const picked = props.pickedDate != null && row.dateKeys.includes(props.pickedDate);
            const pickDate = pickableHomeDate(row.dateKeys, props.todayKey);
            return (
              <li
                key={tile.key}
                data-today={tile.isToday ? "true" : undefined}
                style={{ flexShrink: 0 }}
              >
                <Hint content={homeDayTileHint(row).map(hint)} side="bottom">
                  <button
                    type="button"
                    aria-label={rowLabel(row)}
                    aria-pressed={pickDate ? picked : undefined}
                    className="dg-home-week-row"
                    disabled={!pickDate}
                    onClick={() => pickDate && props.onPickDate?.(pickDate)}
                    style={{
                      alignItems: "flex-start",
                      background: picked
                        ? "rgba(255, 255, 255, 0.26)"
                        : "rgba(255, 255, 255, 0.06)",
                      border: picked
                        ? "1.5px solid rgba(255, 255, 255, 0.5)"
                        : "1.5px solid transparent",
                      borderRadius: 10,
                      color: "inherit",
                      cursor: pickDate ? "pointer" : "default",
                      display: "flex",
                      flexDirection: "column",
                      font: "inherit",
                      gap: 2,
                      height: 64,
                      opacity: tile.isPast && !picked ? 0.6 : 1,
                      padding: "7px 8px",
                      textAlign: "left",
                      width: tile.wide ? 132 : 76,
                    }}
                  >
                    <span
                      className="dg-tabular-nums"
                      style={{
                        color: tile.isToday ? "var(--dg-color-on-brand-text)" : INK_MUTED,
                        fontSize: 12,
                        fontWeight: tile.isToday ? 700 : 600,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {tile.isToday && row.dateKeys.length === 1 ? (
                        <>
                          <span style={{ color: INK_MUTED, fontWeight: 600 }}>{row.weekday} </span>
                          <span className="dg-today-mark dg-today-mark--on-brand">{row.day}</span>
                        </>
                      ) : (
                        tile.head
                      )}
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        maxWidth: "100%",
                        minWidth: 0,
                        overflowX: "clip",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {tile.title}
                    </span>
                    {tile.dots.length > 0 || tile.hasNote ? (
                      <span aria-hidden style={{ display: "flex", gap: 3 }}>
                        {tile.dots.map((tone) => (
                          <span
                            key={tone}
                            style={{
                              background: TAG_DOT[tone],
                              borderRadius: 3,
                              height: 6,
                              width: 6,
                            }}
                          />
                        ))}
                        {tile.hasNote ? (
                          <NoteDots
                            marks={uniqueMarks(row.noteMarks ?? [])}
                            indicatorTypes={props.indicatorTypes}
                            rimColor="var(--dg-color-on-brand-text)"
                            isDark={props.isDark}
                            dotSize={6}
                            style={{ height: 6 }}
                          />
                        ) : null}
                      </span>
                    ) : null}
                  </button>
                </Hint>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The Home's floating card: the phone's header and the week, beside the page. */
export default function HomeSideCard(props: HomeSideCardProps) {
  return props.stacked ? <HomeBand {...props} /> : <HomeFloatingCard {...props} />;
}

/** One big number of the floating card, shrinking as the days scroll. */
function CardFigure({
  value,
  unit,
  label,
  size,
  lineHeight,
}: {
  value: string;
  unit: string;
  label: string;
  size: number;
  lineHeight: number;
}) {
  return (
    <div
      aria-label={label}
      className="dg-tabular-nums"
      style={{
        fontSize: size,
        fontWeight: 600,
        letterSpacing: "-0.02em",
        lineHeight: `${lineHeight}px`,
      }}
    >
      {value}
      <span style={{ color: INK_FAINT }}>{unit}</span>
    </div>
  );
}

const figureLabelStyle: CSSProperties = { color: INK_MUTED, fontSize: 13, fontWeight: 500 };
/** Shrinks a part of the top to the room it has left, so none of it is cut off. */
const shrinking = (key: "dateScale" | "periodScale" | "figuresScale", origin = "0 0") =>
  ({
    transform: `scale(${homeCardVar(key, "1")})`,
    transformOrigin: origin,
  }) satisfies CSSProperties;
const captionStyle: CSSProperties = {
  ...figureLabelStyle,
  opacity: homeCardVar("captionFade", "1"),
};

function CardFigures(props: HomeSideCardProps) {
  const { team } = props;
  if (!team) {
    return (
      <div style={{ paddingTop: 10, ...shrinking("figuresScale") }}>
        <CardFigure
          value={props.hoursWhole}
          unit={props.hoursRest}
          label={props.hoursLabel}
          size={60}
          lineHeight={64}
        />
        <div className="dg-tabular-nums" data-home-fade="captionFade" style={captionStyle}>
          {props.caption}
        </div>
      </div>
    );
  }
  return (
    <div
      data-testid="home-side-card-figures"
      style={{
        display: "grid",
        gap: 12,
        gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
      }}
    >
      <div style={{ paddingTop: 14, ...shrinking("figuresScale") }}>
        <div style={figureLabelStyle}>Your hours</div>
        <CardFigure
          value={props.hoursWhole}
          unit={props.hoursRest}
          label={props.hoursLabel}
          size={48}
          lineHeight={56}
        />
        <div className="dg-tabular-nums" data-home-fade="captionFade" style={captionStyle}>
          {props.caption}
        </div>
      </div>
      <div
        style={{
          borderLeft: "1px solid rgba(255, 255, 255, 0.18)",
          paddingLeft: 14,
          ...shrinking("figuresScale", "0 -14px"),
          marginTop: 14,
        }}
      >
        <div style={figureLabelStyle}>Team coverage</div>
        <CardFigure
          value={team.value ?? ""}
          unit={team.value != null ? "%" : "-"}
          label={team.label}
          size={48}
          lineHeight={56}
        />
        <div data-home-fade="captionFade" style={captionStyle}>
          {team.setupHref ? (
            <Link href={team.setupHref} style={{ color: "inherit", textDecoration: "underline" }}>
              Set up
            </Link>
          ) : team.value != null ? (
            <TeamCounts team={team} lead={false} />
          ) : (
            team.caption
          )}
        </div>
        <div data-home-fade="captionFade" style={{ opacity: homeCardVar("captionFade", "1") }}>
          <WorkingTodayLink />
        </div>
      </div>
    </div>
  );
}

/** The space over the period row, which closes with it. */
const PERIOD_GAP = HOME_CARD_PERIOD - 34;

function CardPeriodRow(props: HomeSideCardProps) {
  return (
    <div
      data-home-fade="periodFade"
      style={{
        height: homeCardVar("period", `${HOME_CARD_PERIOD}px`),
        opacity: homeCardVar("periodFade", "1"),
      }}
    >
      <div
        style={{
          alignItems: "flex-start",
          boxSizing: "border-box",
          display: "flex",
          gap: 6,
          height: HOME_CARD_PERIOD,
          paddingTop: PERIOD_GAP,
        }}
      >
        <TruncationHint content={props.periodLabel}>
          <div
            className="dg-tabular-nums"
            style={{
              flex: 1,
              fontSize: 14,
              fontWeight: 600,
              lineHeight: "34px",
              minWidth: 0,
              overflowX: "clip",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              ...shrinking("periodScale", `0 -${PERIOD_GAP}px`),
            }}
          >
            {props.periodLabel}
          </div>
        </TruncationHint>
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            gap: 6,
            ...shrinking("periodScale", `100% -${PERIOD_GAP}px`),
          }}
        >
          {props.isCurrentPeriod ? null : (
            <button
              type="button"
              onClick={props.onThisWeek}
              style={{ ...controlStyle, padding: "0 10px" }}
            >
              Today
            </button>
          )}
          <Hint content={hint(homePeriodStepLabel(props.viewMode, "previous"))}>
            <button
              type="button"
              aria-label="Go to previous period"
              onClick={props.onPrev}
              style={{ ...controlStyle, width: 32 }}
            >
              <ChevronLeft size={14} strokeWidth={2.5} aria-hidden />
            </button>
          </Hint>
          <Hint content={hint(homePeriodStepLabel(props.viewMode, "next"))}>
            <button
              type="button"
              aria-label="Go to next period"
              onClick={props.onNext}
              style={{ ...controlStyle, width: 32 }}
            >
              <ChevronRight size={14} strokeWidth={2.5} aria-hidden />
            </button>
          </Hint>
        </div>
      </div>
    </div>
  );
}

function CardTop({
  greetingRef,
  ...props
}: HomeSideCardProps & { greetingRef: RefObject<HTMLHeadingElement | null> }) {
  const rule = homeCardVar("rule", "21px");
  return (
    <div
      style={{
        flexShrink: 0,
        padding: `${homeCardVar("pad", "24px")} 24px 0`,
        position: "sticky",
        top: 0,
        zIndex: 1,
      }}
    >
      <div
        data-home-part="date"
        data-home-fade="dateFade"
        style={{
          ...figureLabelStyle,
          height: homeCardVar("date", "auto"),
          opacity: homeCardVar("dateFade", "1"),
        }}
      >
        <div style={shrinking("dateScale")}>{props.dateLine}</div>
      </div>
      <div
        data-home-part="greeting"
        style={{
          boxSizing: "border-box",
          height: homeCardVar("greeting", "auto"),
          paddingTop: 4,
        }}
      >
        <h1
          ref={greetingRef}
          style={{
            // One line when it fits, the name on its own line when not, never
            // past two: a long greeting or name shrinks both together.
            fontSize: "calc(32px * var(--fit-scale, 1))",
            fontWeight: 600,
            letterSpacing: "-0.01em",
            lineHeight: "calc(38px * var(--fit-scale, 1))",
            margin: 0,
            transform: `scale(${homeCardVar("greetingScale", "1")})`,
            transformOrigin: "0 0",
          }}
        >
          {props.greeting}
          {props.name ? (
            <>
              <span
                aria-hidden
                className="dg-home-name-beside"
                data-home-fade="nameBeside"
                data-name={props.name}
                style={{ opacity: homeCardVar("nameBeside", "0") }}
              />{" "}
              <br data-fit-break="" />
              <span data-home-name="" style={{ opacity: homeCardVar("nameBelow", "1") }}>
                {props.name}
              </span>
            </>
          ) : null}
        </h1>
      </div>
      {props.onViewModeChange ? (
        <div data-home-part="switch" style={{ paddingTop: homeCardVar("switchGap", "16px") }}>
          <ViewSwitch viewMode={props.viewMode} onChange={props.onViewModeChange} />
        </div>
      ) : null}
      <CardPeriodRow {...props} />
      <div
        data-home-part="figures"
        data-home-fade="figuresFade"
        style={{
          height: homeCardVar("figures", "auto"),
          opacity: homeCardVar("figuresFade", "1"),
        }}
      >
        <CardFigures {...props} />
      </div>
      <div style={{ boxSizing: "border-box", height: rule, paddingTop: `calc(${rule} - 7px)` }}>
        <div style={{ background: "rgba(255, 255, 255, 0.18)", height: 1 }} />
      </div>
    </div>
  );
}

/** The whole card scrolls: its top shrinks to the greeting and switch, giving its room to the days. */
function HomeFloatingCard(props: HomeSideCardProps) {
  const greetingRef = useFitLines<HTMLHeadingElement>(
    `${props.greeting}\n${props.name ?? ""}`,
    2,
    38,
  );
  const { scrollerRef, onScroll, show, toTop } = useHomeCardCollapse();
  const period = `${props.viewMode} ${props.rows[0]?.key ?? ""}`;
  const shownPeriod = useRef(period);
  // A period opens at its top, scrolled only as far as it takes to see the
  // shift the shift card shows, or today.
  useEffect(() => {
    if (shownPeriod.current !== period) {
      shownPeriod.current = period;
      toTop();
    }
    const card = scrollerRef.current;
    show(
      card?.querySelector<HTMLElement>('ul [aria-pressed="true"]') ??
        card?.querySelector<HTMLElement>('ul [aria-current="date"]'),
    );
  }, [period, props.pickedDate, scrollerRef, show, toTop]);
  return (
    <aside
      aria-label="Your week"
      data-testid="home-side-card"
      data-tour="home-week"
      style={{
        ...(props.isDark ? WASH_DARK : WASH_LIGHT),
        borderRadius: 20,
        boxShadow: props.isDark
          ? "0 0 0 1px rgba(255, 255, 255, 0.08), 0 16px 40px rgba(0, 0, 0, 0.55)"
          : "0 2px 6px rgba(29, 59, 168, 0.12), 0 18px 40px rgba(29, 59, 168, 0.22)",
        color: "var(--dg-color-on-brand-text)",
        flex: 1,
        minHeight: 0,
        overflow: "hidden",
        position: "relative",
        width: HOME_SIDE_CARD_WIDTH,
      }}
    >
      <div
        ref={scrollerRef}
        className="dg-no-scrollbar"
        onScroll={onScroll}
        style={{
          inset: 0,
          overflowAnchor: "none",
          overflowX: "hidden",
          overflowY: "auto",
          overscrollBehavior: "contain",
          position: "absolute",
          // A day reached by keyboard stops clear of the shrunk top.
          scrollPaddingTop: 112,
          scrollbarWidth: "none",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", minHeight: "100%" }}>
          <CardTop {...props} greetingRef={greetingRef} />
          <div
            data-home-part="days"
            style={{
              display: "flex",
              flex: "1 0 auto",
              flexDirection: "column",
              // What the top gives up is added here, so the days never jump.
              padding: `${homeCardVar("shrunk", "0px")} 24px 18px`,
            }}
          >
            {props.legend ? (
              <Legend legend={props.legend} />
            ) : (
              <ul
                style={{
                  display: "flex",
                  flex: "1 0 auto",
                  flexDirection: "column",
                  listStyle: "none",
                  margin: "0 -10px",
                  padding: "6px 10px",
                }}
              >
                {props.rows.map((row) => (
                  <WeekRow
                    key={row.key}
                    row={row}
                    picked={props.pickedDate != null && row.dateKeys.includes(props.pickedDate)}
                    pickDate={pickableHomeDate(row.dateKeys, props.todayKey)}
                    onPick={props.onPickDate}
                    indicatorTypes={props.indicatorTypes}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
      {/* The slideovers' cue: more days wait below. */}
      <ScrollOverflowCue />
    </aside>
  );
}
