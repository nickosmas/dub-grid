import { useSyncExternalStore } from "react";
import { GUIDE_IDS, isLesson, type GuideId, type LessonId } from "./guides";

interface GuideState {
  /** The Learn DubGrid list is open. */
  listOpen: boolean;
  /** The guide running, or waiting for its page to open. */
  guide: GuideId | null;
  /** Lessons the last sandbox opened had no example for. */
  missingLessons: readonly LessonId[];
  /** One of them was asked for, so the list opened instead. */
  isLessonMissing: boolean;
}

const CLOSED: GuideState = {
  listOpen: false,
  guide: null,
  missingLessons: [],
  isLessonMissing: false,
};
const LESSON_KEY = "dg-lesson";
const MISSING_KEY = "dg-missing-lessons";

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
    const guide = GUIDE_IDS.find((id) => id === saved) ?? null;
    const missing = sessionStorage.getItem(MISSING_KEY)?.split(",") ?? [];
    const missingLessons = GUIDE_IDS.filter(isLesson).filter((id) => missing.includes(id));
    const isLessonMissing = missingLessons.some((id) => id === guide);
    return {
      listOpen: isLessonMissing,
      guide: isLessonMissing ? null : guide,
      missingLessons,
      isLessonMissing,
    };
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

/** Read again with the reload that opens the sandbox they are missing from. */
export function keepMissingLessons(lessons: unknown) {
  if (!Array.isArray(lessons)) return;
  try {
    sessionStorage.setItem(MISSING_KEY, lessons.join(","));
  } catch {
    // The lesson still says what it was looking for.
  }
}

/** A lesson is about to run on the page being opened. */
export const isLessonStarting = () => state.guide !== null && isLesson(state.guide);

function set(next: Partial<GuideState>) {
  state = { ...CLOSED, missingLessons: state.missingLessons, ...next };
  for (const listener of listeners) listener();
}

export function openGuideList() {
  set({ listOpen: true });
}

export function startGuide(guide: GuideId) {
  set({ guide });
}

export function closeGuides() {
  set({});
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
