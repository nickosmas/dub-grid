import type { FocusArea, ShiftDisplayMode } from "@/types";
import type { ScheduleSpan } from "@/lib/schedule-view";
import { defaultPrintChoice, printDateChoices } from "@/components/print-dates";
import { PRINT_FONT_SIZES } from "@/components/print-font-sizes";
import type { PrintPaperKey } from "@/components/print-pages";

export interface PrintConfig {
  fontSize: number;
  selectedFocusAreas: string[];
  spanWeeks: 1 | 2;
  /** The first day of each period printed (YYYY-MM-DD), one after another. */
  starts: string[];
  paper: PrintPaperKey;
  /** Black and white tells everything apart without color. */
  color: "color" | "mono";
}

/** What printing starts from: the last choices made, then what is on screen. */
export function startingPrintConfig({
  focusAreas,
  viewSpan,
  viewStart,
  payPeriodStartDate = null,
  todayKey,
  last = null,
  shiftDisplayMode = "code",
}: {
  focusAreas: readonly Pick<FocusArea, "name">[];
  viewSpan: ScheduleSpan;
  /** The first day of the period on screen. */
  viewStart: Date;
  payPeriodStartDate?: string | null;
  todayKey?: string;
  last?: PrintConfig | null;
  shiftDisplayMode?: ShiftDisplayMode;
}): PrintConfig {
  // Spelled-out shift names only fit a week's columns on one page.
  const spanWeeks = shiftDisplayMode === "name" ? 1 : (last?.spanWeeks ?? (viewSpan === 1 ? 1 : 2));
  const choices = printDateChoices({ viewSpan, viewStart, spanWeeks, payPeriodStartDate });
  const chosen =
    choices.find((choice) => choice.starts.join() === last?.starts.join()) ??
    defaultPrintChoice(choices, spanWeeks, todayKey);
  // Areas renamed or archived since would print nothing.
  const lastAreas = last?.selectedFocusAreas.filter((name) =>
    focusAreas.some((area) => area.name === name),
  );
  return {
    fontSize:
      last?.fontSize ??
      (PRINT_FONT_SIZES.find((size) => size.key === "medium") ?? PRINT_FONT_SIZES[0]).value,
    selectedFocusAreas: lastAreas?.length ? lastAreas : focusAreas.map((area) => area.name),
    spanWeeks,
    starts: chosen.starts,
    paper: last?.paper ?? "letter",
    color: last?.color ?? "color",
  };
}
