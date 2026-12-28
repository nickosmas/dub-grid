"use client";

import { useMemo, type ReactNode } from "react";
import { addDaysToIsoDate } from "@dubgrid/schedule-core";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { DAY_LABELS } from "@/lib/constants";

export interface MonthGridPill {
  key: string;
  name: string;
  /** The quieter lines under the name. */
  lines: string[];
  /** What the hover says after the name and lines. */
  more?: string[];
  background: string;
  border: string;
  text: string;
}

const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/** "October 2026" for "2026-10". */
export function monthLabel(month: string): string {
  return MONTH.format(new Date(`${month}-01T00:00:00Z`));
}

/** The month so many after this one, as "2026-10". */
export function stepMonth(month: string, delta: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** The Sunday-to-Saturday weeks that cover a month, as ISO days. */
export function monthWeeks(month: string): string[][] {
  const first = `${month}-01`;
  const [year, monthNumber] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
  const start = addDaysToIsoDate(first, -new Date(`${first}T00:00:00Z`).getUTCDay());
  const weeks: string[][] = [];
  for (let day = start; day <= last; day = addDaysToIsoDate(day, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, index) => addDaysToIsoDate(day, index)));
  }
  return weeks;
}

/** A month of one person's days, each holding its shifts as cards in their own colors. */
export function MonthGrid({
  month,
  today,
  pillsFor,
  isDimmed = () => false,
  extraFor,
}: {
  month: string;
  today: string;
  pillsFor: (day: string) => MonthGridPill[];
  isDimmed?: (day: string) => boolean;
  /** Anything else a day in the month holds, under its cards. */
  extraFor?: (day: string) => ReactNode;
}) {
  const weeks = useMemo(() => monthWeeks(month), [month]);
  return (
    <div
      className="min-w-[700px] overflow-hidden rounded-[var(--dg-radius-xl)] border border-[var(--dg-color-border)]"
      role="grid"
      aria-label={monthLabel(month)}
    >
      <div role="row" className="grid grid-cols-7 border-b border-[var(--dg-color-border)] py-1.5">
        {DAY_LABELS.map((label) => (
          <div
            key={label}
            role="columnheader"
            className="pl-2.5 text-[12px] font-semibold text-[var(--dg-color-text-muted)]"
          >
            {label}
          </div>
        ))}
      </div>
      {weeks.map((week, weekIndex) => (
        <div
          key={week[0]}
          role="row"
          className={`grid grid-cols-7 ${weekIndex > 0 ? "border-t border-[var(--dg-color-border)]" : ""}`}
        >
          {week.map((day, dayIndex) => {
            const inMonth = day.slice(0, 7) === month;
            const pills = inMonth ? pillsFor(day) : [];
            const isToday = day === today;
            return (
              <div
                key={day}
                role="gridcell"
                aria-label={day}
                className={`min-h-[92px] min-w-0 p-1.5 ${
                  dayIndex > 0 ? "border-l border-[var(--dg-color-border)]" : ""
                } ${inMonth ? "bg-[var(--dg-color-surface)]" : "bg-[var(--dg-color-bg-secondary)]"}`}
              >
                {/* Dims what the day holds, not its lines, so the grid stays even. */}
                <div
                  className={`flex flex-col gap-1 ${inMonth && isDimmed(day) ? "opacity-50" : ""}`}
                >
                  <span
                    className={`dg-tabular-nums inline-flex h-6 w-6 items-center justify-center self-start rounded-full text-[12px] font-semibold ${
                      isToday
                        ? "font-bold text-[var(--dg-color-today)]"
                        : inMonth
                          ? "text-[var(--dg-color-text-primary)]"
                          : "text-[var(--dg-color-text-faint)]"
                    }`}
                  >
                    {Number(day.slice(8))}
                  </span>
                  {pills.map((pill) => (
                    <Hint
                      key={pill.key}
                      content={[
                        hint([pill.name, ...pill.lines].join(", ")),
                        ...(pill.more ?? []).map(hint),
                      ]}
                    >
                      <div
                        data-calendar-pill=""
                        // One size for every card, with room for three lines, so a
                        // month reads as an even grid.
                        className="box-border flex h-13 flex-col justify-center rounded-[var(--dg-radius-sm)] px-1.5 leading-[1.25]"
                        style={{
                          background: pill.background,
                          border: pill.border,
                          color: pill.text,
                        }}
                      >
                        <div className="truncate text-[length:var(--dg-type-badge-size)] font-semibold">
                          {pill.name}
                        </div>
                        {pill.lines.slice(0, 2).map((line) => (
                          <div
                            key={line}
                            className="truncate text-[length:var(--dg-type-metadata-size)] font-medium"
                          >
                            {line}
                          </div>
                        ))}
                      </div>
                    </Hint>
                  ))}
                  {inMonth ? extraFor?.(day) : null}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
