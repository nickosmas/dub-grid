import { describe, expect, it } from "vitest";
import { startedShiftsKey } from "./started-shifts-key";

const rangesByShift = [
  [1, [{ start: "07:00" }]],
  [2, [{ start: "15:00" }]],
  [3, [{ start: "23:00" }]],
] as const;

const at = (iso: string) => ({
  now: Date.parse(iso),
  timeZone: "America/Los_Angeles",
  rangesByShift,
});

describe("startedShiftsKey", () => {
  it("stays the same between shift starts, so the coverage check is not recomputed", () => {
    expect(startedShiftsKey(at("2026-11-30T09:00:00-08:00"))).toBe(
      startedShiftsKey(at("2026-11-30T14:59:00-08:00")),
    );
  });

  it("changes when a shift starts", () => {
    const before = startedShiftsKey(at("2026-11-30T14:59:00-08:00"));
    const after = startedShiftsKey(at("2026-11-30T15:00:00-08:00"));
    expect(before).toBe("2026-11-30|1");
    expect(after).toBe("2026-11-30|1,2");
  });

  it("changes at the organization's midnight, not the viewer's", () => {
    const lateNight = startedShiftsKey(at("2026-11-30T23:30:00-08:00"));
    const nextMorning = startedShiftsKey(at("2026-12-01T00:30:00-08:00"));
    expect(lateNight).toBe("2026-11-30|1,2,3");
    expect(nextMorning).toBe("2026-12-01|");
  });
});
