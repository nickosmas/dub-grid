import type { CoachStep } from "../coach-steps";
import type { Lesson } from "./lesson";

/** What the day someone opened holds, as the panel says. */
export type DayKind = "empty" | "shift" | "full" | "absence" | "passed" | "passed-locked";

const WORDS: Record<DayKind, Pick<CoachStep, "title" | "body">> = {
  empty: {
    title: "What you pick here stays in your draft",
    body: "Staff don’t see it until you publish.",
  },
  shift: {
    title: "One day can hold two shifts and an absence",
    body: "Add one here, set a custom time, or remove what’s there.",
  },
  full: {
    title: "A shift’s times can be different for one day",
    body: "Set a custom time here, or remove what’s there.",
  },
  absence: {
    title: "An absence can cover several days",
    body: "When it does, removing it asks whether you mean this day or all of them.",
  },
  passed: {
    title: "A past day is corrected, not edited",
    body: "If it’s wrong, use Correct this day. Staff see the fix right away, and they aren’t alerted.",
  },
  "passed-locked": {
    title: "Past days are locked",
    body: "It shows what was published. Someone with permission can correct it.",
  },
};

function openedDay(): Pick<CoachStep, "title" | "body"> {
  const day = document.querySelector<HTMLElement>('[data-tour="day-panel"]')?.dataset.day;
  return WORDS[day as DayKind] ?? WORDS.shift;
}

export const changeDayLesson: Lesson = {
  steps: [
    {
      id: "open",
      part: "Open a day",
      target: "schedule-row",
      maxTargets: 5,
      press:
        '[data-tour~="schedule-row"] [role="gridcell"][data-empty="false"]:not([data-past]):not([data-absence-run])',
      side: "bottom",
      title: "What you can do depends on the day",
      body: "An empty day, a day with a shift and a past day each work differently. Open any day in these rows to see.",
      done: { appears: "day-panel" },
    },
    {
      id: "offers",
      part: "See what it offers",
      target: "day-panel",
      side: "left",
      ...WORDS.shift,
      words: openedDay,
      undo: "day-panel-close",
    },
  ],
  recap: {
    title: "That’s how to change someone’s day",
    lines: [
      "Open any day to see what you can do with it.",
      "Changes stay in the draft until you publish, except corrections to past days.",
    ],
  },
};
