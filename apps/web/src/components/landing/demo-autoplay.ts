/** What each demo presses on its own, as the buttons' `data-do`. */
export const DEMO_STEPS = {
  builder: ["b=plan", "b=built", "b=draft", "b=review", "b=pub"],
  // Each request goes from Ava Nguyen's phone to the manager's and back. The
  // swap goes first: while it waits on her, the app lists it over the open shift.
  requests: [
    "mine=trade",
    "trade=waiting&mine=&note=swap-asked",
    "card=trade",
    "trade=done&card=&mine=&note=swap-approved",
    "mine=claim",
    "claim=waiting&mine=&note=claim-asked",
    "card=claim",
    "claim=done&card=&mine=&note=claim-approved",
  ],
  // A nurse goes from User to Admin, then gets two more permissions.
  access: [
    "a=panel",
    "a=roles",
    "a=confirm",
    "a=admin",
    "a=edit-0",
    "a=edit-1",
    "a=edit-2",
    "a=review",
    "a=saved",
    "a=done",
  ],
} as const;

/** What each Requests phone shows as a still: a request open, with its answer. */
export const REQUEST_STILLS = ["mine=trade", "trade=waiting&card=trade"] as const;

/**
 * The earliest step left whose button can be pressed now. Stacked phones show
 * one at a time, so a step on the other phone waits for it to scroll in.
 */
export function findNextPress(
  root: HTMLElement,
  steps: readonly string[],
  canPress: (button: HTMLElement) => boolean,
): { step: string; button: HTMLElement } | null {
  const buttons = [...root.querySelectorAll<HTMLElement>("[data-do]")];
  for (const step of steps) {
    const button = buttons.find((found) => found.dataset.do === step && canPress(found));
    if (button) return { step, button };
  }
  return null;
}

/** Its middle on screen with nothing over it, such as an open card or the cookie banner. */
export function isWithinReach(button: HTMLElement): boolean {
  const { top, bottom, left, width } = button.getBoundingClientRect();
  if (width === 0) return false;
  const onTop = document.elementFromPoint(left + width / 2, (top + bottom) / 2);
  return onTop !== null && button.contains(onTop);
}
