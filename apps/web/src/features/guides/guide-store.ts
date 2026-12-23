import { useSyncExternalStore } from "react";
import type { GuideId } from "./guides";

interface GuideState {
  /** The Learn DubGrid list is open. */
  listOpen: boolean;
  /** The guide running, or waiting for its page to open. */
  guide: GuideId | null;
}

/**
 * Which guide is open, kept outside React so it carries from the menu or the
 * welcome to the page it runs on. A refresh ends it.
 */
let state: GuideState = { listOpen: false, guide: null };
const listeners = new Set<() => void>();
const CLOSED: GuideState = { listOpen: false, guide: null };

function set(next: GuideState) {
  state = next;
  for (const listener of listeners) listener();
}

export function openGuideList() {
  set({ listOpen: true, guide: null });
}

export function startGuide(guide: GuideId) {
  set({ listOpen: false, guide });
}

export function closeGuides() {
  set(CLOSED);
}

export function useGuideState(): GuideState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => CLOSED,
  );
}
