import { clickNamed, type Lesson, type LessonStep } from "./lesson";

const DAY = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });

/** Names the first shift of theirs on the page, which is the one the step points at. */
function yourShift() {
  const dateKey = document.querySelector<HTMLElement>('[data-tour="my-shift"]')?.dataset.dateKey;
  const day = dateKey ? DAY.format(new Date(`${dateKey}T00:00:00`)) : null;
  return `Click your shift${day ? ` on ${day}` : ""}.`;
}

const YOUR_ROW = "This is your row on the schedule. Opening a shift shows what you can do with it.";

const pickShift = (title: string, opens: string): LessonStep => ({
  id: "shift",
  part: "Pick a shift",
  target: "my-shift",
  side: "bottom",
  title,
  body: YOUR_ROW,
  act: "Click your shift.",
  words: () => ({ act: yourShift() }),
  done: { appears: opens },
});

const confirm = (part: string, title: string, body: string): LessonStep => ({
  id: "confirm",
  part,
  target: "request-confirm",
  side: "bottom",
  title,
  body,
  act: "Click this button.",
  words: () => ({ act: clickNamed("request-confirm") }),
  done: { leaves: ["request-confirm"] },
});

const CLAIM_OUTLINE =
  "The dashed outline is the shift you asked for. It’s yours once your claim is approved.";

/** A day that already holds something shows the claim as a folded corner instead. */
const yourClaim = () =>
  document.querySelector('[data-tour="my-claim"] [data-request-would-get]')
    ? CLAIM_OUTLINE
    : "The folded corner marks the shift you asked for. It’s yours once your claim is approved.";

const CONFIRM = "Confirm your request";

export const offerShiftLesson: Lesson = {
  steps: [
    pickShift("Open your shift", "edit-panel-coverage-btn"),
    {
      id: "drop",
      part: "Offer it",
      target: "edit-panel-coverage-btn",
      side: "left",
      title: "Drop the shift",
      body: "You can give up a shift by offering it to others or by calling off.",
      act: "Click Drop shift.",
      done: { appears: "edit-panel-coverage-pickup-btn" },
    },
    {
      id: "offer",
      part: "Offer it",
      target: "edit-panel-coverage-pickup-btn",
      side: "left",
      title: "Offer it for pickup",
      body: "Offering a shift lets a teammate take it from you. It stays yours until someone claims it and the claim is approved.",
      act: "Click Offer for pickup.",
      done: { appears: "offer-everyone" },
    },
    {
      id: "everyone",
      part: "Offer it",
      target: "offer-everyone",
      side: "left",
      title: "Choose who can take it",
      body: "You can offer it to one person, or to everyone who can work it.",
      act: "Click Offer to everyone.",
      done: { appears: "request-confirm" },
    },
    confirm(
      "Confirm",
      CONFIRM,
      "This is the shift you’re offering. Nobody is alerted in Practice Mode.",
    ),
  ],
  recap: {
    title: "That’s how to offer a shift",
    lines: [
      "The shift stays yours until someone claims it and it’s approved.",
      "You can cancel your offer any time before then.",
    ],
  },
};

export const swapShiftLesson: Lesson = {
  steps: [
    pickShift("Open your shift", "edit-panel-swap-btn"),
    {
      id: "swap",
      part: "Choose a teammate",
      target: "edit-panel-swap-btn",
      side: "bottom",
      title: "Start a swap",
      body: "In a swap, you trade this shift for one of a teammate’s shifts.",
      act: "Click Swap.",
      done: { appears: "swap-teammate" },
    },
    {
      id: "teammate",
      part: "Choose a teammate",
      target: "swap-teammate",
      side: "left",
      title: "Choose a teammate",
      body: "Everyone listed here can work your shift, and you can work theirs.",
      act: "Click this teammate.",
      done: { appears: "swap-submit" },
    },
    {
      id: "trade",
      part: "Choose a teammate",
      target: "swap-submit",
      side: "bottom",
      title: "Review the trade",
      body: "This shows the shift you’re giving and the one you’re getting.",
      act: "Click Request swap.",
      done: { appears: "request-confirm" },
    },
    confirm(
      "Confirm",
      CONFIRM,
      "Your teammate needs to accept, and then the swap needs approval. Nobody is alerted in Practice Mode.",
    ),
  ],
  recap: {
    title: "That’s how to swap a shift",
    lines: [
      "You keep your shift until your teammate accepts and the swap is approved.",
      "You can cancel your request any time before then.",
    ],
  },
};

export const callOffLesson: Lesson = {
  steps: [
    pickShift("Open your shift", "edit-panel-coverage-btn"),
    {
      id: "drop",
      part: "Call off",
      target: "edit-panel-coverage-btn",
      side: "left",
      title: "Drop the shift",
      body: "You can give up a shift by offering it to others or by calling off.",
      act: "Click Drop shift.",
      done: { appears: "edit-panel-coverage-calloff-btn" },
    },
    {
      id: "call-off",
      part: "Call off",
      target: "edit-panel-coverage-calloff-btn",
      side: "left",
      title: "Call off",
      body: "Call off when you can’t work the shift, even if nobody has taken it. You’re still scheduled until it’s approved, so ask as early as you can.",
      act: "Click Call off.",
      done: { appears: "call-off-reason" },
    },
    {
      id: "reason",
      part: "Call off",
      target: "call-off-reason",
      maxTargets: 4,
      side: "left",
      title: "Choose a reason",
      body: "Your reason appears on the schedule once your call-off is approved.",
      act: "Choose the reason you can’t work.",
      done: { appears: "request-confirm" },
    },
    confirm(
      "Confirm",
      CONFIRM,
      "Your call-off goes to whoever approves requests. Nobody is alerted in Practice Mode.",
    ),
  ],
  recap: {
    title: "That’s how to call off",
    lines: [
      "You’re still scheduled until your call-off is approved.",
      "After that, other staff can pick up the shift.",
    ],
  },
};

const ASKED = '[data-tour="request-accept"]';

export const answerTeammateLesson: Lesson = {
  steps: [
    {
      id: "requests",
      part: "Open requests",
      target: "schedule-requests",
      side: "bottom",
      title: "Open your requests",
      body: "A teammate wants to swap shifts with you. Requests that need your answer are in Shift requests.",
      act: "Click Shift requests.",
      done: { appears: "request-accept" },
    },
    {
      id: "request",
      part: "Open requests",
      target: "request-waiting",
      finds: { mark: ASKED, within: '[data-tour="request-waiting"]' },
      side: "bottom",
      title: "Review the request",
      body: "This shows who’s asking and which shifts you’d trade. You both keep your own shifts for now.",
    },
    {
      id: "accept",
      part: "Answer",
      target: "request-accept",
      side: "bottom",
      title: "Accept or decline",
      body: "Accepting means you agree to the swap. It still needs approval before your shifts change.",
      act: "Click Accept.",
      done: { appears: "request-confirm" },
    },
    confirm(
      "Answer",
      "Confirm your answer",
      "Your teammate is normally told your answer, but nobody is alerted in Practice Mode.",
    ),
  ],
  recap: {
    title: "That’s how to answer a teammate",
    lines: [
      "Work your own shift until the swap is approved.",
      "You can also answer requests on your Dashboard.",
    ],
  },
};

export const pickUpShiftLesson: Lesson = {
  steps: [
    {
      id: "open-shift",
      part: "Find one",
      target: "open-shift-claim",
      side: "bottom",
      title: "Choose an open shift",
      body: "An open shift is one that still needs someone. This one is a shift you can work.",
      act: "Click this open shift.",
      done: { appears: "request-confirm" },
    },
    confirm("Ask for it", "Claim the shift", "The shift is yours once your claim is approved."),
    {
      id: "claimed",
      part: "Ask for it",
      target: "my-claim",
      side: "bottom",
      title: "Check your claim",
      body: CLAIM_OUTLINE,
      words: () => ({ body: yourClaim() }),
    },
  ],
  recap: {
    title: "That’s how to pick up an open shift",
    lines: [
      "The shift is yours once your claim is approved.",
      "You can cancel your claim any time before then.",
    ],
  },
};
