import { clickNamed, type Lesson } from "./lesson";

export const changeStatusLesson: Lesson = {
  steps: [
    {
      id: "open",
      part: "Open their status",
      target: "person-status",
      press: "button",
      side: "bottom",
      title: "Open their status",
      body: "Status controls whether someone can be scheduled and whether they can sign in.",
      act: "Click Change staff status.",
      done: { appears: "status-choices" },
    },
    {
      id: "choose",
      part: "Choose a status",
      target: "status-choices",
      press: '[data-choice="markAway"]',
      side: "left",
      title: "Choose a status",
      body: "Away takes someone off the schedule for a while. Suspended stops them from signing in. Offboarded does both, for someone who has left.",
      act: "Click Away.",
      done: { appears: "status-dates" },
    },
    {
      id: "dates",
      part: "Choose the dates",
      target: "status-dates",
      side: "left",
      title: "Set the dates",
      body: "Their status changes by itself on the dates you choose. If you leave the dates as they are, they’re away from today.",
      act: "Set any dates you like, then click Next.",
      isOptional: true,
    },
    {
      id: "confirm",
      part: "Confirm it",
      target: "status-confirm",
      side: "top",
      title: "Review and confirm",
      body: "This shows what will happen to their shifts and requests during that time.",
      act: "Click this button.",
      words: () => ({ act: clickNamed("status-confirm") }),
      done: { leaves: ["status-choices"] },
    },
    {
      id: "result",
      part: "Confirm it",
      target: "person-status",
      side: "bottom",
      title: "Bring them back",
      body: "Their page now shows the new status. When they return, Mark active puts them back on the schedule.",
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
