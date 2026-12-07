"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { ChevronRight } from "lucide-react";
import { useTheme } from "next-themes";
import { getAvatarTone, resolveAvatarSeed, type AvatarTone } from "@dubgrid/design-tokens";
import { getCurrentTimeValueInTimeZone } from "@dubgrid/schedule-core";
import { EmptyState } from "@/components/EmptyState";
import { MaybeHint } from "@/components/ui/hint";
import { absenceStripeFill } from "@/lib/absence-stripes";
import { borderColor, getPresetByBg, resolveShiftPillColors } from "@/lib/colors";
import { shouldShowJobOnGrid } from "@/lib/job-placement";
import { getCertAbbr, getEmployeeDisplayName } from "@/lib/utils";
import type {
  AbsenceType,
  Employee,
  FocusArea,
  GridOpenShift,
  JobDefinition,
  NamedItem,
  ShiftCategory,
  ShiftMap,
} from "@/types";
import {
  buildDayTimeline,
  clockMinutes,
  dayTimelineNowText,
  dayTimelineTicks,
  type DayTimelineBar,
  type DayTimelineCell,
  type DayTimelineModel,
} from "../_lib/day-timeline";

const NAME_COLUMN = 240;
const COLUMN_GAP = 16;
const SIDE_PADDING = 20;
const HOUR_ROW = 38;
const TRACK_INSET = SIDE_PADDING + NAME_COLUMN + COLUMN_GAP;
/** An hour label this close to now gives way to the now label, on either side. */
const NOW_LABEL_CLEARANCE = 75;
/** The now label sits this far above the hour row's edge, where its line meets it. */
const NOW_LABEL_BOTTOM = 6;

interface DayTimelineColors {
  background: string;
  text: string;
  border: string;
}

interface DayTimelineChartProps {
  model: DayTimelineModel;
  dateKey: string;
  colorsForShift: (shiftId: number | null) => DayTimelineColors;
  colorsForAbsence: (absenceTypeId: number | null) => DayTimelineColors;
  avatarTone: (personId: string) => AvatarTone;
}

const pct = (minute: number, axisEnd: number) => `${(minute / axisEnd) * 100}%`;

function barStyle(bar: DayTimelineBar, axisEnd: number, colors: DayTimelineColors): CSSProperties {
  const isOpen = bar.kind === "open";
  return {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: pct(bar.start, axisEnd),
    width: pct(bar.end - bar.start, axisEnd),
    boxSizing: "border-box",
    display: "flex",
    alignItems: "center",
    padding: "0 8px",
    borderRadius: bar.clippedStart ? "0 6px 6px 0" : 6,
    background: isOpen ? "var(--dg-color-surface)" : colors.background,
    color: isOpen ? "var(--dg-color-text-muted)" : colors.text,
    border: isOpen ? "1px dashed var(--dg-color-border-strong)" : `1px solid ${colors.border}`,
    opacity: bar.past ? 0.5 : 1,
    fontSize: 12,
    fontWeight: 600,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  };
}

function Avatar({ text, tone }: { text: string; tone: AvatarTone | null }) {
  return (
    <span
      aria-hidden
      style={{
        width: 26,
        height: 26,
        flex: "none",
        borderRadius: "50%",
        boxSizing: "border-box",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "var(--dg-fs-micro)",
        fontWeight: 600,
        color: tone ? tone.textColor : "var(--dg-color-text-secondary)",
        background: tone ? tone.backgroundColor : "transparent",
        border: tone ? `1px solid ${tone.borderColor}` : "1px dashed var(--dg-color-border-strong)",
      }}
    >
      {text}
    </span>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function NameCell({
  name,
  certification,
  tone,
}: {
  name: string;
  certification: string;
  /** Null on an open shift, which gets a dashed "+" instead. */
  tone: AvatarTone | null;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
      <Avatar text={tone ? initials(name) : "+"} tone={tone} />
      <span
        style={{
          fontSize: 13,
          fontWeight: 500,
          color: "var(--dg-color-text-primary)",
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {name}
      </span>
      {certification ? (
        <span style={{ fontSize: 12, color: "var(--dg-color-text-muted)", whiteSpace: "nowrap" }}>
          {certification}
        </span>
      ) : null}
    </div>
  );
}

function rowGrid(height: number, last = false): CSSProperties {
  return {
    display: "grid",
    gridTemplateColumns: `${NAME_COLUMN}px minmax(0, 1fr)`,
    columnGap: COLUMN_GAP,
    alignItems: "center",
    height,
    borderBottom: last ? "none" : "1px solid var(--dg-color-border)",
  };
}

function GroupHeader({
  name,
  headcount,
  detail,
  open,
  last,
  onToggle,
}: {
  name: string;
  headcount: number;
  detail: string | null;
  open: boolean;
  last: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      style={{
        width: "100%",
        height: 48,
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: 0,
        border: 0,
        borderBottom: last ? "none" : "1px solid var(--dg-color-border)",
        background: "transparent",
        color: "var(--dg-color-text-primary)",
        font: "inherit",
        cursor: "pointer",
        textAlign: "left",
      }}
    >
      <ChevronRight
        size={16}
        strokeWidth={2.5}
        aria-hidden
        style={{
          color: "var(--dg-color-text-muted)",
          transform: open ? "rotate(90deg)" : undefined,
          transition: "transform 120ms ease",
        }}
      />
      <span style={{ fontSize: 16, fontWeight: 600, letterSpacing: "-0.01em" }}>{name}</span>
      <span
        className="dg-tabular-nums"
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: "var(--dg-color-text-muted)",
          background: "var(--dg-color-bg-secondary)",
          borderRadius: 999,
          padding: "1px 8px",
        }}
      >
        {headcount}
      </span>
      {detail ? (
        <span style={{ fontSize: 12, fontWeight: 500, color: "var(--dg-color-success-text)" }}>
          {detail}
        </span>
      ) : null}
    </button>
  );
}

function DayTimelineChart({
  model,
  dateKey,
  colorsForShift,
  colorsForAbsence,
  avatarTone,
}: DayTimelineChartProps) {
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (key: string) =>
    setFolded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  if (model.areas.length === 0 && model.noSetHours.length === 0) {
    return (
      <EmptyState
        heading="Nobody is scheduled this day"
        description="Step to another day, or pick another view."
        data-testid="day-timeline-empty"
      />
    );
  }

  const { axisEnd, nowMinute } = model;
  const ticks = dayTimelineTicks(dateKey, axisEnd).filter(
    (tick) => nowMinute == null || Math.abs(tick.minute - nowMinute) >= NOW_LABEL_CLEARANCE,
  );
  const lastArea = model.areas.at(-1);
  const lastKey =
    model.noSetHours.length > 0
      ? folded.has("no-set-hours")
        ? "no-set-hours"
        : model.noSetHours.at(-1)!.key
      : lastArea
        ? folded.has(lastArea.key)
          ? lastArea.key
          : (lastArea.rows.at(-1)?.key ?? lastArea.key)
        : null;
  const gridLines = `repeating-linear-gradient(to right, var(--dg-color-border) 0 1px, transparent 1px calc(100% / ${axisEnd / 60}))`;
  const summary = [
    `${model.workingCount} working`,
    model.onDutyCount != null ? `${model.onDutyCount} on duty now` : null,
  ].filter(Boolean);
  const openText =
    model.openShiftCount === 0
      ? null
      : model.openShiftCount === 1
        ? "1 open shift"
        : `${model.openShiftCount} open shifts`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <p
        className="dg-tabular-nums"
        data-testid="day-timeline-summary"
        style={{ margin: 0, fontSize: 13, color: "var(--dg-color-text-muted)" }}
      >
        {summary.join(" · ")}
        {openText ? (
          <span style={{ color: "var(--dg-color-status-warning-text)", fontWeight: 600 }}>
            {` · ${openText}`}
          </span>
        ) : null}
      </p>
      <section
        aria-label="Day timeline"
        data-testid="day-timeline"
        style={{
          background: "var(--dg-color-surface)",
          border: "1px solid var(--dg-color-border)",
          borderRadius: 14,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            overflow: "auto",
            maxHeight: "max(420px, calc(100dvh - var(--dg-app-shell-header-height, 56px) - 210px))",
          }}
        >
          <div style={{ minWidth: 960, position: "relative", padding: `0 ${SIDE_PADDING}px 16px` }}>
            <div
              style={{
                ...rowGrid(HOUR_ROW),
                alignItems: "end",
                position: "sticky",
                top: 0,
                zIndex: 2,
                background: "var(--dg-color-surface)",
              }}
            >
              <span />
              <div style={{ position: "relative", height: "100%" }}>
                {ticks.map((tick) => (
                  <span
                    key={tick.minute}
                    className="dg-tabular-nums"
                    style={{
                      position: "absolute",
                      bottom: 8,
                      left: pct(tick.minute, axisEnd),
                      transform: tick.minute === 0 ? undefined : "translateX(-50%)",
                      fontSize: "var(--dg-fs-micro)",
                      color: "var(--dg-color-text-muted)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {tick.label}
                  </span>
                ))}
                {nowMinute != null ? (
                  <span
                    className="dg-tabular-nums"
                    style={{
                      position: "absolute",
                      bottom: NOW_LABEL_BOTTOM,
                      left: pct(nowMinute, axisEnd),
                      transform: "translateX(-50%)",
                      background: "var(--dg-color-danger-text)",
                      color: "var(--dg-color-surface)",
                      fontSize: "var(--dg-fs-micro)",
                      fontWeight: 600,
                      borderRadius: 5,
                      padding: "2px 6px",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {dayTimelineNowText(nowMinute)}
                  </span>
                ) : null}
                {nowMinute != null ? (
                  <span
                    aria-hidden
                    style={{
                      position: "absolute",
                      // Through the hour row's border, to meet the line below it.
                      bottom: -1,
                      height: NOW_LABEL_BOTTOM + 1,
                      left: pct(nowMinute, axisEnd),
                      width: 2,
                      marginLeft: -1,
                      background: "var(--dg-color-danger-text)",
                    }}
                  />
                ) : null}
              </div>
            </div>

            {model.areas.map((area) => {
              const open = !folded.has(area.key);
              return (
                <div key={area.key}>
                  <GroupHeader
                    name={area.name}
                    headcount={area.headcount}
                    detail={area.onDutyCount > 0 ? `${area.onDutyCount} on duty` : null}
                    open={open}
                    last={lastKey === area.key}
                    onToggle={() => toggle(area.key)}
                  />
                  {open
                    ? area.rows.map((row) => (
                        <div key={row.key} style={rowGrid(38, lastKey === row.key)}>
                          <NameCell
                            name={row.name}
                            certification={row.certification}
                            tone={row.personId ? avatarTone(row.personId) : null}
                          />
                          <div style={{ position: "relative", height: 26, background: gridLines }}>
                            {row.bars.map((bar, index) => (
                              <MaybeHint
                                key={`${bar.kind}:${bar.start}:${index}`}
                                content={bar.title}
                              >
                                <div
                                  className="dg-tabular-nums"
                                  style={barStyle(
                                    bar,
                                    axisEnd,
                                    bar.kind === "absence"
                                      ? colorsForAbsence(bar.absenceTypeId)
                                      : colorsForShift(bar.shiftId),
                                  )}
                                >
                                  {bar.label}
                                </div>
                              </MaybeHint>
                            ))}
                          </div>
                        </div>
                      ))
                    : null}
                </div>
              );
            })}

            {model.noSetHours.length > 0 ? (
              <div>
                <GroupHeader
                  name="No set hours"
                  headcount={model.noSetHours.length}
                  detail={null}
                  open={!folded.has("no-set-hours")}
                  last={lastKey === "no-set-hours"}
                  onToggle={() => toggle("no-set-hours")}
                />
                {!folded.has("no-set-hours")
                  ? model.noSetHours.map((row) => (
                      <div key={row.key} style={rowGrid(38, lastKey === row.key)}>
                        <NameCell
                          name={row.name}
                          certification={row.certification}
                          tone={avatarTone(row.personId)}
                        />
                        <div>
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              height: 26,
                              padding: "0 10px",
                              borderRadius: 6,
                              background: "var(--dg-color-bg-secondary)",
                              color: "var(--dg-color-text-secondary)",
                              fontSize: 12,
                              fontWeight: 600,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {row.text}
                          </span>
                        </div>
                      </div>
                    ))
                  : null}
              </div>
            ) : null}

            {nowMinute != null ? (
              <div
                aria-hidden
                style={{
                  position: "absolute",
                  top: HOUR_ROW,
                  bottom: 16,
                  left: TRACK_INSET,
                  right: SIDE_PADDING,
                  pointerEvents: "none",
                  zIndex: 1,
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    top: 0,
                    bottom: 0,
                    left: pct(nowMinute, axisEnd),
                    width: 2,
                    marginLeft: -1,
                    background: "var(--dg-color-danger-text)",
                  }}
                />
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}

const NEUTRAL: DayTimelineColors = {
  background: "var(--dg-color-bg-secondary)",
  text: "var(--dg-color-text-secondary)",
  border: "var(--dg-color-border)",
};

interface DayTimelineProps {
  dateKey: string;
  todayKey: string;
  /** The page's clock, so the now line moves with it. */
  nowTick: number;
  timeZone: string | null;
  /** The people the grid would list, already narrowed by its filters and search. */
  people: Employee[];
  viewerEmployeeId: string | null;
  shifts: ShiftMap;
  /** In the organization's order, narrowed to the chosen tab. */
  focusAreas: FocusArea[];
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  absenceTypes: AbsenceType[];
  openShifts: GridOpenShift[];
  certifications: NamedItem[];
}

/** One day as a timeline of who works it, by area (item 64a). Read only. */
export default function DayTimeline({
  dateKey,
  todayKey,
  nowTick,
  timeZone,
  people,
  viewerEmployeeId,
  shifts,
  focusAreas,
  shiftCategories,
  jobs,
  absenceTypes,
  openShifts,
  certifications,
}: DayTimelineProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const nowMinute =
    dateKey === todayKey
      ? clockMinutes(getCurrentTimeValueInTimeZone(new Date(nowTick), timeZone))
      : null;

  const model = useMemo(
    () =>
      buildDayTimeline({
        dateKey,
        people: people.map((person) => ({
          id: person.id,
          name: getEmployeeDisplayName(person),
          certification: getCertAbbr(person.certificationId, certifications),
          focusAreaIds: person.focusAreaIds ?? [],
        })),
        viewerEmployeeId,
        cellFor: (employeeId, key): DayTimelineCell | null => {
          const entry = shifts[`${employeeId}_${key}`];
          if (!entry || entry.isDelete || entry.absenceTypeId != null) return null;
          const segments = entry.segments ?? [];
          if (segments.length === 0) return null;
          return {
            segments,
            customStartTime: entry.customStartTime,
            customEndTime: entry.customEndTime,
            restOfDayAbsenceTypeId: entry.restOfDayAbsenceTypeId,
            restOfDayAbsenceStartTime: entry.restOfDayAbsenceStartTime,
            restOfDayAbsenceEndTime: entry.restOfDayAbsenceEndTime,
          };
        },
        focusAreas: focusAreas.map((area) => ({ id: area.id, name: area.name })),
        shifts: new Map(shiftCategories.map((shift) => [shift.id, shift])),
        jobs: new Map(
          jobs.map((job) => {
            const minutes =
              (job.defaultDurationHours ?? 0) * 60 + (job.defaultDurationMinutes ?? 0);
            return [
              job.id,
              { name: job.name, shown: shouldShowJobOnGrid(job), durationMinutes: minutes || null },
            ];
          }),
        ),
        absenceNames: new Map(absenceTypes.map((type) => [type.id, type.name])),
        openShifts,
        nowMinute,
      }),
    [
      absenceTypes,
      certifications,
      dateKey,
      focusAreas,
      jobs,
      nowMinute,
      openShifts,
      people,
      shiftCategories,
      shifts,
      viewerEmployeeId,
    ],
  );

  const shiftColor = useMemo(
    () => new Map(shiftCategories.map((shift) => [shift.id, shift.color ?? null])),
    [shiftCategories],
  );
  const absenceColor = useMemo(
    () => new Map(absenceTypes.map((type) => [type.id, type.color])),
    [absenceTypes],
  );
  const colorsForShift = (shiftId: number | null): DayTimelineColors => {
    const color = shiftId != null ? shiftColor.get(shiftId) : null;
    if (!color) return NEUTRAL;
    const resolved = resolveShiftPillColors(
      { color, text: getPresetByBg(color).text, border: borderColor(color) },
      isDark,
    );
    return { background: resolved.color, text: resolved.text, border: resolved.border };
  };
  const colorsForAbsence = (absenceTypeId: number | null): DayTimelineColors => {
    const color = absenceTypeId != null ? absenceColor.get(absenceTypeId) : null;
    if (!color) return NEUTRAL;
    const fill = absenceStripeFill(color, isDark);
    return { background: fill.background, text: fill.text, border: fill.border };
  };

  const personById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const avatarTone = (personId: string): AvatarTone => {
    const person = personById.get(personId);
    return getAvatarTone(
      resolveAvatarSeed(person ?? { id: personId }),
      isDark,
      person?.avatarColor,
    );
  };

  return (
    <DayTimelineChart
      model={model}
      dateKey={dateKey}
      colorsForShift={colorsForShift}
      colorsForAbsence={colorsForAbsence}
      avatarTone={avatarTone}
    />
  );
}
