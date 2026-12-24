import type { Lesson } from "./lesson";

export const changeStatusLesson: Lesson = {
  steps: [
    {
      id: "open",
      part: "Open their status",
      target: "person-status",
      press: "button",
      side: "bottom",
      title: "Status decides who can be scheduled",
      body: "It also decides who can sign in. Open it to see the choices.",
      done: { appears: "status-choices" },
    },
    {
      id: "choose",
      part: "Choose a status",
      target: "status-choices",
      press: '[data-choice="markAway"]',
      side: "left",
      title: "Away and Suspended stop different things",
      body: "Away takes them off the schedule. Suspended stops them signing in. Offboarded does both, for someone who has left. Choose Away.",
      done: { appears: "status-dates" },
    },
    {
      id: "dates",
      part: "Choose the dates",
      target: "status-dates",
      side: "left",
      title: "You can plan this ahead",
      body: "Choose the dates, and it starts and ends by itself. Leave them empty to start today.",
    },
    {
      id: "confirm",
      part: "Confirm it",
      target: "status-confirm",
      side: "top",
      title: "This can take shifts off the schedule",
      body: "The list above says what happens to their shifts and requests. Read it before you confirm.",
      done: { leaves: ["status-choices"] },
    },
    {
      id: "result",
      part: "Confirm it",
      target: "person-status",
      side: "bottom",
      title: "You can bring them back at any time",
      body: "Choose Mark active here when they return.",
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
