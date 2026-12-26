import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PENDING_NAVIGATION_LIMIT_MS,
  beginNavigation,
  getPendingPath,
  isTopProgressActive,
  settleNavigation,
  startTopProgress,
  subscribeTopProgress,
} from "./top-progress";

describe("top progress", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState(null, "", "/dashboard");
  });
  afterEach(() => {
    settleNavigation();
    vi.useRealTimers();
  });

  it("stays active until every load has ended", () => {
    const endFirst = startTopProgress();
    const endSecond = startTopProgress();
    endFirst();
    endFirst();
    expect(isTopProgressActive()).toBe(true);
    endSecond();
    expect(isTopProgressActive()).toBe(false);
  });

  it("names the page being opened until it lands", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeTopProgress(listener);
    beginNavigation("/people?section=requests");
    expect(getPendingPath()).toBe("/people");
    expect(listener).toHaveBeenCalledTimes(1);
    settleNavigation();
    expect(getPendingPath()).toBeNull();
    unsubscribe();
  });

  it("ignores a change of query, and clears when sent back to the page on screen", () => {
    beginNavigation("/dashboard?view=team");
    expect(getPendingPath()).toBeNull();
    beginNavigation("/people");
    beginNavigation("/dashboard");
    expect(getPendingPath()).toBeNull();
  });

  it("gives up on a move that never lands", () => {
    beginNavigation("/people");
    vi.advanceTimersByTime(PENDING_NAVIGATION_LIMIT_MS);
    expect(isTopProgressActive()).toBe(false);
  });
});
