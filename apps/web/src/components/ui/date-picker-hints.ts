const BOUND_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function formatBound(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return BOUND_FORMATTER.format(new Date(year, (month || 1) - 1, day || 1));
}

/** Why a day can't be picked, or null when it can. Dates are `YYYY-MM-DD`. */
export function outOfRangeDayHint(
  dateKey: string,
  minDate: string | null,
  maxDate: string | null,
): string | null {
  if (minDate && dateKey < minDate) return `Can't pick a date before ${formatBound(minDate)}`;
  if (maxDate && dateKey > maxDate) return `Can't pick a date after ${formatBound(maxDate)}`;
  return null;
}

/** Why Clear is unavailable, or null when it can clear. */
export function clearDisabledHint({
  allowClear,
  hasSelection,
  range,
}: {
  allowClear: boolean;
  hasSelection: boolean;
  range: boolean;
}): string | null {
  if (!allowClear) return range ? "These dates can't be left empty" : "A date is required here";
  if (!hasSelection) return range ? "No dates to clear" : "No date to clear";
  return null;
}

/** Why a date range's Apply is unavailable, or null when it can apply. */
export function applyRangeDisabledHint({
  hasStart,
  hasEnd,
  changed,
}: {
  hasStart: boolean;
  hasEnd: boolean;
  changed: boolean;
}): string | null {
  if (!hasStart) return "Pick both dates";
  if (!hasEnd) return "Pick an end date";
  if (!changed) return "These dates are already applied";
  return null;
}
