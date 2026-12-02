/** The greeting's first line for the hour of the day (0 to 23), in the organization's time zone. */
export function getHomeGreeting(hour: number): string {
  if (hour < 12) return "Good morning,";
  if (hour < 18) return "Good afternoon,";
  return "Good evening,";
}

/** Today above the greeting: "Monday, Nov 30", or "Monday, November 30" with the long month. */
export function formatHomeDateLine(isoDate: string, month: "short" | "long" = "short"): string {
  const [year, monthNumber, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1, day));
  const weekday = date.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  const monthName = date.toLocaleDateString("en-US", { month, timeZone: "UTC" });
  return `${weekday}, ${monthName} ${day}`;
}

function formatHoursValue(value: number): string {
  return Number.isInteger(value) ? `${value}` : value.toFixed(1);
}

/**
 * The week's hours split for the big figure: the whole hours at full
 * strength, the decimal and "h" fainter ("32" and ".5h").
 */
export function splitHoursFigure(hours: number): { whole: string; rest: string } {
  const [whole, decimal] = formatHoursValue(Math.max(hours, 0)).split(".");
  return { whole, rest: decimal ? `.${decimal}h` : "h" };
}

/**
 * The line under the hours: "4 shifts · Nov 29 - Dec 5". An empty week shows
 * only its dates; the empty state beside it already says nothing is scheduled.
 */
export function formatHomeWeekCaption(shiftCount: number, dates: string): string {
  if (shiftCount === 0) return dates;
  return `${shiftCount} ${shiftCount === 1 ? "shift" : "shifts"} · ${dates}`;
}

/** The line under coverage: "3 open gaps · Nov 29 - Dec 5". */
export function formatHomeCoverageCaption(openGaps: number, dates: string): string {
  return `${openGaps} ${openGaps === 1 ? "open gap" : "open gaps"} · ${dates}`;
}
