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
    title: "Next week isn’t finished",
    body: "Open it to see where people are missing.",
    done: { changes: "schedule-period" },
  },
  {
    id: "open-shifts",
    part: GAPS,
    target: "schedule-open-shifts",
    side: "bottom",
    title: "These shifts still need people",
    body: "A card goes away once enough people are scheduled.",
  },
  {
    id: "builder",
    part: GAPS,
    target: "schedule-builder",
    side: "bottom",
    title: "You don’t have to count them yourself",
    body: "Schedule Builder compares who’s scheduled with how many people each shift needs. Open it to see.",
    done: { appears: "build-start" },
  },
  {
    id: "matrix",
    part: GAPS,
    target: "build-matrix",
    side: "left",
    title: "1/2 means one scheduled, two needed",
    body: "Red is short. Gray is fully staffed.",
  },
  {
    id: "build",
    part: SUGGESTIONS,
    target: "build-start",
    side: "left",
    title: "Auto-build never moves anyone already scheduled",
    body: "It only fills gaps, with staff who are qualified and free. Build this week to try it.",
    done: { appears: "build-result" },
  },
  {
    id: "result",
    part: SUGGESTIONS,
    target: "build-result",
    side: "left",
    title: "Nothing has changed yet",
    body: "The first number is now, the second is after. When nobody fits a shift, it stays open.",
  },
  {
    id: "apply",
    part: REVIEW,
    target: "build-apply",
    side: "left",
    title: "Staff won’t see these shifts yet",
    body: "They go in your draft, which stays private until you publish. Apply them.",
    done: { appears: "build-report" },
  },
  {
    id: "report",
    part: REVIEW,
    target: "build-done",
    side: "left",
    title: "See why each person was chosen",
    body: "The report also says which shifts are still short, and why. Choose Done once you’ve read it.",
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
    title: "Staff see the schedule once you publish",
    body: "Publish this week to see what happens.",
    done: { appears: "publish-confirm" },
  },
  {
    id: "publish-confirm",
    part: SHARE,
    target: "publish-confirm",
    side: "bottom",
    title: "This is what staff are about to see",
    body: "Check it before you go on. In the sandbox nobody is alerted, so go ahead.",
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
