// Above the worklets that read it: they take their values as they are declared.
const TOP_FADE = 16;

export type FormKeyboardLiftInput = {
  /** The focused field's top, in window coordinates, before any lift. */
  fieldTop: number;
  /** The end of the form (its last line), in window coordinates, before any lift. */
  formBottom: number;
  /** The keyboard's top, its suggestions bar included, in window coordinates. */
  keyboardTop: number;
  /** The highest the focused field may rise: the safe area's top plus a margin. */
  visibleTop: number;
  /** Room kept between the form's end and the keyboard. */
  margin: number;
};

/**
 * How far a sign-in form rises as the keyboard opens. The whole form comes up,
 * so the fields, the button, the links and the legal line sit above the
 * keyboard; when they don't all fit, the focused field rises to the top and
 * `beyond` is what is left to scroll to.
 */
export function formKeyboardLift({
  fieldTop,
  formBottom,
  keyboardTop,
  visibleTop,
  margin,
}: FormKeyboardLiftInput): { lift: number; beyond: number } {
  "worklet";
  const hidden = Math.max(0, Math.round(formBottom + margin - keyboardTop));
  const room = Math.max(0, Math.round(fieldTop - visibleTop));
  const lift = Math.min(hidden, room);
  return { lift, beyond: hidden - lift };
}

/**
 * How much of something still shows as it nears the top edge, 1 to 0. It is
 * gone before the edge reaches it, so it is never seen cut in half, and whole
 * at rest however close to the edge it sits.
 */
export function topEdgeOpacity(top: number, risen: number): number {
  "worklet";
  if (risen <= 0) return 1;
  return Math.min(1, Math.max(0, (top - risen) / Math.min(TOP_FADE, Math.max(1, top))));
}

/**
 * How much of something shows while the page rises past it. What has no room
 * left once the page is up (`leaving` 1) fades over that room, gone before it
 * is reached; anything else stays whole, never resting half faded.
 */
export function risingOpacity(room: number, lift: number, leaving: number): number {
  "worklet";
  return 1 - leaving * Math.min(1, Math.max(0, lift / Math.max(1, room)));
}

/**
 * The page's curve: quick to start and soft to land, as the keyboard's is.
 * Held between its ends, because an animation begun by a keyboard event can get
 * a first frame timed just before it began, and any other curve would throw the
 * page past where it started.
 */
export function liftEasing(time: number): number {
  "worklet";
  const left = 1 - Math.min(1, Math.max(0, time));
  return 1 - left * left * left;
}
