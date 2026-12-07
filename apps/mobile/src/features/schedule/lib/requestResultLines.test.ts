import { describe, expect, it } from "vitest";
import type { MobileScheduleEntry, ShiftRequestResult } from "@dubgrid/contracts";
import { requestResultLinesForEntry } from "./requestResultLines";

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
  it("tells the picked-up shift's story and names it beside a kept one", () => {
    const lines = requestResultLinesForEntry(
      entry([segment("Day Shift", DAY_KEY), segment("Evening Shift", EVENING_KEY)], [pickup]),
      "America/Los_Angeles",
    );
    expect(lines).toEqual([
      {
        key: DAY_KEY,
        shiftName: "Day Shift",
        title: "Picked up from Aisha Khan",
        approvedLine: "Approved by Dana Lee, Dec 7, 2:14 PM",
      },
    ]);
  });

  it("names no shift when the day holds one", () => {
    const [line] = requestResultLinesForEntry(entry([segment("Day Shift", DAY_KEY)], [pickup]));
    expect(line?.shiftName).toBeNull();
  });

  it("shows nothing on a kept shift or for a shift the day no longer holds", () => {
    expect(
      requestResultLinesForEntry(entry([segment("Evening Shift", EVENING_KEY)], [pickup])),
    ).toEqual([]);
    expect(requestResultLinesForEntry(entry([segment("Day Shift", DAY_KEY)], []))).toEqual([]);
  });
});
