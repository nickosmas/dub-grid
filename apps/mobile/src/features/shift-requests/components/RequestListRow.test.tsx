import type { MobileShiftRequest } from "@dubgrid/contracts";
import { describe, expect, it, vi } from "vitest";
import { describeRequestListRow } from "./RequestListRow";

vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));

const shift = (shiftName: string, startTime: string, endTime: string, area: string) =>
  ({
    label: shiftName,
    shiftName,
    startTime,
    endTime,
    segments: [],
    displayFocusAreaName: area,
  }) as unknown as MobileShiftRequest["requesterPresentation"];
const row = (
  overrides: Partial<MobileShiftRequest>,
  options: {
    showsDate?: boolean;
    showsState?: boolean;
    needsYou?: boolean;
    absenceName?: string;
    linkedEmployeeId?: string;
  } = {},
) =>
  describeRequestListRow(
    {
      id: "r",
      type: "calloff",
      status: "pending_approval",
      requesterEmpId: "emp-jane",
      requesterName: "Jane Morgan",
      requesterShiftDate: "2026-12-24",
      requesterPresentation: shift("Evening Shift", "15:00:00", "23:30:00", "Memory Care"),
      requesterState: null,
      targetEmpId: null,
      targetName: null,
      targetShiftDate: null,
      parentRequestId: null,
      ...overrides,
    } as MobileShiftRequest,
    { linkedEmployeeId: null, needsYou: true, todayDate: "2026-12-21", ...options },
  );
const swap = {
  type: "swap",
  targetEmpId: "emp-owen",
  targetName: "Owen Lee",
  targetShiftDate: "2026-12-30",
  targetPresentation: shift("Day Shift", "07:00:00", "15:30:00", "West Wing"),
} as const;

describe("describeRequestListRow", () => {
  it("says who, then the day, kind, shift and area, with a call-off's reason aside", () => {
    expect(row({}, { absenceName: "Sick" })).toMatchObject({
      title: "Jane Morgan",
      detail: "Thu \u00b7 Call-off \u00b7 Evening Shift \u00b7 Memory Care",
      aside: "Sick",
      state: null,
    });
  });

  it("leaves the day out under a heading that names it", () => {
    expect(row({ type: "pickup" }, { showsDate: false }).detail).toBe(
      "Pickup \u00b7 Evening Shift \u00b7 Memory Care",
    );
  });

  it("says where it stands unless it waits on the reader or its page says so", () => {
    const open = { type: "pickup", status: "open" } as const;
    expect(row(open, { needsYou: false }).state?.label).toBe("Open");
    expect(row(open, { needsYou: false, showsState: false }).state).toBeNull();
    expect(row(open).state).toBeNull();
  });

  it("names both people on a swap and the shift traded for", () => {
    expect(row(swap)).toMatchObject({
      title: "Jane Morgan \u2194 Owen Lee",
      detail: "Thu \u00b7 Swap \u00b7 Evening Shift for Day Shift, Wed, Dec 30",
    });
  });

  it("names a swap's day once when both shifts share it", () => {
    expect(row({ ...swap, targetShiftDate: "2026-12-24" }).detail).toBe(
      "Thu \u00b7 Swap \u00b7 Evening Shift for Day Shift",
    );
  });

  it("leads with the shift on the row's day when the other one is sooner", () => {
    expect(row({ ...swap, targetShiftDate: "2026-12-22" }).detail).toBe(
      "Tue \u00b7 Swap \u00b7 Day Shift for Evening Shift, Thu",
    );
  });

  it("calls the reader You", () => {
    expect(row(swap, { linkedEmployeeId: "emp-owen" }).title).toBe("Jane Morgan \u2194 You");
  });
});
