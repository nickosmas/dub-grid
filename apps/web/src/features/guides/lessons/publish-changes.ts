import type { Lesson, LessonStep } from "./lesson";

const DRAFT = "Make a change";
const PUBLISH = "Publish it";
const LOOK_BACK = "Look back";

const FREE_DAY = '[role="gridcell"][data-emp-id][data-addable][data-empty="true"]:not([data-past])';

const STEPS: LessonStep[] = [
  {
    id: "open",
    part: DRAFT,
    target: "schedule-row",
    finds: { mark: FREE_DAY },
    side: "bottom",
    title: "You can try things out in private",
    body: "Staff keep seeing the published schedule while you work. Open this empty day to add a shift.",
    done: { appears: "day-panel" },
  },
  {
    id: "pick",
    part: DRAFT,
    target: "day-panel",
    press: '[data-tour="shift-picker"] [role="group"] button:not(:disabled)',
    side: "left",
    title: "Only work they’re qualified for can be chosen",
    body: "Pick any shift.",
    done: { appears: "day-save" },
    undo: "day-panel-close",
  },
  {
    id: "save",
    part: DRAFT,
    target: "day-save",
    finds: { mark: '[data-tour~="day-save"]', within: ".dg-footer-bar" },
    press: '[data-tour~="day-save"]',
    side: "left",
    title: "Saving isn’t publishing",
    body: "Other schedulers see your change with your name on it. Staff don’t see it at all.",
    done: { appears: "draft-banner" },
  },
  {
    id: "discard",
    part: PUBLISH,
    target: "draft-banner-discard",
    side: "bottom",
    title: "Discard only undoes drafts",
    body: "You choose between your own and everyone’s. What’s already published stays.",
  },
  {
    id: "publish",
    part: PUBLISH,
    target: "draft-banner-publish",
    side: "bottom",
    title: "Everyone’s drafts go out together",
    body: "Publishing covers the dates on screen, including changes other schedulers made. Choose Publish.",
    done: { appears: "publish-confirm" },
  },
  {
    id: "confirm",
    part: PUBLISH,
    target: "publish-confirm",
    side: "bottom",
    title: "Problems are listed before you publish",
    body: "Short shifts and overtime show here, but they don’t stop you. Nobody is alerted from the sandbox, so go ahead.",
    done: { leaves: ["publish-confirm", "draft-banner-publish"] },
  },
];

const LOOK_BACK_STEPS: LessonStep[] = [
  {
    id: "highlight",
    part: LOOK_BACK,
    target: "highlight-changes",
    side: "bottom",
    title: "You can still see what you changed",
    body: "The dashed outline is gone, since staff see it now. Highlight Changes marks what the publish put out.",
    done: { appears: "hide-changes" },
  },
  {
    id: "history",
    part: LOOK_BACK,
    target: "publish-history",
    side: "bottom",
    title: "Every publish is kept",
    body: "View History shows who published, when, and what changed for each person.",
  },
];

/** A phone has no room for Highlight Changes, so it ends once published. */
export const publishChangesLesson = ({ isPhone }: { isPhone: boolean }): Lesson => ({
  steps: isPhone ? STEPS : [...STEPS, ...LOOK_BACK_STEPS],
  recap: {
    title: "That’s how publishing works",
    lines: [
      "Changes stay private until you publish the dates on screen.",
      isPhone
        ? "On a computer, you can look back at everything that went out."
        : "Afterwards, Highlight Changes and Publish History show what went out.",
    ],
  },
});
