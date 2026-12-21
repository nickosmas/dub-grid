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
    isPast?: boolean;
    showsArea?: boolean;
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
  it("says who, then the kind, shift, area and a call-off's reason", () => {
    expect(row({}, { absenceName: "Sick" })).toMatchObject({
      title: "Jane Morgan",
      detail: "Call-off \u00b7 Evening Shift \u00b7 Memory Care \u00b7 Sick",
      state: null,
    });
    expect(row({}, { absenceName: "Sick", showsArea: false }).detail).toBe(
      "Call-off \u00b7 Evening Shift \u00b7 Sick",
    );
  });

  it("names a past request's shift day, since its date is when it was answered", () => {
    expect(row({ status: "approved" }, { isPast: true, absenceName: "Sick" }).detail).toBe(
      "Call-off \u00b7 Evening Shift, Thu, Dec 24 \u00b7 Sick",
    );
    expect(row({ ...swap, status: "approved" }, { isPast: true }).detail).toBe(
      "Swap \u00b7 Evening Shift, Thu, Dec 24 for Day Shift, Wed, Dec 30",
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
      detail: "Swap \u00b7 Evening Shift for Day Shift, Wed, Dec 30",
    });
  });

  it("leaves a swap's second day out when both shifts share it", () => {
    expect(row({ ...swap, targetShiftDate: "2026-12-24" }).detail).toBe(
      "Swap \u00b7 Evening Shift for Day Shift",
    );
  });

  it("leads with the shift on the row's day when the other one is sooner", () => {
    expect(row({ ...swap, targetShiftDate: "2026-12-22" }).detail).toBe(
      "Swap \u00b7 Day Shift for Evening Shift, Thu",
    );
  });

  it("calls the reader You", () => {
    expect(row(swap, { linkedEmployeeId: "emp-owen" }).title).toBe("Jane Morgan \u2194 You");
  });
});
