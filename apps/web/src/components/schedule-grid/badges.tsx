import React, { useRef, useState } from "react";
import { UserPen } from "lucide-react";
import { MentoredGlyph } from "./MentoredGlyph";
import { Hint, MaybeHint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { Popover, PopoverContent } from "@/components/ui/popover";
import type { RequestWaitingOn } from "@/types";
import { PublishDiffPill } from "./publishDiffPill";

export type GridDiffBadgeConfig = {
  source: "publish" | "draft";
  kind: "new" | "modified" | "time" | "deleted" | "given";
  text: string;
  /** The chip's words when they name what happened rather than the kind, such as "Swapped" (57c). */
  label?: string;
  tooltip?: string;
  /** Use the cell's full shift detail card instead when it is available. */
  showChangeTooltip?: boolean;
  /** Center the chip on the pill's top edge without reserving layout space. */
  overlapPillEdge?: boolean;
  topOffset?: number;
  rightOffset?: number;
  leftOffset?: number;
};

/**
 * Grid badges communicate the state of a published or draft change, not the
 * previous value. The full diff stays in the tooltip; putting fragments such
 * as "Was ?" or "Changed" on the tiny pill made the schedule both ambiguous
 * and visually noisy.
 */
export function getGridDiffBadgeLabel(kind: GridDiffBadgeConfig["kind"]): string {
  if (kind === "new") return "New";
  if (kind === "deleted") return "Removed";
  return "Changed";
}

export function shouldUseShiftColorForDiffState(args: { isCross: boolean }): boolean {
  return !args.isCross;
}

/** A shift's notes on a grid pill: one dot per note, up to two, then a `+n` count. */
export const NOTE_DOT_SIZE = 9;
export const NOTE_DOT_GAP = 3;
export const MAX_VISIBLE_NOTE_DOTS = 2;
/** The strip a pill with notes keeps along its bottom for them. */
export const NOTE_LANE_HEIGHT = 13;
/** How far inside a pill's bottom-right corner its note dots sit, as the mentored M sits in the top-right. */
export const NOTE_LANE_INSET = 2;

/** Horizontal run a shift's note dots claim for `count` notes; a count takes about a dot's room. */
export function noteMarksWidth(count: number): number {
  if (count <= 0) return 0;
  const slots = Math.min(count, MAX_VISIBLE_NOTE_DOTS) + (count > MAX_VISIBLE_NOTE_DOTS ? 1 : 0);
  return slots * NOTE_DOT_SIZE + (slots - 1) * NOTE_DOT_GAP;
}

/**
 * How much of a pill's top-right corner the mentored "M" already claims,
 * plus a gap. Anything else anchored to that corner — a diff badge, the note
 * dots — has to start past this or it lands on top of the circle. The badge
 * outranks it in z-order, so the collision reads as a clipped "M" rather than
 * a hidden badge, which is how "+ Mentored" ended up covering the very mark
 * it was announcing.
 */
export const MENTORED_CORNER_CLEARANCE = 21;

/**
 * The lock avatar is 20px at inset 2, and it is the one thing in the top-right
 * corner that explains a blocked interaction — so it sits outermost and the
 * rest of the stack starts past it. Without this the mentored "M" (z5) covered
 * the avatar (z2), hiding the name of whoever is holding the cell.
 */
export const LOCK_CORNER_CLEARANCE = 26;

/** The corrected-day mark: a circle in the cell's top-right corner, outside the pill. */
export const CORRECTION_MARK_SIZE = 14;
export const CORRECTION_MARK_INSET = 3;
/**
 * The strip a corrected cell keeps clear on its right for the mark. Pills end
 * before it, so the mark never lands on the mentored "M" or anything else the
 * pill draws in its own top-right corner.
 */
export const CORRECTION_MARK_GUTTER = CORRECTION_MARK_SIZE + 2 * CORRECTION_MARK_INSET;

/** Leg length of the request corner fold, and the room a neighbour must leave it. */
export const REQUEST_FOLD_SIZE = 16;
/**
 * Derived, not a second literal: the clearance only ever means "the fold plus a
 * little air", so resizing the fold used to mean remembering to move this too,
 * and a stale value here parks the diff badge on top of the triangle.
 */
export const REQUEST_FOLD_CLEARANCE = REQUEST_FOLD_SIZE + 4;

export function GridDiffBadge({ badge }: { badge: GridDiffBadgeConfig }) {
  const topOffset = badge.topOffset ?? 1;
  const rightOffset = badge.rightOffset ?? 1;
  const leftOffset = badge.leftOffset;
  const label = badge.label ?? getGridDiffBadgeLabel(badge.kind);
  const showChangeTooltip = badge.showChangeTooltip !== false;
  const dataAttributes =
    badge.source === "publish"
      ? { "data-publish-badge": badge.kind }
      : { "data-draft-badge": badge.kind };
  const badgeNode = (
    <PublishDiffPill
      kind={badge.kind}
      outlined={badge.source === "draft"}
      {...dataAttributes}
      aria-label={badge.tooltip ?? label}
      style={{
        position: "absolute",
        top: topOffset,
        transform: badge.overlapPillEdge ? "translateY(-50%)" : undefined,
        ...(leftOffset != null
          ? {
              left: leftOffset,
              maxWidth: `calc(100% - ${leftOffset + 4}px)`,
            }
          : {
              right: rightOffset,
              // Mirrors the left-anchored branch: the cap has to grow with the
              // offset, or a badge pushed inward to clear the corner simply
              // spills the same distance past the pill's other edge.
              maxWidth: `calc(100% - ${rightOffset + 4}px)`,
            }),
        borderRadius: 3,
        // Let the outer shift card own hover when it is enabled. Otherwise a
        // tiny status chip creates a competing second popup for the same cell.
        pointerEvents: badge.tooltip && showChangeTooltip ? "auto" : "none",
        // The chip is deliberately outside the pill's content box. Keep it
        // above neighbouring pill layers without consuming layout space.
        zIndex: 10,
      }}
    >
      {label}
    </PublishDiffPill>
  );

  if (!badge.tooltip || !showChangeTooltip) {
    return badgeNode;
  }

  return <ChangeHoverCard content={badge.tooltip}>{badgeNode}</ChangeHoverCard>;
}

/**
 * The change card is intentionally independent of the shift-detail card.
 * When the organization disables full shift hover cards, a change chip still
 * has to reveal its exact history rather than becoming an inert decoration.
 */
function ChangeHoverCard({
  content,
  children,
}: {
  content: string;
  children: React.ReactElement<
    React.HTMLAttributes<HTMLSpanElement> & React.RefAttributes<HTMLSpanElement>
  >;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const trigger = React.cloneElement(children, {
    ref: (node: HTMLSpanElement | null) => {
      triggerRef.current = node;
    },
    onMouseEnter: (event: React.MouseEvent<HTMLSpanElement>) => {
      children.props.onMouseEnter?.(event);
      setIsOpen(true);
    },
    onMouseLeave: (event: React.MouseEvent<HTMLSpanElement>) => {
      children.props.onMouseLeave?.(event);
      setIsOpen(false);
    },
  });

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      {trigger}
      {isOpen && triggerRef.current ? (
        <PopoverContent
          anchor={triggerRef}
          collisionPadding={12}
          positionMethod="fixed"
          side="top"
          card
          role="tooltip"
          style={{
            width: "max-content",
            maxWidth: 260,
            padding: "8px 10px",
            borderRadius: "var(--dg-radius-sm)",
            color: "var(--dg-color-text-primary)",
            fontSize: "var(--dg-fs-caption)",
            lineHeight: 1.4,
            whiteSpace: "pre-line",
          }}
        >
          {content}
        </PopoverContent>
      ) : null}
    </Popover>
  );
}

export function MentoredShiftBadge({
  compact = false,
  rightInset = NOTE_LANE_INSET,
}: {
  compact?: boolean;
  /** Pushed inward when something outranks it in the corner — see LOCK_CORNER_CLEARANCE. */
  rightInset?: number;
}) {
  const size = compact ? 15 : 16;
  const badge = (
    <span
      data-mentored-badge="true"
      aria-label="Mentored assignment"
      style={{
        position: "absolute",
        // Change chips straddle the top-left edge, so no chip shares this corner.
        // The same inset as the note dots in the opposite corner.
        top: NOTE_LANE_INSET,
        right: rightInset,
        width: size,
        height: size,
        borderRadius: 999,
        background: "var(--dg-color-surface)",
        border: "1px solid var(--dg-color-border)",
        color: "var(--dg-color-text-secondary)",
        boxShadow: "0 1px 2px rgba(0, 0, 0, 0.12)",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: compact ? 8 : 9,
        fontWeight: 600,
        lineHeight: 1,
        pointerEvents: "auto",
        zIndex: 5,
      }}
    >
      <MentoredGlyph size={compact ? 9 : 10} />
    </span>
  );

  return (
    <MaybeHint content="Mentored assignment" side="top">
      {badge}
    </MaybeHint>
  );
}

/**
 * Fill for the request fold: gray while a teammate must answer, amber while a
 * manager must. Not the requests board's soft chip tints, which vanish as a
 * small solid triangle on a shift pill. Red stays for destructive actions.
 */
const REQUEST_FOLD_COLORS: Record<RequestWaitingOn, string> = {
  teammate: "var(--dg-color-text-muted)",
  manager: "var(--dg-color-warning)",
};

/**
 * Marks a day a waiting request touches: gray while a teammate must answer,
 * amber while a manager must. Drawn as a triangular fold in the pill's top-left so
 * it claims no horizontal room: every corner of a cell already has a
 * conditional occupant, and a chip here would push one of them out of place.
 * Sits above the cross-focus strip and below the diff badge.
 */
export function RequestCornerFold({
  waitingOn,
  label,
}: {
  waitingOn: RequestWaitingOn;
  label: string;
}) {
  const fill = REQUEST_FOLD_COLORS[waitingOn];

  return (
    <MaybeHint content={label} side="top">
      <span
        data-request-fold={waitingOn}
        aria-label={label}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: 0,
          height: 0,
          borderTop: `${REQUEST_FOLD_SIZE}px solid ${fill}`,
          borderRight: `${REQUEST_FOLD_SIZE}px solid transparent`,
          borderTopLeftRadius: 2,
          pointerEvents: "auto",
          zIndex: 4,
        }}
      />
    </MaybeHint>
  );
}

/**
 * The request mark away from a pill's corner (a hover card line, a panel card
 * or chip): a dot in the fold's color, since a fold only reads on a corner.
 */
export function RequestDot({
  waitingOn,
  size = 8,
}: {
  waitingOn: RequestWaitingOn;
  size?: number;
}) {
  return (
    <span
      aria-hidden="true"
      data-request-dot={waitingOn}
      style={{
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: "50%",
        background: REQUEST_FOLD_COLORS[waitingOn],
      }}
    />
  );
}

/**
 * The shift a claimer or volunteer would get, on a day that has nothing yet:
 * a dashed outline with the shift's label and the request's fold. A click
 * reaches the cell, which opens as an empty day does.
 */
export function RequestWouldGetOutline({
  label,
  waitingOn,
  hint,
}: {
  label: string;
  waitingOn: RequestWaitingOn;
  hint: string;
}) {
  return (
    <div
      data-request-would-get={waitingOn}
      style={{
        position: "absolute",
        inset: "5px 4px 4px 5px",
        boxSizing: "border-box",
        border: "1.5px dashed var(--dg-color-border-strong)",
        borderRadius: 8,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "0 6px",
        overflow: "hidden",
      }}
    >
      <RequestCornerFold waitingOn={waitingOn} label={hint} />
      <span
        style={{
          fontSize: "var(--dg-fs-caption)",
          fontWeight: 600,
          color: "var(--dg-color-text-muted)",
          whiteSpace: "nowrap",
          minWidth: 0,
          overflowX: "clip",
          textOverflow: "ellipsis",
        }}
      >
        {label}
      </span>
    </div>
  );
}

export function AuthorBadge({
  name,
  leftInset = 5,
  rightInset = 5,
  bottomInset = 5,
}: {
  name: string;
  leftInset?: number;
  rightInset?: number;
  bottomInset?: number;
}) {
  return (
    <div
      data-author-pill="true"
      style={{
        position: "absolute",
        left: leftInset,
        right: rightInset,
        bottom: bottomInset,
        display: "flex",
        justifyContent: "flex-start",
        pointerEvents: "none",
        zIndex: 4,
      }}
    >
      <Hint content={hint(`Draft by ${name}`)}>
        <span
          style={{
            // Only the pill takes the pointer, so its hint opens while the
            // rest of the row under it still reaches the shift.
            pointerEvents: "auto",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "flex-start",
            gap: 4,
            minWidth: 0,
            maxWidth: "100%",
            fontSize: "var(--dg-fs-micro)",
            fontWeight: 600,
            lineHeight: 1.3,
            textAlign: "left",
            color: "var(--dg-color-text-muted)",
            padding: "2px 7px",
            background: "var(--dg-color-surface)",
            borderRadius: 999,
            border: "1px solid rgba(0,0,0,0.08)",
            boxShadow: "0 0.5px 1px rgba(0,0,0,0.06)",
            textDecoration: "none",
          }}
        >
          <span
            aria-hidden="true"
            data-author-pill-icon="true"
            style={{
              flexShrink: 0,
              lineHeight: 1,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <UserPen size={10} strokeWidth={2.2} />
          </span>
          <span
            style={{
              minWidth: 0,
              overflowX: "clip",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {name}
          </span>
        </span>
      </Hint>
    </div>
  );
}
