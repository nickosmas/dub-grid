/**
 * The Alerts list reads as a timeline: day groups, newest first, each row
 * showing a time that fits its group (item 63). Web and mobile share these so
 * the same alert sits under the same label with the same time on both.
 * Everything is the viewer's local time; weeks run Sunday to Saturday.
 */

export interface AlertGroup<T> {
  key: string;
  label: string;
  items: T[];
}

type Bucket = "today" | "yesterday" | "this-week" | "last-week" | "month" | "unknown";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const FIXED_LABELS: Record<Exclude<Bucket, "month">, string> = {
  today: "Today",
  yesterday: "Yesterday",
  "this-week": "Earlier this week",
  "last-week": "Last week",
  unknown: "Earlier",
};

function dayStart(now: Date, daysBack: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack);
}

function bucketOf(when: Date, now: Date): Bucket {
  if (Number.isNaN(when.getTime())) return "unknown";
  const thisWeek = dayStart(now, now.getDay());
  if (when >= dayStart(now, 0)) return "today";
  if (when >= dayStart(now, 1)) return "yesterday";
  if (when >= thisWeek) return "this-week";
  if (when >= dayStart(now, now.getDay() + 7)) return "last-week";
  return "month";
}

function clock(when: Date): string {
  const hours = when.getHours();
  const minutes = String(when.getMinutes()).padStart(2, "0");
  return `${hours % 12 || 12}:${minutes} ${hours < 12 ? "AM" : "PM"}`;
}

/** Groups alerts already sorted newest first, keeping that order inside each group. */
export function groupAlertsByDay<T extends { createdAt: string }>(
  items: readonly T[],
  now: Date,
): AlertGroup<T>[] {
  const groups = new Map<string, AlertGroup<T>>();
  for (const item of items) {
    const when = new Date(item.createdAt);
    const bucket = bucketOf(when, now);
    let key: string = bucket;
    let label: string;
    if (bucket === "month") {
      key = `${when.getFullYear()}-${when.getMonth() + 1}`;
      label = MONTHS_LONG[when.getMonth()]!;
      if (when.getFullYear() !== now.getFullYear()) label += ` ${when.getFullYear()}`;
    } else {
      label = FIXED_LABELS[bucket];
    }
    const group = groups.get(key);
    if (group) group.items.push(item);
    else groups.set(key, { key, label, items: [item] });
  }
  return [...groups.values()];
}

/** "9:42 AM" today or yesterday, "Mon 7:58 AM" this week or last, "Nov 12" before. */
export function formatAlertTime(createdAt: string, now: Date): string {
  const when = new Date(createdAt);
  const bucket = bucketOf(when, now);
  switch (bucket) {
    case "unknown":
      return "";
    case "today":
    case "yesterday":
      return clock(when);
    case "this-week":
    case "last-week":
      return `${WEEKDAYS[when.getDay()]} ${clock(when)}`;
    case "month": {
      const date = `${MONTHS_SHORT[when.getMonth()]} ${when.getDate()}`;
      return when.getFullYear() === now.getFullYear() ? date : `${date}, ${when.getFullYear()}`;
    }
  }
}
