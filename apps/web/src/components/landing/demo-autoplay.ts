/** What each demo presses on its own, as the buttons' `data-do`. */
export const DEMO_STEPS = {
  builder: ["b=ready", "b=draft", "b=pub"],
  // Ends on Chloe Park's request, open for the visitor to answer.
  requests: [
    "swap=done&card=none",
    "claim=waiting",
    "card=claim",
    "claim=done&card=none",
    "trade=waiting",
    "card=trade",
  ],
  permission: ["perm=y"],
} as const;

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

/** Wholly on screen with nothing over it, such as an open card or the cookie banner. */
export function isWithinReach(button: HTMLElement): boolean {
  const { top, bottom, left, width } = button.getBoundingClientRect();
  if (width === 0 || top < 0 || bottom > window.innerHeight) return false;
  const onTop = document.elementFromPoint(left + width / 2, (top + bottom) / 2);
  return onTop !== null && button.contains(onTop);
}
