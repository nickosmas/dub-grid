import { Fragment } from "react";
import {
  formatScheduleTimeValue,
  formatShiftChangeHours,
  isNewShiftChange,
  isRemovedShiftChange,
  type ShiftChange,
  type ShiftChangeItem,
  type ShiftChangeItemLabel,
  type ShiftChangeSide,
  type ShiftChangeTextPart,
} from "@dubgrid/schedule-core";
import { cn } from "@/lib/utils";

type SideTone = "before" | "after" | "removed";

const LABEL_TEXT: Record<ShiftChangeItemLabel, string> = {
  shift1: "Shift 1",
  shift2: "Shift 2",
  absence: "Absence",
};

/** Consecutive marked parts read as one highlighted run, as on the canvas. */
/** Before, After and Changed from share one small-caps heading. */
const SIDE_HEADING = "text-[length:var(--dg-fs-micro)] font-bold uppercase tracking-[0.08em]";

const SIDE_COLOR: Record<SideTone, string> = {
  before: "text-text-muted",
  after: "text-brand",
  removed: "text-danger-text",
};

function MarkedText({ parts, tone }: { parts: ShiftChangeTextPart[]; tone: SideTone }) {
  const runs: Array<{ text: string; changed: boolean }> = [];
  for (const part of parts) {
    const changed = Boolean(part.changed);
    const last = runs.at(-1);
    if (last && last.changed === changed) last.text += part.text;
    else runs.push({ text: part.text, changed });
  }
  return (
    <>
      {runs.map((run, index) =>
        run.changed ? (
          <mark
            key={index}
            className={cn(
              "rounded-[4px] px-1 font-semibold",
              tone === "after"
                ? "bg-[var(--dg-color-change-after-bg)] text-[var(--dg-color-change-after-text)]"
                : "bg-bg-secondary text-text-primary",
            )}
          >
            {run.text}
          </mark>
        ) : (
          <Fragment key={index}>{run.text}</Fragment>
        ),
      )}
    </>
  );
}

function StatusTag({ item }: { item: ShiftChangeItem }) {
  if (item.status !== "added" && item.status !== "removed") return null;
  return (
    <span
      className={cn(
        "whitespace-nowrap rounded-full px-2 py-px text-[length:var(--dg-fs-micro)] font-bold",
        item.status === "removed"
          ? "bg-danger-bg text-danger-text"
          : "bg-success-bg text-success-text",
      )}
    >
      {item.status === "removed" ? "Removed" : "New"}
    </span>
  );
}

function BreakLine({ item }: { item: ShiftChangeItem }) {
  if (!item.breakBefore) return null;
  const { minutes, start, end } = item.breakBefore;
  return (
    <div className="flex items-center gap-2 text-[12px] font-semibold text-text-muted dg-tabular-nums">
      <span aria-hidden className="h-0 flex-1 border-t border-dashed border-border" />
      <span>
        Break · {formatShiftChangeHours(minutes)}, {formatScheduleTimeValue(start)} -{" "}
        {formatScheduleTimeValue(end)}
      </span>
      <span aria-hidden className="h-0 flex-1 border-t border-dashed border-border" />
    </div>
  );
}

function ChangeItem({
  item,
  tone,
  showStatus,
}: {
  item: ShiftChangeItem;
  tone: SideTone;
  showStatus: boolean;
}) {
  const hasStatus = showStatus && (item.status === "added" || item.status === "removed");
  const hasKicker = item.label != null || hasStatus;
  // Under a Removed heading the shift is what the reader came for, so it stays dark.
  const muted = item.status === "removed" && tone !== "removed";
  return (
    <div className="flex flex-col gap-0.5">
      {hasKicker ? (
        <div className="flex items-center gap-1.5 text-[length:var(--dg-fs-micro)] font-semibold text-text-muted">
          {item.label ? <span>{LABEL_TEXT[item.label]}</span> : null}
          {hasStatus ? <StatusTag item={item} /> : null}
        </div>
      ) : null}
      <div
        className={cn(
          "text-[14px] font-semibold leading-snug",
          muted ? "text-text-muted" : "text-text-primary",
        )}
      >
        <MarkedText parts={item.title} tone={tone} />
      </div>
      {item.detail.length > 0 ? (
        <div
          className={cn(
            "text-[13px] leading-snug dg-tabular-nums",
            muted ? "text-text-muted" : "text-text-secondary",
          )}
        >
          <MarkedText parts={item.detail} tone={tone} />
        </div>
      ) : null}
    </div>
  );
}

function DayBar({
  side,
  scale,
}: {
  side: ShiftChangeSide;
  scale: NonNullable<ShiftChange["barScale"]>;
}) {
  const width = (from: number, to: number) => ({
    left: `${(from / scale.minutes) * 100}%`,
    width: `${((to - from) / scale.minutes) * 100}%`,
  });
  const description = side.items.map((item) => item.plain).join(", then ");
  return (
    <div
      role="img"
      aria-label={description}
      className="relative h-6 overflow-hidden rounded-[6px] bg-bg-secondary"
    >
      {side.items.map((item, index) => {
        const segments = [];
        if (item.breakBefore && item.bar) {
          segments.push(
            <span
              key={`gap-${index}`}
              className="absolute inset-y-0 flex items-center justify-center border border-dashed border-border bg-surface text-[length:var(--dg-fs-micro)] text-text-muted"
              style={width(item.bar.from - item.breakBefore.minutes, item.bar.from)}
            >
              Break
            </span>,
          );
        }
        if (item.bar) {
          segments.push(
            <span
              key={`item-${index}`}
              className={cn(
                "absolute inset-y-0 flex items-center overflow-hidden whitespace-nowrap border-r-2 border-surface px-1.5 text-[length:var(--dg-fs-micro)] font-semibold",
                item.kind === "absence"
                  ? "bg-[repeating-linear-gradient(135deg,var(--dg-color-border-light)_0,var(--dg-color-border-light)_6px,var(--dg-color-bg-secondary)_6px,var(--dg-color-bg-secondary)_12px)] text-text-secondary"
                  : "bg-brand-bg text-accent-text",
              )}
              style={width(item.bar.from, item.bar.to)}
            >
              {item.title.map((part) => part.text).join("")}
            </span>,
          );
        }
        return segments;
      })}
    </div>
  );
}

function SideBlock({
  heading,
  side,
  tone,
  showTotal,
  scale,
  showStatus = true,
}: {
  /** Null where the surrounding row already says what this side is. */
  heading: string | null;
  side: ShiftChangeSide;
  tone: SideTone;
  showTotal: boolean;
  scale: ShiftChange["barScale"];
  showStatus?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      {heading !== null || (showTotal && side.totalMinutes != null) ? (
        <div
          className={cn(
            "flex items-baseline justify-between gap-2",
            SIDE_HEADING,
            SIDE_COLOR[tone],
          )}
        >
          <span>{heading}</span>
          {showTotal && side.totalMinutes != null ? (
            <span className="text-[12px] font-semibold normal-case tracking-normal text-text-secondary dg-tabular-nums">
              {formatShiftChangeHours(side.totalMinutes)}
            </span>
          ) : null}
        </div>
      ) : null}
      {scale && side.items.some((item) => item.bar) ? <DayBar side={side} scale={scale} /> : null}
      {side.items.map((item, index) => (
        <Fragment key={index}>
          <BreakLine item={item} />
          <ChangeItem item={item} tone={tone} showStatus={showStatus} />
        </Fragment>
      ))}
    </div>
  );
}

/**
 * Before and After, side by side when wide, stacked when narrow. A day that
 * had nothing shows only what is new, and one with nothing left only what was
 * removed.
 */
export function ShiftChangeCard({
  change,
  layout = "wide",
  showDayBar = false,
  showOneSideHeading = true,
  className,
}: {
  change: ShiftChange;
  layout?: "wide" | "stacked" | "responsive";
  showDayBar?: boolean;
  /** False where a tag beside the day already says New or Removed. */
  showOneSideHeading?: boolean;
  className?: string;
}) {
  if (change.kind === "none") return null;
  const multi = change.kind === "multi";
  const scale = showDayBar ? change.barScale : null;
  const removed = isRemovedShiftChange(change);
  if (removed || isNewShiftChange(change)) {
    return (
      <div
        className={cn(
          "overflow-hidden rounded-[10px] border border-border-light bg-surface px-3.5 py-3",
          className,
        )}
      >
        <SideBlock
          heading={showOneSideHeading ? (removed ? "Removed" : "New") : null}
          side={removed ? change.before : change.after}
          tone={removed ? "removed" : "after"}
          showTotal={multi}
          scale={scale}
          showStatus={false}
        />
      </div>
    );
  }
  return (
    <div
      className={cn(
        "grid overflow-hidden rounded-[10px] border border-border-light bg-surface",
        layout === "wide"
          ? "grid-cols-2"
          : layout === "responsive"
            ? "grid-cols-1 sm:grid-cols-2"
            : "grid-cols-1",
        className,
      )}
    >
      <div className="bg-bg px-3.5 py-3">
        <SideBlock
          heading="Before"
          side={change.before}
          tone="before"
          showTotal={multi}
          scale={scale}
        />
      </div>
      <div
        className={cn(
          "px-3.5 py-3",
          layout === "wide"
            ? "border-l border-border-light"
            : layout === "responsive"
              ? "border-t border-border-light sm:border-t-0 sm:border-l"
              : "border-t border-border-light",
        )}
      >
        <SideBlock
          heading="After"
          side={change.after}
          tone="after"
          showTotal={multi}
          scale={scale}
        />
      </div>
    </div>
  );
}

/** "Shift 1" only tells two shifts apart, and this side may hold one. */
function withoutLoneShiftLabel(side: ShiftChangeSide): ShiftChangeSide {
  const shiftCount = side.items.filter((item) => item.kind !== "absence").length;
  if (shiftCount !== 1) return side;
  return {
    ...side,
    items: side.items.map((item) => (item.label === "shift1" ? { ...item, label: null } : item)),
  };
}

/**
 * Only the old side, for places that already show the new shift. Nothing when
 * the day only gained shifts: what it had is still there, and each addition
 * carries its own New mark.
 */
export function ShiftChangeWas({ change, className }: { change: ShiftChange; className?: string }) {
  if (change.kind === "none" || isNewShiftChange(change)) return null;
  if (change.before.items.every((item) => item.status === "same")) return null;
  return (
    <div className={cn("rounded-[8px] border border-border-light bg-bg px-3 py-2.5", className)}>
      <SideBlock
        heading="Was"
        side={withoutLoneShiftLabel(change.before)}
        tone="before"
        showTotal={change.kind === "multi"}
        scale={null}
      />
    </div>
  );
}

/**
 * What a changed shift was, under the shift itself. The heading says the shift
 * changed, so no chip sits beside it.
 */
export function ShiftChangedFromBox({
  item,
  notes,
  className,
}: {
  item: ShiftChangeItem | null;
  notes: readonly string[];
  className?: string;
}) {
  if (!item && notes.length === 0) return null;
  return (
    <div
      data-shift-changed-from
      className={cn("rounded-[8px] border border-border-light bg-bg px-3 py-2", className)}
    >
      <div className={cn("mb-1 text-warning-text", SIDE_HEADING)}>Changed from</div>
      {item ? (
        <ChangeItem item={{ ...item, label: null }} tone="before" showStatus={false} />
      ) : null}
      {notes.map((note) => (
        <div key={note} className="text-[13px] leading-snug text-text-secondary">
          {note}
        </div>
      ))}
    </div>
  );
}
