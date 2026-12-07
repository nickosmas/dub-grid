"use client";

import React, { useRef, useState } from "react";
import { isNewShiftChange, type ShiftChange } from "@dubgrid/schedule-core";
import { ShiftChangeWas } from "@/components/shift-change/ShiftChangeCard";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { StatusPill } from "@/components/ui/status-pill";
import type { ShiftRequestResultLines } from "@dubgrid/domain";
import type { RequestWaitingOn } from "@/types";
import { RequestDot } from "./badges";

export type ShiftDetailEntry = {
  label: string;
  jobName: string | null;
  focusAreaName: string | null;
  timeLabel: string | null;
  isCustomTime: boolean;
  isMentored: boolean;
  /** On a day with two shifts, who acts next on a waiting request about this one. */
  requestWaitingOn?: RequestWaitingOn | null;
  /** How the shift came to its person through an approved request, worded. */
  requestResult?: ShiftRequestResultLines | null;
};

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

/** One change in the hover card: the full card for several items, else what it was. */
export function ShiftDetailHoverCard({
  enabled,
  employeeName,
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
  children,
}: {
  enabled: boolean;
  employeeName: string;
  /** The signed-in person's own row, marked "You" beside the name. */
  isViewer?: boolean;
  date: Date;
  entries: ShiftDetailEntry[];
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
  children: React.ReactElement<
    React.HTMLAttributes<HTMLDivElement> & React.RefAttributes<HTMLDivElement>
  >;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement | null>(null);

  if (!enabled) return children;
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
          sideOffset={10}
          showArrow
          style={{
            display: "block",
            width: 300,
            maxWidth: "calc(100vw - 32px)",
            padding: 0,
            border: "1px solid var(--dg-color-border)",
            borderRadius: "var(--dg-radius-md)",
            background: "var(--dg-color-surface)",
            color: "var(--dg-color-text-primary)",
            boxShadow: "var(--tooltip-shadow)",
            overflow: "visible",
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
              }}
            >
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
                {isViewer ? (
                  <StatusPill variant="category" className="shrink-0">
                    You
                  </StatusPill>
                ) : null}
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
            <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 12 }}>
              {entries.map((entry, index) => (
                <div
                  key={`${entry.label}-${index}`}
                  data-shift-detail-entry
                  style={{ display: "flex", flexDirection: "column", gap: 2 }}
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
                      <div style={{ color: "var(--dg-color-text-secondary)" }}>
                        {entry.requestResult.title}
                      </div>
                      <div style={{ color: "var(--dg-color-text-muted)" }}>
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
                      Schedule notes: {indicators.join(", ")}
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
                      <ShiftChangeWas change={view} />
                    </div>
                  ))}
                  {publicationLabel ? (
                    <div
                      style={{
                        fontSize: "var(--dg-fs-caption)",
                        color: "var(--dg-color-text-muted)",
                        whiteSpace: "pre-line",
                      }}
                    >
                      {publicationLabel}
                    </div>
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
                    {indicators.length > 0 ? (
                      <div>Schedule notes: {indicators.join(", ")}</div>
                    ) : null}
                    {changeDetails.length === 0 && status ? <div>Status: {status}</div> : null}
                    {changeDetails.map((detail) => (
                      <div key={detail} style={{ whiteSpace: "pre-line" }}>
                        {detail}
                      </div>
                    ))}
                    {changeDetails.length === 0 && publicationLabel ? (
                      <div>{publicationLabel}</div>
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
