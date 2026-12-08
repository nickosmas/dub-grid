import { describe, expect, it } from "vitest";
import {
  mobileScheduleEntrySchema,
  type MobileDepartedShift,
  type ShiftRequestResult,
} from "@dubgrid/contracts";
import { seesEveryRequestResult, withRequestResults } from "./request-results";

const AISHA = "11111111-1111-4111-8111-111111111111";
const BEN = "22222222-2222-4222-8222-222222222222";

function result(employeeId: string, date: string): ShiftRequestResult {
  return {
    shiftKey: "33333333-3333-4333-8333-333333333333",
    employeeId,
    date,
    requestType: "pickup",
    fromOpenShift: false,
    otherEmployeeName: "Ben Ortiz",
    approvedAt: "2026-12-07T22:14:00.000Z",
    approvedByName: "Dana Lee",
  };
}

describe("withRequestResults", () => {
  it("puts a result on its own person and day only", () => {
    const entries = [
      { employeeId: AISHA, date: "2026-12-08" },
      { employeeId: AISHA, date: "2026-12-09" },
      { employeeId: BEN, date: "2026-12-08" },
    ];
    const attached = withRequestResults(entries, {
      results: [result(AISHA, "2026-12-08")],
      departed: [],
    });
    expect(attached.map((entry) => entry.requestResults.length)).toEqual([1, 0, 0]);
  });

  it("drops a result with no entry to ride on", () => {
    expect(
      withRequestResults([], { results: [result(AISHA, "2026-12-08")], departed: [] }),
    ).toEqual([]);
  });
});

describe("withRequestResults: departed shifts", () => {
  const given: MobileDepartedShift = {
    shiftKey: "44444444-4444-4444-8444-444444444444",
    employeeId: AISHA,
    date: "2026-12-08",
    role: "given",
    otherEmployeeName: "Ben Ortiz",
    approvedAt: "2026-12-07T22:14:00.000Z",
    approvedByName: "Dana Lee",
    shift: { shiftId: 1, jobId: 2, start: null, end: null },
    display: {
      label: "Evening Shift",
      jobName: null,
      focusAreaName: "Sheltered Care",
      timeLabel: "3:30 PM - 12:00 AM",
    },
  };

  it("puts a shift given away on its giver's day, in its own field", () => {
    const attached = withRequestResults(
      [
        { employeeId: AISHA, date: "2026-12-08" },
        { employeeId: BEN, date: "2026-12-08" },
      ],
      { results: [], departed: [given] },
    );
    expect(attached.map((entry) => entry.departedShifts)).toEqual([[given], []]);
    expect(attached.map((entry) => entry.requestResults)).toEqual([[], []]);
  });
});

describe("seesEveryRequestResult", () => {
  const none = {
    isGridmaster: false,
    isSuperAdmin: false,
    canEditShifts: false,
    canPublishSchedule: false,
    canApproveShiftRequests: false,
  };
  it("is staff-scoped without a scheduling permission", () => {
    expect(seesEveryRequestResult(none as never)).toBe(false);
    expect(seesEveryRequestResult({ ...none, canApproveShiftRequests: true } as never)).toBe(true);
  });
});

describe("mobile schedule entry", () => {
  it("still parses an entry from a server without request results", () => {
    const parsed = mobileScheduleEntrySchema.safeParse({
      employeeId: AISHA,
      employeeName: "Aisha",
      date: "2026-12-08",
      state: {
        kind: "worked",
        segments: [{ shiftId: 1, jobId: 20, position: 0 }],
        absenceTypeId: null,
        customStartTime: null,
        customEndTime: null,
        seriesId: null,
        fromRecurring: false,
      },
      presentation: {
        label: "Day Shift",
        focusAreaId: 2,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        startTime: "07:00:00",
        endTime: "15:00:00",
        segments: [],
      },
      publishedAt: null,
      publishedByName: null,
    });
    if (parsed.success) expect(parsed.data.requestResults ?? []).toEqual([]);
    else expect.fail(JSON.stringify(parsed.error.issues.slice(0, 2)));
  });
});
