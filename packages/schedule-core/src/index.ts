import type {
  MobileFocusArea,
  MobileOpenShift,
  MobileScheduleEntry,
  MobileScheduleEntrySegment,
  MobileShiftRequest,
} from "@dubgrid/contracts";
import {
  TEAM_SCHEDULE_ALL_FOCUS_AREAS_KEY,
  type ScheduleEntryLike,
  type MobileScheduleRange,
  type TimeRange,
  type ShiftTimeSourceLike,
  type ShiftRequestLike,
  type MobileScheduleSection,
  type MobileScheduleWeekDay,
  type MobileScheduleMonthDay,
  type TeamScheduleFocusAreaTab,
  type MobileScheduleTimeGroup,
  type MobileScheduleShiftGroup,
  type MeScheduleSegmentItem,
  type FeaturedMeScheduleSegment,
  type WeeklyHoursSummary,
  type MeShiftRequestSections,
  type AvailableShiftFeedItem,
  type AvailableShiftDateGroup,
  type AvailableOpenShiftFeed,
  type LegacyMobileShiftRequest,
} from "./types";

export * from "./types";
export * from "./coverage";
export * from "./coverage-assembly";
export * from "./coverage-matrix";
export * from "./coverage-change-text";
export * from "./coverage-suggestions";
export * from "./coverage-suggestion-text";
export * from "./preference-fit";
export * from "./requests-assembly";
export * from "./hours-assembly";
export * from "./work-limits";
export * from "./request-work-limits";
export * from "./week-day-hours";
export * from "./person-words";
export * from "./pay-period";
export * from "./date-formatter";
export * from "./dates";
export * from "./schedule-notes";
import {
  parseIsoDate,
  getScheduleWeekStartDate,
  getScheduleMonthStartDate,
  getScheduleMonthEndDate,
  getDaysBetweenIsoDates,
  getIsoDateInTimeZone,
  getCurrentTimeValueInTimeZone,
  addDaysToIsoDate,
  formatDate,
  formatScheduleDayLabel,
  formatScheduleSectionSubtitle,
  formatScheduleTimeRange,
  formatScheduleTimeValue,
} from "./dates";
export * from "./entry-accessors";
import {
  getScheduleEntryStartTime,
  getScheduleEntryEndTime,
  getScheduleEntryCustomStartTime,
  getScheduleEntryCustomEndTime,
  getScheduleEntryAbsenceTypeId,
  getScheduleEntryTitle,
  getScheduleEntryFocusAreaId,
  getScheduleEntryFocusAreaName,
  getScheduleEntryDisplayFocusAreaName,
  getScheduleEntrySegments,
  splitPipeParts,
  hasPipeParts,
} from "./entry-accessors";
export * from "./schedule-time";
import {
  getSortableTime,
  sortScheduleEntries,
  expandTimeRange,
  isTimeWithinRange,
  getShiftRangeMinutes,
  toShiftTimeRange,
  hasShiftStartedAtTimeRanges,
  hasShiftRequestStarted,
  subtractBreakMinutes,
  getSegmentScheduledMinutes,
  formatHoursLabel,
  toHoursValue,
  getEntrySegmentSortTime,
} from "./schedule-time";
export * from "./team-schedule";
export * from "./open-shifts";
export * from "./segment-alignment";
export * from "./absence-side";
export * from "./absence-runs";
export * from "./call-off";
export * from "./shift-change";
export * from "./shift-change-input";
export * from "./shift-change-text";
export * from "./shift-change-fields";
export * from "./shift-change-records";
export * from "./request-text";
import { getRequestSortTime } from "./open-shifts";

export function isDeletedScheduleHistory(entry: Pick<ScheduleEntryLike, "change">): boolean {
  return entry.change?.kind === "deleted";
}

export function buildMeScheduleSegmentItems(
  entries: ReadonlyArray<ScheduleEntryLike>,
): MeScheduleSegmentItem[] {
  const items: MeScheduleSegmentItem[] = [];

  const orderedEntries = [...entries].sort((left, right) => {
    if (left.date !== right.date) {
      return left.date.localeCompare(right.date);
    }

    const leftTime = getSortableTime(
      getScheduleEntryStartTime(left) ?? getScheduleEntryCustomStartTime(left),
    );
    const rightTime = getSortableTime(
      getScheduleEntryStartTime(right) ?? getScheduleEntryCustomStartTime(right),
    );

    if (leftTime !== rightTime) {
      if (!leftTime) return 1;
      if (!rightTime) return -1;
      return leftTime.localeCompare(rightTime);
    }

    return left.employeeName.localeCompare(right.employeeName);
  });

  for (const entry of orderedEntries) {
    const previousPresentation =
      entry.change?.kind === "deleted" ? entry.change.previousPresentation : null;
    // A deleted cell can have no effective segments at all. Its published
    // presentation is still the row the employee needs to see in Your Week.
    const segments = getScheduleEntrySegments(
      previousPresentation ? { ...entry, presentation: previousPresentation, segments: [] } : entry,
    );

    segments.forEach((segment, index) => {
      items.push({
        key: [
          entry.employeeId,
          entry.date,
          segment.shiftName,
          segment.jobId ?? "none",
          segment.startTime ?? "none",
          index,
        ].join(":"),
        date: entry.date,
        entry: entry as MobileScheduleEntry,
        segment,
      });
    });
  }

  return items.sort((left, right) => {
    if (left.date !== right.date) {
      return left.date.localeCompare(right.date);
    }

    const leftTime = getEntrySegmentSortTime(left.entry, left.segment);
    const rightTime = getEntrySegmentSortTime(right.entry, right.segment);

    if (leftTime !== rightTime) {
      return leftTime.localeCompare(rightTime);
    }

    return left.entry.employeeName.localeCompare(right.entry.employeeName);
  });
}

/** When someone's next shift starts: date, and "HH:MM" (or "99:99" with no time). */
export type NextShiftStart = { date: string; time: string };

const UNTIMED_START = "99:99";

const isUntimed = (item: MeScheduleSegmentItem) =>
  getEntrySegmentSortTime(item.entry, item.segment).startsWith(UNTIMED_START);

/**
 * The first shift, absences aside, that hasn't started yet. A shift with no
 * set hours has started once its day has: nobody knows when it begins.
 */
export function findNextShiftStart(
  entries: ScheduleEntryLike[],
  todayDate: string,
  currentTime: string,
): NextShiftStart | null {
  const now = currentTime.slice(0, 5);
  for (const item of buildMeScheduleSegmentItems(entries)) {
    if (isDeletedScheduleHistory(item.entry)) continue;
    if (getScheduleEntryAbsenceTypeId(item.entry) != null) continue;
    const time = getEntrySegmentSortTime(item.entry, item.segment).slice(0, 5);
    if (
      item.date > todayDate ||
      (item.date === todayDate && time !== UNTIMED_START && time > now)
    ) {
      return { date: item.date, time };
    }
  }
  return null;
}

export function isNextShift(
  next: NextShiftStart | null,
  date: string,
  startTime: string | null,
): boolean {
  return next != null && next.date === date && (startTime ?? "99:99").slice(0, 5) === next.time;
}

/**
 * A shift that hasn't started reads Upcoming only when it is the next one;
 * any shift after that, near or far, reads Scheduled (owner, 2026-12-04).
 * `nextShift` comes from a look ahead past the range on screen; left
 * undefined, the entries given stand in for it.
 */
export function getFeaturedMeScheduleSegment(input: {
  currentTime: string;
  entries: ScheduleEntryLike[];
  nextShift?: NextShiftStart | null;
  rangeStartDate?: string;
  selectedDate: string;
  todayDate: string;
}): FeaturedMeScheduleSegment {
  const items = buildMeScheduleSegmentItems(input.entries).filter(
    (item) => !isDeletedScheduleHistory(item.entry),
  );
  const nextShift =
    input.nextShift !== undefined
      ? input.nextShift
      : findNextShiftStart(input.entries, input.todayDate, input.currentTime);
  const aheadStatus = (item: MeScheduleSegmentItem): "upcoming" | "scheduled" =>
    isNextShift(nextShift, item.date, getEntrySegmentSortTime(item.entry, item.segment))
      ? "upcoming"
      : "scheduled";
  const selectedDayItems = items.filter((item) => item.date === input.selectedDate);

  if (input.rangeStartDate && input.rangeStartDate.localeCompare(input.todayDate) > 0) {
    const firstWeekItem =
      items.find((item) => getScheduleEntryAbsenceTypeId(item.entry) == null) ?? null;

    if (firstWeekItem) {
      return {
        item: firstWeekItem,
        status: aheadStatus(firstWeekItem),
      };
    }

    // A week of nothing but absences is still a week with something on it:
    // lead with the first absence rather than saying nothing is scheduled
    // above a list that shows it.
    const firstAbsence = items[0] ?? null;
    if (firstAbsence) {
      return {
        item: firstAbsence,
        status: "absence",
      };
    }

    return {
      item: null,
      status: "empty",
    };
  }

  if (input.selectedDate === input.todayDate) {
    const segmentTimes = (item: MeScheduleSegmentItem) => ({
      start: item.segment.startTime ?? getScheduleEntryStartTime(item.entry),
      end: item.segment.endTime ?? getScheduleEntryEndTime(item.entry),
    });
    const isOvernight = ({ start, end }: { start: string | null; end: string | null }) =>
      Boolean(start && end) && (getSortableTime(end) ?? "") <= (getSortableTime(start) ?? "");
    // An overnight shift is "on duty" on two calendar days: after its start
    // today, and before its end on the morning after. Checking only today's
    // entries called tonight's 22:00 shift active at 02:00 (twenty hours
    // early) and never saw last night's shift still running.
    const yesterday = addDaysToIsoDate(input.todayDate, -1);
    // To the minute: "07:00" read against "07:00:00" kept a shift on duty at its end.
    const minuteOf = (time: string | null) => (getSortableTime(time) ?? "").slice(0, 5);
    const nowMinute = input.currentTime.slice(0, 5);
    const activeItem =
      selectedDayItems.find((item) => {
        if (getScheduleEntryAbsenceTypeId(item.entry) != null) return false;
        const times = segmentTimes(item);
        if (!isTimeWithinRange(times.start, times.end, input.currentTime)) return false;
        return !isOvernight(times) || nowMinute >= minuteOf(times.start);
      }) ??
      items.find((item) => {
        if (item.date !== yesterday || getScheduleEntryAbsenceTypeId(item.entry) != null) {
          return false;
        }
        const times = segmentTimes(item);
        return isOvernight(times) && nowMinute < minuteOf(times.end);
      }) ??
      null;

    if (activeItem) {
      return {
        item: activeItem,
        status: "active",
      };
    }

    const upcomingTodayItem =
      selectedDayItems.find((item) => {
        if (getScheduleEntryAbsenceTypeId(item.entry) != null || isUntimed(item)) {
          return false;
        }

        return (
          getEntrySegmentSortTime(item.entry, item.segment).localeCompare(input.currentTime) > 0
        );
      }) ?? null;

    if (upcomingTodayItem) {
      return {
        item: upcomingTodayItem,
        status: aheadStatus(upcomingTodayItem),
      };
    }

    // A shift with no set hours is today's work all day, never Upcoming or
    // On duty, since nobody knows when it starts or ends (owner, 2026-12-19).
    const untimedTodayItem =
      selectedDayItems.find(
        (item) => getScheduleEntryAbsenceTypeId(item.entry) == null && isUntimed(item),
      ) ?? null;

    if (untimedTodayItem) {
      return {
        item: untimedTodayItem,
        status: "scheduled",
      };
    }

    const awayTodayItem =
      selectedDayItems.find((item) => getScheduleEntryAbsenceTypeId(item.entry) != null) ?? null;

    if (awayTodayItem) {
      return {
        item: awayTodayItem,
        status: "absence",
      };
    }

    const nextItem = items.find((item) => item.date.localeCompare(input.selectedDate) > 0) ?? null;

    if (nextItem) {
      return {
        item: nextItem,
        status:
          getScheduleEntryAbsenceTypeId(nextItem.entry) != null ? "absence" : aheadStatus(nextItem),
      };
    }

    const endedTodayItem = selectedDayItems[0] ?? null;

    if (endedTodayItem) {
      return {
        item: endedTodayItem,
        status: "scheduled",
      };
    }

    return {
      item: null,
      status: "empty",
    };
  }

  const selectedDayItem = selectedDayItems[0] ?? null;

  if (selectedDayItem) {
    return {
      item: selectedDayItem,
      status:
        getScheduleEntryAbsenceTypeId(selectedDayItem.entry) != null
          ? "absence"
          : selectedDayItem.date > input.todayDate
            ? aheadStatus(selectedDayItem)
            : "scheduled",
    };
  }

  const nextItem = items.find((item) => item.date.localeCompare(input.selectedDate) > 0) ?? null;

  if (nextItem) {
    // Browsing a past day: the next shift on the list may itself be over,
    // and "Upcoming" on a finished shift read as a scheduling error.
    return {
      item: nextItem,
      status:
        getScheduleEntryAbsenceTypeId(nextItem.entry) != null
          ? "absence"
          : nextItem.date.localeCompare(input.todayDate) > 0
            ? aheadStatus(nextItem)
            : "scheduled",
    };
  }

  return {
    item: null,
    status: "empty",
  };
}

export function buildUpcomingMeScheduleItems(input: {
  entries: ReadonlyArray<ScheduleEntryLike>;
  featuredItem: MeScheduleSegmentItem | null;
  selectedDate: string;
}): MeScheduleSegmentItem[] {
  return buildMeScheduleSegmentItems(input.entries);
}

export function buildMeShiftRequestSections(input: {
  linkedEmployeeId: string | null;
  requests: MobileShiftRequest[];
  now?: Date;
  timeZone?: string | null;
}): MeShiftRequestSections {
  if (!input.linkedEmployeeId) {
    return {
      openShiftRequests: [],
      coverRequests: [],
    };
  }

  const sortRequests = (left: MobileShiftRequest, right: MobileShiftRequest) => {
    if (left.requesterShiftDate !== right.requesterShiftDate) {
      return left.requesterShiftDate.localeCompare(right.requesterShiftDate);
    }

    return getRequestSortTime(left, "requester").localeCompare(
      getRequestSortTime(right, "requester"),
    );
  };

  const now = input.now ?? new Date();
  return {
    openShiftRequests: input.requests
      .filter(
        (request) =>
          request.status === "open" &&
          request.type === "pickup" &&
          request.requesterEmpId !== input.linkedEmployeeId &&
          !hasShiftRequestStarted(request, now, input.timeZone),
      )
      .sort(sortRequests),
    coverRequests: input.requests
      .filter(
        (request) =>
          request.status === "open" &&
          request.targetEmpId === input.linkedEmployeeId &&
          !hasShiftRequestStarted(request, now, input.timeZone),
      )
      .sort(sortRequests),
  };
}

export function buildWeeklyHoursSummary(
  entries: ReadonlyArray<ScheduleEntryLike>,
  targetHours = 40,
  timeZone?: string | null,
): WeeklyHoursSummary {
  const scheduledMinutes = entries.reduce((total, entry) => {
    if (isDeletedScheduleHistory(entry) || getScheduleEntryAbsenceTypeId(entry) != null) {
      return total;
    }

    const segments = getScheduleEntrySegments(entry);
    const customStartTime = getScheduleEntryCustomStartTime(entry);
    const customEndTime = getScheduleEntryCustomEndTime(entry);

    if (
      customStartTime &&
      customEndTime &&
      !hasPipeParts(customStartTime) &&
      !hasPipeParts(customEndTime)
    ) {
      return (
        total +
        subtractBreakMinutes(
          getShiftRangeMinutes(customStartTime, customEndTime, { date: entry.date, timeZone }),
          segments[0]?.breakMinutes,
        )
      );
    }

    const customStartTimes = splitPipeParts(customStartTime);
    const customEndTimes = splitPipeParts(customEndTime);

    return (
      total +
      segments.reduce(
        (segmentTotal, segment, index) =>
          segmentTotal +
          getSegmentScheduledMinutes(
            entry,
            segment,
            customStartTimes[index] ?? null,
            customEndTimes[index] ?? null,
            timeZone,
          ),
        0,
      )
    );
  }, 0);

  const scheduledHours = toHoursValue(scheduledMinutes);
  const progress = targetHours > 0 ? Math.min(scheduledHours / targetHours, 1) : 0;
  const statusLabel =
    progress >= 0.8 ? "On track" : progress >= 0.5 ? "In progress" : "Needs attention";

  return {
    scheduledHours,
    targetHours,
    progress,
    statusLabel,
  };
}

export function buildScheduleTimeGroups(
  entries: ReadonlyArray<ScheduleEntryLike>,
): MobileScheduleTimeGroup[] {
  const grouped = new Map<
    string,
    {
      title: string;
      sortKey: string;
      entries: MobileScheduleEntry[];
    }
  >();

  const sortedEntries = sortScheduleEntries(entries);

  for (const entry of sortedEntries) {
    const sortTime = getSortableTime(
      getScheduleEntryStartTime(entry) ?? getScheduleEntryCustomStartTime(entry),
    );
    const key = sortTime ?? "unscheduled";
    const title = sortTime ? formatScheduleTimeValue(sortTime) : "Unscheduled";
    const group = grouped.get(key) ?? {
      title,
      sortKey: sortTime ?? "99:99:99",
      entries: [],
    };
    group.entries.push(entry as MobileScheduleEntry);
    grouped.set(key, group);
  }

  return Array.from(grouped.entries())
    .sort((left, right) => left[1].sortKey.localeCompare(right[1].sortKey))
    .map(([key, value]) => ({
      key,
      title: value.title,
      entries: value.entries,
    }));
}
