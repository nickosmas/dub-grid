import type { Lesson } from "./lesson";

export const changeStatusLesson: Lesson = {
  steps: [
    {
      id: "open",
      part: "Open their status",
      target: "person-status",
      press: "button",
      side: "bottom",
      title: "Everyone has a status",
      body: "It decides whether they can be scheduled and whether they can sign in.",
      done: { appears: "status-choices" },
    },
    {
      id: "choose",
      part: "Choose a status",
      target: "status-choices",
      press: '[data-choice="markAway"]',
      side: "left",
      title: "Each one stops something different",
      body: "Away takes them off the schedule. Suspended stops them signing in. Offboarded does both, for someone who has left. Choose Away.",
      done: { appears: "status-dates" },
    },
    {
      id: "dates",
      part: "Choose the dates",
      target: "status-dates",
      side: "left",
      title: "A change can start and end by itself",
      body: "Leave the dates empty to start today with no end. Choose them to plan it ahead.",
    },
    {
      id: "confirm",
      part: "Confirm it",
      target: "status-confirm",
      side: "top",
      title: "Read what changes before you confirm",
      body: "The box above lists what happens to their shifts and requests, and what stays the same.",
      done: { leaves: ["status-choices"] },
    },
    {
      id: "result",
      part: "Confirm it",
      target: "person-status",
      side: "bottom",
      title: "Their page shows it from now on",
      body: "You can change it back here at any time.",
    },
  ],
  recap: {
    title: "That’s how to change a status",
    lines: [
      "Away is for time off work, Suspended is for sign-in, and Offboarded is for someone who has left.",
      "Any of them can start on a later date.",
    ],
  },
};
