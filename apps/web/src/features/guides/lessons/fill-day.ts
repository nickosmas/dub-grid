import type { Lesson, LessonStep } from "./lesson";

const OPEN = "Open a day";
const ABSENCE = "Add an absence";
const NOTE = "Add a schedule note";
const SAVE = "Save it";

const TIMES = '[data-tour~="absence-times"]';
/** Time for a list to open, and to close again before the next. */
const LIST_MS = 250;

/** Picks a time halfway through the shift, as the person would: the hour, then AM or PM. */
function chooseTime() {
  const middle = Number(document.querySelector<HTMLElement>(TIMES)?.dataset.midShift ?? 12);
  const picks = [
    ["hour", String(middle % 12 || 12)],
    ["AM or PM", middle < 12 ? "AM" : "PM"],
  ];
  picks.forEach(([list, value], index) => {
    setTimeout(
      () => {
        document.querySelector<HTMLElement>(`${TIMES} button[aria-label$="${list}"]`)?.click();
      },
      index * LIST_MS * 2,
    );
    setTimeout(
      () => document.querySelector<HTMLElement>(`[role="option"][id="option-${value}"]`)?.click(),
      index * LIST_MS * 2 + LIST_MS,
    );
  });
}

const NOTE_STEP: LessonStep = {
  id: "note",
  part: NOTE,
  target: "schedule-notes",
  side: "left",
  title: "Add a schedule note",
  body: "Schedule notes are labels your organization uses to mark a shift. Choose one to add it to this shift. Staff see it once you publish.",
};

export const fillDayLesson = ({ canAddNotes }: { canAddNotes: boolean }): Lesson => ({
  steps: [
    {
      id: "open",
      part: OPEN,
      target: "schedule-row",
      finds: { mark: '[role="gridcell"][data-holds-shift]:not([data-past])' },
      side: "bottom",
      title: "Open a day",
      body: "A day can have up to two shifts and an absence. We’ll add an absence to a day that already has a shift. Click this day to open it.",
      done: { appears: "add-absence" },
    },
    {
      id: "absence",
      part: ABSENCE,
      target: "add-absence",
      side: "left",
      title: "Add an absence",
      body: "An absence can cover just part of a shift, such as when someone leaves early or arrives late. Click Add an absence.",
      done: { appears: "shift-picker" },
      undo: "day-panel-close",
    },
    {
      id: "kind",
      part: ABSENCE,
      target: "shift-picker",
      press: 'button:not(:disabled):not([aria-disabled="true"])',
      side: "left",
      title: "Choose the reason",
      body: "Pick the reason they’ll miss part of the shift. The shift itself stays on the schedule.",
      done: { appears: "absence-times" },
    },
    {
      id: "times",
      part: ABSENCE,
      // The whole panel, so the lists it opens can be used.
      target: "day-panel",
      show: chooseTime,
      fills: { values: {}, ready: "day-save" },
      side: "left",
      title: "Set the time",
      body: "Choose whether they left early or arrived late, then set the time. Their hours are reduced to match.",
    },
    ...(canAddNotes ? [NOTE_STEP] : []),
    {
      id: "save",
      part: SAVE,
      target: "day-save",
      finds: { mark: '[data-tour~="day-save"]', within: ".dg-footer-bar" },
      press: '[data-tour~="day-save"]',
      side: "left",
      title: "Save the day",
      body: "Click Save to add everything you changed on this day to your draft. Staff won’t see it until you publish.",
      done: { leaves: ["day-save"] },
    },
    {
      id: "result",
      part: SAVE,
      target: "schedule-row",
      finds: { mark: '[role="gridcell"][data-holds-partial-absence]' },
      side: "bottom",
      title: "Check the day",
      body: "The shift and the absence now appear together. The absence comes after the shift if they left early, or before it if they arrived late.",
    },
  ],
  recap: {
    title: "That’s how to fit more into a day",
    lines: [
      "A day can have up to two shifts and an absence.",
      "An absence next to a shift covers only the time they missed.",
    ],
  },
});
