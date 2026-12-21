import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const appState: { listener: ((state: string) => void) | null } = { listener: null };
vi.mock("react-native", () => ({
  AppState: {
    addEventListener: (_event: string, listener: (state: string) => void) => {
      appState.listener = listener;
      return { remove: () => (appState.listener = null) };
    },
  },
}));

const { useLeaveOnNewDay } = await import("./useLeaveOnNewDay");

const ZONE = "America/Los_Angeles";

describe("a day page opened from Home", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("leaves at the organization's midnight while open", () => {
    // 11:59 PM Monday in Los Angeles.
    vi.setSystemTime(new Date("2026-12-15T07:59:00Z"));
    const leave = vi.fn();
    renderHook(() => useLeaveOnNewDay(ZONE, leave));
    act(() => vi.advanceTimersByTime(30_000));
    expect(leave).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(60_000));
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("leaves when it comes back from the background on a later day", () => {
    vi.setSystemTime(new Date("2026-12-14T20:00:00Z"));
    const leave = vi.fn();
    renderHook(() => useLeaveOnNewDay(ZONE, leave));
    // Back at noon Tuesday, before any minute tick fires.
    vi.setSystemTime(new Date("2026-12-15T20:08:00Z"));
    act(() => appState.listener?.("active"));
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("goes by the organization's day, not the phone's", () => {
    // 1 AM Tuesday in New York is still Monday in Los Angeles.
    vi.setSystemTime(new Date("2026-12-15T06:00:00Z"));
    const leave = vi.fn();
    renderHook(() => useLeaveOnNewDay(ZONE, leave));
    act(() => vi.advanceTimersByTime(60 * 60_000));
    expect(leave).not.toHaveBeenCalled();
  });

  it("doesn't take the time zone's arrival for a new day", () => {
    vi.setSystemTime(new Date("2026-12-15T07:30:00Z"));
    const leave = vi.fn();
    const { rerender } = renderHook(({ zone }) => useLeaveOnNewDay(zone, leave), {
      initialProps: { zone: null as string | null },
    });
    rerender({ zone: ZONE });
    act(() => vi.advanceTimersByTime(60_000));
    expect(leave).not.toHaveBeenCalled();
  });
});
