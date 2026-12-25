import type { Lesson } from "./lesson";

export const changeStatusLesson: Lesson = {
  steps: [
    {
      id: "open",
      part: "Open their status",
      target: "person-status",
      press: "button",
      side: "bottom",
      title: "Open their status",
      body: "Status controls whether someone can be scheduled and whether they can sign in. Click Change staff status to see the options.",
      done: { appears: "status-choices" },
    },
    {
      id: "choose",
      part: "Choose a status",
      target: "status-choices",
      press: '[data-choice="markAway"]',
      side: "left",
      title: "Choose a status",
      body: "Away takes someone off the schedule for a while. Suspended stops them from signing in. Offboarded does both, for someone who has left. Click Away.",
      done: { appears: "status-dates" },
    },
    {
      id: "dates",
      part: "Choose the dates",
      target: "status-dates",
      side: "left",
      title: "Set the dates",
      body: "Choose when they’ll be away, and their status changes by itself on those dates. To start today, leave the dates as they are.",
    },
    {
      id: "confirm",
      part: "Confirm it",
      target: "status-confirm",
      side: "top",
      title: "Review and confirm",
      body: "This shows what will happen to their shifts and requests during that time. Review it, then confirm.",
      done: { leaves: ["status-choices"] },
    },
    {
      id: "result",
      part: "Confirm it",
      target: "person-status",
      side: "bottom",
      title: "Bring them back",
      body: "Their page now shows the new status. When they return, click Mark active here.",
    },
  ],
  recap: {
    title: "That’s how to change a status",
    lines: [
      "Use Away for time off, Suspended to stop sign-in, and Offboarded when someone leaves.",
      "You can make any of these changes now or schedule them for later.",
    ],
  },
};
