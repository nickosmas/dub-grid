import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";
import { getCurrentTimeValue } from "../../schedule/lib/scheduleScreenHelpers";
import { buildCalmHome } from "./calm-home";

const appStateListeners: Array<(state: string) => void> = [];

vi.mock("react-native", () => ({
  AppState: {
    addEventListener: (_event: string, listener: (state: string) => void) => {
      appStateListeners.push(listener);
      return { remove: () => appStateListeners.splice(appStateListeners.indexOf(listener), 1) };
    },
  },
}));

const ORG_ZONE = "America/Los_Angeles";
const TODAY = "2026-12-16";

const dayShift = {
  employeeId: "me",
  employeeName: "Me",
  date: TODAY,
  change: null,
  state: { kind: "worked", segments: [], absenceTypeId: null },
  presentation: {
    label: "D",
    shiftName: "Day Shift",
    startTime: "07:00:00",
    endTime: "15:30:00",
    segments: [
      { shiftId: 1, jobId: 1, shiftName: "Day Shift", startTime: "07:00:00", endTime: "15:30:00" },
    ],
    restOfDayAbsence: null,
  },
} as unknown as MobileScheduleEntry;

/** Home's own chain: the minute clock, read in the organization's zone, decides the page. */
function useHomeIsCalm(): boolean {
  const now = useRealtimeNow();
  return (
    buildCalmHome({
      todayDate: TODAY,
      currentTime: getCurrentTimeValue(now, ORG_ZONE),
      linkedEmployeeId: "me",
      weekEntries: [dayShift],
      aheadEntries: [dayShift],
      aheadEndDate: "2027-01-14",
      requests: [],
      away: null,
      timeZone: ORG_ZONE,
    }) != null
  );
}

const phoneZone = process.env.TZ;

beforeEach(() => {
  // The phone is in Tokyo; the organization is in the Pacific.
  process.env.TZ = "Asia/Tokyo";
  vi.useFakeTimers();
  appStateListeners.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
  process.env.TZ = phoneZone;
});

describe("Home after the day's last shift", () => {
  it("turns calm at the shift's end minute in the organization's time zone", () => {
    // 3:29:30 PM in Los Angeles, Thursday morning in Tokyo.
    vi.setSystemTime(new Date("2026-12-16T23:29:30Z"));
    const { result } = renderHook(() => useHomeIsCalm());
    expect(result.current).toBe(false);

    act(() => vi.advanceTimersByTime(29_000));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(1_000));
    expect(result.current).toBe(true);
  });

  it("turns calm on returning to the foreground after the shift ended", () => {
    vi.setSystemTime(new Date("2026-12-16T22:00:00Z"));
    const { result } = renderHook(() => useHomeIsCalm());
    expect(result.current).toBe(false);

    // The app sat in the background, its timers frozen, past 3:30 PM.
    vi.setSystemTime(new Date("2026-12-16T23:58:10Z"));
    act(() => appStateListeners.forEach((listener) => listener("active")));
    expect(result.current).toBe(true);
  });
});
