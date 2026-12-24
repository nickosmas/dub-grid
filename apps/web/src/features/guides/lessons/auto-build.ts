import type { Lesson, LessonStep } from "./lesson";

const GAPS = "Find the gaps";
const SUGGESTIONS = "Get suggestions";
const REVIEW = "Look them over";
const SHARE = "Share with staff";

const STEPS: LessonStep[] = [
  {
    id: "next-week",
    part: GAPS,
    target: "schedule-next",
    side: "bottom",
    title: "Schedules are built a period at a time",
    body: "The arrows move between periods. Open next week to see one that isn’t finished.",
    done: { changes: "schedule-period" },
  },
  {
    id: "open-shifts",
    part: GAPS,
    target: "schedule-open-shifts",
    side: "bottom",
    title: "Open shifts show where you need people",
    body: "Each card is a shift that’s still short, on the day it’s needed.",
  },
  {
    id: "builder",
    part: GAPS,
    target: "schedule-builder",
    side: "bottom",
    title: "Schedule Builder counts them for you",
    body: "It compares who’s scheduled with how many people each shift needs. Open it to see.",
    done: { appears: "build-start" },
  },
  {
    id: "matrix",
    part: GAPS,
    target: "build-matrix",
    side: "left",
    title: "Red means a shift is short",
    body: "1/2 means one person is scheduled and two are needed. Gray numbers are fully staffed.",
  },
  {
    id: "build",
    part: SUGGESTIONS,
    target: "build-start",
    side: "left",
    title: "Auto-build finds people for the gaps",
    body: "It looks for staff who are qualified and free, and never moves anyone already scheduled. Build this week to try it.",
    done: { appears: "build-result" },
  },
  {
    id: "result",
    part: SUGGESTIONS,
    target: "build-result",
    side: "left",
    title: "You see the result before anything changes",
    body: "The first number is now, the second is after. When nobody fits a shift, it stays open.",
  },
  {
    id: "apply",
    part: REVIEW,
    target: "build-apply",
    side: "left",
    title: "A draft is where you work in private",
    body: "Staff can’t see it, so there’s no rush. Apply these shifts to put them in the draft.",
    done: { appears: "build-report" },
  },
  {
    id: "report",
    part: REVIEW,
    target: "build-done",
    side: "left",
    title: "The report explains each choice",
    body: "It says what each person was given and why, and which shifts are still short. Choose Done once you’ve read it.",
    done: { leaves: ["build-report"] },
  },
  {
    id: "drafts",
    part: REVIEW,
    target: "schedule-row",
    maxTargets: 5,
    side: "top",
    title: "A dashed outline means not published",
    body: "You can still open any of these days and change them.",
  },
];

const PUBLISH_STEPS: LessonStep[] = [
  {
    id: "publish",
    part: SHARE,
    target: "draft-banner-publish",
    side: "bottom",
    title: "Publishing is when staff see it",
    body: "Until then, only people who edit the schedule see these shifts. Publish this week to see what happens.",
    done: { appears: "publish-confirm" },
  },
  {
    id: "publish-confirm",
    part: SHARE,
    target: "publish-confirm",
    side: "bottom",
    title: "You always get a last look",
    body: "This sums up what’s about to change for staff. Go ahead, nobody is alerted from the sandbox.",
    done: { leaves: ["publish-confirm", "draft-banner-publish"] },
  },
];

/** Someone who can't publish learns everything up to there. */
export const autoBuildLesson = ({ canPublish }: { canPublish: boolean }): Lesson => ({
  steps: canPublish ? [...STEPS, ...PUBLISH_STEPS] : STEPS,
  recap: {
    title: "That’s how Auto-build works",
    lines: [
      "It finds people for your short shifts, and you decide what to keep.",
      canPublish
        ? "Staff see nothing until you publish."
        : "Staff see nothing until the schedule is published.",
    ],
  },
});
