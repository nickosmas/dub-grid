import type { Lesson } from "./lesson";

const PAST_SHIFT = '[role="gridcell"][data-past][data-holds-shift]';

export const correctDayLesson: Lesson = {
  steps: [
    {
      id: "open",
      part: "Open a past day",
      target: "schedule-row",
      finds: { mark: PAST_SHIFT },
      side: "bottom",
      title: "A past day can still be put right",
      body: "Reports count hours from it, so a mistake there matters. Open this one.",
      done: { appears: "correct-day" },
    },
    {
      id: "start",
      part: "Correct it",
      target: "correct-day",
      side: "left",
      title: "Admins have 14 days to do this",
      body: "After that, it takes a Super Admin. Choose Correct this day.",
      done: { leaves: ["correct-day"] },
      undo: "day-panel-close",
    },
    {
      id: "change",
      part: "Correct it",
      target: "day-panel",
      press: '[data-tour~="day-panel"] [role="switch"]',
      side: "left",
      title: "Record what really happened",
      body: "Change the shift, or add an absence if they left early or arrived late.",
      done: { appears: "correction-save" },
    },
    {
      id: "save",
      part: "Save it",
      target: "correction-save",
      finds: { mark: '[data-tour~="correction-save"]', within: ".dg-footer-bar" },
      press: '[data-tour~="correction-save"]',
      side: "left",
      title: "This skips your draft",
      body: "It’s live as soon as you save, and staff aren’t alerted. A reason is kept with the day.",
      done: { leaves: ["correction-save"] },
    },
    {
      id: "marked",
      part: "Save it",
      target: "schedule-row",
      finds: { mark: '[role="gridcell"][data-corrected]' },
      side: "top",
      title: "The day is marked as corrected",
      body: "Open it again to compare it with what was published.",
    },
  ],
  recap: {
    title: "That’s how to correct a past day",
    lines: [
      "A correction is live right away, and nobody is alerted.",
      "What was published, the reason and who changed it are all kept.",
    ],
  },
};
