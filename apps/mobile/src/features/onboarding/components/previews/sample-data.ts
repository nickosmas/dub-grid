import type { MobileScheduleEntry, MobileShiftRequest } from "@dubgrid/contracts";
import { sortShiftmateEntries } from "@dubgrid/schedule-core";
import {
  addDaysToIsoDate,
  buildScheduleWeekDays,
  buildUpcomingMeScheduleItems,
  getIsoDateInTimeZone,
  getScheduleRangeForDate,
} from "../../../schedule/lib/schedule";

/**
 * What the tour's previews show. The tour runs before sign-in, so there is
 * no organization, no schedule and no clock to read from; this stands in
 * for a published week at a care facility.
 */

/** The device's own day: there is no organization time zone yet. */
export function getPreviewToday(): string {
  return getIsoDateInTimeZone(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);
}

/**
 * Frozen mid-shift rather than read from the clock, so the hero reads as on
 * duty with a progress bar and time left whatever hour the tour is opened
 * at. 9:41 is the hour every Apple status bar shows.
 */
export const PREVIEW_TIME = "09:41:00";
export const PREVIEW_EMPLOYEE_ID = "preview-you";

const DAY_SHIFT_START = "07:00:00";
const DAY_SHIFT_END = "15:30:00";

const EVENING_SHIFT_START = "14:30:00";
const EVENING_SHIFT_END = "23:00:00";

function buildShiftPresentation(
  shift: { id: number; name: string; start: string; end: string },
  focusAreaId: number,
  focusAreaName: string,
) {
  return {
    label: shift.name,
    shiftName: shift.name,
    focusAreaId,
    focusAreaName,
    displayFocusAreaName: focusAreaName,
    startTime: shift.start,
    endTime: shift.end,
    segments: [
      {
        shiftId: shift.id,
        jobId: 1,
        shiftName: shift.name,
        shiftStartTime: shift.start,
        shiftEndTime: shift.end,
        startTime: shift.start,
        endTime: shift.end,
        focusAreaId,
        displayFocusAreaName: focusAreaName,
      },
    ],
  };
}

function buildDayShiftPresentation(focusAreaId: number, focusAreaName: string) {
  return buildShiftPresentation(
    { id: 1, name: "Day Shift", start: DAY_SHIFT_START, end: DAY_SHIFT_END },
    focusAreaId,
    focusAreaName,
  );
}

function buildEveningShiftPresentation(focusAreaId: number, focusAreaName: string) {
  return buildShiftPresentation(
    { id: 2, name: "Evening Shift", start: EVENING_SHIFT_START, end: EVENING_SHIFT_END },
    focusAreaId,
    focusAreaName,
  );
}

const WORKED_DAY_SHIFT: MobileScheduleEntry["state"] = {
  kind: "worked",
  segments: [{ shiftId: 1, jobId: 1, position: 0 }],
  absenceTypeId: null,
  customStartTime: null,
  customEndTime: null,
  seriesId: null,
  fromRecurring: false,
};

const WORKED_EVENING_SHIFT: MobileScheduleEntry["state"] = {
  ...WORKED_DAY_SHIFT,
  segments: [{ shiftId: 2, jobId: 1, position: 0 }],
};

export function buildPreviewScheduleEntry(
  employeeId: string,
  employeeName: string,
  date: string,
  shift: "day" | "evening" = "day",
): MobileScheduleEntry {
  return {
    employeeId,
    employeeName,
    employeeFocusAreaIds: [1],
    date,
    state: shift === "day" ? WORKED_DAY_SHIFT : WORKED_EVENING_SHIFT,
    presentation:
      shift === "day"
        ? buildDayShiftPresentation(1, "Sheltered Care")
        : buildEveningShiftPresentation(1, "Sheltered Care"),
    change: null,
    publishedAt: null,
    publishedByName: null,
    indicators: [],
  };
}

/** Late on a weekday afternoon a few days back, on the phone's own clock. */
function publishedDaysAgo(today: string): string {
  return new Date(`${addDaysToIsoDate(today, -4)}T16:12:00`).toISOString();
}

/** Three initials in the stack and one more behind them. */
export const PREVIEW_SHIFTMATES: ReadonlyArray<readonly [id: string, name: string]> = [
  ["preview-chloe", "Chloe Park"],
  ["preview-ethan", "Ethan Hall"],
  ["preview-quinn", "Quinn Morales"],
  ["preview-ava", "Ava Nguyen"],
];

const PREVIEW_ORG_ID = "00000000-0000-4000-8000-000000000001";
const PREVIEW_TEAMMATE_ID = "00000000-0000-4000-8000-000000000002";
const PREVIEW_YOU_ID = "00000000-0000-4000-8000-000000000003";

/** The tour's "you" on a request, which needs a real id where the schedule doesn't. */
export const PREVIEW_REQUEST_EMPLOYEE_ID = PREVIEW_YOU_ID;

function buildPreviewRequest(
  overrides: Pick<MobileShiftRequest, "id" | "type" | "status"> & Partial<MobileShiftRequest>,
): MobileShiftRequest {
  return {
    orgId: PREVIEW_ORG_ID,
    requesterEmpId: PREVIEW_YOU_ID,
    requesterName: "You",
    requesterShiftDate: "2026-01-01",
    requesterState: WORKED_DAY_SHIFT,
    requesterPresentation: buildDayShiftPresentation(1, "Sheltered Care"),
    targetEmpId: null,
    targetName: null,
    targetShiftDate: null,
    absenceTypeId: null,
    parentRequestId: null,
    adminUserId: null,
    adminNote: null,
    expiresAt: "2026-01-01T00:00:00.000Z",
    resolvedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

/** When a teammate asked, early this morning on the phone's own clock. */
function askedThisMorning(today: string, time: string): string {
  return new Date(`${today}T${time}`).toISOString();
}

/** A teammate asks to trade their evening for your day, waiting on your answer. */
export function buildPreviewSwapRequest(today: string): MobileShiftRequest {
  const asked = askedThisMorning(today, "07:52:00");
  return buildPreviewRequest({
    id: "00000000-0000-4000-8000-000000000010",
    type: "swap",
    status: "open",
    requesterEmpId: PREVIEW_TEAMMATE_ID,
    requesterName: "Chloe Park",
    requesterShiftDate: addDaysToIsoDate(today, 2),
    requesterState: WORKED_EVENING_SHIFT,
    requesterPresentation: buildEveningShiftPresentation(1, "Sheltered Care"),
    targetEmpId: PREVIEW_YOU_ID,
    targetName: "You",
    targetShiftDate: addDaysToIsoDate(today, 3),
    targetState: WORKED_DAY_SHIFT,
    targetPresentation: buildDayShiftPresentation(1, "Sheltered Care"),
    createdAt: asked,
    updatedAt: asked,
  });
}

const PREVIEW_ETHAN_ID = "00000000-0000-4000-8000-000000000005";

/** A teammate asks you to take their day shift later in the week. */
function buildPreviewPickupRequest(today: string): MobileShiftRequest {
  const asked = askedThisMorning(today, "08:30:00");
  return buildPreviewRequest({
    id: "00000000-0000-4000-8000-000000000011",
    type: "pickup",
    status: "open",
    requesterEmpId: PREVIEW_ETHAN_ID,
    requesterName: "Ethan Hall",
    requesterShiftDate: addDaysToIsoDate(today, 5),
    targetEmpId: PREVIEW_YOU_ID,
    targetName: "You",
    createdAt: asked,
    updatedAt: asked,
  });
}

/** What waits on a staff member's answer, soonest shift first. */
export function buildPreviewNeedsYou(today: string): MobileShiftRequest[] {
  return [buildPreviewSwapRequest(today), buildPreviewPickupRequest(today)];
}

/** Who works the shifts the swap is about, besides the two trading. */
export function buildPreviewSwapRoster(today: string): MobileScheduleEntry[] {
  const evening = addDaysToIsoDate(today, 2);
  const day = addDaysToIsoDate(today, 3);
  return [
    buildPreviewScheduleEntry(PREVIEW_TEAMMATE_ID, "Chloe Park", evening, "evening"),
    buildPreviewScheduleEntry("preview-quinn", "Quinn Morales", evening, "evening"),
    buildPreviewScheduleEntry("preview-ava", "Ava Nguyen", evening, "evening"),
    buildPreviewScheduleEntry(PREVIEW_ETHAN_ID, "Ethan Hall", day),
    buildPreviewScheduleEntry("preview-noah", "Noah Bennett", day),
  ];
}

/** Days of the week after its first, in the order the sample fills them. */
const HOME_WEEK_PATTERN = [1, 2, 4, 5, 3, 6, 0];
const HOME_WEEK_SHIFTS = 4;

/**
 * Four Day Shifts in this week (34 hours), today's among them, so the Home
 * preview reads as a real week with its shift on duty.
 */
export function buildPreviewHomeWeek(today: string) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const range = getScheduleRangeForDate(today);
  const todayOffset = HOME_WEEK_PATTERN.find(
    (offset) => addDaysToIsoDate(range.startDate, offset) === today,
  );
  const offsets = [
    ...(todayOffset == null ? [] : [todayOffset]),
    ...HOME_WEEK_PATTERN.filter((offset) => offset !== todayOffset),
  ]
    .slice(0, HOME_WEEK_SHIFTS)
    .sort((a, b) => a - b);
  const entries = offsets.map((offset) => ({
    ...buildPreviewScheduleEntry(
      PREVIEW_EMPLOYEE_ID,
      "You",
      addDaysToIsoDate(range.startDate, offset),
    ),
    publishedAt: publishedDaysAgo(today),
    publishedByName: "Maria Lopez",
  }));
  const items = buildUpcomingMeScheduleItems({ entries, featuredItem: null, selectedDate: today });
  const featuredItem = items.find((item) => item.date === today) ?? null;

  return {
    range,
    entries,
    items,
    featuredItem,
    weekDays: buildScheduleWeekDays(range, today, timeZone),
    hours: HOME_WEEK_SHIFTS * 8.5,
  };
}

/** One job with a color of its own; a plain shift shows no pill. */
const SUPERVISOR = {
  jobName: "Supervisor",
  jobSortOrder: 0,
  jobColor: "#ECFEFF",
  jobBorderColor: "#A5F3FC",
  jobTextColor: "#0E7490",
};

function withJob(entry: MobileScheduleEntry, job: typeof SUPERVISOR | undefined) {
  if (!job) return entry;
  return {
    ...entry,
    presentation: {
      ...entry.presentation,
      segments: entry.presentation.segments.map((segment) => ({ ...segment, ...job })),
    },
  };
}

/** Who works today's shift with you, in the app's own order: its supervisor first. */
export function buildPreviewShiftmates(today: string): MobileScheduleEntry[] {
  return sortShiftmateEntries(
    PREVIEW_SHIFTMATES.map(([id, name], index) =>
      withJob(buildPreviewScheduleEntry(id, name, today), index === 0 ? SUPERVISOR : undefined),
    ),
  );
}
