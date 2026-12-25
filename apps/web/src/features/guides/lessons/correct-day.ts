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
      title: "Open a past day",
      body: "Past days are locked, but you can still correct a mistake so your reports are accurate. Click this day to open it.",
      done: { appears: "correct-day" },
    },
    {
      id: "start",
      part: "Correct it",
      target: "correct-day",
      side: "left",
      title: "Start the correction",
      body: "Click Correct this day. Admins can correct the last 14 days. For older days, ask a Super Admin.",
      done: { leaves: ["correct-day"] },
      undo: "day-panel-close",
    },
    {
      id: "change",
      part: "Correct it",
      target: "day-panel",
      press: '[data-tour~="day-panel"] [role="switch"]',
      side: "left",
      title: "Make the correction",
      body: "Change the shift to match what happened. If they left early or arrived late, add an absence.",
      done: { appears: "correction-save" },
    },
    {
      id: "save",
      part: "Save it",
      target: "correction-save",
      finds: { mark: '[data-tour~="correction-save"]', within: ".dg-footer-bar" },
      press: '[data-tour~="correction-save"]',
      side: "left",
      title: "Save the correction",
      body: "Click Save correction to update the published schedule and your reports right away. Staff aren’t alerted.",
      done: { leaves: ["correction-save"] },
    },
    {
      id: "marked",
      part: "Save it",
      target: "schedule-row",
      finds: { mark: '[role="gridcell"][data-corrected]' },
      side: "top",
      title: "Check the day",
      body: "The small clock shows that this day was corrected. Click the day at any time to compare it with what was published.",
    },
  ],
  recap: {
    title: "That’s how to correct a past day",
    lines: [
      "Click a past day, then click Correct this day.",
      "Staff see the correction right away, but they aren’t alerted.",
    ],
  },
};
