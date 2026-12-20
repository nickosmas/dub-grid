const DAY_MS = 86_400_000;

function isoDayNumber(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / DAY_MS;
}

/**
 * The swap chooser's week arrow hint. The arrows skip weeks nobody can swap
 * in, so a jump past the next week names where it lands.
 */
export function swapWeekArrowHint(
  direction: -1 | 1,
  currentWeekStart: string,
  targetWeekStart: string | null,
  targetWeekLabel: string | null,
): string {
  const earlier = direction < 0;
  if (!targetWeekStart) {
    return earlier
      ? "No earlier week has a teammate to swap with"
      : "No later week has a teammate to swap with";
  }
  const word = earlier ? "Previous week" : "Next week";
  const weeksAway = Math.abs(isoDayNumber(targetWeekStart) - isoDayNumber(currentWeekStart)) / 7;
  if (weeksAway <= 1 || !targetWeekLabel) return word;
  return `${word} with a swap: ${targetWeekLabel}`;
}

/** The swap chooser's day tile hint: how many teammates can swap that day. */
export function swapDayHint(date: string, today: string, count: number, dayLabel: string): string {
  if (date < today) return "This day has passed";
  if (count === 0) return `Nobody can swap with you on ${dayLabel}`;
  return `${count} ${count === 1 ? "teammate" : "teammates"} can swap with you on ${dayLabel}`;
}
