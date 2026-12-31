import type { JobChipTone } from "@dubgrid/design-tokens";
import {
  callOffStretches,
  compareShiftmates,
  type CallOffStretch,
  type ShiftmateRank,
} from "@dubgrid/schedule-core";
import { isOwnShiftRequest, type ShiftRequestResultLines } from "@dubgrid/domain";
import { awayReturn, formatHomeShiftTime, isAwayOn, type HomeWeekPerson } from "./homeWeekRows";

export type HomeCardTone = "green" | "blue" | "amber" | "red" | "quiet";
export type HomeCardBadge = { label: string; tone: HomeCardTone };

/** One pill of a person's schedule as the Home resolves it, the viewer's or a teammate's. */
export interface HomeCardItem<Change = unknown, Note = unknown> {
  key: string;
  employeeId: string;
  /** The person's account, which seeds their avatar's tint. */
  employeeUserId?: string | null;
  employeeAvatarColor?: number | null;
  employeeName: string;
  dateKey: string;
  isAbsence: boolean;
  /** Set on a whole-day absence; null on a shift or an absence beside one. */
  absenceTypeId: number | null;
  title: string;
  startTime: string | null;
  endTime: string | null;
  sortTime: string;
  shiftId: number | null;
  /** The shift's lasting key (item 65a): which shift an approved request moved. */
  shiftKey?: string | null;
  focusAreaId: number | null;
  focusAreaName: string | null;
  jobName: string | null;
  /** The job's own color, as the grid draws it. */
  jobTone?: JobChipTone | null;
  /** The job's place by qualification seniority; Working with lists it first. */
  jobRank?: number | null;
  employeeSeniority?: number | null;
  isMentored: boolean;
  isGeneral: boolean;
  isDeletedHistory: boolean;
  removalHidden?: boolean;
  changeKind: "new" | "modified" | "deleted" | null;
  /** What the shift was before the latest publish; absent when Settings hides it. */
  previous: Change | null;
  /** The older one-line "Was ..." for changes stored without their states. */
  previousText?: string | null;
  notes: readonly Note[];
}

export interface HomeCardMate {
  /** The staff id. */
  key: string;
  userId: string | null;
  avatarColor: number | null;
  name: string;
  job: string | null;
  jobTone: JobChipTone | null;
  mentored: boolean;
  /** Their schedule notes on this shift, drawn as the shift's own are. */
  notes: readonly unknown[];
}

export interface HomeCardShift<Change = unknown, Note = unknown> {
  key: string;
  name: string;
  time: string;
  countdown: string | null;
  countdownTone: HomeCardTone;
  /** 0 to 1 while on duty. */
  progress: number | null;
  /**
   * Job, Focus area, Hours and Training, each only when it says something:
   * a shift on its default job names no job.
   */
  facts: HomeCardFact[];
  change: { label: string; tone: HomeCardTone } | null;
  /** What an approved request did to this shift, told in its own banner. */
  result: ShiftRequestResultLines | null;
  removed: boolean;
  previous: Change | null;
  previousText: string | null;
  absences: Array<{ name: string; time: string }>;
  /** The shift's scheduled time when part of it was called off: worked and absent stretches. */
  callOff: HomeCallOffPart[] | null;
  notes: readonly Note[];
  workingWith: HomeCardMate[];
}

export type HomeCallOffPart = CallOffStretch;

export interface HomeCardFact {
  label: string;
  value: string;
}

export type HomeCardKind = "shifts" | "absence" | "dayOff" | "away" | "beforeFirstDay" | "empty";

export interface HomeShiftCard<Change = unknown, Note = unknown> {
  dateKey: string;
  /** None for a shift with no set hours on its own day (owner, 2026-12-19). */
  badge: HomeCardBadge | null;
  kind: HomeCardKind;
  shifts: HomeCardShift<Change, Note>[];
  /** A two-shift day's span and total hours: "7:00 AM - Sun 12:00 AM · 17h". */
  daySpan: string | null;
  summary: { title: string; line: string } | null;
  next: string | null;
  /** "Published Nov 28 at 3:30 PM by Marcus Lee"; no name when the organization hides it. */
  published: string | null;
  /** The viewer's waiting requests on this day. */
  requests: HomeCardRequest[];
  /** Who approved the request that changed this day, when the organization shows it. */
  approvedBy: string | null;
}

export interface HomeCardRequest {
  id: string;
  kind: "drop" | "swap" | "calloff";
  /** "You asked Dana K. to swap this shift." */
  text: string;
  /** "Waiting for Dana K." or "Waiting for a manager" */
  waiting: string;
}

/** A publish of a date range, the publisher id null when hidden from the viewer. */
export interface HomeCardPublish {
  startDate: string;
  endDate: string;
  publishedAt?: string | null;
  publishedBy?: string | null;
}

/** The fields of a shift request the card reads. */
export interface HomeCardRequestInput {
  id: string;
  type: "pickup" | "swap" | "calloff";
  status: string;
  requesterEmpId: string;
  requesterShiftDate: string;
  targetName: string | null;
  /** Set on the open shift a call-off left, which is nobody's own request. */
  parentRequestId?: string | null;
  /** Set when a teammate was asked by name, for the absence the asker would take. */
  absenceTypeId?: number | null;
  /** The shift asked about, named when the day holds more than one. */
  shiftLabel?: string | null;
  /** The shift a swap would give, with its day: "Night Shift on Sat, Dec 5". */
  swapFor?: string | null;
}

/** What an approved request did to the day (the 61a row outcome), with its approver. */
export interface HomeCardOutcome {
  label: string;
  kind: "new" | "modified" | "deleted";
  approvedBy?: string | null;
  /**
   * What the request did to each shift it touched, by shift key (item 65b).
   * Present, it tags those shifts alone; absent, the day's outcome stands.
   */
  byShiftKey?: ReadonlyMap<string, { label: string; kind: "new" | "modified" | "deleted" }> | null;
}

export interface HomeShiftCardInput<Change = unknown, Note = unknown> {
  dateKey: string;
  todayKey: string;
  /** Minutes since today's midnight in the organization's timezone. */
  nowMinutes: number;
  viewerId: string | null;
  /** Every loaded pill, the viewer's and the team's. */
  items: readonly HomeCardItem<Change, Note>[];
  absenceNameById: ReadonlyMap<number, string>;
  dayOffAbsenceTypeId?: number | null;
  person?: HomeWeekPerson | null;
  publishes?: readonly HomeCardPublish[];
  /** Profile names by id, for the publisher; empty when the organization hides them. */
  nameById?: ReadonlyMap<string, string>;
  /** The organization's timezone, for the publish time. */
  timeZone?: string | null;
  /** The organization's own name for a focus area, as a fact's label: "Wing". */
  areaLabel: string;
  requests?: readonly HomeCardRequestInput[];
  outcome?: HomeCardOutcome | null;
  /**
   * How a shift came to the viewer, or how it left them, through an approved
   * request. A shift that has one says it in its own banner, not a tag.
   */
  resultForShift?: (shiftKey: string, removed: boolean) => ShiftRequestResultLines | null;
  /** Leave out shifts already done: the card shows what's on or ahead unless a day was picked. */
  hideDone?: boolean;
}

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_SHORT = [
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
const DAY_MINUTES = 24 * 60;

function utc(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00Z`);
}

function dayDelta(from: string, to: string): number {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000);
}

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours || 0) * 60 + (minutes || 0);
}

/** "Thu, Dec 3" */
export function formatHomeDay(dateKey: string): string {
  const date = utc(dateKey);
  return `${DAY_SHORT[date.getUTCDay()]}, ${MONTH_SHORT[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

/** "2d 4h", "3h 10m", "45m": the phone's countdown units. */
function formatDuration(totalMinutes: number): string {
  const minutes = Math.max(0, Math.ceil(totalMinutes));
  const days = Math.floor(minutes / DAY_MINUTES);
  const hours = Math.floor((minutes % DAY_MINUTES) / 60);
  const rest = minutes % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours === 0) return `${rest}m`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function formatHours(minutes: number): string {
  const hours = minutes / 60;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)}h`;
}

/** A shift's start and end in minutes from today's midnight; the end follows the start. */
function span(item: HomeCardItem, todayKey: string): { start: number; end: number } | null {
  if (!item.startTime || !item.endTime) return null;
  const offset = dayDelta(todayKey, item.dateKey) * DAY_MINUTES;
  const start = offset + minutesOf(item.startTime);
  let end = offset + minutesOf(item.endTime);
  if (end <= start) end += DAY_MINUTES;
  return { start, end };
}

function isWorked(item: HomeCardItem): boolean {
  return !item.isAbsence && !item.isDeletedHistory;
}

function sameShift(a: HomeCardItem, b: HomeCardItem): boolean {
  if (a.focusAreaId !== b.focusAreaId) return false;
  if (a.shiftId != null || b.shiftId != null) return a.shiftId === b.shiftId;
  return a.title === b.title && a.startTime === b.startTime && a.endTime === b.endTime;
}

function byTime(a: HomeCardItem, b: HomeCardItem): number {
  return a.sortTime.localeCompare(b.sortTime);
}

function timing(
  item: HomeCardItem,
  todayKey: string,
  nowMinutes: number,
): {
  countdown: string | null;
  tone: HomeCardTone;
  progress: number | null;
  state: "on" | "ahead" | "done" | null;
} {
  const times = span(item, todayKey);
  if (!times) return { countdown: null, tone: "quiet", progress: null, state: null };
  if (nowMinutes >= times.start && nowMinutes < times.end) {
    return {
      countdown: `${formatDuration(times.end - nowMinutes)} left`,
      tone: "green",
      progress: Math.min(1, Math.max(0.04, (nowMinutes - times.start) / (times.end - times.start))),
      state: "on",
    };
  }
  if (nowMinutes >= times.end) {
    return {
      // As on the phone, a shift that's over shows no countdown.
      countdown: null,
      tone: "quiet",
      progress: null,
      state: "done",
    };
  }
  return {
    countdown: `Starting in ${formatDuration(times.start - nowMinutes)}`,
    tone: "blue",
    progress: null,
    state: "ahead",
  };
}

function mateRank(item: HomeCardItem): ShiftmateRank {
  return {
    jobSortOrder: item.jobRank,
    jobName: item.jobName,
    seniority: item.employeeSeniority,
    name: item.employeeName,
  };
}

function workingWith(
  shift: HomeCardItem,
  items: readonly HomeCardItem[],
  viewerId: string | null,
): HomeCardMate[] {
  if (shift.isGeneral) return [];
  const seen = new Set<string>();
  const people: HomeCardItem[] = [];
  for (const item of items) {
    if (
      item.dateKey !== shift.dateKey ||
      item.employeeId === viewerId ||
      !isWorked(item) ||
      seen.has(item.employeeId) ||
      !sameShift(shift, item)
    ) {
      continue;
    }
    seen.add(item.employeeId);
    people.push(item);
  }
  return people
    .sort((a, b) => compareShiftmates(mateRank(a), mateRank(b)))
    .map((item) => ({
      key: item.employeeId,
      userId: item.employeeUserId ?? null,
      avatarColor: item.employeeAvatarColor ?? null,
      name: item.employeeName,
      // Only the job, as on the phone; a default job names none.
      job: item.jobName,
      jobTone: item.jobTone ?? null,
      mentored: item.isMentored,
      notes: item.notes,
    }));
}

/** Puts each absence beside a shift in the box of the shift it meets or overlaps. */
function boxOfAbsence(absence: HomeCardItem, shifts: readonly HomeCardItem[]): number {
  if (!absence.startTime || !absence.endTime || shifts.length === 0) return 0;
  const exact = shifts.findIndex(
    (shift) => shift.endTime === absence.startTime || shift.startTime === absence.endTime,
  );
  if (exact >= 0) return exact;
  const start = minutesOf(absence.startTime);
  const overlap = shifts.findIndex((shift) => {
    if (!shift.startTime || !shift.endTime) return false;
    const from = minutesOf(shift.startTime);
    let to = minutesOf(shift.endTime);
    if (to <= from) to += DAY_MINUTES;
    return start >= from && start < to;
  });
  return overlap >= 0 ? overlap : 0;
}

function nextShiftLine(mine: readonly HomeCardItem[], afterDateKey: string): string | null {
  const next = mine
    .filter((item) => isWorked(item) && item.dateKey > afterDateKey)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || byTime(a, b))[0];
  return next ? `${formatHomeDay(next.dateKey)} · ${next.title}` : null;
}

function addDays(dateKey: string, days: number): string {
  const date = utc(dateKey);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** "All day", or "All day · Dec 2 - 4" when the same absence runs across days. */
function absenceRunLine(mine: readonly HomeCardItem[], dateKey: string, typeId: number): string {
  const dates = new Set(
    mine
      .filter((item) => item.isAbsence && item.absenceTypeId === typeId)
      .map((item) => item.dateKey),
  );
  let firstKey = dateKey;
  while (dates.has(addDays(firstKey, -1))) firstKey = addDays(firstKey, -1);
  let lastKey = dateKey;
  while (dates.has(addDays(lastKey, 1))) lastKey = addDays(lastKey, 1);
  if (firstKey === lastKey) return "All day";
  const first = utc(firstKey);
  const last = utc(lastKey);
  const lastLabel =
    first.getUTCMonth() === last.getUTCMonth()
      ? String(last.getUTCDate())
      : `${MONTH_SHORT[last.getUTCMonth()]} ${last.getUTCDate()}`;
  return `All day · ${MONTH_SHORT[first.getUTCMonth()]} ${first.getUTCDate()} - ${lastLabel}`;
}

function shiftBadge(
  states: Array<"on" | "ahead" | "done" | null>,
  dateKey: string,
  todayKey: string,
): HomeCardBadge | null {
  if (states.includes("on")) return { label: "On duty", tone: "green" };
  if (states.includes("ahead")) {
    const days = dayDelta(todayKey, dateKey);
    if (days === 0) return { label: "Later today", tone: "blue" };
    if (days === 1) return { label: "Tomorrow", tone: "blue" };
    return { label: "Upcoming", tone: "blue" };
  }
  if (states.length === 0) return { label: "Nothing scheduled", tone: "quiet" };
  // A shift with no times (a General shift) is judged by its date alone: on
  // its day it has no status line, since nobody knows when it starts or ends,
  // and before it, it is Upcoming (owner, 2026-12-19). A timed shift on the
  // same day keeps its own status above.
  if (states.every((state) => state === null)) {
    const days = dayDelta(todayKey, dateKey);
    if (days === 0) return null;
    if (days === 1) return { label: "Tomorrow", tone: "blue" };
    if (days > 1) return { label: "Upcoming", tone: "blue" };
  }
  return { label: "Done", tone: "quiet" };
}

/** First start to last end, with the day's worked hours. */
function daySpanLine(shifts: readonly HomeCardItem[], todayKey: string): string | null {
  const spans = shifts
    .map((item) => ({ item, times: span(item, todayKey) }))
    .filter((entry): entry is { item: HomeCardItem; times: { start: number; end: number } } =>
      Boolean(entry.times),
    );
  if (spans.length === 0) return null;
  const first = spans.reduce((a, b) => (b.times.start < a.times.start ? b : a));
  const last = spans.reduce((a, b) => (b.times.end > a.times.end ? b : a));
  const total = spans.reduce((sum, entry) => sum + entry.times.end - entry.times.start, 0);
  const time = formatHomeShiftTime(first.item.dateKey, first.item.startTime, last.item.endTime);
  return time ? `${time} · ${formatHours(total)}` : formatHours(total);
}

type BaseCard<Change, Note> = Omit<
  HomeShiftCard<Change, Note>,
  "published" | "requests" | "approvedBy"
>;

function buildBaseCard<Change, Note>(
  input: HomeShiftCardInput<Change, Note>,
): BaseCard<Change, Note> {
  const { dateKey, todayKey, nowMinutes, viewerId, items, person } = input;
  const mine = items.filter((item) => item.employeeId === viewerId);
  // A removed shift is told in What changed, not shown on the card (item 62),
  // unless an approved request took it away: that outcome is the card's (61a).
  const day = mine
    .filter(
      (item) => item.dateKey === dateKey && (!item.isDeletedHistory || Boolean(input.outcome)),
    )
    .sort(byTime);
  const dayShifts = day.filter((item) => !item.isAbsence);
  const ongoing = dayShifts.filter(
    (item) => item.isDeletedHistory || timing(item, todayKey, nowMinutes).state !== "done",
  );
  const shiftItems = input.hideDone && ongoing.length > 0 ? ongoing : dayShifts;
  const timed = (item: HomeCardItem) => Boolean(item.startTime && item.endTime);
  // An absence beside a shift; an older one stored without times covers the rest of the day.
  const beside = day.filter(
    (item) =>
      item.isAbsence && (timed(item) || (shiftItems.length > 0 && item.absenceTypeId == null)),
  );
  const whole = day.find((item) => item.isAbsence && !beside.includes(item));
  const next = nextShiftLine(mine, dateKey);
  const base = { dateKey, next, daySpan: null };

  if (shiftItems.length > 0) {
    const live = shiftItems.filter(isWorked);
    const placed = live.length > 0 ? live : shiftItems;
    const absencesByBox = new Map<number, Array<{ name: string; time: string }>>();
    const timedByBox = new Map<number, HomeCardItem[]>();
    for (const absence of beside) {
      const box = timed(absence) ? boxOfAbsence(absence, placed) : placed.length - 1;
      if (timed(absence)) timedByBox.set(box, [...(timedByBox.get(box) ?? []), absence]);
      const list = absencesByBox.get(box) ?? [];
      list.push({
        name: absence.title,
        time: timed(absence)
          ? formatHomeShiftTime(absence.dateKey, absence.startTime, absence.endTime)
          : "Rest of the day",
      });
      absencesByBox.set(box, list);
    }
    const states: Array<"on" | "ahead" | "done" | null> = [];
    const shifts = shiftItems.map((item, index) => {
      const removed = item.isDeletedHistory;
      const when = removed
        ? { countdown: null, tone: "quiet" as HomeCardTone, progress: null, state: null }
        : timing(item, todayKey, nowMinutes);
      if (!removed) states.push(when.state);
      const hidden = removed && Boolean(item.removalHidden);
      const times = span(item, todayKey);
      const facts: HomeCardFact[] = hidden
        ? []
        : [
            // A General shift is already named by its job.
            item.jobName && item.jobName !== item.title
              ? { label: "Job", value: item.jobName }
              : null,
            item.focusAreaName ? { label: input.areaLabel, value: item.focusAreaName } : null,
            times ? { label: "Hours", value: formatHours(times.end - times.start) } : null,
            item.isMentored ? { label: "Training", value: "Mentored" } : null,
          ].filter((fact): fact is HomeCardFact => fact != null);
      const placedIndex = placed.indexOf(item);
      const callOff = removed
        ? null
        : callOffStretches(
            item,
            (timedByBox.get(placedIndex) ?? []).map((absence) => ({
              ...absence,
              name: absence.title,
            })),
          );
      return {
        key: item.key,
        name: hidden ? "Shift removed" : item.title,
        time: hidden ? "" : formatHomeShiftTime(item.dateKey, item.startTime, item.endTime),
        countdown: when.countdown,
        countdownTone: when.tone,
        progress: when.progress,
        facts,
        // A publish's change is news on Home, not a tag (item 62); an
        // approved request's outcome is set on the card below.
        change: null,
        result: null,
        removed,
        previous: removed ? null : item.previous,
        previousText: removed ? null : (item.previousText ?? null),
        // The bar names and times a timed absence, so only an untimed one keeps its line.
        absences:
          placedIndex >= 0
            ? (absencesByBox.get(placedIndex) ?? []).filter(
                (absence) => !callOff || !callOff.some((part) => part.name === absence.name),
              )
            : [],
        callOff,
        notes: item.notes,
        workingWith: removed ? [] : workingWith(item, items, viewerId),
      };
    });
    return {
      ...base,
      kind: "shifts",
      badge: shiftBadge(states, dateKey, todayKey),
      shifts,
      daySpan: shiftItems.length > 1 ? daySpanLine(live, todayKey) : null,
      summary: null,
    };
  }

  if (person && isAwayOn(person, dateKey)) {
    const until = awayReturn(person);
    return {
      ...base,
      kind: "away",
      badge: { label: "Away", tone: "quiet" },
      shifts: [],
      summary: {
        title: until ? `Away until ${formatHomeDay(until)}` : "Away",
        line: "No shifts while you're away",
      },
    };
  }

  if (person?.firstDay && dateKey < person.firstDay) {
    return {
      ...base,
      kind: "beforeFirstDay",
      badge: { label: "First day ahead", tone: "blue" },
      shifts: [],
      summary: {
        title: `Your first day is ${formatHomeDay(person.firstDay)}`,
        line: "Your schedule starts then",
      },
    };
  }

  if (whole && whole.absenceTypeId != null) {
    const isDayOff = whole.absenceTypeId === input.dayOffAbsenceTypeId;
    const name = isDayOff
      ? "Day off"
      : (input.absenceNameById.get(whole.absenceTypeId) ?? whole.title);
    return {
      ...base,
      kind: isDayOff ? "dayOff" : "absence",
      badge: { label: name, tone: "quiet" },
      shifts: [],
      summary: { title: name, line: absenceRunLine(mine, dateKey, whole.absenceTypeId) },
    };
  }

  if (whole) {
    return {
      ...base,
      kind: "absence",
      badge: { label: whole.title, tone: "quiet" },
      shifts: [],
      summary: { title: whole.title, line: "All day" },
    };
  }

  return {
    ...base,
    kind: "empty",
    badge: { label: "Nothing scheduled", tone: "quiet" },
    shifts: [],
    summary: { title: "Nothing scheduled", line: next ? `Next: ${next}` : "No shifts ahead yet" },
  };
}

/**
 * The day the card opens on: today while a shift is on or still ahead, or has
 * no set hours, or when today has an absence, else the next day with a shift,
 * else today.
 */
export function defaultHomeCardDate(
  items: readonly HomeCardItem[],
  viewerId: string | null,
  todayKey: string,
  nowMinutes: number,
): string {
  const mine = items.filter((item) => item.employeeId === viewerId && isWorked(item));
  const open = mine
    .filter((item) => item.dateKey <= todayKey)
    .find((item) => {
      const times = span(item, todayKey);
      // A shift with no set hours has no end to pass, so it holds today all day.
      return times
        ? nowMinutes < times.end && (item.dateKey === todayKey || nowMinutes >= times.start)
        : item.dateKey === todayKey;
    });
  if (open) return open.dateKey;
  // A day off or an absence today is today's news, not a reason to skip ahead.
  const absentToday = items.some(
    (item) =>
      item.employeeId === viewerId &&
      item.dateKey === todayKey &&
      item.isAbsence &&
      !item.isDeletedHistory,
  );
  if (absentToday) return todayKey;
  const ahead = mine
    .map((item) => item.dateKey)
    .filter((date) => date > todayKey)
    .sort()[0];
  return ahead ?? todayKey;
}

const ACTIVE_REQUEST = new Set(["open", "pending_approval"]);

function publishedLine(input: HomeShiftCardInput<unknown, unknown>): string | null {
  const covering = (input.publishes ?? [])
    .filter((range) => range.startDate <= input.dateKey && input.dateKey <= range.endDate)
    .filter((range) => range.publishedAt)
    .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""))[0];
  if (!covering?.publishedAt) return null;
  const at = new Date(covering.publishedAt);
  const zone = input.timeZone ?? undefined;
  const day = at.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: zone });
  const time = at.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone,
  });
  const name = covering.publishedBy ? input.nameById?.get(covering.publishedBy) : undefined;
  return `Published ${day} at ${time}${name ? ` by ${name}` : ""}`;
}

/** Asked to take an open shift: straight to a manager, with no teammate on it. */
export function isOpenShiftAsk(
  request: Pick<HomeCardRequestInput, "type" | "status" | "targetName">,
): boolean {
  return (
    request.type === "pickup" && request.status === "pending_approval" && request.targetName == null
  );
}

export function describeRequest(
  request: HomeCardRequestInput,
  shift = "this shift",
): HomeCardRequest {
  const partner = request.targetName;
  const waitingOnManager = request.status === "pending_approval" || request.type === "calloff";
  if (request.type === "swap") {
    const swap = request.swapFor ? `swap ${shift} for their ${request.swapFor}` : `swap ${shift}`;
    return {
      id: request.id,
      kind: "swap",
      text: waitingOnManager
        ? `${partner ?? "Your teammate"} agreed to ${swap}.`
        : `You asked ${partner ?? "a teammate"} to ${swap}.`,
      waiting: waitingOnManager
        ? "Waiting for a manager"
        : `Waiting for ${partner ?? "your teammate"}`,
    };
  }
  if (request.type === "calloff") {
    return {
      id: request.id,
      kind: "calloff",
      text: `You asked to call off ${shift}.`,
      waiting: "Waiting for a manager",
    };
  }
  if (isOpenShiftAsk(request)) {
    return {
      id: request.id,
      kind: "drop",
      text: "You asked to pick up an open shift.",
      waiting: "Waiting for a manager",
    };
  }
  if (!waitingOnManager) {
    return {
      id: request.id,
      kind: "drop",
      text: partner
        ? `You asked ${partner} to cover ${shift}.`
        : `You offered ${shift} to your team.`,
      waiting: partner ? `Waiting for ${partner}` : "Waiting for someone to pick it up",
    };
  }
  return {
    id: request.id,
    kind: "drop",
    text: `${partner ?? "A teammate"} ${
      request.absenceTypeId != null ? "agreed to cover" : "offered to take"
    } ${shift}.`,
    waiting: "Waiting for a manager",
  };
}

const OUTCOME_TONE: Record<HomeCardOutcome["kind"], HomeCardTone> = {
  new: "green",
  modified: "amber",
  deleted: "red",
};

/** The Home shift card for one day of the viewer's schedule. */
export function buildHomeShiftCard<Change, Note>(
  input: HomeShiftCardInput<Change, Note>,
): HomeShiftCard<Change, Note> {
  const card = buildBaseCard(input);
  const requests = (input.requests ?? [])
    .filter(
      (request) =>
        isOwnShiftRequest(request, input.viewerId) &&
        request.requesterShiftDate === input.dateKey &&
        ACTIVE_REQUEST.has(request.status),
    )
    .map((request) =>
      describeRequest(
        request,
        card.shifts.length > 1 && request.shiftLabel ? `your ${request.shiftLabel}` : undefined,
      ),
    );

  let { badge, shifts } = card;
  const outcome = input.outcome;
  if (outcome?.byShiftKey && card.kind === "shifts") {
    const byShiftKey = outcome.byShiftKey;
    const itemByKey = new Map(input.items.map((item) => [item.key, item]));
    shifts = shifts.map((shift) => {
      const shiftKey = itemByKey.get(shift.key)?.shiftKey;
      const touched = shiftKey ? byShiftKey.get(shiftKey) : undefined;
      return touched
        ? { ...shift, change: { label: touched.label, tone: OUTCOME_TONE[touched.kind] } }
        : shift;
    });
    const removedTags = shifts.map((shift) => (shift.removed ? shift.change : null));
    if (shifts.length > 0 && removedTags.every((tag) => tag != null)) {
      badge = removedTags[0]!;
    }
  } else if (outcome && card.kind === "shifts") {
    const tone = OUTCOME_TONE[outcome.kind];
    const change = { label: outcome.label, tone };
    shifts = shifts.map((shift) =>
      outcome.kind === "deleted"
        ? shift.removed
          ? { ...shift, change }
          : shift
        : shift.removed
          ? shift
          : { ...shift, change },
    );
    if (outcome.kind === "deleted" && shifts.every((shift) => shift.removed)) {
      badge = { label: outcome.label, tone };
    }
  }
  if (input.resultForShift && card.kind === "shifts") {
    const resultFor = input.resultForShift;
    const itemByKey = new Map(input.items.map((item) => [item.key, item]));
    shifts = shifts.map((shift) => {
      const shiftKey = itemByKey.get(shift.key)?.shiftKey;
      const result = shiftKey ? resultFor(shiftKey, shift.removed) : null;
      return result ? { ...shift, change: null, result } : shift;
    });
    // A day whose every shift left tells how in their banners, not again above them.
    if (shifts.length > 0 && shifts.every((shift) => shift.removed && shift.result)) {
      badge = card.badge;
    }
  }

  return {
    ...card,
    badge,
    shifts,
    published:
      card.kind === "shifts" ? publishedLine(input as HomeShiftCardInput<unknown, unknown>) : null,
    requests,
    approvedBy: outcome?.approvedBy ?? null,
  };
}
