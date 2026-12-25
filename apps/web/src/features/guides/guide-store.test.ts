import { beforeEach, expect, it, vi } from "vitest";

/** The store as the page finds it after the reload that opens a sandbox. */
async function reopenWith(lesson: string, missing: unknown) {
  const before = await import("./guide-store");
  before.keepMissingLessons(missing);
  before.keepLesson(lesson as Parameters<typeof before.keepLesson>[0]);
  vi.resetModules();
  const { renderHook, act } = await import("@testing-library/react");
  const store = await import("./guide-store");
  return { store, act, state: renderHook(() => store.useGuideState()).result };
}

beforeEach(() => {
  sessionStorage.clear();
  vi.resetModules();
});

it("starts the lesson its sandbox opened for", async () => {
  const { state, store } = await reopenWith("call-off", []);
  expect(state.current).toMatchObject({ guide: "call-off", listOpen: false, missingLessons: [] });
  expect(store.isLessonStarting()).toBe(true);
});

it("opens the list instead of a lesson the sandbox has no example for", async () => {
  const { state, store, act } = await reopenWith("call-off", ["call-off", "not-a-lesson"]);
  expect(state.current).toEqual({
    guide: null,
    listOpen: true,
    missingLessons: ["call-off"],
    isLessonMissing: true,
  });
  expect(store.isLessonStarting()).toBe(false);

  act(() => store.closeGuides());
  expect(state.current).toMatchObject({ missingLessons: ["call-off"], isLessonMissing: false });
});

it("keeps what it knew when the sandbox was already open", async () => {
  await reopenWith("call-off", ["call-off"]);
  const { state } = await reopenWith("offer-shift", undefined);
  expect(state.current).toMatchObject({ guide: "offer-shift", missingLessons: ["call-off"] });
});
