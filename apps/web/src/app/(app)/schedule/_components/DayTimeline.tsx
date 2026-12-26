"use client";

import type { AvatarPerson } from "@/components/ui/person-avatar";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
  type RefAttributes,
} from "react";
import { ChevronRight, User } from "lucide-react";
import { useTheme } from "next-themes";
import { getAvatarTone, resolveAvatarSeed, type AvatarTone } from "@dubgrid/design-tokens";
import { getCurrentTimeValueInTimeZone } from "@dubgrid/schedule-core";
import { EmptyState } from "@/components/EmptyState";
import { RequestCornerFold } from "@/components/schedule-grid/badges";
import { ShiftDetailHoverCard } from "@/components/schedule-grid/ShiftDetailHoverCard";
import { MaybeHint } from "@/components/ui/hint";
import { TruncationHint } from "@/components/ui/truncation-hint";
import { absenceStripeFill } from "@/lib/absence-stripes";
import { borderColor, getPresetByBg, resolveShiftPillColors } from "@/lib/colors";
import { shouldShowJobOnGrid } from "@/lib/job-placement";
import { isDefaultShiftSystemJob } from "@/lib/system-jobs";
import { getCertAbbr, getEmployeeDisplayName, getInitials } from "@/lib/utils";
import { formatReturnDate, type ShiftRequestResultLines } from "@dubgrid/domain";
import {
  isAwayOn,
  isBeforeRangeFirstDay,
  type AwayRange,
} from "@/components/schedule-grid/awayRuns";
import type { ScheduleNoteMark } from "@/components/schedule-grid/noteDots";
import type {
  AbsenceType,
  ActiveShiftRequestSummary,
  Employee,
  FocusArea,
  GridOpenShift,
  IndicatorType,
  JobDefinition,
  NamedItem,
  ScheduleCellStateEntry,
  ScheduleNoteShift,
  ShiftCategory,
  ShiftMap,
} from "@/types";
import {
  buildDayTimeline,
  clockMinutes,
  dayTimelineNowText,
  dayTimelineShownHours,
  dayTimelineTicks,
  nowLabelCoversDigits,
  type DayTimelineBar,
  type DayTimelineAbsence,
  type DayTimelineCell,
  type DayTimelineRequests,
  type DayTimelineTag,
  type DayTimelineModel,
  type DayTimelineOpenShiftTarget,
  type DayTimelineRow,
} from "../_lib/day-timeline";

/** The name column's width, set on the chart: narrower on a phone. */
const NAME_COLUMN = "var(--dg-day-name-column)";
const COLUMN_GAP = 16;
const SIDE_PADDING = 20;
const HOUR_ROW = 38;
/** Narrower than this, the day scrolls sideways under the pinned names. */
const CHART_MIN_WIDTH = 960;
const TRACK_INSET = `calc(${SIDE_PADDING}px + ${NAME_COLUMN} + ${COLUMN_GAP}px)`;

/**
 * The name column stays put while the day scrolls sideways: it reaches over
 * the padding and the gap so bars slide under it rather than beside it.
 */
const PINNED_NAME_COLUMN: CSSProperties = {
  position: "sticky",
  left: 0,
  zIndex: 2,
  alignSelf: "stretch",
  marginLeft: -SIDE_PADDING,
  marginRight: -COLUMN_GAP,
  paddingLeft: SIDE_PADDING,
  paddingRight: COLUMN_GAP,
  background: "var(--dg-color-surface)",
};
/** The now line and its label: a plain vibrant red, not the darker danger text. */
const NOW_RED = "var(--dg-color-danger)";
/** An absence all day spans midnight to midnight, not into the next morning. */
const DAY_MINUTES = 1440;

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
  avatarFor: (personId: string) => PersonAvatarLook;
  personFor: (personId: string) => AvatarPerson;
  /** The certification's full name, for the hint on its abbreviation. */
  certificationNameFor: (personId: string) => string | null;
  /** Phone width: a narrower name column. */
  compact: boolean;
  showHoverCards: boolean;
  /** Schedulers add open shifts to an area's day (item 64b). */
  onAddOpenShifts?: (focusAreaId: number) => void;
  /** And take back an added one nobody fills. */
  onRemoveOpenShift?: (target: DayTimelineOpenShiftTarget) => void;
  /** Claims an open shift, by its id, for someone who can't edit the schedule. */
  onClaimOpenShift?: (openShiftId: string) => void;
}

/** An hour is centered on its line; the first starts on it, and the last keeps off the card's edge. */
function hourPlace(minute: number, axisEnd: number): CSSProperties {
  if (minute === 0) return { left: 0, transform: "translateY(-50%)" };
  if (minute === axisEnd) {
    return { left: `calc(100% + ${SIDE_PADDING - 8}px)`, transform: "translate(-100%, -50%)" };
  }
  return { left: pct(minute, axisEnd), transform: "translate(-50%, -50%)" };
}

/** Shows the hours that fit around the now label; measured, since that turns on the width. */
function showFittingHours(row: HTMLElement, nowMinute: number | null, axisEnd: number) {
  const now = row.querySelector("[data-now-label]")?.getBoundingClientRect();
  const hours = [...row.querySelectorAll<HTMLElement>("[data-hour-minute]")].map((element) => {
    const digits = element.firstElementChild?.getBoundingClientRect();
    const covered = Boolean(now && digits && nowLabelCoversDigits(now, digits));
    return { element, minute: Number(element.dataset.hourMinute), covered };
  });
  const shown = dayTimelineShownHours(hours, nowMinute, axisEnd);
  for (const { element, minute } of hours) {
    element.style.visibility = shown.has(minute) ? "" : "hidden";
  }
}

/** A person's avatar: their own color, and initials from their real name, never "You". */
interface PersonAvatarLook {
  tone: AvatarTone;
  initials: string;
}

const pct = (minute: number, axisEnd: number) => `${(minute / axisEnd) * 100}%`;

function barBorder(bar: DayTimelineBar, colors: DayTimelineColors): string {
  if (bar.draft === "removed" || bar.kind === "open") {
    return "1px dashed var(--dg-color-border-strong)";
  }
  if (bar.draft) return "1.5px dashed var(--dg-color-brand)";
  return `1px solid ${colors.border}`;
}

function barStyle(bar: DayTimelineBar, axisEnd: number, colors: DayTimelineColors): CSSProperties {
  const isOpen = bar.kind === "open";
  const quiet = isOpen || bar.draft === "removed";
  return {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: pct(bar.start, axisEnd),
    width: pct(bar.end - bar.start, axisEnd),
    boxSizing: "border-box",
    display: "flex",
    alignItems: "center",
    gap: 6,
    padding: "0 8px",
    borderRadius: bar.clippedStart ? "0 6px 6px 0" : 6,
    background: quiet ? "var(--dg-color-surface)" : colors.background,
    color: quiet ? "var(--dg-color-text-muted)" : colors.text,
    border: barBorder(bar, colors),
    opacity: bar.past ? 0.5 : 1,
    fontSize: 12,
    fontWeight: 600,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  };
}

const TAG_TONES: Record<DayTimelineTag["kind"], { background: string; color: string }> = {
  note: { background: "var(--dg-color-surface)", color: "var(--dg-color-text-primary)" },
  request: { background: "var(--dg-color-surface)", color: "var(--dg-color-text-secondary)" },
  draft: { background: "var(--dg-color-brand-bg)", color: "var(--dg-color-link)" },
};

function Tag({ tag, removed }: { tag: DayTimelineTag; removed: boolean }) {
  const tone =
    tag.kind === "request" && tag.waitingOn === "manager"
      ? { background: "var(--dg-color-warning-bg)", color: "var(--dg-color-warning-text)" }
      : tag.kind === "draft" && removed
        ? { background: "var(--dg-color-bg-secondary)", color: "var(--dg-color-text-secondary)" }
        : TAG_TONES[tag.kind];
  return (
    <span
      style={{
        flex: "none",
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        height: 18,
        padding: "0 6px",
        borderRadius: 4,
        background: tone.background,
        color: tone.color,
        fontSize: "var(--dg-fs-micro)",
        fontWeight: 600,
      }}
    >
      {tag.color ? (
        <span
          aria-hidden
          style={{ width: 6, height: 6, borderRadius: "50%", background: tag.color }}
        />
      ) : null}
      {tag.text}
    </span>
  );
}

/** A bar's hover card: the grid's shift card, one row per detail. */
function BarHover({
  bar,
  person,
  cards,
  children,
}: {
  bar: DayTimelineBar;
  /** Whose bar it is; none for an open shift. */
  person: AvatarPerson | null;
  cards: boolean;
  children: ReactElement<HTMLAttributes<HTMLDivElement> & RefAttributes<HTMLDivElement>>;
}) {
  if (!cards) return <MaybeHint content={bar.title}>{children}</MaybeHint>;
  const { hover } = bar;
  return (
    <ShiftDetailHoverCard
      enabled
      employeeName={hover.name}
      person={person}
      isViewer={hover.isYou}
      date={dateOf(hover.dateKey)}
      entries={[{ ...hover.entry, notes: hover.notes }]}
      indicators={[]}
      request={hover.requests.length > 0 ? { requests: hover.requests } : null}
      status={null}
      changeDetails={hover.details}
      publicationLabel={null}
    >
      {children}
    </ShiftDetailHoverCard>
  );
}

function BarContent({ bar }: { bar: DayTimelineBar }) {
  const removed = bar.draft === "removed";
  return (
    <>
      {bar.fold ? <RequestCornerFold waitingOn={bar.fold} label={bar.title} /> : null}
      <span style={{ flex: "none", textDecoration: removed ? "line-through" : undefined }}>
        {bar.label}
      </span>
      {bar.tags.map((tag, index) => (
        <Tag key={`${tag.kind}:${tag.text}:${index}`} tag={tag} removed={removed} />
      ))}
    </>
  );
}

/** Nobody yet: an empty outline of a person, not a "+" that would read as a button. */
function Avatar({ look }: { look: PersonAvatarLook | null }) {
  const tone = look?.tone ?? null;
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
        background: tone ? tone.background : "transparent",
        border: tone ? undefined : "1px dashed var(--dg-color-border-strong)",
      }}
    >
      {look ? look.initials : <User size={14} strokeWidth={2} />}
    </span>
  );
}

function NameCell({
  name,
  isYou = false,
  certification,
  certificationName = null,
  avatar,
  action,
  stacked = false,
}: {
  name: string;
  /** The viewer's own row: their name first, then "(You)", which never truncates. */
  isYou?: boolean;
  certification: string;
  certificationName?: string | null;
  /** Null on an open shift, which nobody works yet. */
  avatar: PersonAvatarLook | null;
  /** After the name: Remove or Claim on an open shift. */
  action?: ReactNode;
  /** The action goes under the name, where a narrow column can't fit both. */
  stacked?: boolean;
}) {
  return (
    <div
      style={{ ...PINNED_NAME_COLUMN, display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}
    >
      <Avatar look={avatar} />
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: stacked && action ? "column" : "row",
          alignItems: stacked && action ? "flex-start" : "center",
          gap: stacked && action ? 2 : 10,
        }}
      >
        <TruncationHint content={name}>
          <span
            style={{
              maxWidth: "100%",
              minWidth: 0,
              fontSize: 13,
              fontWeight: 500,
              color: "var(--dg-color-text-primary)",
              whiteSpace: "nowrap",
              overflowX: "clip",
              textOverflow: "ellipsis",
            }}
          >
            {name}
          </span>
        </TruncationHint>
        {isYou ? (
          <span
            style={{
              flex: "none",
              marginLeft: -6,
              fontSize: 13,
              fontWeight: 500,
              color: "var(--dg-color-text-secondary)",
              whiteSpace: "nowrap",
            }}
          >
            (You)
          </span>
        ) : null}
        {certification ? (
          <MaybeHint content={certificationName !== certification ? certificationName : null}>
            <span
              style={{ fontSize: 12, color: "var(--dg-color-text-muted)", whiteSpace: "nowrap" }}
            >
              {certification}
            </span>
          </MaybeHint>
        ) : null}
        {action ? (
          <span style={{ marginLeft: stacked ? 0 : "auto", flex: "none" }}>{action}</span>
        ) : null}
      </div>
    </div>
  );
}

function rowGrid(height: number, last = false): CSSProperties {
  return {
    display: "grid",
    gridTemplateColumns: `${NAME_COLUMN} minmax(0, 1fr)`,
    columnGap: COLUMN_GAP,
    alignItems: "center",
    height,
    borderBottom: last ? "none" : "1px solid var(--dg-color-border)",
  };
}

function GroupHeader({
  name,
  headcount,
  headcountHint,
  detail,
  open,
  last,
  onToggle,
}: {
  name: string;
  headcount: number;
  /** What the bare count is, for its hint: "3 working". */
  headcountHint: string;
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
        display: "block",
        width: "100%",
        minHeight: 48,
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
      <span
        style={{
          position: "sticky",
          left: SIDE_PADDING,
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        <ChevronRight
          size={16}
          strokeWidth={2.5}
          aria-hidden
          style={{
            flex: "none",
            color: "var(--dg-color-text-muted)",
            transform: open ? "rotate(90deg)" : undefined,
            transition: "transform var(--dg-duration-fast) ease",
          }}
        />
        <span style={{ fontSize: 16, fontWeight: 600, letterSpacing: "-0.01em" }}>{name}</span>
        <MaybeHint content={headcountHint} side="top">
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
        </MaybeHint>
        {detail ? (
          <span style={{ fontSize: 12, fontWeight: 500, color: "var(--dg-color-success-text)" }}>
            {detail}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function DayTimelineChart({
  model,
  dateKey,
  colorsForShift,
  colorsForAbsence,
  avatarFor,
  personFor,
  certificationNameFor,
  compact,
  showHoverCards,
  onAddOpenShifts,
  onRemoveOpenShift,
  onClaimOpenShift,
}: DayTimelineChartProps) {
  const hoursRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const hours = hoursRef.current;
    if (!hours) return;
    const fit = () => showFittingHours(hours, model.nowMinute, model.axisEnd);
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(hours);
    return () => observer.disconnect();
  });
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (key: string) =>
    setFolded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  if (model.areas.length === 0 && model.noSetHours.length === 0 && model.absent.length === 0) {
    return (
      <EmptyState
        heading="Nobody is scheduled this day"
        description="Step to another day, or pick another view."
        data-testid="day-timeline-empty"
      />
    );
  }

  const openShiftAction = (row: DayTimelineRow): ReactNode => {
    const { removable, claimable } = row;
    if (onRemoveOpenShift && removable) {
      return (
        <button
          type="button"
          className="dg-btn dg-btn-danger dg-btn-sm"
          onClick={() => onRemoveOpenShift(removable)}
        >
          Remove
        </button>
      );
    }
    if (onClaimOpenShift && claimable) {
      return (
        <button
          type="button"
          className="dg-btn dg-btn-ghost dg-btn-sm"
          style={{ color: "var(--dg-color-link)", paddingInline: compact ? 0 : undefined }}
          aria-label={`Claim, ${[row.bars[0]?.label, row.name].filter(Boolean).join(", ")}`}
          onClick={() => onClaimOpenShift(claimable)}
        >
          Claim
        </button>
      );
    }
    return undefined;
  };

  const { axisEnd, nowMinute } = model;
  const ticks = dayTimelineTicks(dateKey, axisEnd);
  const canAddTo = (area: DayTimelineModel["areas"][number]) =>
    Boolean(onAddOpenShifts) && area.focusAreaId != null;
  const addRowKey = (area: DayTimelineModel["areas"][number]) => `add:${area.key}`;
  const lastArea = model.areas.at(-1);
  const lastOf = (groupKey: string, rowKeys: string[]) =>
    folded.has(groupKey) ? groupKey : (rowKeys.at(-1) ?? groupKey);
  const lastKey =
    model.absent.length > 0
      ? lastOf(
          "absent",
          model.absent.map((row) => row.key),
        )
      : model.noSetHours.length > 0
        ? lastOf(
            "no-set-hours",
            model.noSetHours.map((row) => row.key),
          )
        : lastArea
          ? lastOf(
              lastArea.key,
              canAddTo(lastArea) ? [addRowKey(lastArea)] : lastArea.rows.map((row) => row.key),
            )
          : null;
  const gridLines = `repeating-linear-gradient(to right, var(--dg-color-border) 0 1px, transparent 1px calc(100% / ${axisEnd / 60}))`;
  const counted = (count: number, one: string, many: string) =>
    count === 0 ? null : `${count} ${count === 1 ? one : many}`;
  const summary = [
    `${model.workingCount} working`,
    model.onDutyCount != null ? `${model.onDutyCount} on duty now` : null,
    counted(model.absent.length, "absent", "absent"),
  ].filter(Boolean);
  const callouts = [
    {
      text: counted(model.openShiftCount, "staff needed", "staff needed"),
      color: "var(--dg-color-status-warning-text)",
    },
    {
      text: counted(model.requestsWaiting, "request waiting", "requests waiting"),
      color: "var(--dg-color-status-warning-text)",
    },
    {
      text: counted(model.unpublishedCount, "change not published", "changes not published"),
      color: "var(--dg-color-link)",
    },
  ].filter((callout) => callout.text);

  return (
    <div
      style={
        {
          display: "flex",
          flexDirection: "column",
          "--dg-day-name-column": compact ? "172px" : "240px",
        } as CSSProperties
      }
    >
      <p
        className="dg-tabular-nums"
        data-testid="day-timeline-summary"
        style={{ margin: 0, fontSize: 13, color: "var(--dg-color-text-muted)" }}
      >
        {summary.join(" · ")}
        {callouts.map((callout) => (
          <span key={callout.text} style={{ color: callout.color, fontWeight: 600 }}>
            {` · ${callout.text}`}
          </span>
        ))}
      </p>
      <section aria-label="Day timeline" data-testid="day-timeline" data-tour-table="">
        {/* Pinned under the toolbar while the page scrolls, as the week grid's dates
            are. It scrolls sideways with the body, so it needs a scroller of its own. */}
        <div className="dg-grid-sticky-group" style={{ zIndex: 11, paddingTop: 10 }}>
          <div
            ref={hoursRef}
            style={{
              background: "var(--dg-color-surface)",
              border: "1px solid var(--dg-color-border)",
              borderBottom: 0,
              borderRadius: "14px 14px 0 0",
              overflow: "hidden",
            }}
          >
            <div style={{ minWidth: CHART_MIN_WIDTH, padding: `0 ${SIDE_PADDING}px` }}>
              <div style={{ ...rowGrid(HOUR_ROW), alignItems: "end" }}>
                <span style={PINNED_NAME_COLUMN} />
                <div style={{ position: "relative", height: "100%" }}>
                  {ticks.map((tick) => (
                    <span
                      key={tick.minute}
                      data-hour-minute={tick.minute}
                      className="dg-tabular-nums"
                      style={{
                        position: "absolute",
                        top: "50%",
                        ...hourPlace(tick.minute, axisEnd),
                        fontSize: "var(--dg-fs-micro)",
                        color: "var(--dg-color-text-muted)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      <span>{tick.label.slice(0, tick.label.lastIndexOf(" "))}</span>
                      {tick.label.slice(tick.label.lastIndexOf(" "))}
                    </span>
                  ))}
                  {nowMinute != null ? (
                    <span
                      aria-hidden
                      style={{
                        position: "absolute",
                        // From under the label through the hour row's border, to meet
                        // the line below it.
                        top: "50%",
                        bottom: -1,
                        left: pct(nowMinute, axisEnd),
                        width: 2,
                        marginLeft: -1,
                        background: NOW_RED,
                      }}
                    />
                  ) : null}
                  {nowMinute != null ? (
                    <span
                      data-now-label
                      className="dg-tabular-nums"
                      style={{
                        position: "absolute",
                        top: "50%",
                        // Over any hour it meets (showFittingHours), and whole at either end of the day.
                        left: `clamp(34px, ${pct(nowMinute, axisEnd)}, calc(100% - 14px))`,
                        transform: "translate(-50%, -50%)",
                        width: "max-content",
                        textAlign: "center",
                        background: NOW_RED,
                        color: "var(--dg-color-text-inverse)",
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
                </div>
              </div>
            </div>
          </div>
        </div>
        <div
          style={{
            background: "var(--dg-color-surface)",
            border: "1px solid var(--dg-color-border)",
            borderTop: 0,
            borderRadius: "0 0 14px 14px",
            overflow: "clip",
          }}
        >
          <div
            style={{ overflowX: "auto", overflowY: "hidden" }}
            onScroll={(event) => {
              if (hoursRef.current) hoursRef.current.scrollLeft = event.currentTarget.scrollLeft;
            }}
          >
            <div
              style={{
                minWidth: CHART_MIN_WIDTH,
                position: "relative",
                padding: `0 ${SIDE_PADDING}px 16px`,
              }}
            >
              {model.areas.map((area) => {
                const open = !folded.has(area.key);
                return (
                  <div key={area.key} data-tour="schedule-day">
                    <GroupHeader
                      name={area.name}
                      headcount={area.headcount}
                      headcountHint={`${area.headcount} working`}
                      detail={area.onDutyCount > 0 ? `${area.onDutyCount} on duty` : null}
                      open={open}
                      last={lastKey === area.key}
                      onToggle={() => toggle(area.key)}
                    />
                    {open
                      ? area.rows.map((row) => (
                          <div
                            key={row.key}
                            style={rowGrid(
                              compact && openShiftAction(row) ? 68 : 38,
                              lastKey === row.key,
                            )}
                          >
                            <NameCell
                              name={row.name}
                              isYou={row.isYou}
                              certification={row.certification}
                              certificationName={
                                row.personId ? certificationNameFor(row.personId) : null
                              }
                              avatar={row.personId ? avatarFor(row.personId) : null}
                              stacked={compact}
                              action={openShiftAction(row)}
                            />
                            <div
                              style={{ position: "relative", height: 26, background: gridLines }}
                            >
                              {row.bars.map((bar, index) => (
                                <BarHover
                                  key={`${bar.kind}:${bar.start}:${index}`}
                                  bar={bar}
                                  person={row.personId ? personFor(row.personId) : null}
                                  cards={showHoverCards}
                                >
                                  <div
                                    className="dg-tabular-nums"
                                    // The row's Claim button is the keyboard's way in.
                                    onClick={
                                      onClaimOpenShift && row.claimable
                                        ? () => onClaimOpenShift(row.claimable!)
                                        : undefined
                                    }
                                    style={{
                                      ...barStyle(
                                        bar,
                                        axisEnd,
                                        bar.kind === "absence"
                                          ? colorsForAbsence(bar.absenceTypeId)
                                          : colorsForShift(bar.shiftId),
                                      ),
                                      ...(onClaimOpenShift && row.claimable
                                        ? { cursor: "pointer" }
                                        : null),
                                    }}
                                  >
                                    <BarContent bar={bar} />
                                  </div>
                                </BarHover>
                              ))}
                            </div>
                          </div>
                        ))
                      : null}
                    {open && canAddTo(area) ? (
                      <div style={rowGrid(44, lastKey === addRowKey(area))}>
                        <div
                          style={{ ...PINNED_NAME_COLUMN, display: "flex", alignItems: "center" }}
                        >
                          <button
                            type="button"
                            className="dg-btn dg-btn-ghost dg-btn-sm"
                            // Its label lines up with the names above.
                            style={{
                              color: "var(--dg-color-link)",
                              marginLeft: "calc(36px - var(--dg-btn-px-sm))",
                            }}
                            aria-label={`Add open shift, ${area.name}`}
                            onClick={() => onAddOpenShifts?.(area.focusAreaId!)}
                          >
                            Add open shift
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}

              {model.noSetHours.length > 0 ? (
                <div>
                  <GroupHeader
                    name="No set hours"
                    headcount={model.noSetHours.length}
                    headcountHint={`${model.noSetHours.length} working`}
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
                            isYou={row.isYou}
                            certification={row.certification}
                            certificationName={certificationNameFor(row.personId)}
                            avatar={avatarFor(row.personId)}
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

              {model.absent.length > 0 ? (
                <div>
                  <GroupHeader
                    name="Absent"
                    headcount={model.absent.length}
                    headcountHint={`${model.absent.length} absent`}
                    detail={null}
                    open={!folded.has("absent")}
                    last={lastKey === "absent"}
                    onToggle={() => toggle("absent")}
                  />
                  {!folded.has("absent")
                    ? model.absent.map((row) => {
                        const colors = colorsForAbsence(row.absenceTypeId);
                        return (
                          <div key={row.key} style={rowGrid(38, lastKey === row.key)}>
                            <NameCell
                              name={row.name}
                              isYou={row.isYou}
                              certification={row.certification}
                              certificationName={certificationNameFor(row.personId)}
                              avatar={avatarFor(row.personId)}
                            />
                            <div
                              style={{ position: "relative", height: 26, background: gridLines }}
                            >
                              <span
                                style={{
                                  position: "absolute",
                                  top: 0,
                                  bottom: 0,
                                  left: 0,
                                  width: pct(DAY_MINUTES, axisEnd),
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 8,
                                  boxSizing: "border-box",
                                  padding: "0 10px",
                                  borderRadius: 6,
                                  background: colors.background,
                                  border: `1px solid ${colors.border}`,
                                  color: colors.text,
                                  fontSize: 12,
                                  fontWeight: 600,
                                  whiteSpace: "nowrap",
                                  overflow: "hidden",
                                }}
                              >
                                {row.text}
                                {row.detail ? (
                                  <span
                                    style={{
                                      fontWeight: 500,
                                      color: "var(--dg-color-text-secondary)",
                                    }}
                                  >
                                    {row.detail}
                                  </span>
                                ) : null}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    : null}
                </div>
              ) : null}

              {nowMinute != null ? (
                <div
                  aria-hidden
                  style={{
                    position: "absolute",
                    top: 0,
                    bottom: 0,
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
                      background: NOW_RED,
                    }}
                  />
                </div>
              ) : null}
            </div>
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
  indicatorTypes: IndicatorType[];
  noteMarksForKey: (
    empId: string,
    date: Date,
    focusAreaId?: number,
    shift?: ScheduleNoteShift,
  ) => ScheduleNoteMark[];
  /** Waiting requests and unpublished changes are for schedule editors only. */
  canSeeDrafts: boolean;
  activeRequestForKey: (empId: string, date: Date) => ActiveShiftRequestSummary | null;
  awayRanges: ReadonlyMap<string, AwayRange>;
  /** A regular day off isn't news, so Absent leaves it out. */
  dayOffAbsenceTypeId: number | null;
  /** Phone width: the name column narrows and the day scrolls sideways under it. */
  compact?: boolean;
  /** The organization's shift hover cards (Settings > Display); off leaves a plain hint. */
  showHoverCards?: boolean;
  /** For schedulers: how much of each open shift was added here (item 64b), by its id. */
  openShiftAdditions?: ReadonlyMap<string, number>;
  onAddOpenShifts?: (focusAreaId: number) => void;
  onRemoveOpenShift?: (target: DayTimelineOpenShiftTarget) => void;
  /** Claims an open shift, by its id, for someone who can't edit the schedule. */
  onClaimOpenShift?: (openShiftId: string) => void;
  /** How a shift came to its person through an approved request, worded. */
  requestResultForShift?: (
    empId: string,
    shiftKey: string | null | undefined,
  ) => ShiftRequestResultLines | null;
}

const dateOf = (dateKey: string) => new Date(`${dateKey}T00:00:00`);

function shiftNamesOf(
  segments: ReadonlyArray<{ shiftId: number | null }>,
  shiftNames: ReadonlyMap<number, string>,
): string | null {
  const names = segments.flatMap((segment) =>
    segment.shiftId != null && shiftNames.has(segment.shiftId)
      ? [shiftNames.get(segment.shiftId)!]
      : [],
  );
  return names.length > 0 ? names.join(" and ") : null;
}

/** A cell as Day draws it: an editor's draft, with what staff still see when it changed. */
function dayCellFromEntry(
  entry: ScheduleCellStateEntry | undefined,
  canSeeDrafts: boolean,
  shiftNames: ReadonlyMap<number, string>,
  absenceNames: ReadonlyMap<number, string>,
): DayTimelineCell | null {
  if (!entry) return null;
  const draftKind = canSeeDrafts ? entry.draftKind : null;
  const published = entry.publishedSegments ?? [];
  if (entry.isDelete || draftKind === "deleted") {
    if (!canSeeDrafts || published.length === 0) return null;
    return {
      segments: published,
      customStartTime: entry.publishedCustomStartTime ?? null,
      customEndTime: entry.publishedCustomEndTime ?? null,
      draft: { kind: "removed", was: null },
    };
  }
  const segments = entry.segments ?? [];
  if (entry.absenceTypeId != null || segments.length === 0) return null;
  const now = shiftNamesOf(segments, shiftNames);
  const was =
    entry.publishedAbsenceTypeId != null
      ? (absenceNames.get(entry.publishedAbsenceTypeId) ?? null)
      : shiftNamesOf(published, shiftNames);
  return {
    segments,
    customStartTime: entry.customStartTime,
    customEndTime: entry.customEndTime,
    restOfDayAbsenceTypeId: entry.restOfDayAbsenceTypeId,
    restOfDayAbsenceStartTime: entry.restOfDayAbsenceStartTime,
    restOfDayAbsenceEndTime: entry.restOfDayAbsenceEndTime,
    draft:
      draftKind === "new"
        ? { kind: "new", was: null }
        : draftKind === "modified"
          ? { kind: "changed", was: was && was !== now ? was : null }
          : null,
  };
}

/** Why someone is off all day: Away first, then a whole-day absence. */
function dayAbsence(
  person: Employee | undefined,
  entry: ScheduleCellStateEntry | undefined,
  range: AwayRange | undefined,
  dateKey: string,
  absenceNames: ReadonlyMap<number, string>,
  dayOffAbsenceTypeId: number | null,
): DayTimelineAbsence | null {
  if (
    range &&
    !range.lastDay &&
    !isBeforeRangeFirstDay(range, dateKey) &&
    isAwayOn(range, dateKey)
  ) {
    const awayAbsence =
      person?.awayAbsenceTypeId != null ? absenceNames.get(person.awayAbsenceTypeId) : null;
    return {
      name: "Away",
      absenceTypeId: person?.awayAbsenceTypeId ?? null,
      detail:
        [
          awayAbsence,
          range.until ? `Until ${formatReturnDate(range.until, { weekday: true })}` : null,
        ]
          .filter(Boolean)
          .join(" · ") || null,
    };
  }
  if (
    entry?.absenceTypeId == null ||
    entry.isDelete ||
    entry.absenceTypeId === dayOffAbsenceTypeId
  ) {
    return null;
  }
  return {
    name: absenceNames.get(entry.absenceTypeId) ?? "Absence",
    absenceTypeId: entry.absenceTypeId,
    detail: null,
  };
}

function dayRequests(summary: ActiveShiftRequestSummary | null): DayTimelineRequests | null {
  if (!summary) return null;
  return {
    waitingOn: summary.waitingOn,
    requests: summary.requests.map((request) => ({
      id: request.requestId,
      kind: request.kind,
      waitingOn: request.waitingOn,
      status: request.status,
      body: request.body,
      asked: request.asked,
      segmentIndexes: request.affectedSegmentIndexes,
    })),
  };
}

/** One day as a timeline of who works it, by area (item 64a). Read only but for its open shifts. */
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
  indicatorTypes,
  noteMarksForKey,
  canSeeDrafts,
  activeRequestForKey,
  awayRanges,
  dayOffAbsenceTypeId,
  compact = false,
  showHoverCards = true,
  openShiftAdditions,
  onAddOpenShifts,
  onRemoveOpenShift,
  onClaimOpenShift,
  requestResultForShift,
}: DayTimelineProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const nowMinute =
    dateKey === todayKey
      ? clockMinutes(getCurrentTimeValueInTimeZone(new Date(nowTick), timeZone))
      : null;

  const shiftNames = useMemo(
    () => new Map(shiftCategories.map((shift) => [shift.id, shift.name])),
    [shiftCategories],
  );
  const absenceNames = useMemo(
    () => new Map(absenceTypes.map((type) => [type.id, type.name])),
    [absenceTypes],
  );
  const indicatorById = useMemo(
    () => new Map(indicatorTypes.map((type) => [type.id, type])),
    [indicatorTypes],
  );
  const areaIds = useMemo(() => new Set(focusAreas.map((area) => area.id)), [focusAreas]);
  const personById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);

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
        cellFor: (employeeId, key) =>
          dayCellFromEntry(shifts[`${employeeId}_${key}`], canSeeDrafts, shiftNames, absenceNames),
        notesFor: (employeeId, key, focusAreaId, segment) => {
          const areaId =
            focusAreaId ??
            personById.get(employeeId)?.focusAreaIds?.find((id) => areaIds.has(id)) ??
            undefined;
          return noteMarksForKey(employeeId, dateOf(key), areaId, {
            shiftId: segment.shiftId,
            jobId: segment.jobId,
          }).flatMap((mark) => {
            const type = indicatorById.get(mark.indicatorTypeId);
            return type ? [{ name: type.name, color: type.color }] : [];
          });
        },
        requestResultFor: requestResultForShift
          ? (employeeId, segment) => requestResultForShift(employeeId, segment.shiftKey)
          : undefined,
        requestsFor: canSeeDrafts
          ? (employeeId, key) => dayRequests(activeRequestForKey(employeeId, dateOf(key)))
          : undefined,
        absenceFor: (employeeId, key) =>
          dayAbsence(
            personById.get(employeeId),
            shifts[`${employeeId}_${key}`],
            awayRanges.get(employeeId),
            key,
            absenceNames,
            dayOffAbsenceTypeId,
          ),
        focusAreas: focusAreas.map((area) => ({ id: area.id, name: area.name })),
        shifts: new Map(shiftCategories.map((shift) => [shift.id, shift])),
        jobs: new Map(
          jobs.map((job) => {
            const minutes =
              (job.defaultDurationHours ?? 0) * 60 + (job.defaultDurationMinutes ?? 0);
            return [
              job.id,
              {
                name: job.name,
                shown: shouldShowJobOnGrid(job),
                pickable: !isDefaultShiftSystemJob(job),
                durationMinutes: minutes || null,
              },
            ];
          }),
        ),
        absenceNames,
        listEveryArea: Boolean(onAddOpenShifts),
        openShifts: openShiftAdditions
          ? openShifts.map((openShift) => ({
              ...openShift,
              added: openShiftAdditions.get(openShift.id) ?? 0,
            }))
          : openShifts,
        nowMinute,
      }),
    [
      absenceNames,
      activeRequestForKey,
      areaIds,
      awayRanges,
      canSeeDrafts,
      certifications,
      dateKey,
      dayOffAbsenceTypeId,
      focusAreas,
      indicatorById,
      jobs,
      noteMarksForKey,
      nowMinute,
      onAddOpenShifts,
      openShiftAdditions,
      openShifts,
      people,
      personById,
      requestResultForShift,
      shiftCategories,
      shiftNames,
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

  const avatarFor = (personId: string): PersonAvatarLook => {
    const person = personById.get(personId);
    return {
      tone: getAvatarTone(
        resolveAvatarSeed(person ?? { id: personId }),
        isDark,
        person?.avatarColor,
      ),
      initials: person ? getInitials(getEmployeeDisplayName(person)) : "",
    };
  };

  const personFor = (personId: string) => personById.get(personId) ?? { id: personId };

  const certificationNameFor = (personId: string): string | null => {
    const certificationId = personById.get(personId)?.certificationId;
    if (certificationId == null) return null;
    return certifications.find((cert) => cert.id === Number(certificationId))?.name ?? null;
  };

  return (
    <DayTimelineChart
      model={model}
      dateKey={dateKey}
      colorsForShift={colorsForShift}
      colorsForAbsence={colorsForAbsence}
      avatarFor={avatarFor}
      personFor={personFor}
      certificationNameFor={certificationNameFor}
      compact={compact}
      showHoverCards={showHoverCards}
      onAddOpenShifts={onAddOpenShifts}
      onRemoveOpenShift={onRemoveOpenShift}
      onClaimOpenShift={onClaimOpenShift}
    />
  );
}
