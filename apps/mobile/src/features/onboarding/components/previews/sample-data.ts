import type { MobileOpenShift, MobileScheduleEntry, MobileShiftRequest } from "@dubgrid/contracts";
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
): MobileScheduleEntry {
  return {
    employeeId,
    employeeName,
    employeeFocusAreaIds: [1],
    date,
    state: WORKED_DAY_SHIFT,
    presentation: buildDayShiftPresentation(1, "Sheltered Care"),
    change: null,
    publishedAt: null,
    publishedByName: null,
    indicators: [],
  };
}

/** Three initials in the stack and one more behind them. */
export const PREVIEW_SHIFTMATES: ReadonlyArray<readonly [id: string, name: string]> = [
  ["preview-chloe", "Chloe Park"],
  ["preview-ethan", "Ethan Hall"],
  ["preview-quinn", "Quinn Morales"],
  ["preview-ava", "Ava Nguyen"],
];

export function buildPreviewOpenShift(today: string): MobileOpenShift {
  return {
    id: "preview-open-shift",
    date: addDaysToIsoDate(today, 1),
    focusAreaId: 2,
    focusAreaName: "Skilled Nursing",
    needed: 1,
    urgency: null,
    state: WORKED_DAY_SHIFT,
    presentation: buildDayShiftPresentation(2, "Skilled Nursing"),
    canVolunteer: true,
    volunteerBlockReason: null,
  };
}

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

/** A teammate asks to trade their evening for your day, waiting on your answer. */
export function buildPreviewSwapRequest(today: string): MobileShiftRequest {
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
  });
}

const PREVIEW_PARTNER_ID = "00000000-0000-4000-8000-000000000004";

/**
 * The same swap a step on, as a manager sees it: Sam Ortiz has said yes, and
 * it waits on the manager's Approve or Reject.
 */
export function buildPreviewApprovalSwap(today: string): MobileShiftRequest {
  return {
    ...buildPreviewSwapRequest(today),
    status: "pending_approval",
    targetEmpId: PREVIEW_PARTNER_ID,
    targetName: "Sam Ortiz",
  };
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
  const entries = offsets.map((offset) =>
    buildPreviewScheduleEntry(
      PREVIEW_EMPLOYEE_ID,
      "You",
      addDaysToIsoDate(range.startDate, offset),
    ),
  );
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
