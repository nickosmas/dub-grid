import { useSyncExternalStore } from "react";
import { GUIDE_IDS, isLesson, type GuideId, type LessonId } from "./guides";

interface GuideState {
  /** The Learn DubGrid list is open. */
  listOpen: boolean;
  /** The guide running, or waiting for its page to open. */
  guide: GuideId | null;
}

const CLOSED: GuideState = { listOpen: false, guide: null };
const LESSON_KEY = "dg-lesson";

/**
 * Which guide is open, kept outside React so it carries from the menu or the
 * welcome to the page it runs on. A refresh ends it, except the one that opens
 * a lesson's sandbox.
 */
let state: GuideState = takeLesson();
const listeners = new Set<() => void>();

function takeLesson(): GuideState {
  if (typeof window === "undefined") return CLOSED;
  try {
    const saved = sessionStorage.getItem(LESSON_KEY);
    sessionStorage.removeItem(LESSON_KEY);
    const guide = GUIDE_IDS.find((id) => id === saved);
    return guide ? { listOpen: false, guide } : CLOSED;
  } catch {
    return CLOSED;
  }
}

/** Lessons start with the reload that opens their sandbox. */
export function keepLesson(lesson: LessonId) {
  try {
    sessionStorage.setItem(LESSON_KEY, lesson);
  } catch {
    // The sandbox still opens, and the lesson can be started there.
  }
}

/** A lesson is about to run on the page being opened. */
export const isLessonStarting = () => state.guide !== null && isLesson(state.guide);

function set(next: GuideState) {
  state = next;
  for (const listener of listeners) listener();
}

export function openGuideList() {
  set({ ...CLOSED, listOpen: true });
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
