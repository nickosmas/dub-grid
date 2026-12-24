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
      title: "There are two ways to change a shift",
      body: "Drop shift is for giving it up. Swap trades it for a teammate’s. Try Drop shift.",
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
      title: "There are two ways to change a shift",
      body: "Swap trades it for a teammate’s. Drop shift is for giving it up. Try Swap.",
      done: { appears: "swap-teammate" },
    },
    {
      id: "teammate",
      part: "Choose a teammate",
      target: "swap-teammate",
      side: "left",
      title: "These teammates can trade with you",
      body: "They can work your shift, and you can work theirs. Choose this one to see the trade.",
      done: { appears: "swap-submit" },
    },
    {
      id: "trade",
      part: "Choose a teammate",
      target: "swap-submit",
      side: "bottom",
      title: "You see both shifts first",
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

export const pickUpShiftLesson: Lesson = {
  steps: [
    {
      id: "open-shift",
      part: "Find one",
      target: "open-shift-claim",
      side: "bottom",
      title: "Open shifts need someone",
      body: "Each card is a shift that’s still short, on the day it’s needed. Open this one, which you can work.",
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
