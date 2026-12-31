"use client";

import { ChevronDown } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Button } from "@/components/Button";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { REQUESTER_FACE_SIZE } from "./RequesterFace";

interface RequestRowBase {
  requestId: string;
  detailsId: string;
  /** Who asked; absent where every row is one person's. */
  face?: ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  compact: boolean;
  /** The details, drawn only while open. */
  children: ReactNode;
}

/** A waiting request: its day, who, what they ask, and the answer on the row. It opens in place. */
export function RequestWaitingRow({
  requestId,
  detailsId,
  dataTour,
  weekday,
  date,
  face,
  who,
  spoken,
  summary,
  waiting = null,
  timeLeft = null,
  actions,
  isOpen,
  isFocused = false,
  onToggle,
  compact,
  children,
}: RequestRowBase & {
  dataTour?: string;
  weekday: string;
  date: string;
  who: ReactNode;
  /** The row in words, for the button that opens it. */
  spoken: string;
  summary: ReactNode;
  waiting?: string | null;
  timeLeft?: ReactNode;
  actions?: ReactNode;
  isFocused?: boolean;
}) {
  return (
    <li
      data-request-id={requestId}
      data-tour={dataTour}
      aria-current={isFocused ? "true" : undefined}
      style={{
        borderBottom: "1px solid var(--dg-color-border-subtle)",
        ...(isFocused
          ? {
              outline: "2px solid var(--dg-color-border-focus)",
              outlineOffset: -2,
              borderRadius: "var(--dg-radius-md)",
            }
          : {}),
      }}
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: compact ? "minmax(0, 1fr) 28px" : "minmax(0, 1fr) auto 28px",
          alignItems: "center",
          columnGap: 10,
          padding: "4px 0",
          borderRadius: "var(--dg-radius-md)",
          background: isOpen ? "var(--dg-color-surface-hover)" : "transparent",
        }}
      >
        <Button
          type="button"
          aria-expanded={isOpen}
          aria-controls={detailsId}
          onClick={onToggle}
          style={{
            display: "grid",
            gridTemplateColumns: face
              ? `62px ${REQUESTER_FACE_SIZE}px minmax(0, 1fr)`
              : "62px minmax(0, 1fr)",
            alignItems: "center",
            columnGap: 12,
            minWidth: 0,
            padding: "8px",
            margin: 0,
            border: "none",
            background: "transparent",
            textAlign: "left",
            whiteSpace: "normal",
            font: "inherit",
            color: "inherit",
            cursor: "pointer",
          }}
        >
          <span
            className="dg-tabular-nums"
            style={{ display: "flex", flexDirection: "column", gap: 2 }}
          >
            <span
              style={{
                fontSize: "var(--dg-fs-footnote)",
                color: "var(--dg-color-text-muted)",
              }}
            >
              {weekday}
            </span>
            <span
              style={{
                fontSize: "var(--dg-fs-caption)",
                fontWeight: 600,
                color: "var(--dg-color-text-primary)",
              }}
            >
              {date}
            </span>
          </span>
          {face}
          <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
            <span
              style={{
                fontSize: "var(--dg-fs-caption)",
                fontWeight: 600,
                color: "var(--dg-color-text-primary)",
                overflowWrap: "anywhere",
              }}
            >
              {who}
            </span>
            <span
              className="dg-tabular-nums"
              style={{
                fontSize: "var(--dg-fs-footnote)",
                color: "var(--dg-color-text-secondary)",
                overflowWrap: "anywhere",
              }}
            >
              {summary}
            </span>
            {/* Open, the banner below says who it waits on. */}
            {waiting && !isOpen ? (
              <span
                style={{
                  fontSize: "var(--dg-fs-footnote)",
                  color: "var(--dg-color-warning-text)",
                }}
              >
                {waiting}
              </span>
            ) : null}
          </span>
        </Button>
        {compact ? null : (
          <span
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 8,
            }}
          >
            {timeLeft}
            {actions}
          </span>
        )}
        <Hint content={hint(isOpen ? "Hide details" : "Show details")}>
          <Button
            type="button"
            aria-label={`${isOpen ? "Hide details" : "Show details"}: ${spoken}`}
            aria-expanded={isOpen}
            aria-controls={detailsId}
            onClick={onToggle}
            style={{
              width: 28,
              height: 28,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 0,
              border: "none",
              background: "transparent",
              cursor: "pointer",
            }}
          >
            <ChevronDown
              size={16}
              aria-hidden="true"
              color="var(--dg-color-text-muted)"
              style={{
                transition: "transform var(--dg-duration-fast) ease",
                transform: isOpen ? "rotate(180deg)" : "none",
              }}
            />
          </Button>
        </Hint>
      </div>
      {compact && actions ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "0 8px 12px 72px",
          }}
        >
          {timeLeft}
          {actions}
        </div>
      ) : null}
      {isOpen ? (
        <div id={detailsId} style={detailsStyle(compact, face ? 110 : 66)}>
          {children}
        </div>
      ) : null}
    </li>
  );
}

/** What an opened row holds; `--dg-request-inset` is where the row's own words start. */
function detailsStyle(compact: boolean, inset: number): CSSProperties {
  return {
    padding: compact ? "4px 8px 16px" : "4px 16px 18px",
    ...(compact ? {} : { ["--dg-request-inset" as string]: `${inset}px` }),
  };
}

/** An answered request: when, who, what came of it. Open, it is a card of its own. */
export function RequestPastRow({
  requestId,
  detailsId,
  date,
  time,
  face,
  title,
  summary,
  pill,
  isOpen,
  onToggle,
  compact,
  children,
}: RequestRowBase & {
  date: string;
  time: string;
  title: string;
  summary: ReactNode;
  pill: ReactNode;
}) {
  const faceColumn = face ? (compact ? "28px " : "32px ") : "";
  const columns = compact
    ? `64px ${faceColumn}minmax(0, 1fr) 16px`
    : `64px ${faceColumn}minmax(0, 1fr) auto 16px`;
  return (
    <li
      data-request-id={requestId}
      // An open request is a card of its own, clear of the band
      // above and the rows below, never a gray run into the band.
      style={
        isOpen
          ? {
              margin: "8px 0 12px",
              border: "1px solid var(--dg-color-border)",
              borderRadius: "var(--dg-radius-lg)",
              background: "var(--dg-color-surface)",
            }
          : { borderBottom: "1px solid var(--dg-color-border-subtle)" }
      }
    >
      <Button
        type="button"
        aria-expanded={isOpen}
        aria-controls={detailsId}
        onClick={onToggle}
        className="hover:bg-[var(--dg-color-surface-hover)]"
        style={{
          width: "100%",
          display: "grid",
          gridTemplateColumns: columns,
          alignItems: "center",
          columnGap: compact ? 10 : 14,
          padding: "10px 8px",
          margin: 0,
          border: "none",
          borderRadius: "var(--dg-radius-md)",
          background: "transparent",
          textAlign: "left",
          // Buttons keep to one line; a row's words wrap.
          whiteSpace: "normal",
          font: "inherit",
          color: "inherit",
          cursor: "pointer",
        }}
      >
        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span
            className="dg-tabular-nums"
            style={{
              fontSize: "var(--dg-fs-caption)",
              fontWeight: 500,
              color: "var(--dg-color-text-primary)",
            }}
          >
            {date}
          </span>
          <span
            className="dg-tabular-nums"
            style={{
              fontSize: "var(--dg-fs-footnote)",
              color: "var(--dg-color-text-muted)",
            }}
          >
            {time}
          </span>
        </span>
        {face}
        <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
          <span
            style={{
              fontSize: "var(--dg-fs-caption)",
              fontWeight: 600,
              color: "var(--dg-color-text-primary)",
              overflowWrap: "anywhere",
            }}
          >
            {title}
          </span>
          <span
            className="dg-tabular-nums"
            style={{
              fontSize: "var(--dg-fs-footnote)",
              color: "var(--dg-color-text-secondary)",
              overflowWrap: "anywhere",
            }}
          >
            {summary}
          </span>
          {compact ? <span style={{ display: "flex", marginTop: 4 }}>{pill}</span> : null}
        </span>
        {compact ? null : pill}
        <ChevronDown
          size={16}
          aria-hidden="true"
          color="var(--dg-color-text-muted)"
          style={{
            transition: "transform var(--dg-duration-fast) ease",
            transform: isOpen ? "rotate(180deg)" : "none",
          }}
        />
      </Button>
      {isOpen ? (
        <div id={detailsId} style={detailsStyle(compact, face ? 116 : 70)}>
          {children}
        </div>
      ) : null}
    </li>
  );
}
