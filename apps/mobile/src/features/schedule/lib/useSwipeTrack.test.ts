import { act, renderHook } from "@testing-library/react";
import { Animated } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { releaseVelocity, useSwipeTrack } from "./useSwipeTrack";

const start = vi.fn();
const stop = vi.fn();

function lastRest() {
  return vi.mocked(Animated.spring).mock.lastCall?.[1].toValue;
}

function lastSpring() {
  return vi.mocked(Animated.spring).mock.lastCall?.[1] as Animated.SpringAnimationConfig;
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

  it("carries a flick's speed into the turn and lands on the page without passing it", () => {
    const { result } = renderHook(() => useSwipeTrack(300, true));
    act(() => {
      result.current.drag(-20, 1000);
      result.current.drag(-60, 1016);
      result.current.drag(-100, 1032);
    });
    act(() => result.current.turn(1, 1040));

    expect(lastSpring().velocity).toBeLessThan(0);
    expect(lastSpring().overshootClamping).toBe(true);
  });

  it("throws nothing when the finger rested before it lifted", () => {
    const { result } = renderHook(() => useSwipeTrack(300, true));
    act(() => {
      result.current.drag(-20, 1000);
      result.current.drag(-60, 1016);
    });
    act(() => result.current.reset(1400));

    expect(lastSpring().velocity).toBe(0);
  });

  it("forgets one drag's speed before the next turn", () => {
    const { result } = renderHook(() => useSwipeTrack(300, true));
    act(() => {
      result.current.drag(-20, 1000);
      result.current.drag(-90, 1016);
    });
    act(() => result.current.turn(1, 1020));
    act(() => result.current.reset());

    expect(lastSpring().velocity).toBe(0);
  });
});

describe("releaseVelocity", () => {
  it("reads the speed of the drag's last stretch, in points per second", () => {
    const samples = [
      { x: 0, at: 0 },
      { x: 2, at: 200 },
      { x: 42, at: 220 },
      { x: 82, at: 240 },
    ];
    // The slow start falls outside the window; only the flick counts.
    expect(releaseVelocity(samples, 245)).toBe(2000);
  });

  it("is zero with one sample, or after the finger came to rest", () => {
    expect(releaseVelocity([{ x: 10, at: 0 }], 5)).toBe(0);
    expect(
      releaseVelocity(
        [
          { x: 0, at: 0 },
          { x: 50, at: 16 },
        ],
        300,
      ),
    ).toBe(0);
  });

  it("caps a flick measured from noisy samples", () => {
    const samples = [
      { x: 0, at: 0 },
      { x: 300, at: 1 },
    ];
    expect(releaseVelocity(samples, 2)).toBe(5000);
  });
});
