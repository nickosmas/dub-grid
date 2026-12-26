import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCalmMarks } from "../lib/foot";
import { isTabBarRoomTaken, useCalmPlaced } from "./useCalmPlaced";

const useBoth = (isCalm: boolean) => ({ isPlaced: useCalmPlaced(isCalm), marks: useCalmMarks() });

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useCalmPlaced", () => {
  it("waits for the page's measures to hold still, and never goes back", () => {
    const { result } = renderHook(() => useBoth(true));
    expect(result.current.isPlaced).toBe(false);

    act(() => {
      result.current.marks.foot.set(700);
      result.current.marks.open.set(280);
    });
    act(() => vi.advanceTimersByTime(40));
    act(() => result.current.marks.open.set(300));
    act(() => vi.advanceTimersByTime(40));
    expect(result.current.isPlaced).toBe(false);
    act(() => vi.advanceTimersByTime(20));
    // Settled, and drawn in the frames after.
    expect(result.current.marks.settled.get()).toBe(1);
    expect(result.current.isPlaced).toBe(false);
    act(() => vi.advanceTimersByTime(100));
    expect(result.current.isPlaced).toBe(true);

    act(() => result.current.marks.open.set(null));
    expect(result.current.isPlaced).toBe(true);
  });

  it("has nothing to wait for on a Home that isn't calm", () => {
    const { result } = renderHook(() => useBoth(false));
    expect(result.current.isPlaced).toBe(true);
  });

  it("tells the tab bar's room from a phone's home indicator", () => {
    expect(isTabBarRoomTaken(0)).toBe(false);
    expect(isTabBarRoomTaken(34)).toBe(false);
    expect(isTabBarRoomTaken(83)).toBe(true);
  });
});
