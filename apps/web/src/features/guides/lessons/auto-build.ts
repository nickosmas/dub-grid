import { clickNamed, type Lesson, type LessonStep } from "./lesson";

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
    title: "Go to next week",
    body: "Auto-build works on the dates you’re looking at. Next week still has shifts to fill.",
    act: "Click the arrow to go to next week.",
    done: { changes: "schedule-period" },
  },
  {
    id: "open-shifts",
    part: GAPS,
    target: "schedule-open-shifts",
    side: "bottom",
    title: "Find the open shifts",
    body: "These shifts don’t have enough people yet, and the number shows how many are needed. You could fill them one at a time, but Auto-build can do it for you.",
  },
  {
    id: "builder",
    part: GAPS,
    target: "schedule-builder",
    side: "bottom",
    title: "Open Schedule Builder",
    body: "Schedule Builder checks your staffing for these dates, and it’s where you run Auto-build.",
    act: "Click Schedule Builder.",
    done: { appears: "build-start" },
  },
  {
    id: "matrix",
    part: GAPS,
    target: "build-matrix",
    side: "left",
    title: "Check your staffing",
    body: "This compares who’s scheduled with how many people you need. 1/2 means one person is scheduled and two are needed. Shifts in red are short.",
  },
  {
    id: "build",
    part: SUGGESTIONS,
    target: "build-start",
    side: "left",
    title: "Build the schedule",
    body: "Auto-build fills short shifts with staff who are qualified and free. It never moves anyone you’ve already scheduled.",
    act: "Click Build schedule.",
    done: { appears: "build-result" },
  },
  {
    id: "result",
    part: SUGGESTIONS,
    target: "build-result",
    side: "left",
    title: "Review the results",
    body: "This shows your staffing now and after the build. If nobody is qualified and free for a shift, it stays open. Nothing changes until you apply it.",
  },
  {
    id: "apply",
    part: REVIEW,
    target: "build-apply",
    side: "left",
    title: "Apply the schedule",
    body: "Applying adds the new shifts to your draft. Only people who edit the schedule can see a draft, so you can still make changes before staff see it.",
    act: "Click Apply.",
    done: { appears: "build-report" },
  },
  {
    id: "report",
    part: REVIEW,
    target: "build-done",
    side: "left",
    title: "Read the report",
    body: "The report explains why each person was chosen, and lists any shifts that are still short.",
    act: "Read it, then click Done.",
    done: { leaves: ["build-report"] },
  },
  {
    id: "drafts",
    part: REVIEW,
    target: "schedule-row",
    maxTargets: 5,
    side: "top",
    title: "Check the new shifts",
    body: "The new shifts have a dashed outline because they aren’t published yet. You can still change or remove any of them.",
  },
];

const PUBLISH_STEPS: LessonStep[] = [
  {
    id: "publish",
    part: SHARE,
    target: "draft-banner-publish",
    side: "bottom",
    title: "Publish the schedule",
    body: "Publishing shares your draft with staff. You review what will go out first.",
    act: "Click Publish.",
    done: { appears: "publish-confirm" },
  },
  {
    id: "publish-confirm",
    part: SHARE,
    target: "publish-confirm",
    side: "bottom",
    title: "Confirm and publish",
    body: "This lists what staff will see. Nobody is alerted from the sandbox.",
    act: "Click this button.",
    words: () => ({ act: clickNamed("publish-confirm") }),
    done: { leaves: ["publish-confirm", "draft-banner-publish"] },
  },
];

/** Someone who can't publish learns everything up to there. */
export const autoBuildLesson = ({ canPublish }: { canPublish: boolean }): Lesson => ({
  steps: canPublish ? [...STEPS, ...PUBLISH_STEPS] : STEPS,
  recap: {
    title: "That’s how Auto-build works",
    lines: [
      "Auto-build fills your short shifts with qualified staff.",
      canPublish
        ? "Staff can’t see the new shifts until you publish."
        : "Staff can’t see the new shifts until the schedule is published.",
    ],
  },
});
