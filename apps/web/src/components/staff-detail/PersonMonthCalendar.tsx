"use client";

import { useMemo, useState } from "react";
import { useTheme } from "next-themes";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { sharedShiftFocusArea } from "@dubgrid/domain";
import { Button } from "@/components/Button";
import { MaybeHint } from "@/components/ui/hint";
import { DRAFT_BORDER_COLORS, FILLED_PILL_BORDER, resolveShiftPillColors } from "@/lib/colors";
import { absenceStripeFill } from "@/lib/absence-stripes";
import type { ShiftRecordLookups } from "@/lib/shift-records";
import type { AssignmentDefinition, ShiftMap } from "@/types";
import { MonthGrid, monthLabel, monthWeeks, stepMonth, type MonthGridPill } from "./MonthGrid";

export { monthWeeks };

interface PersonMonthCalendarProps {
  employeeId: string;
  /**
   * The period's shifts across `periodGridRange(range)`, so days around the
   * period show theirs too; undefined while they load.
   */
  shifts: ShiftMap | undefined;
  range: { startDate: string; endDate: string };
  today: string;
  lookups: ShiftRecordLookups;
}

/** "2026-10" for each month the range touches, in order. */
export function monthsInRange(range: { startDate: string; endDate: string }): string[] {
  const months: string[] = [];
  let [year, month] = range.startDate.split("-").map(Number);
  const [endYear, endMonth] = range.endDate.split("-").map(Number);
  while (year < endYear || (year === endYear && month <= endMonth)) {
    months.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

/**
 * Every day the calendar can show for a period: whole weeks around each month
 * the period touches. The page loads the period across these days, so the
 * calendar needs no load of its own (F-168).
 */
export function periodGridRange(range: { startDate: string; endDate: string }): {
  startDate: string;
  endDate: string;
} {
  const months = monthsInRange(range);
  const first = monthWeeks(months[0] ?? range.startDate.slice(0, 7));
  const last = monthWeeks(months.at(-1) ?? range.endDate.slice(0, 7));
  return {
    startDate: first[0]?.[0] ?? range.startDate,
    endDate: last.at(-1)?.[6] ?? range.endDate,
  };
}

/** One person's period as a month calendar, in the schedule's own colors. */
export function PersonMonthCalendar({
  employeeId,
  shifts,
  range,
  today,
  lookups,
}: PersonMonthCalendarProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const periodMonths = useMemo(() => monthsInRange(range), [range]);
  const todayMonth = today.slice(0, 7);
  const [picked, setPicked] = useState<{ range: typeof range; month: string } | null>(null);
  // A new period starts on the month holding today, or the period's last month.
  const defaultMonth = periodMonths.includes(todayMonth) ? todayMonth : periodMonths.at(-1);
  const month = picked && picked.range === range ? picked.month : defaultMonth;
  const step = (delta: number) => {
    if (!month) return;
    setPicked({ range, month: stepMonth(month, delta) });
  };
  const canStepBack = Boolean(month && month > periodMonths[0]);
  const canStepForward = Boolean(month && month < (periodMonths.at(-1) ?? ""));
  const data = shifts;

  const pillsFor = (day: string): MonthGridPill[] => {
    const entry = data?.[`${employeeId}_${day}`];
    if (!entry) return [];
    const draftBorder =
      entry.isDraft && entry.draftKind ? DRAFT_BORDER_COLORS[entry.draftKind] : null;
    const ids = entry.isDelete
      ? (entry.publishedAssignmentDefinitionIds ?? [])
      : entry.assignmentIds;
    const pills: MonthGridPill[] = ids
      .map((id) => lookups.assignmentById.get(id))
      .filter((item): item is AssignmentDefinition => Boolean(item))
      .map((assignment) => {
        const colors = resolveShiftPillColors(
          { color: assignment.color, text: assignment.text, border: assignment.border },
          isDark,
        );
        const shift =
          assignment.shiftId != null ? lookups.shiftById.get(assignment.shiftId) : undefined;
        const name = shift?.name ?? assignment.name;
        const focusArea = shift
          ? sharedShiftFocusArea(
              shift,
              [...lookups.shiftById.values()],
              (id) => lookups.focusAreaById.get(id)?.name,
            )
          : null;
        const job =
          assignment.jobId != null ? lookups.jobById.get(assignment.jobId)?.name : undefined;
        const jobDetail =
          job && job.trim().toLowerCase() !== name.trim().toLowerCase() ? job : null;
        return {
          key: `shift-${assignment.id}`,
          name,
          lines: [jobDetail, focusArea].filter((line): line is string => Boolean(line)),
          background: colors.color,
          border: draftBorder ? `2px dashed ${draftBorder}` : FILLED_PILL_BORDER,
          text: colors.text,
        };
      });
    const absenceId = entry.isDelete
      ? null
      : (entry.absenceTypeId ?? entry.restOfDayAbsenceTypeId ?? null);
    const absence = absenceId != null ? lookups.absenceById.get(absenceId) : undefined;
    if (absence) {
      const fill = absenceStripeFill(absence.color, isDark);
      pills.push({
        key: `absence-${absence.id}`,
        name: absence.name || absence.label,
        lines: [],
        background: fill.background,
        border: draftBorder ? `2px dashed ${draftBorder}` : FILLED_PILL_BORDER,
        text: fill.text,
      });
    }
    return pills;
  };

  if (!month) return null;
  return (
    <section className="dg-card" aria-label="Calendar">
      <div className="dg-card-header">
        <div className="dg-card-title dg-tabular-nums">{monthLabel(month)}</div>
        {periodMonths.length > 1 ? (
          <div className="flex items-center gap-2">
            <MaybeHint content={canStepBack ? "Earlier month" : "No earlier months in these dates"}>
              <Button
                type="button"
                className="dg-btn dg-btn-secondary dg-btn-icon dg-btn-sm"
                aria-label="Earlier month in these dates"
                disabled={!canStepBack}
                onClick={() => step(-1)}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </Button>
            </MaybeHint>
            <MaybeHint content={canStepForward ? "Later month" : "No later months in these dates"}>
              <Button
                type="button"
                className="dg-btn dg-btn-secondary dg-btn-icon dg-btn-sm"
                aria-label="Later month in these dates"
                disabled={!canStepForward}
                onClick={() => step(1)}
              >
                <ChevronRight className="h-4 w-4" aria-hidden />
              </Button>
            </MaybeHint>
          </div>
        ) : null}
      </div>
      <div className="dg-card-body dg-no-scrollbar overflow-x-auto">
        {/* The period's days are full strength; the rest of the month shows what it
            can, dimmed, so the period stands out in its month. */}
        <MonthGrid
          month={month}
          today={today}
          pillsFor={pillsFor}
          isDimmed={(day) => day < range.startDate || day > range.endDate}
        />
      </div>
    </section>
  );
}
