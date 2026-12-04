"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { isNewShiftChange, type ShiftChange } from "@dubgrid/schedule-core";
import Modal from "@/components/Modal";
import { ShiftChangeCard } from "@/components/shift-change/ShiftChangeCard";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { ScrollOverflowCue } from "@/components/ui/ScrollOverflowCue";
import type {
  HomeCardMate,
  HomeCardShift,
  HomeCardTone,
  HomeShiftCard as HomeShiftCardModel,
} from "./homeShiftCardModel";

type CardShift = HomeCardShift<ShiftChange | null, unknown>;

/** Draws schedule notes for the shift, or smaller for a teammate in Working with. */
type NotesRenderer = (notes: readonly unknown[], where?: "shift" | "mate") => ReactNode;

const TONE: Record<HomeCardTone, { fg: string; dot: string; bg: string; border: string }> = {
  green: {
    fg: "var(--dg-color-success-text)",
    dot: "var(--dg-color-success)",
    bg: "var(--dg-color-success-bg)",
    border: "var(--dg-color-success-border)",
  },
  blue: {
    fg: "var(--dg-color-info-text)",
    dot: "var(--dg-color-info)",
    bg: "var(--dg-color-info-bg)",
    border: "var(--dg-color-info-border)",
  },
  amber: {
    fg: "var(--dg-color-status-warning-text)",
    dot: "var(--dg-color-warning)",
    bg: "var(--dg-color-warning-bg)",
    border: "var(--dg-color-warning-border)",
  },
  red: {
    fg: "var(--dg-color-danger-text)",
    dot: "var(--dg-color-danger)",
    bg: "var(--dg-color-danger-bg)",
    border: "var(--dg-color-danger-border)",
  },
  quiet: {
    fg: "var(--dg-color-text-secondary)",
    dot: "var(--dg-color-text-faint)",
    bg: "var(--dg-color-bg-secondary)",
    border: "var(--dg-color-border)",
  },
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

const CARD: CSSProperties = {
  background: "var(--dg-color-surface)",
  border: "1px solid var(--dg-color-border)",
  borderRadius: 12,
  boxSizing: "border-box",
  minWidth: 0,
};

/**
 * What the tile and status don't already say: Today or Tomorrow, and the month
 * when it isn't this one. Empty when there's nothing to add.
 */
function dayContext(dateKey: string, todayKey: string, status: string, withMonth: boolean): string {
  const date = new Date(`${dateKey}T00:00:00Z`);
  const delta = Math.round((date.getTime() - Date.parse(`${todayKey}T00:00:00Z`)) / 86_400_000);
  const saysDay = /today|tomorrow/i.test(status);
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

function hasBeforeAndAfter(change: ShiftChange | null): change is ShiftChange {
  return (
    change != null &&
    change.kind !== "none" &&
    !isNewShiftChange(change) &&
    change.before.items.some((item) => item.status !== "same")
  );
}

/** The day's state as a colored dot and word, never a pill. */
function StatusLine({
  tone,
  label,
  detail,
}: {
  tone: HomeCardTone;
  label: string;
  detail: string | null;
}) {
  return (
    <div
      data-testid="home-shift-card-status"
      className="dg-tabular-nums"
      style={{ alignItems: "center", display: "flex", flexWrap: "wrap", fontSize: 13, gap: 8 }}
    >
      <span
        aria-hidden
        style={{ background: TONE[tone].dot, borderRadius: 999, height: 8, width: 8 }}
      />
      <span style={{ color: TONE[tone].fg, fontWeight: 600 }}>{label}</span>
      {detail ? <span style={{ color: "var(--dg-color-text-muted)" }}>· {detail}</span> : null}
    </div>
  );
}

function DateTile({ weekday, day }: { weekday: string; day: string }) {
  return (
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
        {weekday}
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
        {day}
      </span>
    </div>
  );
}

function ProgressBar({ progress }: { progress: number }) {
  return (
    <div
      aria-hidden
      style={{
        background: "var(--dg-color-border)",
        borderRadius: 999,
        height: 6,
        maxWidth: 360,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          background: "var(--dg-color-success)",
          borderRadius: 999,
          height: "100%",
          width: `${Math.round(progress * 100)}%`,
        }}
      />
    </div>
  );
}

/** Changed, New, Removed or what an approved request did, with What changed when there's a before. */
function ChangeBanner({ shift, line }: { shift: CardShift; line: string | null }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const change = shift.change;
  if (!change) return null;
  const canCompare = hasBeforeAndAfter(shift.previous) || Boolean(shift.previousText);
  const colors = TONE[change.tone];
  return (
    <div
      data-testid="home-shift-card-change"
      style={{
        alignItems: "center",
        background: colors.bg,
        border: `1px solid ${colors.border}`,
        borderRadius: 10,
        display: "flex",
        flexWrap: "wrap",
        gap: "8px 16px",
        justifyContent: "space-between",
        padding: "10px 14px",
      }}
    >
      <div style={{ alignItems: "center", display: "flex", gap: 10, minWidth: 0 }}>
        <span
          aria-hidden
          style={{ background: colors.dot, borderRadius: 999, flexShrink: 0, height: 8, width: 8 }}
        />
        <span style={{ fontSize: 14, lineHeight: "20px", minWidth: 0, overflowWrap: "anywhere" }}>
          <strong style={{ color: "var(--dg-color-text-primary)", fontWeight: 600 }}>
            {change.label}
          </strong>
          {line ? <span style={{ color: "var(--dg-color-text-muted)" }}> · {line}</span> : null}
        </span>
      </div>
      {canCompare ? (
        <button
          ref={button}
          type="button"
          className="dg-btn dg-btn-secondary"
          onClick={() => setOpen(true)}
        >
          See what changed
        </button>
      ) : null}
      {open ? (
        <Modal
          title="What changed"
          subtitle={shift.name}
          onClose={() => setOpen(false)}
          returnFocus={button}
          style={{ minWidth: 480 }}
        >
          {hasBeforeAndAfter(shift.previous) ? (
            <ShiftChangeCard change={shift.previous} />
          ) : (
            <p style={{ color: "var(--dg-color-text-secondary)", fontSize: 14, margin: 0 }}>
              {shift.previousText}
            </p>
          )}
        </Modal>
      ) : null}
    </div>
  );
}

function Facts({ facts }: { facts: CardShift["facts"] }) {
  if (facts.length === 0) return null;
  return (
    <dl
      data-testid="home-shift-card-facts"
      style={{
        // Each fact as wide as its value, so a long job shows in full.
        display: "flex",
        flexWrap: "wrap",
        gap: "12px 40px",
        margin: 0,
        padding: "2px 0",
      }}
    >
      {facts.map((fact) => (
        <div key={fact.label} style={{ maxWidth: "100%", minWidth: 0 }}>
          <dt style={{ color: "var(--dg-color-text-label)", fontSize: 12, marginBottom: 4 }}>
            {fact.label}
          </dt>
          <dd
            className="dg-tabular-nums"
            style={{
              color: "var(--dg-color-text-primary)",
              fontSize: 15,
              fontWeight: 500,
              margin: 0,
              overflowWrap: "anywhere",
            }}
          >
            {fact.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** What belongs to one shift: its change, facts, the time missed beside it, and its notes. */
function ShiftBody({
  shift,
  changeLine,
  renderNotes,
}: {
  shift: CardShift;
  changeLine: string | null;
  renderNotes?: NotesRenderer;
}) {
  return (
    <>
      <ChangeBanner shift={shift} line={changeLine} />
      <Facts facts={shift.facts} />
      {shift.absences.map((absence) => (
        <div
          key={`${absence.name}-${absence.time}`}
          className="dg-tabular-nums"
          style={{
            background: "var(--dg-color-bg-secondary)",
            borderRadius: 8,
            color: "var(--dg-color-text-secondary)",
            fontSize: 14,
            padding: "8px 12px",
          }}
        >
          <strong style={{ color: "var(--dg-color-text-primary)", fontWeight: 600 }}>
            {absence.name}
          </strong>{" "}
          · {absence.time}
        </div>
      ))}
      {renderNotes && shift.notes.length > 0 ? renderNotes(shift.notes) : null}
    </>
  );
}

function MateRow({
  mate,
  compact,
  renderNotes,
}: {
  mate: HomeCardMate;
  compact: boolean;
  renderNotes?: NotesRenderer;
}) {
  const line = [mate.job, mate.mentored ? "Mentored" : null].filter(Boolean).join(" · ");
  return (
    <li
      style={{
        alignItems: "center",
        display: "flex",
        gap: compact ? 10 : 12,
        minWidth: 0,
        padding: compact ? "6px 8px" : "10px 20px",
      }}
    >
      <PersonAvatar
        person={{ id: mate.key, userId: mate.userId }}
        name={mate.name}
        size={compact ? 30 : 32}
      />
      <span style={{ minWidth: 0 }}>
        <span
          style={{
            color: "var(--dg-color-text-primary)",
            display: "block",
            fontSize: 14,
            fontWeight: 600,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {mate.name}
        </span>
        {line ? (
          <span
            className="dg-tabular-nums"
            style={{
              color: "var(--dg-color-text-muted)",
              display: "block",
              fontSize: 13,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {line}
          </span>
        ) : null}
        {renderNotes && mate.notes.length > 0 ? renderNotes(mate.notes, "mate") : null}
      </span>
    </li>
  );
}

/** Big crews take two columns, so fewer names wait below the fold. */
const CROWD = 8;

/** A big crew's Working with takes more of the row, so its two columns fit. */
function shiftShare(shift: CardShift): string {
  return shift.workingWith.length > CROWD ? "1.25 1 0" : "1.75 1 0";
}

/**
 * The teammates on a shift, in a card of their own beside it. Side by side it
 * takes its shift card's height and scrolls; stacked it grows to a cap.
 */
function WorkingWith({
  shift,
  stacked,
  embedded = false,
  renderNotes,
}: {
  shift: CardShift;
  stacked: boolean;
  /** Inside its shift's card, under a rule, rather than a card of its own. */
  embedded?: boolean;
  renderNotes?: NotesRenderer;
}) {
  const count = shift.workingWith.length;
  const crowd = count > CROWD;
  const body = (
    <>
      <div
        style={{
          alignItems: "baseline",
          borderBottom: "1px solid var(--dg-color-border-light)",
          display: "flex",
          flexShrink: 0,
          gap: 8,
          padding: "16px 20px 12px",
        }}
      >
        <h4
          style={{
            color: "var(--dg-color-text-primary)",
            fontSize: 15,
            fontWeight: 600,
            margin: 0,
          }}
        >
          Working with
        </h4>
        <span style={{ color: "var(--dg-color-text-muted)", fontSize: 13 }}>
          {count === 1 ? "1 person" : `${count} people`}
        </span>
      </div>
      <ul
        style={{
          flex: stacked ? undefined : "1 1 0",
          listStyle: "none",
          margin: 0,
          maxHeight: stacked ? 360 : undefined,
          minHeight: 0,
          overflowY: "auto",
          overscrollBehavior: "contain",
          ...(crowd
            ? {
                alignContent: "start",
                columnGap: 8,
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(min(180px, 100%), 1fr))",
                padding: "8px 12px",
              }
            : // A small inset so the first and last names never touch the edge.
              { padding: "8px 0" }),
        }}
      >
        {shift.workingWith.map((mate) => (
          <MateRow key={mate.key} mate={mate} compact={crowd} renderNotes={renderNotes} />
        ))}
      </ul>
      {/* The blue card's cue: more names wait below. */}
      <ScrollOverflowCue />
    </>
  );
  return (
    <section
      aria-label={`Working with on ${shift.name}`}
      data-testid="home-shift-card-working-with"
      style={{
        ...(embedded ? { borderTop: "1px solid var(--dg-color-border-light)" } : CARD),
        flex: stacked ? undefined : "1 1 0",
        overflow: "hidden",
        position: "relative",
      }}
    >
      {stacked ? (
        <div style={{ display: "flex", flexDirection: "column" }}>{body}</div>
      ) : (
        // Out of flow, so the shift card alone sets the row's height.
        <div style={{ display: "flex", flexDirection: "column", inset: 0, position: "absolute" }}>
          {body}
        </div>
      )}
    </section>
  );
}

/** A shift card with its Working with beside it, or under it when stacked. */
function ShiftRow({
  shift,
  stacked,
  renderNotes,
  children,
}: {
  shift: CardShift | null;
  stacked: boolean;
  renderNotes?: NotesRenderer;
  children: ReactNode;
}) {
  const mates = shift && shift.workingWith.length > 0;
  return (
    <div
      style={{
        alignItems: "stretch",
        display: "flex",
        flexDirection: stacked ? "column" : "row",
        gap: 16,
        minWidth: 0,
      }}
    >
      {children}
      {mates ? <WorkingWith shift={shift} stacked={stacked} renderNotes={renderNotes} /> : null}
    </div>
  );
}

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
        alignItems: "center",
        border: "1px solid var(--dg-color-border)",
        borderRadius: 10,
        display: "flex",
        flexWrap: "wrap",
        gap: "10px 16px",
        justifyContent: "space-between",
        padding: 14,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ color: "var(--dg-color-text-primary)", fontSize: 14, fontWeight: 600 }}>
          {request.text}
        </div>
        <div style={{ color: "var(--dg-color-text-muted)", fontSize: 13 }}>{request.waiting}</div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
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
      </div>
    </div>
  );
}

function Footer({ published, next }: { published: string | null; next: string | null }) {
  if (!published && !next) return null;
  return (
    <div
      className="dg-tabular-nums"
      style={{
        color: "var(--dg-color-text-muted)",
        display: "flex",
        flexWrap: "wrap",
        fontSize: 13,
        gap: "4px 16px",
        borderTop: "1px solid var(--dg-color-border-light)",
        justifyContent: "space-between",
        marginTop: "auto",
        paddingTop: 14,
      }}
    >
      {published ? (
        <span
          data-testid="home-shift-card-published"
          style={{ minWidth: 0, overflowWrap: "anywhere" }}
        >
          {published}
        </span>
      ) : (
        <span />
      )}
      {next ? (
        <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
          Next:{" "}
          <span style={{ color: "var(--dg-color-text-secondary)", fontWeight: 500 }}>{next}</span>
        </span>
      ) : null}
    </div>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <h3
      style={{
        color: "var(--dg-color-text-primary)",
        fontSize: 24,
        fontWeight: 600,
        letterSpacing: "-0.01em",
        lineHeight: 1.25,
        margin: 0,
      }}
    >
      {children}
    </h3>
  );
}

/** The time, with the countdown or time left on its right, as on the phone. */
function TimeLine({
  time,
  struck,
  countdown,
  tone = "quiet",
}: {
  time: string;
  struck?: boolean;
  countdown?: string | null;
  tone?: HomeCardTone;
}) {
  return (
    <div
      className="dg-tabular-nums"
      style={{
        alignItems: "baseline",
        display: "flex",
        flexWrap: "wrap",
        gap: "2px 12px",
        justifyContent: "space-between",
      }}
    >
      <span
        style={{
          color: struck ? "var(--dg-color-text-muted)" : "var(--dg-color-text-secondary)",
          fontSize: 16,
          fontWeight: 500,
          textDecoration: struck ? "line-through" : "none",
        }}
      >
        {time}
      </span>
      {countdown ? (
        <>
          {/* A faint dotted leader joins the time to its countdown. */}
          <span
            aria-hidden
            style={{
              alignSelf: "center",
              borderBottom: "2px dotted var(--dg-color-border-strong)",
              flex: "1 1 24px",
              minWidth: 24,
            }}
          />
          <span style={{ color: TONE[tone].fg, fontSize: 13, fontWeight: 600 }}>{countdown}</span>
        </>
      ) : null}
    </div>
  );
}

export default function HomeShiftCard({
  card,
  todayKey,
  renderNotes,
  onCancelRequest,
  bare = false,
  stacked = false,
  ask,
  style,
}: {
  card: HomeShiftCardModel<ShiftChange | null, unknown>;
  todayKey: string;
  onCancelRequest?: (requestId: string) => Promise<boolean>;
  renderNotes?: NotesRenderer;
  /**
   * Inside a popup titled with the day: no card of its own, no date tile and
   * no month, so the popup is the card and the date is named once.
   */
  bare?: boolean;
  /** Working with goes under its shift rather than beside it. */
  stacked?: boolean;
  /** A teammate's swap or cover request for this day, answered here. */
  ask?: ReactNode;
  style?: CSSProperties;
}) {
  const below = stacked || bare;
  const single = card.shifts.length === 1 ? card.shifts[0] : null;
  const multi = card.shifts.length > 1;
  // A day with no shift says what it is once, in its title.
  const statusLabel = card.summary?.title === card.badge.label ? null : card.badge.label;
  const context = dayContext(card.dateKey, todayKey, card.badge.label, !bare);
  // The countdown sits beside each time, so the status adds only what the
  // tile doesn't say.
  const statusDetail = context || null;
  const anyChange = card.shifts.some((shift) => shift.change);
  // The banner names the publish or approval, so the footer doesn't repeat it.
  const changeLine = card.approvedBy ? `Approved by ${card.approvedBy}` : card.published;
  const footerPublished = anyChange ? null : card.published;
  const cardStyle: CSSProperties = bare
    ? { display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }
    : { ...CARD, display: "flex", flexDirection: "column", gap: 16, padding: "22px 24px" };

  const header = (title: ReactNode, line: ReactNode) => (
    <div style={{ alignItems: "flex-start", display: "flex", gap: 16 }}>
      <div style={{ display: "flex", flex: 1, flexDirection: "column", gap: 8, minWidth: 0 }}>
        {statusLabel ? (
          <StatusLine tone={card.badge.tone} label={statusLabel} detail={statusDetail} />
        ) : context ? (
          <div style={{ color: "var(--dg-color-text-muted)", fontSize: 13 }}>{context}</div>
        ) : null}
        {title}
        {line}
      </div>
      {bare ? null : <DateTile weekday={card.dateTile.weekday} day={card.dateTile.day} />}
    </div>
  );

  let body: ReactNode;
  if (single) {
    body = (
      <ShiftRow shift={single} stacked={below} renderNotes={renderNotes}>
        <div
          data-testid="home-shift-card-shift"
          style={{ ...cardStyle, flex: below ? undefined : shiftShare(single) }}
        >
          {header(
            <Heading>
              <span
                style={{
                  color: single.removed ? "var(--dg-color-text-muted)" : undefined,
                  textDecoration: single.removed ? "line-through" : "none",
                }}
              >
                {single.name}
              </span>
            </Heading>,
            <>
              {single.time ? (
                <TimeLine
                  time={single.time}
                  struck={single.removed}
                  countdown={single.countdown}
                  tone={single.countdownTone}
                />
              ) : null}
              {single.progress != null ? <ProgressBar progress={single.progress} /> : null}
            </>,
          )}
          <ShiftBody shift={single} changeLine={changeLine} renderNotes={renderNotes} />
          {card.request ? <RequestBlock request={card.request} onCancel={onCancelRequest} /> : null}
          {ask}
          <Footer published={footerPublished} next={card.next} />
        </div>
      </ShiftRow>
    );
  } else if (multi) {
    // One card for the day: its header, then each shift's card with its
    // Working with card beside it.
    body = (
      <div style={cardStyle}>
        {header(
          <Heading>{`${card.shifts.length} shifts`}</Heading>,
          card.daySpan ? <TimeLine time={card.daySpan} /> : null,
        )}
        {card.shifts.map((shift) => {
          const content = (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {shift.label ? (
                  <span
                    style={{
                      color: "var(--dg-color-text-muted)",
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    {shift.label}
                  </span>
                ) : null}
                <span
                  style={{
                    color: shift.removed
                      ? "var(--dg-color-text-muted)"
                      : "var(--dg-color-text-primary)",
                    fontSize: 18,
                    fontWeight: 600,
                    textDecoration: shift.removed ? "line-through" : "none",
                  }}
                >
                  {shift.name}
                </span>
                {shift.time ? (
                  <TimeLine
                    time={shift.time}
                    struck={shift.removed}
                    countdown={shift.countdown}
                    tone={shift.countdownTone}
                  />
                ) : null}
                {shift.progress != null ? <ProgressBar progress={shift.progress} /> : null}
              </div>
              <ShiftBody shift={shift} changeLine={changeLine} renderNotes={renderNotes} />
            </>
          );
          const shiftStyle: CSSProperties = {
            display: "flex",
            flexDirection: "column",
            gap: 14,
            padding: 18,
          };
          // In the Month popup each shift is one card holding its Working with.
          if (bare) {
            return (
              <div
                key={shift.key}
                data-testid="home-shift-card-section"
                style={{ ...CARD, display: "flex", flexDirection: "column", overflow: "hidden" }}
              >
                <div data-testid="home-shift-card-shift" style={shiftStyle}>
                  {content}
                </div>
                {shift.workingWith.length > 0 ? (
                  <WorkingWith shift={shift} stacked embedded renderNotes={renderNotes} />
                ) : null}
              </div>
            );
          }
          return (
            <div key={shift.key} data-testid="home-shift-card-section">
              <ShiftRow shift={shift} stacked={below} renderNotes={renderNotes}>
                <div
                  data-testid="home-shift-card-shift"
                  style={{
                    ...CARD,
                    ...shiftStyle,
                    flex: below ? undefined : shiftShare(shift),
                  }}
                >
                  {content}
                </div>
              </ShiftRow>
            </div>
          );
        })}
        {card.request ? <RequestBlock request={card.request} onCancel={onCancelRequest} /> : null}
        {ask}
        <Footer published={footerPublished} next={card.next} />
      </div>
    );
  } else {
    body = (
      <div style={cardStyle}>
        {header(
          card.summary ? <Heading>{card.summary.title}</Heading> : null,
          card.summary ? (
            <div
              className="dg-tabular-nums"
              style={{ color: "var(--dg-color-text-muted)", fontSize: 15 }}
            >
              {card.summary.line}
            </div>
          ) : null,
        )}
      </div>
    );
  }

  return (
    <section
      aria-label={dayHeading(card.dateKey, todayKey)}
      data-testid="home-shift-card"
      style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0, ...style }}
    >
      {body}
    </section>
  );
}
