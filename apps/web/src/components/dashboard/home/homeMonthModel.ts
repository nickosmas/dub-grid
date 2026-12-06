import type { ScheduleNoteMark } from "@/components/schedule-grid/noteDots";

/** One pill of the viewer's month, with the colors the grid draws it in. */
export interface HomeMonthItem {
  key: string;
  dateKey: string;
  isAbsence: boolean;
  /** A whole-day absence's type; null on a shift or an absence beside one. */
  absenceTypeId: number | null;
  title: string;
  startTime: string | null;
  endTime: string | null;
  sortTime: string;
  focusAreaName: string | null;
  fill: string;
  ink: string;
  isDeletedHistory: boolean;
  changeKind: "new" | "modified" | "deleted" | null;
  noteMarks?: ScheduleNoteMark[];
}

export interface HomeMonthCard {
  key: string;
  title: string;
  time: string | null;
  detail: string | null;
  fill: string;
  ink: string;
  /** Drawn as dots, as the schedule's Month draws them. */
  noteMarks: ScheduleNoteMark[];
}

export interface HomeMonthDayNumber {
  dateKey: string;
  /** "Dec 1" on the first of a month, else the day. */
  label: string;
  inMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
}

export type HomeMonthCell =
  | { kind: "day"; key: string; span: 1; days: HomeMonthDayNumber[]; cards: HomeMonthCard[] }
  | { kind: "run"; key: string; span: number; days: HomeMonthDayNumber[]; cards: HomeMonthCard[] };

export interface HomeMonthWeek {
  key: string;
  cells: HomeMonthCell[];
}

export interface HomeMonthLegendRow {
  key: string;
  name: string;
  /** The schedule area a shift belongs to, so the same shift in two areas reads apart. */
  area: string | null;
  fill: string;
  count: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function utc(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00Z`);
}

function addDays(dateKey: string, days: number): string {
  const date = utc(dateKey);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function minutes(time: string): number {
  const [hours, mins] = time.split(":").map(Number);
  return (hours || 0) * 60 + (mins || 0);
}

/** "7 AM", "3:30 PM": the phone month's short times. */
function shortClock(time: string): string {
  const total = minutes(time);
  const hours = Math.floor(total / 60) % 24;
  const mins = total % 60;
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}${mins ? `:${String(mins).padStart(2, "0")}` : ""} ${hours < 12 ? "AM" : "PM"}`;
}

function shortRange(start: string | null, end: string | null): string | null {
  return start && end ? `${shortClock(start)} - ${shortClock(end)}` : null;
}

/** The first of the month for a date key: "2026-12-01". */
export function monthStartKey(dateKey: string): string {
  return `${dateKey.slice(0, 7)}-01`;
}

/** Every date of the month a key falls in. */
export function monthDateKeys(dateKey: string): string[] {
  const first = monthStartKey(dateKey);
  const keys: string[] = [];
  for (let key = first; key.slice(0, 7) === first.slice(0, 7); key = addDays(key, 1))
    keys.push(key);
  return keys;
}

/** Sunday-to-Saturday weeks covering the month, as date keys. */
export function monthGridWeeks(dateKey: string): string[][] {
  const first = monthStartKey(dateKey);
  const last = monthDateKeys(dateKey).at(-1)!;
  let start = addDays(first, -utc(first).getUTCDay());
  const weeks: string[][] = [];
  while (start <= last) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(start, i)));
    start = addDays(start, 7);
  }
  return weeks;
}

function dayNumber(dateKey: string, monthKey: string, todayKey: string): HomeMonthDayNumber {
  const date = utc(dateKey);
  const day = date.getUTCDate();
  return {
    dateKey,
    label: day === 1 ? `${MONTHS[date.getUTCMonth()]} 1` : String(day),
    inMonth: dateKey.slice(0, 7) === monthKey.slice(0, 7),
    isToday: dateKey === todayKey,
    isWeekend: date.getUTCDay() === 0 || date.getUTCDay() === 6,
  };
}

function shiftCard(item: HomeMonthItem): HomeMonthCard {
  return {
    key: item.key,
    title: item.title,
    time: shortRange(item.startTime, item.endTime) ?? (item.isAbsence ? "All day" : null),
    detail: item.isAbsence ? null : item.focusAreaName,
    fill: item.fill,
    ink: item.ink,
    noteMarks: item.noteMarks ?? [],
  };
}

function wholeDayAbsence(items: readonly HomeMonthItem[]): HomeMonthItem | null {
  const live = items.filter((item) => !item.isDeletedHistory);
  if (live.length !== 1) return null;
  const [only] = live;
  return only.isAbsence && only.absenceTypeId != null && !only.startTime ? only : null;
}

/** The month grid's weeks: each day's cards, and a run of one absence as one bar. */
export function buildHomeMonthWeeks(input: {
  monthKey: string;
  todayKey: string;
  items: readonly HomeMonthItem[];
  absenceNameById: ReadonlyMap<number, string>;
}): HomeMonthWeek[] {
  const byDate = new Map<string, HomeMonthItem[]>();
  for (const item of input.items) {
    if (item.dateKey.slice(0, 7) !== input.monthKey.slice(0, 7)) continue;
    const list = byDate.get(item.dateKey) ?? [];
    list.push(item);
    byDate.set(item.dateKey, list);
  }
  return monthGridWeeks(input.monthKey).map((week) => {
    const cells: HomeMonthCell[] = [];
    let index = 0;
    while (index < week.length) {
      const dateKey = week[index];
      const absence = wholeDayAbsence(byDate.get(dateKey) ?? []);
      if (absence) {
        let length = 1;
        while (
          index + length < week.length &&
          wholeDayAbsence(byDate.get(week[index + length]) ?? [])?.absenceTypeId ===
            absence.absenceTypeId
        ) {
          length += 1;
        }
        const name = input.absenceNameById.get(absence.absenceTypeId!) ?? absence.title;
        cells.push({
          kind: length > 1 ? "run" : "day",
          key: dateKey,
          span: length,
          days: week
            .slice(index, index + length)
            .map((key) => dayNumber(key, input.monthKey, input.todayKey)),
          cards: [
            {
              ...shiftCard(absence),
              title: length > 1 ? `${name} ×${length}` : name,
              time: "All day",
              noteMarks: [],
            },
          ],
        } as HomeMonthCell);
        index += length;
        continue;
      }
      const cards = (byDate.get(dateKey) ?? [])
        .filter((item) => !item.isDeletedHistory)
        .sort((a, b) => a.sortTime.localeCompare(b.sortTime))
        .map(shiftCard);
      cells.push({
        kind: "day",
        key: dateKey,
        span: 1,
        days: [dayNumber(dateKey, input.monthKey, input.todayKey)],
        cards,
      });
      index += 1;
    }
    return { key: week[0], cells };
  });
}

function formatHours(totalMinutes: number): string {
  const hours = totalMinutes / 60;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)}h`;
}

/** "In December" on the card: each shift's count and hours, each absence's days. */
export function buildHomeMonthLegend(input: {
  monthKey: string;
  items: readonly HomeMonthItem[];
  absenceNameById: ReadonlyMap<number, string>;
}): HomeMonthLegendRow[] {
  const shifts = new Map<
    string,
    { name: string; area: string | null; fill: string; count: number; minutes: number }
  >();
  const absences = new Map<string, { fill: string; days: Set<string> }>();
  for (const item of input.items) {
    if (item.dateKey.slice(0, 7) !== input.monthKey.slice(0, 7) || item.isDeletedHistory) continue;
    if (item.isAbsence) {
      const name =
        item.absenceTypeId != null
          ? (input.absenceNameById.get(item.absenceTypeId) ?? item.title)
          : item.title;
      const entry = absences.get(name) ?? { fill: item.fill, days: new Set<string>() };
      entry.days.add(item.dateKey);
      absences.set(name, entry);
      continue;
    }
    const area = item.focusAreaName?.trim() || null;
    const shiftKey = `${item.title}|${area ?? ""}`;
    const entry = shifts.get(shiftKey) ?? {
      name: item.title,
      area,
      fill: item.fill,
      count: 0,
      minutes: 0,
    };
    entry.count += 1;
    if (item.startTime && item.endTime) {
      let length = minutes(item.endTime) - minutes(item.startTime);
      if (length <= 0) length += 24 * 60;
      entry.minutes += length;
    }
    shifts.set(shiftKey, entry);
  }
  const rows: HomeMonthLegendRow[] = [];
  for (const [shiftKey, entry] of [...shifts].sort((a, b) => b[1].count - a[1].count)) {
    rows.push({
      key: `shift-${shiftKey}`,
      name: entry.name,
      area: entry.area,
      fill: entry.fill,
      count: entry.minutes ? `${entry.count} · ${formatHours(entry.minutes)}` : String(entry.count),
    });
  }
  for (const [name, entry] of absences) {
    const days = entry.days.size;
    rows.push({
      key: `absence-${name}`,
      name,
      area: null,
      fill: entry.fill,
      count: `${days} ${days === 1 ? "day" : "days"}`,
    });
  }
  return rows;
}

/** "December" for the card's legend heading. */
export function monthName(dateKey: string): string {
  return utc(monthStartKey(dateKey)).toLocaleDateString("en-US", {
    month: "long",
    timeZone: "UTC",
  });
}
