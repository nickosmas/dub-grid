"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Button } from "@/components/Button";
import { Hint, MaybeHint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { OverflowHint, useIsOverflowing } from "@/components/ui/overflow-hint";
import { addDays, cn } from "@/lib/utils";
import { dayMarkClass } from "./day-mark";
import { clearDisabledHint, outOfRangeDayHint } from "./date-picker-hints";

const CALENDAR_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
});
const FIELD_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});
const DAY_ARIA_FORMATTER = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseLocalDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function shiftMonth(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1);
}

function buildCalendarDays(month: Date): Date[] {
  const firstOfMonth = startOfMonth(month);
  const gridStart = addDays(firstOfMonth, -firstOfMonth.getDay());
  return Array.from({ length: 42 }, (_, index) => addDays(gridStart, index));
}

export interface CalendarDatePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  minDate?: string | null;
  /** The last day that can be picked (YYYY-MM-DD). */
  maxDate?: string | null;
  disabled?: boolean;
  allowClear?: boolean;
  style?: React.CSSProperties;
  /** Replaces the formatted date on the trigger, e.g. the period a view shows. */
  triggerLabel?: string;
  /** Centers the trigger text and drops its chevron, for use as a heading. */
  triggerVariant?: "field" | "inline";
}

export default function CalendarDatePicker({
  id,
  value,
  onChange,
  label,
  placeholder = "No date selected",
  minDate = null,
  maxDate = null,
  disabled = false,
  allowClear = false,
  style,
  triggerLabel: triggerLabelOverride,
  triggerVariant = "field",
}: CalendarDatePickerProps) {
  const selectedDate = useMemo(() => (value ? parseLocalDate(value) : null), [value]);
  const minSelectableDate = useMemo(() => (minDate ? parseLocalDate(minDate) : null), [minDate]);
  const todayKey = formatLocalDate(new Date());

  const [open, setOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState<Date>(() =>
    startOfMonth(selectedDate ?? minSelectableDate ?? new Date()),
  );

  const triggerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setVisibleMonth(startOfMonth(selectedDate ?? minSelectableDate ?? new Date()));
  }, [minSelectableDate, open, selectedDate]);

  const calendarDays = useMemo(() => buildCalendarDays(visibleMonth), [visibleMonth]);

  const hasSelection = Boolean(selectedDate);
  const triggerLabel =
    triggerLabelOverride ??
    (selectedDate ? FIELD_DATE_FORMATTER.format(selectedDate) : placeholder);

  const [triggerTextRef, triggerTruncated] = useIsOverflowing<HTMLSpanElement>(triggerLabel);
  const clearHint = clearDisabledHint({ allowClear, hasSelection, range: false });

  const pickDay = (dateKey: string) => {
    onChange(dateKey);
    setOpen(false);
  };
  const isInline = triggerVariant === "inline";

  return (
    <>
      <div ref={triggerRef} style={{ display: "inline-block", width: "100%", ...style }}>
        <OverflowHint content={triggerLabel} overflowing={triggerTruncated}>
          <Button
            id={id}
            type="button"
            aria-label={label}
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-disabled={disabled || undefined}
            onClick={() => {
              if (disabled) return;
              setOpen((current) => !current);
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: isInline ? 10 : 8,
              width: "100%",
              ...(isInline
                ? { minHeight: "var(--dg-toolbar-h)", padding: "10px 12px", fontSize: 13 }
                : // Sized like CustomSelect, so a date sits level with the selects beside it.
                  {
                    height: "var(--dg-toolbar-h)",
                    padding: "0 10px 0 12px",
                    fontSize: "var(--dg-type-control-size)",
                  }),
              background: disabled ? "transparent" : "var(--dg-color-field)",
              border: "1px solid var(--dg-color-border)",
              borderRadius: "var(--dg-btn-radius)",
              fontWeight: 500,
              color: hasSelection
                ? isInline
                  ? "var(--dg-color-text-secondary)"
                  : "var(--dg-type-control-color)"
                : "var(--dg-color-text-subtle)",
              cursor: disabled ? "not-allowed" : "pointer",
              fontFamily: "inherit",
              textAlign: isInline ? "center" : "left",
              transition: "box-shadow 150ms ease",
              boxShadow: open ? "0 0 0 3px rgba(59,130,246,0.15)" : undefined,
              borderColor: open ? "var(--dg-color-border-focus)" : "var(--dg-color-border)",
              opacity: disabled ? 0.5 : 1,
            }}
          >
            <CalendarDays
              size={15}
              style={{
                color: hasSelection ? "var(--dg-color-text-muted)" : "var(--dg-color-text-faint)",
                flexShrink: 0,
              }}
            />
            <span
              ref={triggerTextRef}
              style={{
                flex: 1,
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {triggerLabel}
            </span>
            {isInline ? null : (
              <ChevronDown
                size={12}
                strokeWidth={2.5}
                style={{
                  color: "var(--dg-color-text-faint)",
                  flexShrink: 0,
                  transition: "transform 150ms ease",
                  transform: open ? "rotate(180deg)" : "rotate(0deg)",
                }}
              />
            )}
          </Button>
        </OverflowHint>
      </div>

      {open && !disabled ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverContent
            anchor={triggerRef}
            side="bottom"
            align="start"
            sideOffset={6}
            positionMethod="fixed"
            collisionPadding={12}
            collisionAvoidance={{
              side: "flip",
              align: "shift",
              fallbackAxisSide: "none",
            }}
            initialFocus={false}
            className="dg-menu"
            style={{
              padding: 12,
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
              gap: 10,
              width: "min(max(var(--anchor-width), 320px), calc(100vw - 24px))",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div
                style={{
                  fontSize: "var(--dg-fs-label)",
                  fontWeight: 600,
                  color: "var(--dg-color-text-primary)",
                }}
              >
                {MONTH_FORMATTER.format(visibleMonth)}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <Hint content={hint("Previous month")}>
                  <Button
                    type="button"
                    onClick={() => setVisibleMonth((current) => shiftMonth(current, -1))}
                    className="dg-menu-item"
                    aria-label={`Show ${MONTH_FORMATTER.format(shiftMonth(visibleMonth, -1))}`}
                    style={{
                      width: 32,
                      height: 32,
                      padding: 0,
                      justifyContent: "center",
                    }}
                  >
                    <ChevronLeft size={16} />
                  </Button>
                </Hint>
                <Hint content={hint("Next month")}>
                  <Button
                    type="button"
                    onClick={() => setVisibleMonth((current) => shiftMonth(current, 1))}
                    className="dg-menu-item"
                    aria-label={`Show ${MONTH_FORMATTER.format(shiftMonth(visibleMonth, 1))}`}
                    style={{
                      width: 32,
                      height: 32,
                      padding: 0,
                      justifyContent: "center",
                    }}
                  >
                    <ChevronRight size={16} />
                  </Button>
                </Hint>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1">
              {CALENDAR_WEEKDAYS.map((weekday) => (
                <div
                  key={weekday}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    height: 28,
                    fontSize: 10,
                    fontWeight: 600,
                    color: "var(--dg-color-text-subtle)",
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                  }}
                >
                  {weekday}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1" aria-label={`${label} calendar`}>
              {calendarDays.map((day) => {
                const dateKey = formatLocalDate(day);
                const isSelected = value === dateKey;
                const isToday = dateKey === todayKey;
                const isCurrentMonth = day.getMonth() === visibleMonth.getMonth();
                const outOfRange = isSelected ? null : outOfRangeDayHint(dateKey, minDate, maxDate);
                const isDisabled = outOfRange !== null;

                return (
                  <MaybeHint key={dateKey} content={outOfRange}>
                    <Button
                      type="button"
                      onClick={() => pickDay(dateKey)}
                      disabled={isDisabled}
                      aria-label={`${isSelected ? "Selected " : "Choose "}${DAY_ARIA_FORMATTER.format(day)}`}
                      className={cn(
                        "mx-auto flex size-9 items-center justify-center rounded-full text-[12px] transition-colors",
                        dayMarkClass({ isSelected, isToday, isDisabled, isCurrentMonth }),
                      )}
                    >
                      {day.getDate()}
                    </Button>
                  </MaybeHint>
                );
              })}
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                paddingTop: 10,
                borderTop: "1px solid var(--dg-color-border-light)",
              }}
            >
              <MaybeHint content={clearHint}>
                <Button
                  type="button"
                  className="dg-btn dg-btn-secondary"
                  onClick={() => {
                    onChange("");
                    setOpen(false);
                  }}
                  disabled={clearHint !== null}
                  style={{ fontSize: "var(--dg-fs-caption)", padding: "6px 10px" }}
                >
                  Clear
                </Button>
              </MaybeHint>
              <Button
                type="button"
                className="dg-btn dg-btn-secondary"
                onClick={() => setOpen(false)}
                style={{ fontSize: "var(--dg-fs-caption)", padding: "6px 10px" }}
              >
                Close
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      ) : null}
    </>
  );
}
