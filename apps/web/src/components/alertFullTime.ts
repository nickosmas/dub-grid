const FULL_TIME = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** An alert's full date and time ("Fri, Dec 18, 2026, 3:40 PM"); empty when unreadable. */
export function formatAlertFullTime(createdAt: string): string {
  const when = new Date(createdAt);
  if (Number.isNaN(when.getTime())) return "";
  return FULL_TIME.format(when).replace(/\u202f/g, " ");
}
