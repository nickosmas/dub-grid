import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/Button";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";

/** Steps a schedule by its period. Today comes first, so appearing never moves the arrows. */
export function ScheduleStepper({
  label,
  noun,
  isCurrent,
  onStep,
  onToday,
}: {
  label: string;
  /** What the arrows step by: "month" or "period". */
  noun: string;
  isCurrent: boolean;
  onStep: (step: -1 | 1) => void;
  onToday: () => void;
}) {
  const arrow = (step: -1 | 1) => {
    const name = `${step < 0 ? "Previous" : "Next"} ${noun}`;
    const Icon = step < 0 ? ChevronLeft : ChevronRight;
    return (
      <Hint content={hint(name)}>
        <Button
          type="button"
          className="dg-btn dg-btn-secondary dg-btn-icon"
          aria-label={name}
          onClick={() => onStep(step)}
        >
          <Icon className="h-4 w-4" aria-hidden />
        </Button>
      </Hint>
    );
  };
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Period">
      {isCurrent ? null : (
        <Button type="button" className="dg-btn dg-btn-secondary dg-btn-sm" onClick={onToday}>
          Today
        </Button>
      )}
      <div className="flex items-center gap-1">
        {arrow(-1)}
        <span
          className="dg-tabular-nums min-w-[136px] px-1 text-center text-[14px] font-semibold text-[var(--dg-color-text-primary)]"
          aria-live="polite"
        >
          {label}
        </span>
        {arrow(1)}
      </div>
    </div>
  );
}
