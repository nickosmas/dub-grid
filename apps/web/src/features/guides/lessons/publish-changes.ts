import { clickNamed, panelFoot, type Lesson, type LessonStep } from "./lesson";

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
    title: "Make a change",
    body: "Changes start as a draft, which staff can’t see. You’ll make one by adding a shift to an empty day.",
    act: "Click this empty day.",
    done: { appears: "day-panel" },
  },
  {
    id: "pick",
    part: DRAFT,
    target: "day-panel",
    press: '[data-tour="shift-picker"] [role="group"] button:not(:disabled)',
    side: "left",
    title: "Choose a shift",
    body: "You can only choose shifts this person is qualified to work.",
    act: "Choose any shift or absence.",
    done: { appears: "day-save" },
    undo: "day-panel-close",
  },
  {
    id: "save",
    part: DRAFT,
    target: "day-save",
    finds: panelFoot("day-save"),
    press: '[data-tour~="day-save"]',
    side: "left",
    title: "Save your change",
    body: "Saving adds this to your draft. Other people who edit the schedule can see it, but staff can’t.",
    act: "Click Save.",
    done: { appears: "draft-banner" },
  },
  {
    id: "discard",
    part: PUBLISH,
    target: "draft-banner-discard",
    side: "bottom",
    title: "Discard a draft",
    body: "If you change your mind, Discard removes draft changes. Anything you’ve already published stays.",
  },
  {
    id: "publish",
    part: PUBLISH,
    target: "draft-banner-publish",
    side: "bottom",
    title: "Publish your changes",
    body: "Publishing shares every draft change for the dates on screen, including changes made by other schedulers.",
    act: "Click Publish.",
    done: { appears: "publish-confirm" },
  },
  {
    id: "confirm",
    part: PUBLISH,
    target: "publish-confirm",
    side: "bottom",
    title: "Confirm and publish",
    body: "Problems such as short shifts and overtime are listed here. They’re warnings, so you can still publish. Nobody is alerted in Practice Mode.",
    act: "Click this button.",
    words: () => ({ act: clickNamed("publish-confirm") }),
    done: { leaves: ["publish-confirm", "draft-banner-publish"] },
  },
  {
    id: "highlight",
    part: LOOK_BACK,
    target: "highlight-changes",
    side: "bottom",
    title: "See what you published",
    body: "After you publish, you can check what went out. Highlight changes marks each shift that changed.",
    act: "Click Highlight changes.",
    done: { appears: "hide-changes" },
  },
  {
    id: "history",
    part: LOOK_BACK,
    target: "publish-history",
    side: "bottom",
    title: "View past publishes",
    body: "Every publish is saved. Publish history shows who published, when, and what changed for each person.",
  },
];

export const publishChangesLesson = (): Lesson => ({
  steps: STEPS,
  recap: {
    title: "That’s how publishing works",
    lines: [
      "Staff see your changes once you publish them.",
      "Use Highlight changes and Publish history to see what was published.",
    ],
  },
});
