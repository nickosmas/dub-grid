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
  title: "A schedule note belongs to one shift",
  body: "With two shifts, each has its own. Staff see the note once you publish.",
};

export const fillDayLesson = ({ canAddNotes }: { canAddNotes: boolean }): Lesson => ({
  steps: [
    {
      id: "open",
      part: OPEN,
      target: "schedule-row",
      finds: { mark: '[role="gridcell"][data-holds-shift]:not([data-past])' },
      side: "bottom",
      title: "A day can hold more than one shift",
      body: "It has room for two shifts and an absence. Open this day.",
      done: { appears: "add-absence" },
    },
    {
      id: "absence",
      part: ABSENCE,
      target: "add-absence",
      side: "left",
      title: "An absence can cover part of a shift",
      body: "Use it when someone leaves early or arrives late. Choose Add an absence.",
      done: { appears: "shift-picker" },
      undo: "day-panel-close",
    },
    {
      id: "kind",
      part: ABSENCE,
      target: "shift-picker",
      press: 'button:not(:disabled):not([aria-disabled="true"])',
      side: "left",
      title: "The shift stays on the schedule",
      body: "Only the time they miss comes off it. Choose any absence.",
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
      title: "Their hours follow the time you set",
      body: "Say whether they left early or arrived late, and when. The absence itself adds no hours.",
    },
    ...(canAddNotes ? [NOTE_STEP] : []),
    {
      id: "save",
      part: SAVE,
      target: "day-save",
      finds: { mark: '[data-tour~="day-save"]', within: ".dg-footer-bar" },
      press: '[data-tour~="day-save"]',
      side: "left",
      title: "The whole day saves together",
      body: "It joins your draft, so staff see nothing yet.",
      done: { leaves: ["day-save"] },
    },
    {
      id: "result",
      part: SAVE,
      target: "schedule-row",
      finds: { mark: '[role="gridcell"][data-holds-partial-absence]' },
      side: "bottom",
      title: "The order shows when they were away",
      body: "The absence comes after the shift when they left early, and before it when they arrived late.",
    },
  ],
  recap: {
    title: "That’s how to fit more into a day",
    lines: [
      "A day holds up to two shifts and an absence.",
      "An absence beside a shift takes off only the time they missed.",
    ],
  },
});
