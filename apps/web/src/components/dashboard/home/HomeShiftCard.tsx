"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { isNewShiftChange, type ShiftChange } from "@dubgrid/schedule-core";
import Link from "next/link";
import Modal from "@/components/Modal";
import { shiftRequestHref } from "@/app/(app)/schedule/_lib/shift-request-link";
import { ShiftChangeWas } from "@/components/shift-change/ShiftChangeCard";
import { getAvatarInitials } from "@/lib/utils";
import type {
  HomeCardShift,
  HomeCardTone,
  HomeShiftCard as HomeShiftCardModel,
} from "./homeShiftCardModel";

const TONE: Record<HomeCardTone, { bg: string; fg: string; dot: string }> = {
  green: {
    bg: "var(--dg-color-success-bg)",
    fg: "var(--dg-color-success-text)",
    dot: "var(--dg-color-success)",
  },
  blue: {
    bg: "var(--dg-color-info-bg)",
    fg: "var(--dg-color-info-text)",
    dot: "var(--dg-color-info)",
  },
  amber: {
    bg: "var(--dg-color-warning-bg)",
    fg: "var(--dg-color-status-warning-text)",
    dot: "var(--dg-color-warning)",
  },
  red: {
    bg: "var(--dg-color-danger-bg)",
    fg: "var(--dg-color-danger-text)",
    dot: "var(--dg-color-danger)",
  },
  quiet: {
    bg: "var(--dg-color-bg-secondary)",
    fg: "var(--dg-color-text-secondary)",
    dot: "var(--dg-color-text-faint)",
  },
};

const COUNTDOWN: Record<HomeCardTone, string> = {
  green: "var(--dg-color-success-text)",
  blue: "var(--dg-color-info-text)",
  amber: "var(--dg-color-status-warning-text)",
  red: "var(--dg-color-danger-text)",
  quiet: "var(--dg-color-text-muted)",
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = [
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

/**
 * What the tile and badge don't already say: Today or Tomorrow, and the month
 * when it isn't this one. Empty when there's nothing to add.
 */
function dayContext(dateKey: string, todayKey: string, badge: string, withMonth: boolean): string {
  const date = new Date(`${dateKey}T00:00:00Z`);
  const delta = Math.round((date.getTime() - Date.parse(`${todayKey}T00:00:00Z`)) / 86_400_000);
  const saysDay = /today|tomorrow/i.test(badge);
  const parts: string[] = [];
  if (delta === 0 && !saysDay) parts.push("Today");
  if (delta === 1 && !saysDay) parts.push("Tomorrow");
  if (withMonth && dateKey.slice(0, 7) !== todayKey.slice(0, 7)) {
    parts.push(`${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`);
  }
  return parts.join(" · ");
}

function dayHeading(dateKey: string, todayKey: string): string {
  const date = new Date(`${dateKey}T00:00:00Z`);
  const delta = Math.round((date.getTime() - Date.parse(`${todayKey}T00:00:00Z`)) / 86_400_000);
  const long = `${WEEKDAYS[date.getUTCDay()]}, ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
  if (delta === 0) return `Today · ${long}`;
  if (delta === 1) return `Tomorrow · ${long}`;
  return long;
}

function hasBefore(change: ShiftChange | null): change is ShiftChange {
  return (
    change != null &&
    change.kind !== "none" &&
    !isNewShiftChange(change) &&
    change.before.items.some((item) => item.status !== "same")
  );
}

function Pill({
  tone,
  label,
  style,
}: {
  tone: HomeCardTone;
  label: string;
  style?: CSSProperties;
}) {
  const colors = TONE[tone];
  return (
    <span
      style={{
        alignItems: "center",
        background: colors.bg,
        borderRadius: 999,
        color: colors.fg,
        display: "inline-flex",
        fontSize: 12,
        fontWeight: 600,
        gap: 6,
        height: 22,
        maxWidth: "100%",
        overflow: "hidden",
        padding: "0 9px",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      <span
        aria-hidden
        style={{ background: colors.dot, borderRadius: 999, height: 7, width: 7 }}
      />
      {label}
    </span>
  );
}

function ShiftTitle({
  shift,
  size,
}: {
  shift: HomeCardShift<ShiftChange | null, unknown>;
  size: number;
}) {
  return (
    <div style={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 8, minWidth: 0 }}>
      <h3
        style={{
          color: shift.removed ? "var(--dg-color-text-muted)" : "var(--dg-color-text-primary)",
          fontSize: size,
          fontWeight: 600,
          lineHeight: 1.25,
          margin: 0,
          textDecoration: shift.removed ? "line-through" : "none",
        }}
      >
        {shift.name}
      </h3>
      {shift.change ? <Pill tone={shift.change.tone} label={shift.change.label} /> : null}
      {shift.mentored ? <Pill tone="quiet" label="Mentored" /> : null}
    </div>
  );
}

function ShiftBlock({
  shift,
  boxed,
  nameInHeader = false,
  renderNotes,
}: {
  shift: HomeCardShift<ShiftChange | null, unknown>;
  boxed: boolean;
  /** A one-shift day names its shift in the card's header, beside the date. */
  nameInHeader?: boolean;
  renderNotes?: (notes: readonly unknown[]) => ReactNode;
}) {
  const [beforeOpen, setBeforeOpen] = useState(false);
  const beforeButton = useRef<HTMLButtonElement>(null);
  const previous = shift.previous;
  return (
    <div
      data-testid="home-shift-card-shift"
      style={{
        border: boxed ? "1px solid var(--dg-color-border)" : "none",
        borderRadius: boxed ? 12 : 0,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        padding: boxed ? 16 : 0,
      }}
    >
      {shift.label ? (
        <div style={{ color: "var(--dg-color-text-muted)", fontSize: 12, fontWeight: 600 }}>
          {shift.label}
        </div>
      ) : null}
      {nameInHeader ? null : <ShiftTitle shift={shift} size={boxed ? 18 : 22} />}
      {shift.time ? (
        <div
          style={{
            alignItems: "baseline",
            display: "flex",
            flexWrap: "wrap",
            gap: "2px 12px",
            justifyContent: "space-between",
          }}
        >
          <span
            className="dg-tabular-nums"
            style={{
              minWidth: 0,
              color: "var(--dg-color-text-primary)",
              fontSize: 15,
              fontWeight: 500,
              textDecoration: shift.removed ? "line-through" : "none",
            }}
          >
            {shift.time}
          </span>
          {shift.countdown ? (
            <span
              className="dg-tabular-nums"
              style={{
                color: COUNTDOWN[shift.countdownTone],
                fontSize: 13,
                fontWeight: 600,
                minWidth: 0,
                overflowWrap: "anywhere",
              }}
            >
              {shift.countdown}
            </span>
          ) : null}
        </div>
      ) : null}
      {shift.progress != null ? (
        <div
          aria-hidden
          style={{
            background: "var(--dg-color-border)",
            borderRadius: 999,
            height: 6,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              background: "var(--dg-color-success)",
              borderRadius: 999,
              height: "100%",
              width: `${Math.round(shift.progress * 100)}%`,
            }}
          />
        </div>
      ) : null}
      {shift.detail ? (
        <div style={{ color: "var(--dg-color-text-muted)", fontSize: 13 }}>{shift.detail}</div>
      ) : null}
      {shift.absences.length > 0 ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {shift.absences.map((absence) => (
            <span
              key={`${absence.name}-${absence.time}`}
              className="dg-tabular-nums"
              style={{
                background: "var(--dg-color-bg-secondary)",
                border: "1px solid var(--dg-color-border)",
                borderRadius: 8,
                color: "var(--dg-color-text-secondary)",
                fontSize: 13,
                padding: "4px 10px",
              }}
            >
              <strong style={{ fontWeight: 600 }}>{absence.name}</strong> · {absence.time}
            </span>
          ))}
        </div>
      ) : null}
      {renderNotes && shift.notes.length > 0 ? renderNotes(shift.notes) : null}
      {hasBefore(previous) || shift.previousText ? (
        <div>
          <button
            ref={beforeButton}
            type="button"
            className="dg-btn dg-btn-secondary"
            onClick={() => setBeforeOpen(true)}
          >
            See before
          </button>
          {beforeOpen ? (
            <Modal
              title="Before"
              subtitle={shift.name}
              onClose={() => setBeforeOpen(false)}
              returnFocus={beforeButton}
              style={{ minWidth: 480 }}
            >
              {hasBefore(previous) ? (
                <ShiftChangeWas change={previous} />
              ) : (
                <p style={{ color: "var(--dg-color-text-secondary)", fontSize: 14, margin: 0 }}>
                  {shift.previousText}
                </p>
              )}
            </Modal>
          ) : null}
        </div>
      ) : null}
      {shift.workingWith.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ color: "var(--dg-color-text-primary)", fontSize: 13, fontWeight: 600 }}>
            Working with
          </div>
          <ul
            style={{
              display: "grid",
              gap: "8px 16px",
              gridTemplateColumns: "repeat(auto-fill, minmax(min(200px, 100%), 1fr))",
              listStyle: "none",
              margin: 0,
              padding: 0,
            }}
          >
            {shift.workingWith.map((mate) => (
              <li
                key={mate.key}
                style={{ alignItems: "center", display: "flex", gap: 9, minWidth: 0 }}
              >
                <span
                  aria-hidden
                  style={{
                    alignItems: "center",
                    background: "var(--dg-color-bg-secondary)",
                    border: "1px solid var(--dg-color-border)",
                    borderRadius: 999,
                    color: "var(--dg-color-text-secondary)",
                    display: "flex",
                    flexShrink: 0,
                    fontSize: 12,
                    fontWeight: 600,
                    height: 28,
                    justifyContent: "center",
                    width: 28,
                  }}
                >
                  {getAvatarInitials(mate.name)}
                </span>
                <span style={{ minWidth: 0 }}>
                  <span
                    style={{
                      color: "var(--dg-color-text-primary)",
                      display: "block",
                      fontSize: 13,
                      fontWeight: 600,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {mate.name}
                  </span>
                  <span
                    className="dg-tabular-nums"
                    style={{ color: "var(--dg-color-text-muted)", display: "block", fontSize: 12 }}
                  >
                    {[mate.job, mate.time].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** The day's shift card beside the Home's floating card (61b1). */
function RequestBlock({
  request,
  onCancel,
}: {
  request: NonNullable<HomeShiftCardModel["request"]>;
  onCancel?: (requestId: string) => Promise<boolean>;
}) {
  const [canceling, setCanceling] = useState(false);
  return (
    <div
      data-testid="home-shift-card-request"
      style={{
        background: "var(--dg-color-bg-secondary)",
        border: "1px solid var(--dg-color-border)",
        borderRadius: 12,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        padding: 14,
      }}
    >
      <div>
        <div style={{ color: "var(--dg-color-text-primary)", fontSize: 14, fontWeight: 600 }}>
          {request.text}
        </div>
        <div style={{ color: "var(--dg-color-text-muted)", fontSize: 13 }}>{request.waiting}</div>
      </div>
      <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
        <button
          type="button"
          className="dg-btn dg-btn-secondary"
          disabled={canceling || !onCancel}
          onClick={async () => {
            if (!onCancel) return;
            setCanceling(true);
            try {
              await onCancel(request.id);
            } finally {
              setCanceling(false);
            }
          }}
        >
          Cancel request
        </button>
        <Link className="dg-btn dg-btn-ghost" href="/schedule?requests=mine">
          View in Requests
        </Link>
      </div>
    </div>
  );
}

export default function HomeShiftCard({
  card,
  todayKey,
  renderNotes,
  onCancelRequest,
  bare = false,
  style,
}: {
  card: HomeShiftCardModel<ShiftChange | null, unknown>;
  todayKey: string;
  onCancelRequest?: (requestId: string) => Promise<boolean>;
  renderNotes?: (notes: readonly unknown[]) => ReactNode;
  /**
   * Inside a popup titled with the day: no card of its own, no date tile and
   * no month, so the popup is the card and the date is named once.
   */
  bare?: boolean;
  style?: CSSProperties;
}) {
  const boxed = card.shifts.length > 1;
  const single = card.shifts.length === 1 ? card.shifts[0] : null;
  const context = dayContext(
    card.dateKey,
    todayKey,
    card.summary?.title === card.badge.label ? "" : card.badge.label,
    !bare,
  );
  return (
    <section
      aria-label={dayHeading(card.dateKey, todayKey)}
      data-testid="home-shift-card"
      style={{
        background: bare ? undefined : "var(--dg-color-surface)",
        border: bare ? "none" : "1px solid var(--dg-color-border)",
        borderRadius: bare ? 0 : 16,
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: 18,
        minWidth: 0,
        padding: bare ? 0 : "22px 24px",
        ...style,
      }}
    >
      <div style={{ alignItems: "flex-start", display: "flex", gap: 16 }}>
        <div style={{ display: "flex", flex: 1, flexDirection: "column", gap: 8, minWidth: 0 }}>
          {/* A day with no shift says what it is once, in its title. */}
          {card.summary?.title === card.badge.label ? null : (
            <div>
              <Pill tone={card.badge.tone} label={card.badge.label} />
            </div>
          )}
          {single ? (
            <ShiftTitle shift={single} size={22} />
          ) : card.summary ? (
            <h3
              style={{
                color: "var(--dg-color-text-primary)",
                fontSize: 22,
                fontWeight: 600,
                lineHeight: 1.25,
                margin: 0,
              }}
            >
              {card.summary.title}
            </h3>
          ) : null}
          {context ? (
            <div
              className="dg-tabular-nums"
              style={{ color: "var(--dg-color-text-muted)", fontSize: 13 }}
            >
              {context}
            </div>
          ) : null}
        </div>
        {bare ? null : (
          <div
            aria-hidden
            style={{
              alignItems: "center",
              background: "var(--dg-color-bg-secondary)",
              border: "1px solid var(--dg-color-border)",
              borderRadius: 10,
              display: "flex",
              flexDirection: "column",
              flexShrink: 0,
              justifyContent: "center",
              minWidth: 48,
              padding: "6px 8px",
            }}
          >
            <span
              style={{
                color: "var(--dg-color-text-muted)",
                fontSize: 12,
                fontWeight: 600,
                lineHeight: "14px",
              }}
            >
              {card.dateTile.weekday}
            </span>
            <span
              className="dg-tabular-nums"
              style={{
                color: "var(--dg-color-text-primary)",
                fontSize: 20,
                fontWeight: 600,
                lineHeight: "24px",
              }}
            >
              {card.dateTile.day}
            </span>
          </div>
        )}
      </div>

      {card.shifts.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: boxed ? 12 : 16 }}>
          {card.shifts.map((shift) => (
            <ShiftBlock
              key={shift.key}
              shift={shift}
              boxed={boxed}
              nameInHeader={shift === single}
              renderNotes={renderNotes}
            />
          ))}
        </div>
      ) : card.summary ? (
        <div
          className="dg-tabular-nums"
          style={{ color: "var(--dg-color-text-muted)", fontSize: 14 }}
        >
          {card.summary.line}
        </div>
      ) : null}

      {card.request ? <RequestBlock request={card.request} onCancel={onCancelRequest} /> : null}
      {card.actions.drop || card.actions.swap ? (
        <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
          {card.actions.drop ? (
            <Link className="dg-btn dg-btn-secondary" href={shiftRequestHref(card.dateKey, "drop")}>
              Drop shift
            </Link>
          ) : null}
          {card.actions.swap ? (
            <Link className="dg-btn dg-btn-primary" href={shiftRequestHref(card.dateKey, "swap")}>
              Swap
            </Link>
          ) : null}
        </div>
      ) : null}

      {card.kind === "shifts" && (card.next || card.published || card.approvedBy) ? (
        <div
          className="dg-tabular-nums"
          style={{
            borderTop: "1px solid var(--dg-color-border)",
            color: "var(--dg-color-text-muted)",
            display: "flex",
            flexWrap: "wrap",
            fontSize: 13,
            gap: "4px 16px",
            justifyContent: "space-between",
            marginTop: "auto",
            paddingTop: 12,
          }}
        >
          {card.published || card.approvedBy ? (
            <span
              data-testid="home-shift-card-published"
              style={{ minWidth: 0, overflowWrap: "anywhere" }}
            >
              {[card.published, card.approvedBy ? `Approved by ${card.approvedBy}` : null]
                .filter(Boolean)
                .join(" · ")}
            </span>
          ) : null}
          {card.next ? (
            <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
              Next:{" "}
              <span style={{ color: "var(--dg-color-text-secondary)", fontWeight: 500 }}>
                {card.next}
              </span>
            </span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
