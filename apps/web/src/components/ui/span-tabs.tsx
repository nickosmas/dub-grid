"use client";

import { Button } from "@/components/Button";
import { NumericBadge } from "@/components/ui/numeric-badge";
import { TruncationHint } from "@/components/ui/truncation-hint";

export interface SpanTabItem<T extends string> {
  value: T;
  label: string;
  /** Something waiting there, shown as a count after the label. */
  count?: number;
  /** What the count means to a screen reader; "N waiting" by default. */
  countLabel?: string;
  /** The largest count shown in full before it reads "N+"; the badge's own cap by default. */
  countMax?: number;
  disabled?: boolean;
}

/**
 * The segmented control: one choice among a few views, filters or answers.
 * The sections of a page are `UnderlineTabs` instead.
 */
export function SpanTabs<T extends string>({
  items,
  value,
  onChange,
  "aria-label": ariaLabel,
  className = "",
}: {
  items: SpanTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  "aria-label": string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`dg-span-tabs dg-span-tabs--light ${className}`.trim()}
    >
      {items.map((item) => {
        const isActive = value === item.value;
        return (
          <Button
            key={item.value}
            type="button"
            aria-pressed={isActive}
            disabled={item.disabled}
            onClick={() => onChange(item.value)}
            className={`dg-span-tab${isActive ? " active" : ""}`}
          >
            <TruncationHint content={item.label}>
              <span className="dg-span-tab-label">{item.label}</span>
            </TruncationHint>
            {item.count ? (
              <NumericBadge
                count={item.count}
                max={item.countMax}
                tone="label"
                label={item.countLabel ?? `${item.count} waiting`}
                className="dg-span-tab-count"
              />
            ) : null}
          </Button>
        );
      })}
    </div>
  );
}
