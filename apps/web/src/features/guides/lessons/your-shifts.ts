import type { Lesson, LessonStep } from "./lesson";

const DAY = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });

/** The first shift of theirs on the page, which is the one the step points at. */
function yourShift() {
  const dateKey = document.querySelector<HTMLElement>('[data-tour="my-shift"]')?.dataset.dateKey;
  const day = dateKey ? DAY.format(new Date(`${dateKey}T00:00:00`)) : null;
  return `Your row is the highlighted one. Open your shift${day ? ` on ${day}` : ""}.`;
}

const pickShift = (title: string, opens: string): LessonStep => ({
  id: "shift",
  part: "Pick a shift",
  target: "my-shift",
  side: "bottom",
  title,
  body: "Your row is the highlighted one. Open your shift.",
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
  "The dashed outline is the shift you’d get. It becomes yours when the claim is approved.";

/** A day that already holds something shows the claim as a folded corner instead. */
const yourClaim = () =>
  document.querySelector('[data-tour="my-claim"] [data-request-would-get]')
    ? CLAIM_OUTLINE
    : "You already have something that day, so a folded corner marks the claim. The shift becomes yours when the claim is approved.";

const NOT_SENT = "Nothing is sent until you confirm";

export const offerShiftLesson: Lesson = {
  steps: [
    pickShift("You can offer any shift that hasn’t started", "edit-panel-coverage-btn"),
    {
      id: "drop",
      part: "Offer it",
      target: "edit-panel-coverage-btn",
      side: "left",
      title: "Drop gives it up, Swap trades it",
      body: "Either way, you keep the shift until the change is approved. Try Drop shift.",
      done: { appears: "edit-panel-coverage-pickup-btn" },
    },
    {
      id: "offer",
      part: "Offer it",
      target: "edit-panel-coverage-pickup-btn",
      side: "left",
      title: "An offered shift is still yours",
      body: "You work it unless someone claims it and the claim is approved. Choose Offer for pickup.",
      done: { appears: "offer-everyone" },
    },
    {
      id: "everyone",
      part: "Offer it",
      target: "offer-everyone",
      side: "left",
      title: "You choose who can take it",
      body: "Offer it to everyone who can work it, or ask one person. Try offering it to everyone.",
      done: { appears: "request-confirm" },
    },
    confirm(
      "Confirm",
      NOT_SENT,
      "This is your chance to cancel. In the sandbox nobody gets the offer, so go ahead.",
    ),
  ],
  recap: {
    title: "That’s how to offer a shift",
    lines: [
      "It stays yours until someone claims it and the claim is approved.",
      "You can cancel the offer any time before then.",
    ],
  },
};

export const swapShiftLesson: Lesson = {
  steps: [
    pickShift("You can swap any shift that hasn’t started", "edit-panel-swap-btn"),
    {
      id: "swap",
      part: "Choose a teammate",
      target: "edit-panel-swap-btn",
      side: "bottom",
      title: "Drop gives it up, Swap trades it",
      body: "Either way, you keep the shift until the change is approved. Try Swap.",
      done: { appears: "swap-teammate" },
    },
    {
      id: "teammate",
      part: "Choose a teammate",
      target: "swap-teammate",
      side: "left",
      title: "Only people who can trade are listed",
      body: "They can work your shift, and you can work theirs. Choose this one to see the trade.",
      done: { appears: "swap-submit" },
    },
    {
      id: "trade",
      part: "Choose a teammate",
      target: "swap-submit",
      side: "bottom",
      title: "Check both shifts before you ask",
      body: "You give yours and get theirs. Choose Request swap.",
      done: { appears: "request-confirm" },
    },
    confirm(
      "Confirm",
      NOT_SENT,
      "Your teammate answers first, and then it needs approval. In the sandbox nobody gets it, so go ahead.",
    ),
  ],
  recap: {
    title: "That’s how to swap a shift",
    lines: [
      "You keep your shift until your teammate accepts and the swap is approved.",
      "You can cancel the request any time before then.",
    ],
  },
};

export const callOffLesson: Lesson = {
  steps: [
    pickShift("Call off when you can’t work a shift", "edit-panel-coverage-btn"),
    {
      id: "drop",
      part: "Call off",
      target: "edit-panel-coverage-btn",
      side: "left",
      title: "Calling off is a way to drop a shift",
      body: "Offering a shift needs someone to take it. Calling off doesn’t. Try Drop shift.",
      done: { appears: "edit-panel-coverage-calloff-btn" },
    },
    {
      id: "call-off",
      part: "Call off",
      target: "edit-panel-coverage-calloff-btn",
      side: "left",
      title: "You’re still scheduled until it’s approved",
      body: "Ask as early as you can, so there’s time to find someone. Choose Call off.",
      done: { appears: "call-off-reason" },
    },
    {
      id: "reason",
      part: "Call off",
      target: "call-off-reason",
      maxTargets: 4,
      side: "left",
      title: "Your reason goes on the schedule",
      body: "Once it’s approved, that day shows this absence in place of your shift. Choose one.",
      done: { appears: "request-confirm" },
    },
    confirm("Confirm", NOT_SENT, "In the sandbox nobody gets your call-off, so go ahead."),
  ],
  recap: {
    title: "That’s how to call off",
    lines: [
      "The shift stays yours until the call-off is approved.",
      "After that you’re marked absent, and others can pick the shift up.",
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
      title: "The number is how many need your answer",
      body: "A teammate has asked you to swap. Open your requests to see it.",
      done: { appears: "request-accept" },
    },
    {
      id: "request",
      part: "Open requests",
      target: "request-waiting",
      finds: { mark: ASKED, within: '[data-tour="request-waiting"]' },
      side: "bottom",
      title: "Nobody’s shift has changed yet",
      body: "You each keep your own shift while a request waits.",
    },
    {
      id: "accept",
      part: "Answer",
      target: "request-accept",
      side: "bottom",
      title: "Accepting isn’t the last step",
      body: "It still needs approval after you say yes. If you decline, the request ends there. Try Accept.",
      done: { appears: "request-confirm" },
    },
    confirm(
      "Answer",
      "Your teammate is told your answer",
      "In the sandbox nobody is alerted, so go ahead.",
    ),
  ],
  recap: {
    title: "That’s how to answer a teammate",
    lines: [
      "Work your own shift until the swap is approved.",
      "You can answer on the Dashboard too, under Needs you.",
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
      title: "You can ask for a shift that’s still short",
      body: "This is one you can work. Open it.",
      done: { appears: "request-confirm" },
    },
    confirm(
      "Ask for it",
      "Claiming a shift asks for it",
      "It’s yours once the claim is approved. In the sandbox nobody gets it, so go ahead.",
    ),
    {
      id: "claimed",
      part: "Ask for it",
      target: "my-claim",
      side: "bottom",
      title: "Your claim waits on your row",
      body: CLAIM_OUTLINE,
      words: () => ({ title: "Your claim waits on your row", body: yourClaim() }),
    },
  ],
  recap: {
    title: "That’s how to pick up an open shift",
    lines: [
      "You ask for it, and it’s yours once the claim is approved.",
      "You can cancel the claim any time before then.",
    ],
  },
};
