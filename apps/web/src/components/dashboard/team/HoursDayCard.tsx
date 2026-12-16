"use client";

import Link from "next/link";
import { type CSSProperties, type ReactNode, useRef, useState } from "react";
import { Clock, Moon, TriangleAlert } from "lucide-react";
import { Popover, PopoverContent } from "@/components/ui/popover";
import type { DayHours, WeekHours } from "./teamModel";
import { formatShortHours } from "./teamModel";
import {
  type DayDetail,
  type HoursFinding,
  SHORT_REST_HOURS,
  describeDayLimit,
  formatDayName,
  isShortRest,
} from "./teamDayModel";
import { IconTile, RowList, TileRow } from "./TeamParts";

export function scheduleDayHref(date: string): string {
  return `/schedule?view=day&date=${date}`;
}

/** What a day's square says to a screen reader: the day, its work, its hours and why it is red. */
export function describeDaySquare(
  day: DayHours,
  week: WeekHours,
  detail: DayDetail | undefined,
): string {
  const work = detail?.shifts.map((shift) => shift.name).join(" and ");
  return [
    formatDayName(day.date),
    work || detail?.absence || (day.worked ? "Worked" : "Off"),
    day.hours ? formatShortHours(day.hours) : day.worked ? "no set hours" : null,
    describeDayLimit(day, week),
    isShortRest(detail) ? `${formatShortHours(detail?.restBefore ?? 0)} rest before` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

const LINE: CSSProperties = { fontSize: 13, lineHeight: "18px", margin: 0 };

function Fact({
  icon,
  tone,
  children,
}: {
  icon: ReactNode;
  tone?: "danger" | "warning";
  children: ReactNode;
}) {
  const color =
    tone === "danger"
      ? "var(--dg-color-danger-text)"
      : tone === "warning"
        ? "var(--dg-color-status-warning-text)"
        : "var(--dg-color-text-secondary)";
  return (
    <p style={{ ...LINE, alignItems: "flex-start", color, display: "flex", gap: 8 }}>
      <span aria-hidden style={{ display: "flex", flexShrink: 0, paddingTop: 2 }}>
        {icon}
      </span>
      <span>{children}</span>
    </p>
  );
}

/** One person's day: the work, its hours, why it is red, and the rest before it. */
function DayCardBody({
  name,
  day,
  week,
  detail,
}: {
  name: string;
  day: DayHours;
  week: WeekHours;
  detail: DayDetail | undefined;
}) {
  const limit = describeDayLimit(day, week);
  const shortRest = isShortRest(detail);
  const hasShifts = detail != null && detail.shifts.length > 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 12 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={{ color: "var(--dg-color-text-muted)", fontSize: 12 }}>
          {formatDayName(day.date)}
          {detail?.isDraft ? " · Draft" : ""}
        </span>
        <span style={{ fontSize: "var(--dg-fs-label)", fontWeight: 700 }}>{name}</span>
      </div>
      {hasShifts ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {detail.shifts.map((shift, index) => (
            <div
              key={`${shift.name}-${index}`}
              style={{ display: "flex", flexDirection: "column" }}
            >
              <span style={{ ...LINE, fontWeight: 600 }}>
                {[shift.name, shift.jobName !== shift.name ? shift.jobName : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {shift.time ? (
                <span
                  className="dg-tabular-nums"
                  style={{ ...LINE, color: "var(--dg-color-text-muted)" }}
                >
                  {shift.time}
                </span>
              ) : null}
            </div>
          ))}
          {[detail.area, detail.absence].filter(Boolean).map((line) => (
            <span key={line} style={{ ...LINE, color: "var(--dg-color-text-muted)" }}>
              {line}
            </span>
          ))}
        </div>
      ) : (
        <span style={{ ...LINE, color: "var(--dg-color-text-muted)" }}>
          {detail?.absence ?? "Not scheduled"}
        </span>
      )}
      <div
        className="dg-tabular-nums"
        style={{
          borderTop: "1px solid var(--dg-color-border-light)",
          display: "flex",
          flexDirection: "column",
          gap: 6,
          paddingTop: 10,
        }}
      >
        <Fact icon={<Clock size={14} />}>
          {day.hours
            ? `${formatShortHours(day.hours)} this day, ${formatShortHours(day.soFar)} in the week so far`
            : day.worked
              ? `No set hours this day, ${formatShortHours(day.soFar)} in the week so far`
              : `${formatShortHours(day.soFar)} in the week so far`}
        </Fact>
        {limit ? (
          <Fact icon={<TriangleAlert size={14} />} tone="danger">
            {limit}
          </Fact>
        ) : null}
        {detail?.restBefore != null && detail.restWords ? (
          <Fact icon={<Moon size={14} />} tone={shortRest ? "warning" : undefined}>
            {`${formatShortHours(detail.restBefore)} rest before${shortRest ? `, under ${SHORT_REST_HOURS}h` : ""}: ${detail.restWords.ended}.`}
          </Fact>
        ) : null}
      </div>
    </div>
  );
}

/** A day's square: a card of the day on hover or focus, the day on the Schedule on click. */
export function DaySquareLink({
  name,
  day,
  week,
  detail,
  children,
  style,
}: {
  name: string;
  day: DayHours;
  week: WeekHours;
  detail: DayDetail | undefined;
  children: ReactNode;
  style: CSSProperties;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const anchor = useRef<HTMLAnchorElement | null>(null);
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <Link
        ref={anchor}
        href={scheduleDayHref(day.date)}
        aria-label={describeDaySquare(day, week, detail)}
        className="dg-tabular-nums"
        data-testid="hours-day"
        onMouseEnter={() => setIsOpen(true)}
        onMouseLeave={() => setIsOpen(false)}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        style={{ textDecoration: "none", ...style }}
      >
        {children}
      </Link>
      {isOpen && anchor.current ? (
        <PopoverContent
          anchor={anchor}
          collisionPadding={12}
          positionMethod="fixed"
          side="top"
          card
          // Read, never used: opening it must not take focus from the square.
          initialFocus={false}
          finalFocus={false}
          data-testid="hours-day-card"
          style={{
            borderRadius: "var(--dg-radius-md)",
            color: "var(--dg-color-text-primary)",
            display: "block",
            maxWidth: "calc(100vw - 32px)",
            padding: 0,
            pointerEvents: "none",
            width: 280,
          }}
        >
          <DayCardBody name={name} day={day} week={week} detail={detail} />
        </PopoverContent>
      ) : null}
    </Popover>
  );
}

/** The period's broken limits and short turnarounds, worst first, each opening its day. */
export function NeedsALook({
  findings,
  nameOf,
}: {
  findings: readonly HoursFinding[];
  nameOf: (empId: string) => string;
}) {
  if (findings.length === 0) return null;
  return (
    <div data-testid="hours-needs-a-look" style={{ paddingBottom: 12 }}>
      <h3
        style={{
          color: "var(--dg-color-text-subtle)",
          fontSize: 12,
          fontWeight: 600,
          margin: "0 0 2px",
        }}
      >
        Needs a look
      </h3>
      <RowList>
        {findings.map((finding) => {
          const name = nameOf(finding.empId);
          return (
            <TileRow
              key={`${finding.empId}-${finding.kind}-${finding.date}`}
              lead={
                <IconTile tone={finding.kind === "limit" ? "red" : "amber"}>
                  {finding.kind === "limit" ? <TriangleAlert size={17} /> : <Moon size={17} />}
                </IconTile>
              }
              title={
                <>
                  {name}
                  <span style={{ color: "var(--dg-color-text-secondary)", fontWeight: 500 }}>
                    {` · ${finding.headline}`}
                  </span>
                </>
              }
              meta={finding.detail}
              href={scheduleDayHref(finding.date)}
              ariaLabel={`${name}, ${finding.headline}, ${finding.detail}`}
            />
          );
        })}
      </RowList>
    </div>
  );
}
