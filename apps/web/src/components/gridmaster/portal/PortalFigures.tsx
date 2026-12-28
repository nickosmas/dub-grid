"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/Button";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { cn } from "@/lib/utils";

/** A named part of a page, with a way to all of it at the right. */
export function PortalSection({
  title,
  detail,
  action,
  children,
}: {
  title: string;
  detail?: string;
  action?: { label: string; onClick: () => void };
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="min-w-0">
      <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
          <h2 className="m-0 text-[15px] font-semibold text-[var(--dg-color-text-primary)]">
            {title}
          </h2>
          {detail ? (
            <span className="text-[13px] text-[var(--dg-color-text-muted)]">{detail}</span>
          ) : null}
        </div>
        {action ? (
          <Button className="dg-btn dg-btn-ghost dg-btn-sm -mr-2 shrink-0" onClick={action.onClick}>
            {action.label}
          </Button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export interface KeyFigure {
  label: string;
  /** Undefined while it loads, null when it couldn't be read. */
  value: string | null | undefined;
  detail?: string;
  onOpen?: () => void;
}

/** The few numbers a page leads with, side by side. */
export function KeyFigures({ items }: { items: KeyFigure[] }) {
  return (
    <div
      className={cn(
        "grid gap-px overflow-hidden rounded-[var(--dg-radius-lg)] border border-[var(--dg-color-border)] bg-[var(--dg-color-border-light)]",
        items.length === 3 ? "sm:grid-cols-3" : "grid-cols-2 xl:grid-cols-4",
      )}
    >
      {items.map((item) => {
        const content = (
          <>
            <span className="block text-[13px] text-[var(--dg-color-text-muted)]">
              {item.label}
            </span>
            {item.value === undefined ? (
              <span aria-label="Loading" className="dg-skeleton my-1.5 block h-5 w-20" />
            ) : (
              <span className="dg-tabular-nums block text-[22px] leading-8 font-semibold text-[var(--dg-color-text-primary)]">
                {item.value ?? "Not loaded"}
              </span>
            )}
            {item.detail ? (
              <span className="dg-tabular-nums block text-[13px] text-[var(--dg-color-text-muted)]">
                {item.detail}
              </span>
            ) : null}
          </>
        );
        const box =
          "flex h-full flex-col items-start justify-start bg-[var(--dg-color-surface)] px-4 py-3 text-left font-normal whitespace-normal!";
        return item.onOpen ? (
          <Button
            key={item.label}
            className={cn(box, "cursor-pointer hover:bg-[var(--dg-color-bg-secondary)]")}
            onClick={item.onOpen}
          >
            {content}
          </Button>
        ) : (
          <div key={item.label} className={box}>
            {content}
          </div>
        );
      })}
    </div>
  );
}

export interface FigureLine {
  label: string;
  value: number | string;
  onOpen?: () => void;
}

/** A group of counts, each opening the list it counts. */
export function FigureGroup({ title, lines }: { title: string; lines: FigureLine[] }) {
  return (
    <div>
      <h3 className="m-0 border-b border-[var(--dg-color-border)] pb-1.5 text-[13px] font-semibold text-[var(--dg-color-text-primary)]">
        {title}
      </h3>
      <ul className="m-0 list-none p-0">
        {lines.map((line) => {
          const content = (
            <>
              <span className="text-[var(--dg-color-text-secondary)]">{line.label}</span>
              <span className="dg-tabular-nums font-medium text-[var(--dg-color-text-primary)]">
                {typeof line.value === "number" ? line.value.toLocaleString("en-US") : line.value}
              </span>
            </>
          );
          const row =
            "flex min-h-8 w-full items-center justify-between gap-3 text-left text-[14px]";
          return (
            <li key={line.label}>
              {line.onOpen ? (
                <Button className={cn(row, "cursor-pointer hover:underline")} onClick={line.onOpen}>
                  {content}
                </Button>
              ) : (
                <div className={row}>{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export interface ChartBar {
  /** The whole name of the bar: "Sat, Dec 26" or "December 2026". */
  label: string;
  /** What fits under it. */
  short: string;
  value: number;
}

/** The round number a chart's scale ends on, at or above its largest value. */
export function chartTop(values: readonly number[]): number {
  const max = Math.max(...values, 0);
  if (max === 0) return 4;
  const size = 10 ** Math.floor(Math.log10(max));
  const top = [1, 2, 4, 5, 8, 10].map((step) => step * size).find((step) => step >= max)!;
  // Counts have no halves, so a tiny scale still divides into whole numbers.
  return Math.max(top, 4);
}

/** One series of columns over time. The same numbers follow as a table for screen readers. */
export function BarChart({
  label,
  bars,
  format = (value) => value.toLocaleString("en-US"),
  height = 150,
}: {
  label: string;
  bars: ChartBar[];
  format?: (value: number) => string;
  height?: number;
}) {
  const top = chartTop(bars.map((bar) => bar.value));
  // With many bars, only some of the names under them fit.
  const every = bars.length > 12 ? Math.ceil(bars.length / 5) : bars.length > 7 ? 2 : 1;
  return (
    <figure className="m-0 rounded-[var(--dg-radius-lg)] border border-[var(--dg-color-border)] bg-[var(--dg-color-surface)] py-4 pr-6 pl-4">
      <div
        aria-hidden
        className="dg-tabular-nums flex text-[12px] text-[var(--dg-color-text-muted)]"
      >
        <div
          className="flex shrink-0 -translate-y-2 flex-col justify-between pr-2.5 text-right"
          style={{ height: height + 16 }}
        >
          {[top, top / 2, 0].map((value) => (
            <span key={value} className="leading-4">
              {format(value)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative" style={{ height }}>
            {[0, 50, 100].map((at) => (
              <span
                key={at}
                className="absolute inset-x-0 border-t border-[var(--dg-color-border-light)]"
                style={{ top: `${at}%` }}
              />
            ))}
            <div className="absolute inset-0 flex">
              {bars.map((bar) => (
                <Hint key={bar.label} content={hint(`${bar.label}: ${format(bar.value)}`)}>
                  <div className="group flex h-full min-w-0 flex-1 items-end justify-center">
                    <span
                      className="block w-[62%] max-w-9 rounded-t-[4px] bg-[var(--dg-color-brand)] group-hover:bg-[var(--dg-color-brand-hover)]"
                      style={{
                        height: bar.value === 0 ? 0 : `max(2px, ${(bar.value / top) * 100}%)`,
                      }}
                    />
                  </div>
                </Hint>
              ))}
            </div>
          </div>
          <div className="mt-1.5 flex">
            {bars.map((bar, index) => (
              <span key={bar.label} className="min-w-0 flex-1 text-center whitespace-nowrap">
                {(bars.length - 1 - index) % every === 0 ? bar.short : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <tbody>
          {bars.map((bar) => (
            <tr key={bar.label}>
              <th scope="row">{bar.label}</th>
              <td>{format(bar.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
