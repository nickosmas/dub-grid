import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OUT_OF_SIGHT_MS, useCalmDeal } from "./useCalmDeal";

let focused = true;
let deals = 0;
const appStateListeners: Array<(state: string) => void> = [];

vi.mock("expo-router", () => ({ useIsFocused: () => focused }));
vi.mock("react-native", () => ({
  AppState: {
    addEventListener: (_event: string, listener: (state: string) => void) => {
      appStateListeners.push(listener);
      return { remove: () => appStateListeners.splice(appStateListeners.indexOf(listener), 1) };
    },
  },
}));
vi.mock("../lib/deal", () => ({ takeDeal: () => deals++ }));

beforeEach(() => {
  vi.useFakeTimers();
  focused = true;
  deals = 0;
  appStateListeners.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useCalmDeal", () => {
  it("deals the next picture once Home is out of sight, so it is there on return", () => {
    const { result, rerender } = renderHook(() => useCalmDeal());
    expect(result.current).toBe(0);

    focused = false;
    rerender();
    expect(result.current).toBe(0);
    act(() => vi.advanceTimersByTime(OUT_OF_SIGHT_MS));
    expect(result.current).toBe(1);

    focused = true;
    rerender();
    expect(result.current).toBe(1);
  });

  it("keeps the picture when Home comes back before it was out of sight", () => {
    const { result, rerender } = renderHook(() => useCalmDeal());
    focused = false;
    rerender();
    act(() => vi.advanceTimersByTime(OUT_OF_SIGHT_MS / 2));
    focused = true;
    rerender();
    act(() => vi.advanceTimersByTime(OUT_OF_SIGHT_MS));
    expect(result.current).toBe(0);
  });

  it("deals as the app goes to the background from Home, not as it comes back", () => {
    const { result } = renderHook(() => useCalmDeal());
    act(() => appStateListeners.forEach((listener) => listener("inactive")));
    expect(result.current).toBe(0);
    act(() => appStateListeners.forEach((listener) => listener("background")));
    expect(result.current).toBe(1);
    act(() => appStateListeners.forEach((listener) => listener("active")));
    expect(result.current).toBe(1);
  });

  it("leaves the picture alone when the app goes to the background from another tab", () => {
    focused = false;
    const { result } = renderHook(() => useCalmDeal());
    act(() => appStateListeners.forEach((listener) => listener("background")));
    expect(result.current).toBe(0);
  });
});
