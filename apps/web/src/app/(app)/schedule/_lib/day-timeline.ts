import {
  formatScheduleTimeValue,
  formatShiftChangeHours,
  subtractBreakMinutes,
} from "@dubgrid/schedule-core";
import type { ShiftRequestResultLines } from "@dubgrid/domain";
import { withoutAbsenceBesideShifts } from "@/lib/absence-pill";
import type { ScheduleCellInput } from "@/types";

const DAY = 1440;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface DayTimelineSegment {
  shiftId: number | null;
  jobId: number;
  position?: number;
  shiftName?: string | null;
  focusAreaId?: number | null;
  isShiftless?: boolean;
  startTime?: string | null;
  endTime?: string | null;
  isMentored?: boolean;
  /** The shift's lasting key (item 65a). */
  shiftKey?: string | null;
}

/** An editor's unpublished change to a cell; "removed" cells carry what staff still see. */
export interface DayTimelineDraft {
  kind: "new" | "changed" | "removed";
  /** What staff see now, for "Changed from Day". */
  was: string | null;
}

/** One person's cell on a day, as the viewer sees it (a draft for editors). */
export interface DayTimelineCell {
  segments: DayTimelineSegment[];
  customStartTime?: string | null;
  customEndTime?: string | null;
  restOfDayAbsenceTypeId?: number | null;
  restOfDayAbsenceStartTime?: string | null;
  restOfDayAbsenceEndTime?: string | null;
  draft?: DayTimelineDraft | null;
}

export type DayTimelineWaitingOn = "manager" | "teammate";

/** The waiting requests on a person's day, already worded. */
export interface DayTimelineRequests {
  waitingOn: DayTimelineWaitingOn;
  requests: Array<{
    id: string;
    kind: string;
    waitingOn: DayTimelineWaitingOn;
    /** What it waits for, as the grid's hover card words it. */
    status?: string;
    body: string | null;
    asked: string;
    /** The day's shifts it is about, by their order in the cell. */
    segmentIndexes: number[];
  }>;
}

/** Why someone is off all day: a whole-day absence, or Away. */
export interface DayTimelineAbsence {
  name: string;
  absenceTypeId: number | null;
  detail: string | null;
}

export interface DayTimelinePerson {
  id: string;
  name: string;
  certification: string;
  focusAreaIds: number[];
}

export interface DayTimelineOpenShift {
  id: string;
  date: string;
  focusAreaId: number;
  segments?: DayTimelineSegment[];
  shiftIds?: Array<number | null>;
  jobIds?: number[];
  customStartTime: string | null;
  customEndTime: string | null;
  calledOffBy?: string;
  needed?: number;
  /**
   * Open shifts added from Day (item 64b): how many of `needed` the draft adds
   * that staff can't see yet, and how many come from an added need rather than
   * a weekly requirement, so Remove can take them back.
   */
  added?: { unpublished: number; removable: number } | null;
  /** What choosing it does for the viewer; only claiming is open in Day. */
  viewerAction?: "assign" | "volunteer" | "details";
}

/** What an added open shift is for, so Remove can take one back. */
export interface DayTimelineOpenShiftTarget {
  focusAreaId: number;
  shiftId: number;
  jobId: number;
}

export interface DayTimelineInput {
  dateKey: string;
  people: DayTimelinePerson[];
  viewerEmployeeId: string | null;
  cellFor: (employeeId: string, dateKey: string) => DayTimelineCell | null;
  /** In the organization's order; an area left out is filtered away. */
  focusAreas: Array<{ id: number; name: string }>;
  shifts: ReadonlyMap<
    number,
    {
      name: string;
      startTime?: string | null;
      endTime?: string | null;
      focusAreaId?: number | null;
      breakMinutes?: number | null;
    }
  >;
  jobs: ReadonlyMap<
    number,
    {
      name: string;
      /** Named on a person's bar; some jobs are hidden on the grid. */
      shown: boolean;
      /** A job someone can pick, so an open shift says it needs one; false for no job. */
      pickable: boolean;
      durationMinutes: number | null;
    }
  >;
  absenceNames: ReadonlyMap<number, string>;
  openShifts: DayTimelineOpenShift[];
  /** Minutes since the day's midnight when the day is today, else null. */
  nowMinute: number | null;
  /** The schedule notes on one shift, named and colored. */
  notesFor?: (
    employeeId: string,
    dateKey: string,
    focusAreaId: number | null,
    segment: DayTimelineSegment,
  ) => Array<{ name: string; color: string }>;
  /** Requests waiting on a person's day, for editors. */
  requestsFor?: (employeeId: string, dateKey: string) => DayTimelineRequests | null;
  /** How a shift came to its person through an approved request, worded. */
  requestResultFor?: (
    employeeId: string,
    segment: DayTimelineSegment,
  ) => ShiftRequestResultLines | null;
  /** Why someone with nothing to work is off all day. */
  absenceFor?: (employeeId: string, dateKey: string) => DayTimelineAbsence | null;
  /** List every area, even one nobody works, so a scheduler can add open shifts to it. */
  listEveryArea?: boolean;
}

export interface DayTimelineTag {
  kind: "note" | "request" | "draft";
  text: string;
  /** A note's own color. */
  color: string | null;
  /** Who a waiting request waits on. */
  waitingOn: DayTimelineWaitingOn | null;
}

/** A bar's hover card, read the way the grid's shift hover card reads. */
export interface DayTimelineHover {
  name: string;
  isYou: boolean;
  /** The day the shift belongs to: the day before for last night's. */
  dateKey: string;
  entry: {
    label: string;
    jobName: string | null;
    focusAreaName: string | null;
    timeLabel: string | null;
    isCustomTime: boolean;
    isMentored: boolean;
    requestResult?: ShiftRequestResultLines | null;
  };
  notes: string[];
  requests: Array<{
    waitingOn: DayTimelineWaitingOn;
    status: string;
    body: string | null;
    asked: string;
  }>;
  /** Lines under the shift: an unpublished change, how many an open shift needs. */
  details: string[];
}

export interface DayTimelineBar {
  kind: "work" | "absence" | "open";
  /** The shift whose color a work or open bar takes. */
  shiftId: number | null;
  /** The absence type an absence bar is drawn in. */
  absenceTypeId: number | null;
  /** Minutes from the day's midnight; never below 0. */
  start: number;
  end: number;
  /** It began the day before. */
  clippedStart: boolean;
  /** On today, already over. */
  past: boolean;
  label: string;
  /** "2 needed" on an open shift, kept whole when its label is cut short. */
  needed?: string;
  title: string;
  hover: DayTimelineHover;
  tags: DayTimelineTag[];
  /** The corner fold of a waiting request (item 57). */
  fold: DayTimelineWaitingOn | null;
  draft: DayTimelineDraft["kind"] | null;
}

export interface DayTimelineRow {
  key: string;
  kind: "person" | "open";
  /** The person on the row, for their avatar; null on an open shift. */
  personId: string | null;
  name: string;
  certification: string;
  isYou: boolean;
  onDuty: boolean;
  /** Every shift on it is removed in the draft: it neither works nor counts. */
  removed: boolean;
  bars: DayTimelineBar[];
  /** An open shift added from Day that nobody fills yet, which Remove takes back. */
  removable: DayTimelineOpenShiftTarget | null;
  /** The open shift the viewer can claim, by its id. */
  claimable: string | null;
}

export interface DayTimelineArea {
  key: string;
  /** Null on a group that isn't an area. */
  focusAreaId: number | null;
  name: string;
  headcount: number;
  onDutyCount: number;
  rows: DayTimelineRow[];
}

export interface DayTimelineNoSetHoursRow {
  key: string;
  personId: string;
  name: string;
  certification: string;
  isYou: boolean;
  text: string;
}

export interface DayTimelineAbsentRow {
  key: string;
  personId: string;
  name: string;
  certification: string;
  isYou: boolean;
  absenceTypeId: number | null;
  text: string;
  detail: string | null;
}

export interface DayTimelineModel {
  areas: DayTimelineArea[];
  noSetHours: DayTimelineNoSetHoursRow[];
  absent: DayTimelineAbsentRow[];
  /** Waiting requests on the day, each counted once. */
  requestsWaiting: number;
  /** People whose day has a change not yet published. */
  unpublishedCount: number;
  workingCount: number;
  /** Null unless the day is today. */
  onDutyCount: number | null;
  openShiftCount: number;
  /** Where the axis ends, in minutes from midnight: at least the next midnight. */
  axisEnd: number;
  nowMinute: number | null;
}

export function clockMinutes(value: string): number {
  const [hours, minutes] = value.slice(0, 5).split(":").map(Number);
  return hours * 60 + (minutes || 0);
}

function clockText(minutes: number): string {
  const wrapped = ((minutes % DAY) + DAY) % DAY;
  const hours = `${Math.floor(wrapped / 60)}`.padStart(2, "0");
  const mins = `${wrapped % 60}`.padStart(2, "0");
  return formatScheduleTimeValue(`${hours}:${mins}`);
}

function weekdayOf(dateKey: string, offsetDays: number): string {
  const date = new Date(`${dateKey}T00:00:00`);
  date.setDate(date.getDate() + offsetDays);
  return WEEKDAYS[date.getDay()];
}

function previousDateKey(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00`);
  date.setDate(date.getDate() - 1);
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** "7:00 AM", "Mon 7:00 AM" past midnight, "Sat 11:00 PM" before it. */
function momentText(minutes: number, dateKey: string): string {
  if (minutes >= DAY) return `${weekdayOf(dateKey, 1)} ${clockText(minutes)}`;
  if (minutes < 0) return `${weekdayOf(dateKey, -1)} ${clockText(minutes)}`;
  return clockText(minutes);
}

function part(value: string | null | undefined, index: number, count: number): string | null {
  return (value ?? "").split("|")[count === 1 ? 0 : index]?.trim().slice(0, 5) || null;
}

function hoursText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours && rest) return `${hours}h ${rest}m`;
  return hours ? `${hours}h` : `${rest}m`;
}

interface TimedSegment {
  shiftId: number | null;
  shiftName: string;
  jobName: string | null;
  /** The job spelled out, the default one included, for the hover card. */
  fullJobName: string | null;
  breakMinutes: number | null;
  start: number;
  end: number;
  /** Its own hours, when they differ from the shift's regular hours. */
  ownHours: string | null;
  focusAreaId: number | null;
  /** Its place among the cell's shifts. */
  index: number;
  source: DayTimelineSegment;
}

function sortedSegments(segments: DayTimelineSegment[]): DayTimelineSegment[] {
  return [...segments].sort((left, right) => (left.position ?? 0) - (right.position ?? 0));
}

function scheduledTimes(
  segment: DayTimelineSegment,
  input: DayTimelineInput,
): { start: string; end: string } | null {
  const shift = segment.shiftId != null ? input.shifts.get(segment.shiftId) : undefined;
  const start = (segment.startTime ?? shift?.startTime ?? null)?.slice(0, 5) ?? null;
  const end = (segment.endTime ?? shift?.endTime ?? null)?.slice(0, 5) ?? null;
  return start && end ? { start, end } : null;
}

function jobLabel(jobId: number, input: DayTimelineInput): string | null {
  const job = input.jobs.get(jobId);
  return job?.shown ? job.name : null;
}

/** An open shift always says which job it needs, even one hidden on the grid. */
function openShiftJobName(jobId: number, input: DayTimelineInput): string | null {
  const job = input.jobs.get(jobId);
  return job?.pickable ? job.name : null;
}

/** The custom times an absence beside a shift didn't cut. */
function baseCustomTimes(
  cell: DayTimelineCell,
  segments: DayTimelineSegment[],
  input: DayTimelineInput,
) {
  if (cell.restOfDayAbsenceTypeId == null) {
    return { start: cell.customStartTime ?? null, end: cell.customEndTime ?? null };
  }
  const state: ScheduleCellInput = {
    kind: "worked",
    segments: segments.map((segment, index) => ({
      shiftId: segment.shiftId,
      jobId: segment.jobId,
      position: index,
    })),
    absenceTypeId: cell.restOfDayAbsenceTypeId,
    customStartTime: cell.customStartTime ?? null,
    customEndTime: cell.customEndTime ?? null,
    absenceStartTime: cell.restOfDayAbsenceStartTime ?? null,
    absenceEndTime: cell.restOfDayAbsenceEndTime ?? null,
    seriesId: null,
    fromRecurring: false,
  };
  const scheduled = segments.map((segment) => {
    const times = scheduledTimes(segment, input);
    return { startTime: times?.start ?? null, endTime: times?.end ?? null };
  });
  const base = withoutAbsenceBesideShifts(state, scheduled);
  return { start: base.customStartTime ?? null, end: base.customEndTime ?? null };
}

function timedSegments(
  cell: DayTimelineCell,
  input: DayTimelineInput,
): { timed: TimedSegment[]; untimed: DayTimelineSegment[] } {
  const segments = sortedSegments(cell.segments);
  const count = segments.length;
  const base = baseCustomTimes(cell, segments, input);
  const timed: TimedSegment[] = [];
  const untimed: DayTimelineSegment[] = [];
  segments.forEach((segment, index) => {
    const scheduled = scheduledTimes(segment, input);
    if (!scheduled || segment.isShiftless) {
      untimed.push(segment);
      return;
    }
    const start = clockMinutes(part(cell.customStartTime, index, count) ?? scheduled.start);
    let end = clockMinutes(part(cell.customEndTime, index, count) ?? scheduled.end);
    if (end <= start) end += DAY;
    const baseStart = part(base.start, index, count) ?? scheduled.start;
    const baseEnd = part(base.end, index, count) ?? scheduled.end;
    const differs = baseStart !== scheduled.start || baseEnd !== scheduled.end;
    const shift = segment.shiftId != null ? input.shifts.get(segment.shiftId) : undefined;
    timed.push({
      shiftId: segment.shiftId,
      shiftName: segment.shiftName ?? shift?.name ?? "Shift",
      jobName: jobLabel(segment.jobId, input),
      fullJobName: input.jobs.get(segment.jobId)?.name ?? null,
      breakMinutes: shift?.breakMinutes ?? null,
      start,
      end,
      ownHours: differs
        ? `${clockText(clockMinutes(baseStart))} - ${clockText(clockMinutes(baseEnd))}`
        : null,
      focusAreaId: segment.focusAreaId ?? shift?.focusAreaId ?? null,
      index,
      source: segment,
    });
  });
  return { timed, untimed };
}

function isPast(end: number, nowMinute: number | null): boolean {
  return nowMinute != null && end <= nowMinute;
}

function rangeText(start: number, end: number): string {
  return `${clockText(start)} - ${clockText(end)}`;
}

function shiftEntry(segment: TimedSegment, input: DayTimelineInput): DayTimelineHover["entry"] {
  const worked = subtractBreakMinutes(segment.end - segment.start, segment.breakMinutes);
  return {
    label: segment.shiftName,
    jobName: segment.fullJobName,
    focusAreaName: areaNameOf(segment.focusAreaId, input),
    timeLabel: [
      rangeText(segment.start, segment.end),
      worked > 0 ? formatShiftChangeHours(worked) : null,
    ]
      .filter(Boolean)
      .join(" · "),
    isCustomTime: segment.ownHours != null,
    isMentored: segment.source.isMentored ?? false,
  };
}

function areaNameOf(areaId: number | null, input: DayTimelineInput): string | null {
  return areaId == null
    ? null
    : (input.focusAreas.find((area) => area.id === areaId)?.name ?? null);
}

function workBar(
  segment: TimedSegment,
  offset: number,
  person: { name: string; titleName: string; isYou: boolean; dateKey: string },
  input: DayTimelineInput,
): DayTimelineBar | null {
  const personName = person.titleName;
  const start = segment.start + offset;
  const end = segment.end + offset;
  if (end <= 0) return null;
  const clipped = start < 0;
  const detail = clipped ? `from ${momentText(start, input.dateKey)}` : segment.ownHours;
  const label = [segment.shiftName, segment.jobName, detail].filter(Boolean).join(" · ");
  const range = `${momentText(start, input.dateKey)} - ${momentText(end, input.dateKey)}`;
  return {
    kind: "work",
    shiftId: segment.shiftId,
    absenceTypeId: null,
    start: Math.max(0, start),
    end,
    clippedStart: clipped,
    past: isPast(end, input.nowMinute),
    label,
    title: [personName, segment.shiftName, segment.jobName, range].filter(Boolean).join(" · "),
    hover: {
      name: person.name,
      isYou: person.isYou,
      dateKey: person.dateKey,
      entry: shiftEntry(segment, input),
      notes: [],
      requests: [],
      details: [],
    },
    tags: [],
    fold: null,
    draft: null,
  };
}

function draftText(draft: DayTimelineDraft): string {
  if (draft.kind === "new") return "New, not published";
  if (draft.kind === "removed") return "Removed, not published";
  return draft.was ? `Changed from ${draft.was}, not published` : "Changed, not published";
}

/**
 * What a supervisor shouldn't miss on one shift: mentored, its notes, a
 * request waiting on it, and an unpublished change.
 */
function withDetails(
  bar: DayTimelineBar,
  segment: TimedSegment,
  context: {
    personId: string;
    dateKey: string;
    cell: DayTimelineCell;
    requests: DayTimelineRequests | null;
    input: DayTimelineInput;
  },
): DayTimelineBar {
  const { personId, dateKey, cell, requests, input } = context;
  const tags: DayTimelineTag[] = [];
  const titles = [bar.title];
  const requestResult = input.requestResultFor?.(personId, segment.source) ?? null;
  const hover: DayTimelineHover = {
    ...bar.hover,
    entry: requestResult ? { ...bar.hover.entry, requestResult } : bar.hover.entry,
    notes: [],
    requests: [],
    details: [],
  };
  if (segment.source.isMentored) titles.push("Mentored shift");
  for (const note of input.notesFor?.(personId, dateKey, segment.focusAreaId, segment.source) ??
    []) {
    tags.push({ kind: "note", text: note.name, color: note.color, waitingOn: null });
    titles.push(`Schedule note: ${note.name}`);
    hover.notes.push(note.name);
  }
  const waiting = (requests?.requests ?? []).filter((request) =>
    request.segmentIndexes.includes(segment.index),
  );
  for (const request of waiting) {
    tags.push({
      kind: "request",
      text: `${request.kind} waiting`,
      color: null,
      waitingOn: request.waitingOn,
    });
    titles.push([request.body, request.asked].filter(Boolean).join(" "));
    hover.requests.push({
      waitingOn: request.waitingOn,
      status: request.status ?? `${request.kind} waiting`,
      body: request.body,
      asked: request.asked,
    });
  }
  const draft = cell.draft ?? null;
  if (draft) {
    tags.push({ kind: "draft", text: draftText(draft), color: null, waitingOn: null });
    const sentence =
      draft.kind === "removed"
        ? "Removed in the draft. Staff still see it until it's published."
        : draft.kind === "new"
          ? "Added in the draft. Not published yet, so staff can't see it."
          : `Changed in the draft${draft.was ? `. Staff still see ${draft.was}` : ""}.`;
    titles.push(sentence);
    hover.details.push(sentence);
  }
  const fold = waiting.some((request) => request.waitingOn === "manager")
    ? "manager"
    : waiting.length > 0
      ? "teammate"
      : null;
  return {
    ...bar,
    label: segment.source.isMentored ? `${bar.label} (Mentored)` : bar.label,
    tags,
    fold,
    draft: draft?.kind ?? null,
    title: titles.join("\n"),
    hover,
  };
}

function absenceBar(
  cell: DayTimelineCell,
  person: { name: string; titleName: string; isYou: boolean; dateKey: string },
  input: DayTimelineInput,
): DayTimelineBar | null {
  const personName = person.titleName;
  const typeId = cell.restOfDayAbsenceTypeId;
  if (typeId == null || !cell.restOfDayAbsenceStartTime || !cell.restOfDayAbsenceEndTime) {
    return null;
  }
  const name = input.absenceNames.get(typeId) ?? "Absence";
  const start = clockMinutes(cell.restOfDayAbsenceStartTime);
  let end = clockMinutes(cell.restOfDayAbsenceEndTime);
  if (end <= start) end += DAY;
  const range = `${clockText(start)} - ${clockText(end)}`;
  return {
    kind: "absence",
    shiftId: null,
    absenceTypeId: typeId,
    start,
    end,
    clippedStart: false,
    past: isPast(end, input.nowMinute),
    label: `${name} · ${range}`,
    title: `${personName} · ${name} · ${range}`,
    hover: {
      name: person.name,
      isYou: person.isYou,
      dateKey: person.dateKey,
      entry: {
        label: name,
        jobName: null,
        focusAreaName: null,
        timeLabel: `${range}, not worked`,
        isCustomTime: false,
        isMentored: false,
      },
      notes: [],
      requests: [],
      details: [],
    },
    tags: [],
    fold: null,
    draft: null,
  };
}

interface AreaBucket {
  key: string;
  focusAreaId: number;
  name: string;
  order: number;
  rows: DayTimelineRow[];
}

/** "Open Day shift", or "Open Evening Shift" when the name already says it. */
function openShiftTitle(shiftName: string): string {
  return /\bshift$/i.test(shiftName) ? `Open ${shiftName}` : `Open ${shiftName} shift`;
}

function openShiftRow(
  openShift: DayTimelineOpenShift,
  input: DayTimelineInput,
  part: { needed: number; unpublished: boolean; removable: boolean },
): DayTimelineRow {
  const segments =
    openShift.segments && openShift.segments.length > 0
      ? openShift.segments
      : (openShift.shiftIds ?? []).map((shiftId, index) => ({
          shiftId,
          jobId: openShift.jobIds?.[index] ?? -1,
          position: index,
        }));
  const { timed } = timedSegments(
    {
      segments,
      customStartTime: openShift.customStartTime,
      customEndTime: openShift.customEndTime,
    },
    input,
  );
  const needed = `${part.needed} needed`;
  const calledOff = openShift.calledOffBy ? `${openShift.calledOffBy} called off` : null;
  const notPublished = part.unpublished ? "Not published" : null;
  const bars = timed.map((segment) => {
    const range = `${momentText(segment.start, input.dateKey)} - ${momentText(segment.end, input.dateKey)}`;
    const jobName = openShiftJobName(segment.source.jobId, input);
    const label = [
      openShiftTitle(segment.shiftName),
      jobName,
      segment.ownHours,
      calledOff,
      notPublished,
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      kind: "open" as const,
      shiftId: segment.shiftId,
      absenceTypeId: null,
      start: segment.start,
      end: segment.end,
      clippedStart: false,
      past: isPast(segment.end, input.nowMinute),
      label,
      needed,
      title: [openShiftTitle(segment.shiftName), jobName, range, needed, calledOff, notPublished]
        .filter(Boolean)
        .join(" · "),
      hover: {
        name: "Open shift",
        isYou: false,
        dateKey: input.dateKey,
        entry: {
          ...shiftEntry(segment, input),
          focusAreaName: areaNameOf(openShift.focusAreaId, input),
        },
        notes: [],
        requests: [],
        details: [
          needed,
          calledOff,
          part.unpublished ? "Added in the draft. Not published yet, so staff can't see it." : null,
        ].filter((line): line is string => !!line),
      },
      tags: [],
      fold: null,
      draft: part.unpublished ? ("new" as const) : null,
    };
  });
  const first = timed[0];
  return {
    key: `open:${openShift.id}${part.unpublished ? ":draft" : ""}`,
    kind: "open",
    personId: null,
    name: "Open shift",
    certification: "",
    isYou: false,
    onDuty: false,
    removed: false,
    bars,
    removable:
      part.removable && first && first.shiftId != null && first.source.jobId >= 0
        ? {
            focusAreaId: openShift.focusAreaId,
            shiftId: first.shiftId,
            jobId: first.source.jobId,
          }
        : null,
    claimable: openShift.viewerAction === "volunteer" ? openShift.id : null,
  };
}

/**
 * An open shift's row, split in two when the draft adds to it: what staff
 * already see, then the open shifts that aren't published yet (item 64b).
 */
function openShiftRows(openShift: DayTimelineOpenShift, input: DayTimelineInput): DayTimelineRow[] {
  const needed = Math.max(1, openShift.needed ?? 1);
  const unpublished = Math.min(needed, Math.max(0, openShift.added?.unpublished ?? 0));
  const removable = (openShift.added?.removable ?? 0) > 0;
  const rows: DayTimelineRow[] = [];
  if (needed > unpublished) {
    rows.push(
      openShiftRow(openShift, input, {
        needed: needed - unpublished,
        unpublished: false,
        removable: removable && unpublished === 0,
      }),
    );
  }
  if (unpublished > 0) {
    rows.push(
      openShiftRow(openShift, input, { needed: unpublished, unpublished: true, removable }),
    );
  }
  return rows;
}

/** How many people an open shift row stands for. */
function openShiftNeededOf(row: DayTimelineRow, openShift: DayTimelineOpenShift): number {
  const needed = Math.max(1, openShift.needed ?? 1);
  const unpublished = Math.min(needed, Math.max(0, openShift.added?.unpublished ?? 0));
  return row.key.endsWith(":draft") ? unpublished : needed - unpublished;
}

function rowStart(row: DayTimelineRow): number {
  return row.bars.length > 0 ? Math.min(...row.bars.map((bar) => bar.start)) : DAY;
}

/** Who works one day, by area, for the Schedule's Day view (item 64a). */
export function buildDayTimeline(input: DayTimelineInput): DayTimelineModel {
  const areaOrder = new Map(input.focusAreas.map((area, index) => [area.id, index]));
  const areaName = new Map(input.focusAreas.map((area) => [area.id, area.name]));
  const buckets = new Map<string, AreaBucket>();
  const bucketFor = (areaId: number | null): AreaBucket | null => {
    if (areaId == null || !areaOrder.has(areaId)) return null;
    const key = `area:${areaId}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        focusAreaId: areaId,
        name: areaName.get(areaId)!,
        order: areaOrder.get(areaId)!,
        rows: [],
      };
      buckets.set(key, bucket);
    }
    return bucket;
  };
  const yesterday = previousDateKey(input.dateKey);
  const noSetHours: DayTimelineNoSetHoursRow[] = [];
  const absent: DayTimelineAbsentRow[] = [];
  const waitingRequests = new Set<string>();
  let unpublishedCount = 0;
  let working = 0;
  let onDuty = 0;
  let maxEnd = DAY;

  for (const person of input.people) {
    const isYou = person.id === input.viewerEmployeeId;
    const name = person.name;
    // Hover text names the viewer first, then says it's them.
    const titleName = isYou ? `${person.name} (You)` : person.name;
    const bars: DayTimelineBar[] = [];
    let areaId: number | null = null;
    let worksToday = false;

    const before = input.cellFor(person.id, yesterday);
    if (before && before.draft?.kind !== "removed") {
      const requests = input.requestsFor?.(person.id, yesterday) ?? null;
      for (const segment of timedSegments(before, input).timed) {
        const bar = workBar(segment, -DAY, { name, titleName, isYou, dateKey: yesterday }, input);
        if (!bar) continue;
        bars.push(
          withDetails(bar, segment, {
            personId: person.id,
            dateKey: yesterday,
            cell: { ...before, draft: null },
            requests,
            input,
          }),
        );
        areaId ??= segment.focusAreaId;
      }
    }

    const cell = input.cellFor(person.id, input.dateKey);
    const removedToday = cell?.draft?.kind === "removed";
    if (cell) {
      const { timed, untimed } = timedSegments(cell, input);
      const requests = input.requestsFor?.(person.id, input.dateKey) ?? null;
      for (const request of requests?.requests ?? []) {
        waitingRequests.add(request.id);
      }
      if (cell.draft) unpublishedCount += 1;
      for (const segment of timed) {
        const bar = workBar(segment, 0, { name, titleName, isYou, dateKey: input.dateKey }, input);
        if (bar) {
          bars.push(
            withDetails(bar, segment, {
              personId: person.id,
              dateKey: input.dateKey,
              cell,
              requests,
              input,
            }),
          );
        }
        if (timed[0] === segment) areaId = segment.focusAreaId ?? areaId;
      }
      const absence =
        timed.length > 0
          ? absenceBar(cell, { name, titleName, isYou, dateKey: input.dateKey }, input)
          : null;
      if (absence) bars.push(absence);
      for (const segment of untimed) {
        const shiftlessArea =
          segment.focusAreaId ?? person.focusAreaIds.find((id) => areaOrder.has(id)) ?? null;
        if (shiftlessArea == null || !areaOrder.has(shiftlessArea)) continue;
        const job = input.jobs.get(segment.jobId);
        noSetHours.push({
          key: `${person.id}:${segment.jobId}:${segment.position ?? 0}`,
          personId: person.id,
          name,
          certification: person.certification,
          isYou,
          text: [
            job?.name ?? segment.shiftName ?? "Work",
            job?.durationMinutes ? hoursText(job.durationMinutes) : null,
            areaName.get(shiftlessArea),
          ]
            .filter(Boolean)
            .join(" · "),
        });
        worksToday = true;
      }
    }

    if (bars.length > 0) {
      areaId ??= person.focusAreaIds.find((id) => areaOrder.has(id)) ?? null;
      const bucket = bucketFor(areaId);
      if (bucket) {
        const removed = bars.every((bar) => bar.draft === "removed");
        const isOnDuty =
          input.nowMinute != null &&
          bars.some(
            (bar) =>
              bar.kind === "work" &&
              bar.draft !== "removed" &&
              bar.start <= input.nowMinute! &&
              input.nowMinute! < bar.end,
          );
        if (isOnDuty) onDuty += 1;
        maxEnd = Math.max(maxEnd, ...bars.map((bar) => bar.end));
        bucket.rows.push({
          key: `person:${person.id}`,
          kind: "person",
          personId: person.id,
          name,
          certification: person.certification,
          isYou,
          onDuty: isOnDuty,
          removed,
          removable: null,
          claimable: null,
          // A shift with no area of its own is in the row's area, as the grid's card says.
          bars: bars.map((bar) =>
            bar.kind === "work" && !bar.hover.entry.focusAreaName
              ? {
                  ...bar,
                  hover: {
                    ...bar.hover,
                    entry: { ...bar.hover.entry, focusAreaName: bucket.name },
                  },
                }
              : bar,
          ),
        });
        worksToday = !removed;
      }
    }
    if (worksToday) {
      working += 1;
    } else if (!cell || removedToday) {
      const absence = input.absenceFor?.(person.id, input.dateKey) ?? null;
      const homeArea = person.focusAreaIds.find((id) => areaOrder.has(id)) ?? null;
      if (absence && homeArea != null) {
        absent.push({
          key: `absent:${person.id}`,
          personId: person.id,
          name,
          certification: person.certification,
          isYou,
          absenceTypeId: absence.absenceTypeId,
          text: absence.name,
          detail: [absence.detail, areaName.get(homeArea)].filter(Boolean).join(" · ") || null,
        });
      }
    }
  }

  let openShiftCount = 0;
  for (const openShift of input.openShifts) {
    if (openShift.date !== input.dateKey) continue;
    const bucket = bucketFor(openShift.focusAreaId);
    if (!bucket) continue;
    for (const row of openShiftRows(openShift, input)) {
      if (row.bars.length === 0) continue;
      if (row.bars.some((bar) => !bar.past)) openShiftCount += openShiftNeededOf(row, openShift);
      maxEnd = Math.max(maxEnd, ...row.bars.map((bar) => bar.end));
      bucket.rows.push(row);
    }
  }

  if (input.listEveryArea) {
    for (const area of input.focusAreas) bucketFor(area.id);
  }

  const areas = [...buckets.values()]
    .sort((left, right) => left.order - right.order)
    .map((bucket) => {
      const rows = [...bucket.rows].sort(
        (left, right) =>
          rowStart(left) - rowStart(right) ||
          (left.kind === right.kind ? 0 : left.kind === "person" ? -1 : 1),
      );
      const people = rows.filter((row) => row.kind === "person" && !row.removed);
      return {
        key: bucket.key,
        focusAreaId: bucket.focusAreaId,
        name: bucket.name,
        headcount: people.length,
        onDutyCount: people.filter((row) => row.onDuty).length,
        rows,
      };
    });

  return {
    areas,
    noSetHours,
    absent: absent.sort((left, right) => left.name.localeCompare(right.name)),
    requestsWaiting: waitingRequests.size,
    unpublishedCount,
    workingCount: working,
    onDutyCount: input.nowMinute == null ? null : onDuty,
    openShiftCount,
    axisEnd: Math.max(DAY, Math.ceil(maxEnd / 60) * 60),
    nowMinute: input.nowMinute,
  };
}

/** A mark on every hour from midnight to the axis's end; `dayTimelineShownHours` picks which show. */
export function dayTimelineTicks(
  dateKey: string,
  axisEnd: number,
): Array<{ minute: number; label: string }> {
  const ticks: Array<{ minute: number; label: string }> = [];
  for (let minute = 0; minute <= axisEnd; minute += 60) {
    const clock = clockText(minute).replace(":00", "");
    // Either can be the next day's first hour, depending on which hours show.
    const startsNextDay = axisEnd > DAY && (minute === DAY || minute === DAY + 60);
    ticks.push({ minute, label: startsNextDay ? `${weekdayOf(dateKey, 1)} ${clock}` : clock });
  }
  return ticks;
}

/**
 * The hours that show: the even ones, but after the current time the odd ones when it
 * covers the next even hour and not the odd one behind it, so the spacing stays two
 * hours. With no hour left after the time, the end of the day shows instead.
 */
export function dayTimelineShownHours(
  hours: ReadonlyArray<{ minute: number; covered: boolean }>,
  nowMinute: number | null,
  axisEnd: number,
): Set<number> {
  const clear = new Set(hours.filter((hour) => !hour.covered).map((hour) => hour.minute));
  const now = nowMinute ?? axisEnd;
  const nextEven = (Math.floor(now / 120) + 1) * 120;
  const oddAfter = nextEven < axisEnd && !clear.has(nextEven) && clear.has(nextEven + 60);
  const shown = new Set(
    [...clear].filter(
      (minute) => minute < axisEnd && minute % 120 === (oddAfter && minute > now ? 60 : 0),
    ),
  );
  const anyAfter = [...shown].some((minute) => minute > now);
  if (nowMinute != null && !anyAfter && clear.has(axisEnd)) shown.add(axisEnd);
  return shown;
}

export function dayTimelineNowText(nowMinute: number): string {
  return clockText(nowMinute);
}

/** Whether the now label reaches an hour's digits; covering only its AM or PM doesn't count. */
export function nowLabelCoversDigits(
  now: { left: number; right: number },
  digits: { left: number; right: number },
): boolean {
  return now.left < digits.right && now.right > digits.left;
}
