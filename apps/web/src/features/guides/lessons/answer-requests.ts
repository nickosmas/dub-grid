import { clickNamed, type Lesson } from "./lesson";

const OPEN = "Open requests";
const ANSWER = "Answer one";

export const answerRequestsLesson: Lesson = {
  steps: [
    {
      id: "requests",
      part: OPEN,
      target: "schedule-requests",
      side: "bottom",
      title: "Open your requests",
      body: "Staff can ask to pick up, swap or call off a shift, and their requests wait here for an answer.",
      act: "Click Shift requests.",
      done: { appears: "request-approve" },
    },
    {
      id: "request",
      part: OPEN,
      target: "request-waiting",
      finds: { mark: '[data-tour="request-approve"]', within: '[data-tour="request-waiting"]' },
      side: "bottom",
      title: "Review the request",
      body: "Each request shows who’s asking and which shift it’s about. The schedule stays the same until you answer.",
    },
    {
      id: "approve",
      part: ANSWER,
      target: "request-approve",
      side: "bottom",
      title: "Approve the request",
      body: "Approve makes the change on the published schedule right away, so you don’t need to publish. Decline leaves the schedule as it is.",
      act: "Click Approve.",
      done: { appears: "request-confirm" },
    },
    {
      id: "confirm",
      part: ANSWER,
      target: "request-confirm",
      side: "bottom",
      title: "Confirm your answer",
      body: "Staff are normally told your answer, but nobody is alerted from the sandbox.",
      act: "Click this button.",
      words: () => ({ act: clickNamed("request-confirm") }),
      done: { leaves: ["request-confirm"] },
    },
  ],
  recap: {
    title: "That’s how to answer requests",
    lines: [
      "Approving a request updates the schedule right away.",
      "On your real schedule, click Shift requests to find them.",
    ],
  },
};
