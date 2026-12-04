const DAY_MINUTES = 24 * 60;

/** One stretch of a partly called-off shift, in minutes from the shift date's midnight. */
export interface CallOffStretch {
  kind: "worked" | "absent";
  name: string;
  start: number;
  end: number;
}

/** A shift's or absence's times as "HH:MM" or "HH:MM:SS". */
export interface CallOffTimes {
  startTime: string | null | undefined;
  endTime: string | null | undefined;
}

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours || 0) * 60 + (minutes || 0);
}

/**
 * A shift with an absence beside it as its worked and absent stretches, in
 * order: the scheduled time someone worked and the time the absence took.
 * A shift stored with its full time still loses the stretch the absence
 * covers. Null when the shift has no timed absence beside it.
 */
export function callOffStretches(
  shift: CallOffTimes,
  absences: ReadonlyArray<CallOffTimes & { name: string }>,
): CallOffStretch[] | null {
  if (!shift.startTime || !shift.endTime) return null;
  const start = minutesOf(shift.startTime);
  let end = minutesOf(shift.endTime);
  if (end <= start) end += DAY_MINUTES;
  const worked: CallOffStretch = { kind: "worked", name: "Worked", start, end };
  const stretches: CallOffStretch[] = [worked];
  for (const absence of absences) {
    if (!absence.startTime || !absence.endTime) continue;
    let from = minutesOf(absence.startTime);
    // Overnight: after midnight it falls on the next day; before an early start, the evening before.
    if (end > DAY_MINUTES && from + DAY_MINUTES <= end) from += DAY_MINUTES;
    else if (from > end) from -= DAY_MINUTES;
    let to = minutesOf(absence.endTime);
    while (to <= from) to += DAY_MINUTES;
    stretches.push({ kind: "absent", name: absence.name, start: from, end: to });
    if (from <= worked.start && to > worked.start) worked.start = Math.min(to, worked.end);
    else if (from < worked.end && to >= worked.end) worked.end = Math.max(from, worked.start);
  }
  const shown = stretches.filter((stretch) => stretch.end > stretch.start);
  return shown.length > 1 ? shown.sort((a, b) => a.start - b.start) : null;
}

/** "11:00 AM" for minutes from midnight, any day. */
export function formatCallOffClock(minutes: number): string {
  const total = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  const hours = Math.floor(total / 60);
  return `${hours % 12 || 12}:${String(total % 60).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

/** "4.5h" */
export function formatCallOffHours(minutes: number): string {
  return `${+(minutes / 60).toFixed(2)}h`;
}

/** Where a time sits on the bar and how its label aligns there. */
export interface CallOffTick {
  at: number;
  /** "start" left-aligns at the time, "end" right-aligns, "seam" centres on a join. */
  align: "start" | "end" | "seam";
}

/**
 * The bar's times: each edge once. Where two stretches touch their shared
 * time is named once, at the seam; across a break both sides show.
 */
export function callOffTicks(stretches: readonly CallOffStretch[]): CallOffTick[] {
  if (stretches.length === 0) return [];
  const ticks: CallOffTick[] = [{ at: stretches[0].start, align: "start" }];
  stretches.slice(1).forEach((stretch, index) => {
    const previous = stretches[index];
    if (stretch.start === previous.end) ticks.push({ at: stretch.start, align: "seam" });
    else ticks.push({ at: previous.end, align: "end" }, { at: stretch.start, align: "start" });
  });
  ticks.push({ at: stretches[stretches.length - 1].end, align: "end" });
  return ticks;
}
