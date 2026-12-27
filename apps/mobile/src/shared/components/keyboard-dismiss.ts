import { Keyboard, Platform } from "react-native";

/**
 * How a drag dismisses the keyboard: iOS follows the finger, Android's
 * keyboard can't, so it hides as the drag starts.
 */
export const KEYBOARD_DISMISS_MODE = Platform.OS === "ios" ? "interactive" : "on-drag";

/**
 * Closes the keyboard on a tap no control answers, as a scroll view does. For
 * a view that doesn't scroll and holds a field: a keypad has no key of its own
 * that closes it.
 */
export const TAP_CLOSES_KEYBOARD = {
  onStartShouldSetResponder: () => Keyboard.isVisible(),
  onResponderRelease: () => Keyboard.dismiss(),
} as const;
