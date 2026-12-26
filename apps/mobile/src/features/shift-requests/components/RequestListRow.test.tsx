import type { MobileShiftRequest } from "@dubgrid/contracts";
import type { RequestSectionKey } from "@dubgrid/domain";
import { describe, expect, it } from "vitest";
import { describeRequestListRow } from "./RequestListRow";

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
    section?: RequestSectionKey;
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
  it("says who, then the kind, led by a call-off's absence, the shift and area", () => {
    expect(row({}, { absenceName: "Sick" })).toMatchObject({
      title: "Jane Morgan",
      detail: "Sick call-off \u00b7 Evening Shift \u00b7 Memory Care",
      state: null,
    });
    expect(row({}, { absenceName: "Sick", showsArea: false }).detail).toBe(
      "Sick call-off \u00b7 Evening Shift",
    );
    expect(row({}, { showsArea: false }).detail).toBe("Call-off \u00b7 Evening Shift");
  });

  it("names a past request's shift day, since its date is when it was answered", () => {
    expect(row({ status: "approved" }, { isPast: true, absenceName: "Sick" }).detail).toBe(
      "Sick call-off \u00b7 Evening Shift, Thu, Dec 24",
    );
    expect(row({ ...swap, status: "approved" }, { isPast: true }).detail).toBe(
      "Swap \u00b7 Evening Shift, Thu, Dec 24 for Day Shift, Wed, Dec 30",
    );
  });

  it("says where it stands unless it waits on the reader or its page says so", () => {
    const open = { type: "pickup", status: "open" } as const;
    expect(row(open, { needsYou: false }).state?.label).toBe("Open");
    expect(row(open, { needsYou: false, section: "open-shifts" })).toMatchObject({
      detail: "Evening Shift \u00b7 Memory Care",
      state: null,
    });
    expect(row(open).state).toBeNull();
  });

  it("calls a volunteer's shift, and one a call-off left, an open shift", () => {
    expect(row({ type: "pickup" }).detail).toBe(
      "Open shift \u00b7 Evening Shift \u00b7 Memory Care",
    );
    expect(row({ type: "pickup", status: "open", parentRequestId: "calloff-1" }).detail).toBe(
      "Open shift \u00b7 Evening Shift \u00b7 Memory Care",
    );
    expect(row({ type: "pickup", status: "open" }).detail).toBe(
      "Pickup \u00b7 Evening Shift \u00b7 Memory Care",
    );
  });

  it("names both people on a swap and the shift traded for", () => {
    expect(row(swap)).toMatchObject({
      title: "Jane Morgan",
      swapsWith: "Owen Lee",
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
      "Swap \u00b7 Day Shift for Evening Shift, Thu, Dec 24",
    );
  });

  it("calls the reader You", () => {
    expect(row(swap, { linkedEmployeeId: "emp-owen" })).toMatchObject({
      title: "Jane Morgan",
      swapsWith: "You",
    });
  });

  it("points a pickup offered to one person one way, with no swap symbol", () => {
    expect(row({ type: "pickup", targetEmpId: "emp-owen", targetName: "Owen Lee" })).toMatchObject({
      title: "Jane Morgan \u2192 Owen Lee",
      swapsWith: null,
    });
  });

  it("leads your own requests with what was asked, never You", () => {
    const yours = { linkedEmployeeId: "emp-jane", needsYou: false, section: "yours" } as const;
    expect(row({}, { ...yours, absenceName: "Sick" })).toMatchObject({
      title: "Sick call-off",
      detail: "Evening Shift \u00b7 Memory Care",
      state: { label: "Waiting for a manager" },
    });
    expect(row(swap, yours)).toMatchObject({
      title: "Swap with Owen Lee",
      swapsWith: null,
      detail: "Evening Shift for Day Shift, Wed, Dec 30",
    });
    expect(row(swap, { ...yours, linkedEmployeeId: "emp-owen" }).title).toBe(
      "Swap with Jane Morgan",
    );
  });
});
