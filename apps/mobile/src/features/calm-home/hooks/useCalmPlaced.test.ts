import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCalmMarks } from "../lib/foot";
import { useCalmPlaced } from "./useCalmPlaced";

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
    expect(result.current.isPlaced).toBe(true);

    act(() => result.current.marks.open.set(null));
    expect(result.current.isPlaced).toBe(true);
  });

  it("has nothing to wait for on a Home that isn't calm", () => {
    const { result } = renderHook(() => useBoth(false));
    expect(result.current.isPlaced).toBe(true);
  });
});
