import { useLayoutEffect, useSyncExternalStore } from "react";

/**
 * Home's top (the day's blue or holiday wash, or the calm page) is known only
 * once its reads land. Home holds the launch splash until then, so a cold open
 * never shows one top and swaps it for another (owner, 2026-12-20).
 */
export type StartupHold = "unclaimed" | "held" | "settled";

let phase: StartupHold = "unclaimed";
const listeners = new Set<() => void>();

function move(next: StartupHold) {
  // Settled is for good: a later read never brings the splash back.
  if (phase === next || phase === "settled") return;
  phase = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useStartupHold(): StartupHold {
  return useSyncExternalStore(
    subscribe,
    () => phase,
    () => phase,
  );
}

/**
 * Home's side: holds the splash while its top is undecided, and lets go for
 * good after. Null from a screen that isn't Home, which has no say.
 */
export function useHoldStartup(isUndecided: boolean | null): void {
  const isHome = isUndecided !== null;
  useLayoutEffect(() => {
    if (isUndecided !== null) move(isUndecided ? "held" : "settled");
  }, [isUndecided]);
  useLayoutEffect(() => (isHome ? () => move("settled") : undefined), [isHome]);
}

/** For tests. */
export function resetStartupHold(): void {
  phase = "unclaimed";
  listeners.forEach((listener) => listener());
}
