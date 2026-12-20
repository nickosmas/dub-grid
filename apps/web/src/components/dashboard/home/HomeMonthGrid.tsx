"use client";

import type { CSSProperties } from "react";
import {
  NoteDots,
  overlayNoteDotsWidth,
  splitNoteMarks,
} from "@/components/schedule-grid/noteDots";
import type { IndicatorType } from "@/types";
import { TruncationHint } from "@/components/ui/truncation-hint";
import type { HomeMonthCard, HomeMonthWeek } from "./homeMonthModel";

const NOTE_DOT_SIZE = 6;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const line: CSSProperties = {
  fontSize: 12,
  lineHeight: "15px",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

function MonthCard({
  card,
  indicatorTypes,
  isDark,
}: {
  card: HomeMonthCard;
  indicatorTypes: IndicatorType[];
  isDark: boolean;
}) {
  const dotsRoom = card.noteMarks.length
    ? overlayNoteDotsWidth(splitNoteMarks(card.noteMarks).shown.length, NOTE_DOT_SIZE)
    : 0;
  return (
    <div
      style={{
        background: card.fill,
        borderRadius: 6,
        color: card.ink,
        minWidth: 0,
        padding: "4px 6px 5px",
        paddingRight: dotsRoom ? 6 + dotsRoom : undefined,
        position: "relative",
      }}
    >
      <div style={{ ...line, alignItems: "center", display: "flex", fontWeight: 600, gap: 4 }}>
        <TruncationHint content={card.title}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{card.title}</span>
        </TruncationHint>
      </div>
      {card.time ? (
        <TruncationHint content={card.time}>
          <div className="dg-tabular-nums" style={line}>
            {card.time}
          </div>
        </TruncationHint>
      ) : null}
      {card.detail ? (
        <TruncationHint content={card.detail}>
          <div style={line}>{card.detail}</div>
        </TruncationHint>
      ) : null}
      <NoteDots
        marks={card.noteMarks}
        indicatorTypes={indicatorTypes}
        placement="overlay"
        rimColor={card.ink}
        isDark={isDark}
        dotSize={NOTE_DOT_SIZE}
      />
    </div>
  );
}

/** The Home's Month (61f): the month as the open iPhone Duo shows it, a day opening its card. */
export default function HomeMonthGrid({
  title,
  year,
  weeks,
  indicatorTypes,
  isDark,
  onPickDay,
  style,
}: {
  title: string;
  year: string;
  weeks: readonly HomeMonthWeek[];
  indicatorTypes: IndicatorType[];
  isDark: boolean;
  onPickDay: (dateKey: string) => void;
  style?: CSSProperties;
}) {
  return (
    <section
      aria-label={`Your schedule for ${title} ${year}`}
      data-testid="home-month-grid"
      style={{
        background: "var(--dg-color-surface)",
        border: "1px solid var(--dg-color-border)",
        borderRadius: 16,
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        overflow: "hidden",
        ...style,
      }}
    >
      <div style={{ alignItems: "center", display: "flex", gap: 14, padding: "14px 18px" }}>
        <h2
          style={{
            color: "var(--dg-color-text-primary)",
            fontSize: 20,
            fontWeight: 600,
            margin: 0,
          }}
        >
          {title}{" "}
          <span style={{ color: "var(--dg-color-text-subtle)", fontWeight: 500 }}>{year}</span>
        </h2>
      </div>
      <div
        aria-hidden
        style={{
          borderBottom: "1px solid var(--dg-color-border)",
          borderTop: "1px solid var(--dg-color-border)",
          display: "grid",
          gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
          padding: "6px 0",
        }}
      >
        {WEEKDAYS.map((day, index) => (
          <div
            key={day}
            style={{
              color:
                index === 0 || index === 6
                  ? "var(--dg-color-text-subtle)"
                  : "var(--dg-color-text-muted)",
              fontSize: 12,
              fontWeight: 600,
              paddingLeft: 10,
            }}
          >
            {day}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flex: 1, flexDirection: "column", minHeight: 0 }}>
        {weeks.map((week, weekIndex) => (
          <div
            key={week.key}
            style={{
              borderTop: weekIndex === 0 ? "none" : "1px solid var(--dg-color-border)",
              display: "grid",
              flex: "1 1 0",
              gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
              minHeight: 112,
            }}
          >
            {week.cells.map((cell, cellIndex) => {
              const inMonth = cell.days.some((day) => day.inMonth);
              return (
                <button
                  key={cell.key}
                  type="button"
                  disabled={!inMonth}
                  aria-label={[
                    cell.days.map((day) => day.dateKey).join(" to "),
                    ...cell.cards.map((card) => card.title),
                  ].join(", ")}
                  onClick={() => onPickDay(cell.days[0].dateKey)}
                  style={{
                    background: inMonth ? "transparent" : "var(--dg-color-bg-secondary)",
                    border: "none",
                    borderLeft: cellIndex === 0 ? "none" : "1px solid var(--dg-color-border)",
                    color: "inherit",
                    cursor: inMonth ? "pointer" : "default",
                    display: "flex",
                    flexDirection: "column",
                    font: "inherit",
                    gap: 4,
                    gridColumn: `span ${cell.span}`,
                    minWidth: 0,
                    overflow: "hidden",
                    padding: "5px 5px 6px",
                    textAlign: "left",
                  }}
                >
                  <span
                    style={{
                      display: "grid",
                      gridTemplateColumns: `repeat(${cell.days.length}, minmax(0, 1fr))`,
                      width: "100%",
                    }}
                  >
                    {cell.days.map((day) => {
                      // Today is a circle around its number alone; on the 1st
                      // the month sits beside it.
                      const number = day.label.split(" ").at(-1) ?? day.label;
                      const month =
                        day.label.length > number.length ? day.label.slice(0, -number.length) : "";
                      return (
                        <span
                          key={day.dateKey}
                          className="dg-tabular-nums"
                          style={{
                            alignItems: "center",
                            color: !day.inMonth
                              ? "var(--dg-color-text-faint)"
                              : day.isWeekend
                                ? "var(--dg-color-text-subtle)"
                                : "var(--dg-color-text-primary)",
                            display: "flex",
                            fontSize: 12,
                            fontWeight: day.label.length > 2 ? 600 : 500,
                            height: 22,
                            padding: day.isToday ? 0 : "0 4px",
                          }}
                        >
                          {day.isToday && month ? (
                            <span style={{ paddingLeft: 4, whiteSpace: "pre" }}>{month}</span>
                          ) : null}
                          {day.isToday ? (
                            <span
                              style={{
                                alignItems: "center",
                                background: "var(--dg-color-today)",
                                borderRadius: "50%",
                                color: "var(--dg-color-on-today)",
                                display: "inline-flex",
                                flexShrink: 0,
                                fontWeight: 700,
                                height: 22,
                                justifyContent: "center",
                                width: 22,
                              }}
                            >
                              {number}
                            </span>
                          ) : (
                            day.label
                          )}
                        </span>
                      );
                    })}
                  </span>
                  {cell.cards.map((card) => (
                    <MonthCard
                      key={card.key}
                      card={card}
                      indicatorTypes={indicatorTypes}
                      isDark={isDark}
                    />
                  ))}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
