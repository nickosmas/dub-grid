export type FormKeyboardOffsetInput = {
  windowHeight: number;
  /** The keyboard's height while it is up, its bar for saved passwords included, else 0. */
  keyboardHeight: number;
  /** The highest a focused field may rise: the top of the scroll view, plus a margin. */
  visibleTop: number;
  /** Room the focused field takes above its caret, so the whole field stays in view. */
  fieldHeight: number;
  /** The least room kept between the caret and the keyboard. */
  minimum: number;
};

/**
 * How far above the keyboard a sign-in form holds the focused field's caret:
 * `KeyboardAwareScrollView`'s `bottomOffset`. With the keyboard up it asks for
 * the field to rise to the top of what the keyboard leaves, and the scroll stops
 * at the form's end first whenever the rest of the form fits under the field, so
 * the fields, the button, the links and the legal line all stay above the
 * keyboard. When they don't fit, the focused field sits at the top with the rest
 * a scroll away. Without a keyboard it only keeps the usual margin, so nothing
 * scrolls on its own.
 */
export function formKeyboardOffset({
  windowHeight,
  keyboardHeight,
  visibleTop,
  fieldHeight,
  minimum,
}: FormKeyboardOffsetInput): number {
  if (keyboardHeight <= 0) return minimum;
  return Math.max(minimum, Math.round(windowHeight - keyboardHeight - visibleTop - fieldHeight));
}
