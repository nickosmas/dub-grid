"use client";

import { PersonAvatar, type AvatarPerson } from "@/components/ui/person-avatar";
import { YouLabel } from "@/components/ui/you-label";
import React, { useRef, useState } from "react";
import { isNewShiftChange, type ShiftChange } from "@dubgrid/schedule-core";
import { ShiftChangedFromBox, ShiftChangeWas } from "@/components/shift-change/ShiftChangeCard";
import type { ShiftTagPill } from "@/lib/shift-change-tags";
import { PublishDiffPill, type PublishDiffPillKind } from "./publishDiffPill";
import { Popover, PopoverContent } from "@/components/ui/popover";
import type { ShiftRequestResultLines } from "@dubgrid/domain";
import { RequestResultIcon } from "@/components/request-result/RequestResultIcon";
import type { RequestWaitingOn } from "@/types";
import { RequestDot } from "./badges";
import { PublishedLine } from "@/components/shift-panel/PublishedLine";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { plainShiftHintLines } from "./plainShiftHint";

export type ShiftDetailEntry = {
  label: string;
  jobName: string | null;
  focusAreaName: string | null;
  timeLabel: string | null;
  isCustomTime: boolean;
  isMentored: boolean;
  /** The schedule notes on this shift, by name. */
  notes?: string[];
  /** On a day with two shifts, who acts next on a waiting request about this one. */
  requestWaitingOn?: RequestWaitingOn | null;
  /** How the shift came to its person through an approved request, worded. */
  requestResult?: ShiftRequestResultLines | null;
  /** A shift that left its person, given away or called off: drawn crossed out. */
  departed?: boolean;
  /** This shift's change, from the grid's own resolver. */
  change?: ShiftTagPill | null;
  /** The other focus area this shift is worked in, when it isn't the section's own. */
  crossFocusAreaName?: string | null;
  /** The shift crosses midnight. */
  endsNextDay?: boolean;
};

const TONE_KIND: Record<NonNullable<ShiftTagPill["tag"]>["tone"], PublishDiffPillKind> = {
  new: "new",
  modified: "modified",
  deleted: "deleted",
  given: "given",
};

/**
 * A shift's chip, unless a line under it already says what happened: a request
 * banner, or the Changed from box.
 */
function entryChip(entry: ShiftDetailEntry) {
  const tag = entry.change?.tag;
  if (!tag || entry.requestResult) return null;
  if (tag.word === "Changed" && entry.change?.changedFrom) return null;
  return (
    <PublishDiffPill
      kind={TONE_KIND[tag.tone]}
      outlined={tag.source === "draft"}
      data-shift-detail-chip={tag.word}
      style={{ textDecoration: "none", flexShrink: 0 }}
    >
      {tag.word}
    </PublishDiffPill>
  );
}

/** The waiting requests a card describes, each already worded. */
export interface ShiftDetailRequests {
  requests: Array<{
    waitingOn: RequestWaitingOn;
    status: string;
    body: string | null;
    asked: string;
  }>;
}

// Every shift cell renders a hover card, and constructing a formatter per call
// (what `toLocaleDateString` with options does) was a large share of the grid's
// render; the label is only built once the card is open.
const SHIFT_DETAIL_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "short",
  day: "numeric",
});

/** "Schedule note: Readings", or "Schedule notes: Readings, Shower". */
export function scheduleNotesLine(names: readonly string[]): string {
  return `${names.length === 1 ? "Schedule note" : "Schedule notes"}: ${names.join(", ")}`;
}

/** A plain publication line gets the published icon; an approval names what it did first. */
function isPublishedLine(label: string): boolean {
  return label.startsWith("Published ");
}

/** One change in the hover card: the full card for several items, else what it was. */
export function ShiftDetailHoverCard({
  enabled,
  employeeName,
  person,
  isViewer = false,
  date,
  entries,
  indicators,
  request = null,
  status,
  changeDetails,
  changes = [],
  publicationLabel,
  correctionLabel = null,
  correctionChange = null,
  correctionNotes = [],
  changesOnShifts = false,
  children,
}: {
  enabled: boolean;
  employeeName: string;
  /** Whose day it is, for their face beside the name; null for an open shift. */
  person: AvatarPerson | null;
  /** The signed-in person's own row, marked "You" beside the name. */
  isViewer?: boolean;
  date: Date;
  entries: ShiftDetailEntry[];
  /** Notes no shift above claims; each shift lists its own. */
  indicators: string[];
  /** The waiting requests on this day, each with what would happen. */
  request?: ShiftDetailRequests | null;
  status: string | null;
  /** Per-cell change explanations, already scoped to the affected segment(s). */
  changeDetails: string[];
  /** The cell's changes as Before and After; replaces `changeDetails` when present. */
  changes?: Array<{ view: ShiftChange; draft: boolean }>;
  publicationLabel: string | null;
  /** A corrected past day (53c): when, by whom and why. */
  correctionLabel?: string | null;
  /** What the correction changed, shown with its label. */
  correctionChange?: ShiftChange | null;
  /** What the correction changed that the change model leaves out, such as mentoring. */
  correctionNotes?: string[];
  /** Each entry carries its own change, so the day's Was is not repeated. */
  changesOnShifts?: boolean;
  children: React.ReactElement<
    React.HTMLAttributes<HTMLDivElement> & React.RefAttributes<HTMLDivElement>
  >;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement | null>(null);

  if (!enabled) {
    // With the cards off, the pill still says what it is and what its marks mean.
    const lines = plainShiftHintLines(entries);
    return lines.length > 0 ? <Hint content={lines.map(hint)}>{children}</Hint> : children;
  }
  const shownChanges = changes.filter((change) => change.view.kind !== "none");
  const shownCorrection =
    correctionLabel && correctionChange && correctionChange.kind !== "none"
      ? correctionChange
      : null;
  const shownCorrectionNotes = correctionLabel ? correctionNotes : [];
  const hasRichChanges =
    shownChanges.length > 0 || !!shownCorrection || shownCorrectionNotes.length > 0;
  const markedOnShift = entries.some((entry) => entry.requestWaitingOn);

  const trigger = React.cloneElement(children, {
    ref: (node: HTMLDivElement | null) => {
      triggerRef.current = node;
    },
    onMouseEnter: (event: React.MouseEvent<HTMLDivElement>) => {
      children.props.onMouseEnter?.(event);
      setIsOpen(true);
    },
    onMouseLeave: (event: React.MouseEvent<HTMLDivElement>) => {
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
          // A hover card is read, never used: opening it must not take focus
          // from whatever the person was typing in or tabbing through.
          initialFocus={false}
          finalFocus={false}
          style={{
            display: "block",
            width: 300,
            maxWidth: "calc(100vw - 32px)",
            padding: 0,
            borderRadius: "var(--dg-radius-md)",
            color: "var(--dg-color-text-primary)",
          }}
        >
          <div
            data-shift-detail-header
            style={{
              overflow: "hidden",
              borderRadius: "var(--dg-radius-md)",
            }}
          >
            <div
              style={{
                margin: "2px 2px 0",
                padding: "10px 12px",
                background: "var(--dg-color-bg-secondary)",
                borderRadius: "var(--dg-radius-sm)",
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}
            >
              {person ? <PersonAvatar person={person} name={employeeName} size={32} /> : null}
              <div style={{ minWidth: 0 }}>
                <div
                  data-shift-detail-name
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    minWidth: 0,
                    fontSize: "var(--dg-fs-label)",
                    fontWeight: 700,
                  }}
                >
                  <span
                    style={{
                      minWidth: 0,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {employeeName}
                  </span>
                  {isViewer ? <YouLabel /> : null}
                </div>
                <div
                  style={{
                    marginTop: 2,
                    fontSize: "var(--dg-fs-caption)",
                    color: "var(--dg-color-text-muted)",
                  }}
                >
                  {SHIFT_DETAIL_DATE_FORMATTER.format(date)}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 12 }}>
              {entries.map((entry, index) => (
                <div
                  key={`${entry.label}-${index}`}
                  data-shift-detail-entry
                  data-shift-detail-departed={entry.departed ? "" : undefined}
                  style={{ display: "flex", flexDirection: "column", gap: 2 }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 2,
                      opacity: entry.departed ? 0.6 : undefined,
                      textDecoration: entry.departed ? "line-through" : undefined,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        fontSize: "var(--dg-fs-label)",
                        fontWeight: 700,
                      }}
                    >
                      {entry.requestWaitingOn ? (
                        <RequestDot waitingOn={entry.requestWaitingOn} />
                      ) : null}
                      <span>{entry.label}</span>
                      {entryChip(entry)}
                    </div>
                    {entry.jobName ? (
                      <div
                        style={{
                          fontSize: "var(--dg-fs-caption)",
                          color: "var(--dg-color-text-secondary)",
                        }}
                      >
                        {entry.jobName}
                      </div>
                    ) : null}
                    {entry.focusAreaName ? (
                      <div
                        style={{
                          fontSize: "var(--dg-fs-caption)",
                          color: "var(--dg-color-text-muted)",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {entry.focusAreaName}
                      </div>
                    ) : null}
                    {entry.timeLabel ? (
                      <div
                        className="dg-tabular-nums"
                        style={{
                          fontSize: "var(--dg-fs-caption)",
                          color: "var(--dg-color-text-muted)",
                        }}
                      >
                        {entry.timeLabel}
                        {entry.isCustomTime ? " · Custom time" : ""}
                      </div>
                    ) : null}
                    {entry.isMentored ? (
                      <div
                        style={{
                          fontSize: "var(--dg-fs-caption)",
                          color: "var(--dg-color-text-muted)",
                        }}
                      >
                        Mentored shift
                      </div>
                    ) : null}
                  </div>
                  {entry.change?.tag?.word === "Changed" && entry.change.changedFrom ? (
                    <ShiftChangedFromBox
                      item={entry.change.changedFrom.item}
                      notes={entry.change.changedFrom.notes}
                      className="mt-1"
                    />
                  ) : null}
                  {entry.notes && entry.notes.length > 0 ? (
                    <div
                      data-shift-detail-notes
                      style={{
                        fontSize: "var(--dg-fs-caption)",
                        color: "var(--dg-color-text-muted)",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {scheduleNotesLine(entry.notes)}
                    </div>
                  ) : null}
                  {entry.requestResult ? (
                    <div
                      data-shift-request-result
                      style={{
                        marginTop: 4,
                        display: "flex",
                        flexDirection: "column",
                        gap: 2,
                        fontSize: "var(--dg-fs-caption)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          color: "var(--dg-color-text-secondary)",
                        }}
                      >
                        <RequestResultIcon kind={entry.requestResult.kind} size={14} />
                        <span>{entry.requestResult.title}</span>
                      </div>
                      <div style={{ paddingLeft: 20, color: "var(--dg-color-text-muted)" }}>
                        {entry.requestResult.approvedLine}
                      </div>
                    </div>
                  ) : null}
                </div>
              ))}
              {request && request.requests.length > 0 ? (
                <div
                  data-request-detail
                  style={{
                    paddingTop: 10,
                    borderTop: "1px solid var(--dg-color-border-light)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  {request.requests.map((line, index) => (
                    <div key={index} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          fontSize: "var(--dg-fs-caption)",
                          fontWeight: 600,
                          color: "var(--dg-color-text-primary)",
                        }}
                      >
                        {/* With two shifts, the dot marks the shift instead. */}
                        {markedOnShift ? null : <RequestDot waitingOn={line.waitingOn} />}
                        <span>{line.status}</span>
                      </div>
                      {line.body ? (
                        <div
                          style={{
                            fontSize: "var(--dg-fs-caption)",
                            color: "var(--dg-color-text-secondary)",
                            lineHeight: 1.45,
                          }}
                        >
                          {line.body}
                        </div>
                      ) : null}
                      <div
                        style={{
                          fontSize: "var(--dg-fs-caption)",
                          color: "var(--dg-color-text-muted)",
                        }}
                      >
                        {line.asked}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              {hasRichChanges ? (
                <div
                  style={{
                    paddingTop: 10,
                    borderTop: "1px solid var(--dg-color-border-light)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  {indicators.length > 0 ? (
                    <div
                      style={{
                        fontSize: "var(--dg-fs-caption)",
                        color: "var(--dg-color-text-muted)",
                      }}
                    >
                      {scheduleNotesLine(indicators)}
                    </div>
                  ) : null}
                  {shownChanges.map(({ view, draft }, index) => (
                    <div key={index} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {draft ? (
                        <div
                          style={{
                            fontSize: "var(--dg-fs-caption)",
                            color: "var(--dg-color-text-muted)",
                          }}
                        >
                          {isNewShiftChange(view)
                            ? "Not published yet, so staff can't see it."
                            : "Not published yet. Staff still see the published shift."}
                        </div>
                      ) : null}
                      {changesOnShifts ? null : <ShiftChangeWas change={view} />}
                    </div>
                  ))}
                  {publicationLabel ? (
                    isPublishedLine(publicationLabel) ? (
                      <PublishedLine>{publicationLabel}</PublishedLine>
                    ) : (
                      <div
                        style={{
                          fontSize: "var(--dg-fs-caption)",
                          color: "var(--dg-color-text-muted)",
                          whiteSpace: "pre-line",
                        }}
                      >
                        {publicationLabel}
                      </div>
                    )
                  ) : null}
                  {shownCorrection || shownCorrectionNotes.length > 0 ? (
                    <div
                      data-correction-change
                      style={{ display: "flex", flexDirection: "column", gap: 6 }}
                    >
                      <div
                        data-correction-title
                        style={{
                          fontSize: "var(--dg-fs-caption)",
                          fontWeight: 600,
                          color: "var(--dg-color-text-primary)",
                        }}
                      >
                        Corrected day
                      </div>
                      {shownCorrection ? <ShiftChangeWas change={shownCorrection} /> : null}
                      {shownCorrectionNotes.map((note) => (
                        <div
                          key={note}
                          style={{
                            fontSize: "var(--dg-fs-caption)",
                            color: "var(--dg-color-text-secondary)",
                          }}
                        >
                          {note}
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {correctionLabel ? (
                    <div
                      data-correction-detail
                      style={{
                        fontSize: "var(--dg-fs-caption)",
                        color: "var(--dg-color-text-muted)",
                        whiteSpace: "pre-line",
                      }}
                    >
                      {correctionLabel}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {!hasRichChanges &&
                (indicators.length > 0 ||
                  status ||
                  changeDetails.length > 0 ||
                  publicationLabel ||
                  correctionLabel) && (
                  <div
                    style={{
                      paddingTop: 10,
                      borderTop: "1px solid var(--dg-color-border-light)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 3,
                      fontSize: "var(--dg-fs-caption)",
                      color: "var(--dg-color-text-muted)",
                    }}
                  >
                    {/* An indicator describes the shift, not the change, so it stays
                      beside a change's details rather than giving way to them. */}
                    {indicators.length > 0 ? <div>{scheduleNotesLine(indicators)}</div> : null}
                    {changeDetails.length === 0 && status ? <div>Status: {status}</div> : null}
                    {changeDetails.map((detail) => (
                      <div key={detail} style={{ whiteSpace: "pre-line" }}>
                        {detail}
                      </div>
                    ))}
                    {changeDetails.length === 0 && publicationLabel ? (
                      isPublishedLine(publicationLabel) ? (
                        <PublishedLine style={{ marginTop: 1 }}>{publicationLabel}</PublishedLine>
                      ) : (
                        <div>{publicationLabel}</div>
                      )
                    ) : null}
                    {correctionLabel ? (
                      <div data-correction-detail style={{ whiteSpace: "pre-line" }}>
                        {correctionLabel}
                      </div>
                    ) : null}
                  </div>
                )}
            </div>
          </div>
        </PopoverContent>
      ) : null}
    </Popover>
  );
}
