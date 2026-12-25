import { panelFoot, type Lesson } from "./lesson";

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
      body: "Past days are locked, but you can still correct a mistake so your reports are accurate.",
      act: "Click this day.",
      done: { appears: "correct-day" },
    },
    {
      id: "start",
      part: "Correct it",
      target: "correct-day",
      side: "left",
      title: "Start the correction",
      body: "Admins can correct the last 14 days. For older days, ask a Super Admin.",
      act: "Click Correct this day.",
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
      body: "The day should show what really happened. An absence covers time they missed by leaving early or arriving late.",
      act: "Change the shift, or add an absence.",
      done: { appears: "correction-save" },
    },
    {
      id: "save",
      part: "Save it",
      target: "correction-save",
      finds: panelFoot("correction-save"),
      press: '[data-tour~="correction-save"]',
      side: "left",
      title: "Save the correction",
      body: "Saving updates the published schedule and your reports right away. Staff aren’t alerted.",
      act: "Click Save correction.",
      done: { leaves: ["correction-save"] },
    },
    {
      id: "marked",
      part: "Save it",
      target: "schedule-row",
      finds: { mark: '[role="gridcell"][data-corrected]' },
      side: "top",
      title: "Check the day",
      body: "The small clock shows that this day was corrected. Opening the day compares it with what was published.",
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
