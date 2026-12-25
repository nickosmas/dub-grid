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
    title: "Make a change",
    body: "Changes start as a draft, which staff can’t see. To make one, click this empty day and add a shift.",
    done: { appears: "day-panel" },
  },
  {
    id: "pick",
    part: DRAFT,
    target: "day-panel",
    press: '[data-tour="shift-picker"] [role="group"] button:not(:disabled)',
    side: "left",
    title: "Choose a shift",
    body: "Pick any shift. You can only choose shifts this person is qualified to work.",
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
    title: "Save your change",
    body: "Click Save to add the shift to your draft. Other people who edit the schedule can see it, but staff can’t.",
    done: { appears: "draft-banner" },
  },
  {
    id: "discard",
    part: PUBLISH,
    target: "draft-banner-discard",
    side: "bottom",
    title: "Discard a draft",
    body: "If you change your mind, Discard removes draft changes. Anything you’ve already published stays. Click Next to continue.",
  },
  {
    id: "publish",
    part: PUBLISH,
    target: "draft-banner-publish",
    side: "bottom",
    title: "Publish your changes",
    body: "Publishing shares every draft change for the dates on screen, including changes made by other schedulers. Click Publish to continue.",
    done: { appears: "publish-confirm" },
  },
  {
    id: "confirm",
    part: PUBLISH,
    target: "publish-confirm",
    side: "bottom",
    title: "Confirm and publish",
    body: "Problems such as short shifts and overtime are listed here. They’re warnings, so you can still publish. Nobody is alerted from the sandbox.",
    done: { leaves: ["publish-confirm", "draft-banner-publish"] },
  },
  {
    id: "highlight",
    part: LOOK_BACK,
    target: "highlight-changes",
    side: "bottom",
    title: "See what you published",
    body: "After you publish, you can check what went out. Click Highlight Changes to mark each shift that changed.",
    done: { appears: "hide-changes" },
  },
  {
    id: "history",
    part: LOOK_BACK,
    target: "publish-history",
    side: "bottom",
    title: "View past publishes",
    body: "Every publish is saved. Click View History at any time to see who published, when, and what changed for each person.",
  },
];

export const publishChangesLesson = (): Lesson => ({
  steps: STEPS,
  recap: {
    title: "That’s how publishing works",
    lines: [
      "Staff see your changes once you publish them.",
      "Use Highlight Changes and View History to see what was published.",
    ],
  },
});
