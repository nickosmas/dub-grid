import type { Lesson } from "./lesson";

const OPEN = "Open requests";
const ANSWER = "Answer one";

export const answerRequestsLesson: Lesson = {
  steps: [
    {
      id: "requests",
      part: OPEN,
      target: "schedule-requests",
      side: "bottom",
      title: "The number is how many need an answer",
      body: "Open them to see one.",
      done: { appears: "request-approve" },
    },
    {
      id: "request",
      part: OPEN,
      target: "request-waiting",
      finds: { mark: '[data-tour="request-approve"]', within: '[data-tour="request-waiting"]' },
      side: "bottom",
      title: "The schedule hasn’t changed yet",
      body: "Asking for a change doesn’t make it. That waits for your answer.",
    },
    {
      id: "approve",
      part: ANSWER,
      target: "request-approve",
      side: "bottom",
      title: "Approving publishes the change right away",
      body: "Staff see it without you publishing. Rejecting leaves everything as it is. Approve this one to see.",
      done: { appears: "request-confirm" },
    },
    {
      id: "confirm",
      part: ANSWER,
      target: "request-confirm",
      side: "bottom",
      title: "Staff are told your answer",
      body: "In the sandbox nobody is alerted, so go ahead.",
      done: { leaves: ["request-confirm"] },
    },
  ],
  recap: {
    title: "That’s how to answer requests",
    lines: [
      "Approving updates the schedule right away. Rejecting changes nothing.",
      "On your own schedule, they’re under Shift requests.",
    ],
  },
};
