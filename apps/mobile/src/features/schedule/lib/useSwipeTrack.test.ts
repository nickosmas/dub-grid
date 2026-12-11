import { act, renderHook } from "@testing-library/react";
import { Animated } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSwipeTrack } from "./useSwipeTrack";

const start = vi.fn();
const stop = vi.fn();

function lastRest() {
  return vi.mocked(Animated.spring).mock.lastCall?.[1].toValue;
}

describe("useSwipeTrack", () => {
  beforeEach(() => {
    vi.spyOn(Animated, "spring").mockImplementation(() => ({ start, stop }) as never);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps a page where it is as the track turns to it", () => {
    const { result } = renderHook(() => useSwipeTrack(300, true));
    expect(result.current.trackLayout.marginLeft).toBe("-100%");

    act(() => result.current.turn(1));

    // The track moves one page right as the slide rests one page left.
    expect(result.current.page).toBe(1);
    expect(result.current.trackLayout.marginLeft).toBe("0%");
    expect(lastRest()).toBe(-300);

    act(() => result.current.turn(-1));
    expect(result.current.page).toBe(0);
    expect(lastRest()).toBe(0);
  });

  it("settles back on the page it is on when a swipe is given up", () => {
    const { result } = renderHook(() => useSwipeTrack(300, true));
    act(() => result.current.turn(1));
    act(() => result.current.reset());

    expect(result.current.page).toBe(1);
    expect(lastRest()).toBe(-300);
  });

  it("starts over once it is off screen", () => {
    const { result, rerender } = renderHook(({ shown }) => useSwipeTrack(300, shown), {
      initialProps: { shown: true },
    });
    act(() => result.current.turn(1));
    rerender({ shown: false });

    expect(result.current.page).toBe(0);
    expect(result.current.trackLayout.marginLeft).toBe("-100%");
  });
});
