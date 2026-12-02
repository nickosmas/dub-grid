"use client";

import type { CSSProperties } from "react";
import type { HomeMonthCard, HomeMonthWeek } from "./homeMonthModel";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const CHANGE_DOT: Record<NonNullable<HomeMonthCard["change"]>, string> = {
  modified: "var(--dg-color-warning)",
  new: "var(--dg-color-success)",
};

const line: CSSProperties = {
  fontSize: 12,
  lineHeight: "15px",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

function MonthCard({ card }: { card: HomeMonthCard }) {
  return (
    <div
      style={{
        background: card.fill,
        borderRadius: 6,
        color: card.ink,
        minWidth: 0,
        padding: "4px 6px 5px",
      }}
    >
      <div style={{ ...line, alignItems: "center", display: "flex", fontWeight: 600, gap: 4 }}>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{card.title}</span>
        {card.change ? (
          <span
            role="img"
            aria-label={card.change === "new" ? "New" : "Changed"}
            style={{
              background: CHANGE_DOT[card.change],
              borderRadius: 3,
              boxShadow: "0 0 0 1.5px var(--dg-color-surface)",
              flexShrink: 0,
              height: 6,
              width: 6,
            }}
          />
        ) : null}
      </div>
      {card.time ? (
        <div className="dg-tabular-nums" style={line}>
          {card.time}
        </div>
      ) : null}
      {card.detail ? <div style={line}>{card.detail}</div> : null}
    </div>
  );
}

/** The Home's Month (61f): the month as the open iPhone Duo shows it, a day opening its card. */
export default function HomeMonthGrid({
  title,
  year,
  weeks,
  onPickDay,
  style,
}: {
  title: string;
  year: string;
  weeks: readonly HomeMonthWeek[];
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
        <div
          style={{
            color: "var(--dg-color-text-muted)",
            display: "flex",
            fontSize: 12,
            gap: 14,
            marginLeft: "auto",
          }}
        >
          {(["modified", "new"] as const).map((kind) => (
            <span key={kind} style={{ alignItems: "center", display: "inline-flex", gap: 5 }}>
              <span
                aria-hidden
                style={{ background: CHANGE_DOT[kind], borderRadius: 4, height: 7, width: 7 }}
              />
              {kind === "new" ? "New or picked up" : "Changed"}
            </span>
          ))}
        </div>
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
                    {cell.days.map((day) => (
                      <span key={day.dateKey} style={{ display: "flex" }}>
                        <span
                          className="dg-tabular-nums"
                          style={{
                            alignItems: "center",
                            background: day.isToday ? "var(--dg-color-brand)" : "transparent",
                            borderRadius: 11,
                            color: day.isToday
                              ? "var(--dg-color-on-brand-text)"
                              : !day.inMonth
                                ? "var(--dg-color-text-faint)"
                                : day.isWeekend
                                  ? "var(--dg-color-text-subtle)"
                                  : "var(--dg-color-text-primary)",
                            display: "inline-flex",
                            fontSize: 12,
                            fontWeight: day.isToday || day.label.length > 2 ? 600 : 500,
                            height: 22,
                            padding: day.isToday ? "0 8px" : "0 4px",
                          }}
                        >
                          {day.label}
                        </span>
                      </span>
                    ))}
                  </span>
                  {cell.cards.map((card) => (
                    <MonthCard key={card.key} card={card} />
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
