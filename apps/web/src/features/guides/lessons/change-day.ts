import type { CoachStep } from "../coach-steps";
import type { Lesson } from "./lesson";

/** What the day someone opened holds, as the panel says. */
export type DayKind = "empty" | "shift" | "full" | "absence" | "passed" | "passed-locked";

const WORDS: Record<DayKind, Pick<CoachStep, "title" | "body">> = {
  empty: {
    title: "An empty day offers shifts and absences",
    body: "Picking one adds it to the draft.",
  },
  shift: {
    title: "A day with a shift can still change",
    body: "You can set a custom time, add a second shift or an absence, or remove the shift.",
  },
  full: {
    title: "This day can still change",
    body: "You can remove what’s here, or give a shift a custom time.",
  },
  absence: {
    title: "An absence can cover several days",
    body: "When it does, removing it asks whether you mean this day or all of them.",
  },
  passed: {
    title: "A day that has passed is finished",
    body: "If it’s wrong, Correct this day fixes what staff see right away. They aren’t alerted.",
  },
  "passed-locked": {
    title: "A day that has passed is finished",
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
      title: "Every day on the schedule opens",
      body: "What you can do depends on what’s there. Open any day in these rows to see.",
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
