import type { Lesson, LessonStep } from "./lesson";

const DAY = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });

/** The first shift of theirs on the page, which is the one the step points at. */
function yourShift() {
  const dateKey = document.querySelector<HTMLElement>('[data-tour="my-shift"]')?.dataset.dateKey;
  const day = dateKey ? DAY.format(new Date(`${dateKey}T00:00:00`)) : null;
  return `This is your row. Click your shift${day ? ` on ${day}` : ""} to open it.`;
}

const pickShift = (title: string, opens: string): LessonStep => ({
  id: "shift",
  part: "Pick a shift",
  target: "my-shift",
  side: "bottom",
  title,
  body: "This is your row. Click your shift to open it.",
  words: () => ({ title, body: yourShift() }),
  done: { appears: opens },
});

const confirm = (part: string, title: string, body: string): LessonStep => ({
  id: "confirm",
  part,
  target: "request-confirm",
  side: "bottom",
  title,
  body,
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
      body: "You can give up a shift by offering it to others or by calling off. Click Drop shift to see both options.",
      done: { appears: "edit-panel-coverage-pickup-btn" },
    },
    {
      id: "offer",
      part: "Offer it",
      target: "edit-panel-coverage-pickup-btn",
      side: "left",
      title: "Offer it for pickup",
      body: "Offering a shift lets a teammate take it from you. It stays yours until someone claims it and the claim is approved. Click Offer for pickup.",
      done: { appears: "offer-everyone" },
    },
    {
      id: "everyone",
      part: "Offer it",
      target: "offer-everyone",
      side: "left",
      title: "Choose who can take it",
      body: "You can offer it to one person, or to everyone who can work it. Click Offer to everyone.",
      done: { appears: "request-confirm" },
    },
    confirm(
      "Confirm",
      CONFIRM,
      "Review your offer, then confirm to send it. Nobody is alerted from the sandbox.",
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
      body: "In a swap, you trade this shift for one of a teammate’s shifts. Click Swap to see who you can trade with.",
      done: { appears: "swap-teammate" },
    },
    {
      id: "teammate",
      part: "Choose a teammate",
      target: "swap-teammate",
      side: "left",
      title: "Choose a teammate",
      body: "Everyone listed here can work your shift, and you can work theirs. Click this teammate.",
      done: { appears: "swap-submit" },
    },
    {
      id: "trade",
      part: "Choose a teammate",
      target: "swap-submit",
      side: "bottom",
      title: "Review the trade",
      body: "Check the shift you’re giving and the one you’re getting, then click Request swap.",
      done: { appears: "request-confirm" },
    },
    confirm(
      "Confirm",
      CONFIRM,
      "Your teammate needs to accept, and then the swap needs approval. Nobody is alerted from the sandbox.",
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
      body: "You can give up a shift by offering it to others or by calling off. Click Drop shift to see both options.",
      done: { appears: "edit-panel-coverage-calloff-btn" },
    },
    {
      id: "call-off",
      part: "Call off",
      target: "edit-panel-coverage-calloff-btn",
      side: "left",
      title: "Call off",
      body: "Call off when you can’t work the shift, even if nobody has taken it. You’re still scheduled until it’s approved, so ask as early as you can. Click Call off.",
      done: { appears: "call-off-reason" },
    },
    {
      id: "reason",
      part: "Call off",
      target: "call-off-reason",
      maxTargets: 4,
      side: "left",
      title: "Choose a reason",
      body: "Pick the reason you can’t work. It appears on the schedule once your call-off is approved.",
      done: { appears: "request-confirm" },
    },
    confirm(
      "Confirm",
      CONFIRM,
      "Confirm to send your call-off. Nobody is alerted from the sandbox.",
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
      body: "A teammate wants to swap shifts with you. Requests that need your answer are in Shift requests. Click it to see this one.",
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
      body: "Click Accept to agree to the swap. It still needs approval before your shifts change.",
      done: { appears: "request-confirm" },
    },
    confirm(
      "Answer",
      "Confirm your answer",
      "Confirm to tell your teammate. Nobody is alerted from the sandbox.",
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
      body: "An open shift is one that still needs someone. This one is a shift you can work. Click it to see the details.",
      done: { appears: "request-confirm" },
    },
    confirm(
      "Ask for it",
      "Claim the shift",
      "Click Claim to ask for it. It’s yours once your claim is approved.",
    ),
    {
      id: "claimed",
      part: "Ask for it",
      target: "my-claim",
      side: "bottom",
      title: "Check your claim",
      body: CLAIM_OUTLINE,
      words: () => ({ title: "Check your claim", body: yourClaim() }),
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
