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
      title: "Requests from staff wait here",
      body: "The number is how many are waiting. Open them to see one.",
      done: { appears: "request-approve" },
    },
    {
      id: "request",
      part: OPEN,
      target: "request-waiting",
      side: "bottom",
      title: "Each request says who, what and when",
      body: "The schedule stays as it is until you answer.",
    },
    {
      id: "approve",
      part: ANSWER,
      target: "request-approve",
      side: "bottom",
      title: "Approving changes the schedule",
      body: "Staff see it right away, with no publish. Rejecting leaves everything as it is. Approve this one to see.",
      done: { appears: "request-confirm" },
    },
    {
      id: "confirm",
      part: ANSWER,
      target: "request-confirm",
      side: "bottom",
      title: "Nothing changes until you confirm",
      body: "Staff are told your answer. In the sandbox nobody is alerted, so go ahead.",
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
