import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import { calmShiftOn } from "./calm-shift";

const shift = (date: string, name = "Day Shift", isDeleted = false) =>
  ({
    date,
    employeeId: "emp-1",
    change: isDeleted ? { kind: "deleted" } : null,
    state: {
      kind: "worked",
      segments: [{ shiftId: 1, jobId: 1, position: 0 }],
      absenceTypeId: null,
    },
    presentation: {
      label: "D",
      shiftName: name,
      startTime: "07:00:00",
      endTime: "15:00:00",
      segments: [
        { shiftId: 1, jobId: 1, shiftName: name, startTime: "07:00:00", endTime: "15:00:00" },
      ],
    },
  }) as unknown as MobileScheduleEntry;

describe("calmShiftOn", () => {
  const entries = [shift("2026-12-10", "Today"), shift("2026-12-12"), shift("2026-12-19", "Later")];

  it("finds the shift on its own day, past an earlier one", () => {
    const item = calmShiftOn(entries, "2026-12-19", "2026-12-10", "05:00");
    expect(item?.date).toBe("2026-12-19");
    expect(item?.entry.presentation?.shiftName).toBe("Later");
  });

  it("finds today's shift when they start later", () => {
    expect(calmShiftOn(entries, "2026-12-10", "2026-12-10", "08:00")?.date).toBe("2026-12-10");
  });

  it("finds nothing on a day with no shift", () => {
    expect(calmShiftOn(entries, "2026-12-13", "2026-12-10", "08:00")).toBeNull();
  });
});
