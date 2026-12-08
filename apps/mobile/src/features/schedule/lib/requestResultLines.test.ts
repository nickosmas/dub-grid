import { describe, expect, it } from "vitest";
import type {
  MobileDepartedShift,
  MobileScheduleEntry,
  ShiftRequestResult,
} from "@dubgrid/contracts";
import { departedShiftLinesForEntry, requestResultLinesForEntry } from "./requestResultLines";

const DAY_KEY = "11111111-1111-4111-8111-111111111111";
const EVENING_KEY = "22222222-2222-4222-8222-222222222222";

function segment(shiftName: string, shiftKey: string) {
  return {
    shiftId: 1,
    jobId: 2,
    shiftName,
    jobName: "Nurse",
    startTime: "07:00:00",
    endTime: "15:00:00",
    shiftKey,
  };
}

const pickup: ShiftRequestResult = {
  shiftKey: DAY_KEY,
  employeeId: "33333333-3333-4333-8333-333333333333",
  date: "2026-12-08",
  requestType: "pickup",
  fromOpenShift: false,
  otherEmployeeName: "Aisha Khan",
  approvedAt: "2026-12-07T22:14:00.000Z",
  approvedByName: "Dana Lee",
};

function entry(
  segments: ReturnType<typeof segment>[],
  requestResults: ShiftRequestResult[],
): Pick<MobileScheduleEntry, "presentation" | "requestResults"> {
  return {
    presentation: { label: "Day Shift", segments } as MobileScheduleEntry["presentation"],
    requestResults,
  };
}

describe("requestResultLinesForEntry", () => {
  it("tells the picked-up shift's story, and nothing on the one kept", () => {
    const lines = requestResultLinesForEntry(
      entry([segment("Day Shift", DAY_KEY), segment("Evening Shift", EVENING_KEY)], [pickup]),
      "America/Los_Angeles",
    );
    expect(lines).toEqual([
      {
        key: DAY_KEY,
        lines: {
          kind: "taken",
          title: "Picked up from Aisha Khan",
          approvedLine: "Approved by Dana Lee, Dec 7, 2:14 PM",
        },
      },
    ]);
  });

  it("shows nothing on a kept shift or for a shift the day no longer holds", () => {
    expect(
      requestResultLinesForEntry(entry([segment("Evening Shift", EVENING_KEY)], [pickup])),
    ).toEqual([]);
    expect(requestResultLinesForEntry(entry([segment("Day Shift", DAY_KEY)], []))).toEqual([]);
  });
});

describe("departedShiftLinesForEntry", () => {
  const given: MobileDepartedShift = {
    shiftKey: EVENING_KEY,
    employeeId: "33333333-3333-4333-8333-333333333333",
    date: "2026-12-08",
    role: "given",
    otherEmployeeName: "Aisha Khan",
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

  it("names who picked up a shift given away", () => {
    const [line] = departedShiftLinesForEntry({
      presentation: { label: "", segments: [] } as unknown as MobileScheduleEntry["presentation"],
      departedShifts: [given],
    });
    expect(line).toMatchObject({
      key: EVENING_KEY,
      display: { label: "Evening Shift" },
      lines: { kind: "given", title: "Picked up by Aisha Khan" },
    });
  });

  it("drops a departed shift the day holds again", () => {
    expect(
      departedShiftLinesForEntry({
        presentation: {
          label: "Evening Shift",
          segments: [segment("Evening Shift", EVENING_KEY)],
        } as unknown as MobileScheduleEntry["presentation"],
        departedShifts: [given],
      }),
    ).toEqual([]);
  });
});
