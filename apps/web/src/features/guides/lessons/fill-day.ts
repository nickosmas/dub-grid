import { panelFoot, type Lesson, type LessonStep } from "./lesson";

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
  body: "Schedule notes are labels your organization uses to mark a shift. Staff see a note once you publish.",
  act: "Turn on a note if you like, then click Next.",
  isOptional: true,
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
      body: "A day can have up to two shifts and an absence. We’ll add an absence to a day that already has a shift.",
      act: "Click this day.",
      done: { appears: "add-absence" },
    },
    {
      id: "absence",
      part: ABSENCE,
      target: "add-absence",
      side: "left",
      title: "Add an absence",
      body: "An absence can cover just part of a shift, such as when someone leaves early or arrives late.",
      act: "Click Add an absence.",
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
      body: "The reason shows on the schedule next to the shift, which stays where it is.",
      act: "Choose the reason they’ll miss part of the shift.",
      done: { appears: "absence-times" },
    },
    {
      id: "times",
      part: ABSENCE,
      // The whole panel, so the lists it opens can be used.
      target: "day-panel",
      press: `${TIMES} button`,
      show: chooseTime,
      fills: { values: {}, ready: "day-save" },
      side: "left",
      title: "Set the time",
      body: "Their hours are reduced to match the time they miss.",
      act: "Choose whether they left early or arrived late, then set the time.",
    },
    ...(canAddNotes ? [NOTE_STEP] : []),
    {
      id: "save",
      part: SAVE,
      target: "day-save",
      finds: panelFoot("day-save"),
      press: '[data-tour~="day-save"]',
      side: "left",
      title: "Save the day",
      body: "Saving adds everything you changed on this day to your draft. Staff won’t see it until you publish.",
      act: "Click Save.",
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
