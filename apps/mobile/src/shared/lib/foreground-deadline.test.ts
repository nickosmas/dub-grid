import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppStateStatus } from "react-native";
import { startForegroundDeadline } from "./foreground-deadline";

function fakeAppState(initial: AppStateStatus) {
  const listeners = new Set<(status: AppStateStatus) => void>();
  const source = {
    currentState: initial as AppStateStatus | null,
    addEventListener: (_type: "change", listener: (status: AppStateStatus) => void) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
    emit(status: AppStateStatus) {
      source.currentState = status;
      for (const listener of [...listeners]) listener(status);
    },
    listenerCount: () => listeners.size,
  };
  return source;
}

describe("startForegroundDeadline", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("expires after its time in front", () => {
    const appState = fakeAppState("active");
    const onExpire = vi.fn();
    startForegroundDeadline(15_000, onExpire, appState);

    vi.advanceTimersByTime(14_999);
    expect(onExpire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(appState.listenerCount()).toBe(0);
  });

  it("does not count time in the background", () => {
    const appState = fakeAppState("active");
    const onExpire = vi.fn();
    startForegroundDeadline(15_000, onExpire, appState);

    vi.advanceTimersByTime(10_000);
    appState.emit("background");
    vi.advanceTimersByTime(10 * 60_000);
    expect(onExpire).not.toHaveBeenCalled();

    appState.emit("active");
    vi.advanceTimersByTime(4_999);
    expect(onExpire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it("starts the clock only once a request begun in the background comes to the front", () => {
    const appState = fakeAppState("background");
    const onExpire = vi.fn();
    startForegroundDeadline(15_000, onExpire, appState);

    vi.advanceTimersByTime(60_000);
    expect(onExpire).not.toHaveBeenCalled();

    appState.emit("active");
    vi.advanceTimersByTime(15_000);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it("waits for the front when the timer fires before the app says it is back", () => {
    const appState = fakeAppState("active");
    const onExpire = vi.fn();
    startForegroundDeadline(15_000, onExpire, appState);

    // Suspended without the change event reaching JS: the timer is overdue
    // and fires while the app still reads as away.
    appState.currentState = "background";
    vi.advanceTimersByTime(15_000);
    expect(onExpire).not.toHaveBeenCalled();

    appState.emit("active");
    vi.advanceTimersByTime(15_000);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it("never fires once stopped", () => {
    const appState = fakeAppState("active");
    const onExpire = vi.fn();
    const stop = startForegroundDeadline(15_000, onExpire, appState);

    stop();
    appState.emit("background");
    appState.emit("active");
    vi.advanceTimersByTime(60_000);
    expect(onExpire).not.toHaveBeenCalled();
    expect(appState.listenerCount()).toBe(0);
  });
});
