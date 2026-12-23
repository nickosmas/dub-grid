export type FormKeyboardScrollInput = {
  /** The focused field's top, in window coordinates. */
  fieldTop: number;
  /** The end of the form (its last line), in window coordinates. */
  formBottom: number;
  /** The keyboard's top, its bar for saved passwords included, in window coordinates. */
  keyboardTop: number;
  /** The highest the focused field may rise: the safe area's top plus a margin. */
  visibleTop: number;
  /** Room kept between the form's end and the keyboard. */
  margin: number;
};

/**
 * How far a sign-in form scrolls once the keyboard is up, positive to bring
 * its content up. The whole form below the focused field comes up with it, so
 * the fields, the button, the links and the legal line sit above the keyboard;
 * when they don't all fit, the focused field rises to the top and the rest is a
 * scroll away. A form already clear of the keyboard doesn't move, and a field
 * above the top comes back down into view.
 */
export function formKeyboardScroll({
  fieldTop,
  formBottom,
  keyboardTop,
  visibleTop,
  margin,
}: FormKeyboardScrollInput): number {
  const room = fieldTop - visibleTop;
  if (room < 0) return Math.round(room);
  const hidden = formBottom + margin - keyboardTop;
  return Math.round(Math.min(Math.max(hidden, 0), room));
}
