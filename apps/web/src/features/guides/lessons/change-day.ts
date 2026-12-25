import type { CoachStep } from "../coach-steps";
import type { Lesson } from "./lesson";

/** What the day someone opened holds, as the panel says. */
export type DayKind = "empty" | "shift" | "full" | "absence" | "passed" | "passed-locked";

const WORDS: Record<DayKind, Pick<CoachStep, "title" | "body">> = {
  empty: {
    title: "Add a shift or absence",
    body: "This is where you choose a shift or an absence and save it. Staff won’t see it until you publish.",
  },
  shift: {
    title: "Change this day",
    body: "You can add another shift or an absence, set custom times, or remove what’s here. Staff won’t see your changes until you publish.",
  },
  full: {
    title: "Change this day",
    body: "You can set custom times, or remove what’s here. Staff won’t see your changes until you publish.",
  },
  absence: {
    title: "Change this absence",
    body: "You can remove it here. If it lasts several days, you can remove one day or all of them.",
  },
  passed: {
    title: "Correct a past day",
    body: "Correct this day is how you fix a day that has passed. Staff see the correction right away.",
  },
  "passed-locked": {
    title: "View a past day",
    body: "This shows what was published. Only someone with permission can correct it.",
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
      // Late in the week, no day ahead may hold a shift.
      press: [
        '[data-tour~="schedule-row"] [role="gridcell"][data-empty="false"]:not([data-past]):not([data-absence-run])',
        '[data-tour~="schedule-row"] [role="gridcell"]:not([data-past])',
      ],
      side: "bottom",
      title: "Open a day",
      body: "You edit someone’s shifts and absences from a panel for that day.",
      act: "Click any day in these rows.",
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
      "Click any day to change its shifts or absences.",
      "Publish when you’re ready for staff to see your changes.",
    ],
  },
};
