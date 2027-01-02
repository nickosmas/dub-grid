"use client";

import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/Button";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { fmt12h, parseTo12h, to24h } from "@/lib/utils";

const HOURS = ["12", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"];
const MINUTES = ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"];

/** One time of day in one field. Its menu picks the hour, the minutes and AM or PM. */
export function TimeOfDaySelect({
  label,
  value,
  onChange,
  disabled,
}: {
  /** What the time is, such as "Day Shift starts". */
  label: string;
  value: string | null;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const { hour, minute, period } = parseTo12h(value);
  const text = value ? fmt12h(value) : "Not set";
  const minutes = MINUTES.includes(minute) ? MINUTES : [...MINUTES, minute].sort();

  const group = (
    name: string,
    choices: readonly string[],
    chosen: string,
    pick: (choice: string) => string,
  ) => (
    <div role="group" aria-label={name} className="dg-time-menu-group">
      {choices.map((choice) => (
        <Button
          key={choice}
          type="button"
          aria-pressed={value != null && choice === chosen}
          onClick={() => onChange(pick(choice))}
          className="dg-time-menu-choice"
        >
          {choice}
        </Button>
      ))}
    </div>
  );

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${text}`}
        onClick={() => setOpen((current) => !current)}
        className="dg-job-field-button"
      >
        <span className="dg-job-field-button-label">{text}</span>
        <ChevronDown size={14} aria-hidden="true" className="dg-job-field-button-chevron" />
      </Button>
      {open ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverContent
            role="dialog"
            aria-label={label}
            anchor={triggerRef}
            side="bottom"
            align="start"
            sideOffset={6}
            positionMethod="fixed"
            collisionPadding={12}
            className="dg-time-menu"
          >
            {group("Hour", HOURS, hour, (next) => to24h(next, minute, period))}
            {group("Minutes", minutes, minute, (next) => to24h(hour, next, period))}
            {group("AM or PM", ["AM", "PM"], period, (next) =>
              to24h(hour, minute, next as "AM" | "PM"),
            )}
          </PopoverContent>
        </Popover>
      ) : null}
    </>
  );
}
