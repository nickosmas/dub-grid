"use client";

import { useSyncExternalStore } from "react";

/**
 * Where a demo's whole action can't be seen at once, on a phone either way up
 * or in a small window. landing.css lays the page out for phones at 760px.
 */
const TOO_SMALL_TO_FOLLOW = "(max-width: 760px), (max-height: 559px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(TOO_SMALL_TO_FOLLOW);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Whether a demo should be a still picture of its most telling moment. */
export function useIsStill(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(TOO_SMALL_TO_FOLLOW).matches,
    () => false,
  );
}
