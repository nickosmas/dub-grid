import { formatDateKey, addDays } from "@/lib/utils";
import { getScheduleStartForSpan, type ScheduleSpan } from "@/lib/schedule-view";
import { parseLocalDateKey } from "@dubgrid/schedule-core";

const MONTH_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const MONTH_NAME = new Intl.DateTimeFormat("en-US", { month: "long" });

/** "Oct 18 - 31, 2026", naming the month and year again only where they change. */
export function formatPrintRange(start: Date, end: Date): string {
  const sameYear = start.getFullYear() === end.getFullYear();
  const sameMonth = sameYear && start.getMonth() === end.getMonth();
  const from = MONTH_DAY.format(start) + (sameYear ? "" : `, ${start.getFullYear()}`);
  const to = sameMonth ? String(end.getDate()) : MONTH_DAY.format(end);
  return `${from} - ${to}, ${end.getFullYear()}`;
}

/** "Dec 31, 2026, 4:12 PM" where the organization is. */
export function formatPrintedAt(date: Date, timeZone?: string | null): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: timeZone ?? undefined,
  })
    .format(date)
    .replace(/\s/g, " ");
}

/** The days of one printed period. */
export function printPeriodDates(startKey: string, spanWeeks: 1 | 2): Date[] {
  const start = parseLocalDateKey(startKey);
  return Array.from({ length: spanWeeks * 7 }, (_, index) => addDays(start, index));
}

export interface PrintDateChoice {
  value: string;
  label: string;
  /** The first day of each period it prints, one period after another. */
  starts: string[];
}

export const PRINT_ALL_DATES = "all";

/**
 * What can be printed of the period on screen, in views of one or two weeks:
 * each one, and all of them where there are several.
 */
export function printDateChoices({
  viewSpan,
  viewStart,
  spanWeeks,
  payPeriodStartDate = null,
}: {
  viewSpan: ScheduleSpan;
  viewStart: Date;
  spanWeeks: 1 | 2;
  payPeriodStartDate?: string | null;
}): PrintDateChoice[] {
  const isMonth = viewSpan === "month";
  const viewEnd = isMonth
    ? new Date(viewStart.getFullYear(), viewStart.getMonth() + 1, 0)
    : addDays(viewStart, viewSpan * 7 - 1);
  // A shorter period on screen prints as the longer one that holds it.
  const first =
    isMonth || spanWeeks > viewSpan
      ? getScheduleStartForSpan({
          date: viewStart,
          span: spanWeeks,
          payPeriodStartDate: payPeriodStartDate ?? (isMonth ? null : formatDateKey(viewStart)),
        })
      : viewStart;

  const choices: PrintDateChoice[] = [];
  for (let start = first; start <= viewEnd; start = addDays(start, spanWeeks * 7)) {
    const key = formatDateKey(start);
    choices.push({
      value: key,
      label: formatPrintRange(start, addDays(start, spanWeeks * 7 - 1)),
      starts: [key],
    });
  }
  if (choices.length > 1) {
    choices.push({
      value: PRINT_ALL_DATES,
      label: isMonth ? `All of ${MONTH_NAME.format(viewStart)}` : "Both weeks",
      starts: choices.map((choice) => choice.value),
    });
  }
  return choices;
}

/** The period holding today, or the first one. */
export function defaultPrintChoice(
  choices: readonly PrintDateChoice[],
  spanWeeks: 1 | 2,
  todayKey?: string,
): PrintDateChoice {
  const holdsToday = choices.find(
    (choice) =>
      todayKey !== undefined &&
      choice.starts.length === 1 &&
      printPeriodDates(choice.starts[0], spanWeeks).some(
        (date) => formatDateKey(date) === todayKey,
      ),
  );
  return holdsToday ?? choices[0];
}
