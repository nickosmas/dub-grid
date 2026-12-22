import { useSyncExternalStore } from "react";
import { Dimensions, type TextStyle } from "react-native";
import {
  MAX_FONT_SCALE,
  MAX_FONT_SCALE_COMPACT,
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
} from "../theme/tokens";
import type { TextFit } from "./Text";

/** What React Native draws text at when its style names no size. */
const DEFAULT_FONT_SIZE = 14;

const readFontScale = () => Dimensions.get("window").fontScale || 1;

function subscribeToFontScale(onChange: () => void) {
  const subscription = Dimensions.addEventListener("change", onChange);
  return () => subscription.remove();
}

/**
 * The OS text-size setting. Unlike `useWindowDimensions`, a component reading
 * it re-renders only when that setting changes, not when the window resizes,
 * which matters to a hook every text in the app calls.
 */
export function useFontScale(): number {
  return useSyncExternalStore(subscribeToFontScale, readFontScale, readFontScale);
}

/**
 * How much the setting `fontScale` scales a text of `fontSize`: up to its
 * tier's multiplier and `MAX_TEXT_SIZE`, down to `MIN_TEXT_SIZE`. A text
 * designed past either limit holds its size rather than being pulled to it.
 */
export function resolveTextScale(
  fontSize: number,
  fontScale: number,
  { fit, requested }: { fit?: TextFit; requested?: number | null } = {},
): number {
  if (fit === "fixed" || fontSize <= 0) return 1;
  const tier = fit === "compact" ? MAX_FONT_SCALE_COMPACT : MAX_FONT_SCALE;
  const ceiling = Math.max(1, Math.min(requested ?? tier, tier, MAX_TEXT_SIZE / fontSize));
  const floor = Math.min(1, MIN_TEXT_SIZE / fontSize);
  return Math.min(ceiling, Math.max(floor, fontScale));
}

/** The numeric `key` a nested style array resolves to, last one wins, like the renderer. */
function readStyleNumber(
  style: unknown,
  key: "fontSize" | "lineHeight" | "letterSpacing",
): number | undefined {
  if (!style) return undefined;
  if (Array.isArray(style)) {
    return style.reduce<number | undefined>(
      (size, entry: unknown) => readStyleNumber(entry, key) ?? size,
      undefined,
    );
  }
  if (typeof style !== "object") return undefined;
  const value = (style as Record<string, unknown>)[key];
  return typeof value === "number" ? value : undefined;
}

export const readFontSize = (style: unknown) => readStyleNumber(style, "fontSize");
export const readLineHeight = (style: unknown) => readStyleNumber(style, "lineHeight");
export const readLetterSpacing = (style: unknown) => readStyleNumber(style, "letterSpacing");

/**
 * The size, line height and tracking to lay over `style` at the setting
 * `fontScale`, or null when the style already draws at the right size.
 * `inheritsSize` is a text inside another: with no size of its own it takes
 * the outer text's, already scaled.
 */
export function scaleTextStyle(
  style: unknown,
  fontScale: number,
  options: { fit?: TextFit; requested?: number | null; inheritsSize?: boolean } = {},
): TextStyle | null {
  const ownSize = readFontSize(style);
  if (ownSize == null && options.inheritsSize) return null;
  const fontSize = ownSize ?? DEFAULT_FONT_SIZE;
  const scale = resolveTextScale(fontSize, fontScale, options);
  if (scale === 1) return null;
  const lineHeight = readLineHeight(style);
  const letterSpacing = readLetterSpacing(style);
  return {
    fontSize: fontSize * scale,
    ...(lineHeight != null ? { lineHeight: lineHeight * scale } : null),
    ...(letterSpacing != null ? { letterSpacing: letterSpacing * scale } : null),
  };
}
