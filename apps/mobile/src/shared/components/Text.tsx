import { forwardRef, useContext, type ElementRef } from "react";
import {
  Text as NativeText,
  unstable_TextAncestorContext as TextAncestorContext,
  type TextProps as NativeTextProps,
} from "react-native";
import { scaleTextStyle, useFontScale } from "./text-scale";

/**
 * Text that is part of a control's shape rather than something to read at
 * length. Both tiers keep it on one line and truncate when the row cannot
 * take it, so the pill, button, tile or bar around it keeps its shape.
 *
 * - `"fixed"` renders at its designed size whatever the OS text setting:
 *   a header title beside its buttons, the tab bar, avatar initials, date
 *   tiles, count dots. Chrome holds still while the page grows, the way a
 *   navigation bar does.
 * - `"compact"` grows with the setting to `MAX_FONT_SCALE_COMPACT` and no
 *   further: button, pill, chip, badge, segment and tab labels, which the
 *   reader acts on and so should answer the setting a little.
 *
 * Native shrink-to-fit is not used here: React Native's new architecture
 * parses `minimumFontScale` but never applies it, and fits against the
 * container's height as well as its width, so a button label at a raised
 * text size shrank to a fraction of its base size. A label that must fit its
 * width goes through `FitText`, which measures and scales the font itself.
 */
export type TextFit = "fixed" | "compact";

export type TextProps = NativeTextProps & { fit?: TextFit };

// A fitted text sits in a row beside an icon or a count, and has to be the
// part that gives way for the ellipsis to appear at all.
const FIT_STYLE = { flexShrink: 1 } as const;

/**
 * react-native's `Text` with the app's text-size limits applied by default.
 *
 * The OS text-size setting has no limits of its own that a layout survives:
 * iOS Larger Text reaches 310%, and its smallest step takes an 11pt badge to
 * 9pt. Every text in the app comes through here, and `resolveTextScale` bounds
 * it both ways; the lint rule refuses the raw import. A call site that needs a
 * tighter ceiling passes `maxFontSizeMultiplier`, or marks the text `fit`.
 *
 * The size is worked out here rather than left to the platform's own scaling
 * (`allowFontScaling`). When the setting changes while the app is open, React
 * Native re-measures its native tree, but React's next render clones nodes
 * that still hold the old measurements: text drew at the new size in boxes of
 * the old one, cut off when larger and floating in gaps when smaller. A size
 * that arrives as a style is an ordinary change, always measured again. It
 * also spares Android's uncapped line heights.
 */
export const Text = forwardRef<ElementRef<typeof NativeText>, TextProps>(function Text(
  { allowFontScaling, fit, maxFontSizeMultiplier, style, ...props },
  ref,
) {
  const inheritsSize = useContext(TextAncestorContext);
  const scaled = scaleTextStyle(style, useFontScale(), {
    fit: allowFontScaling === false ? "fixed" : fit,
    inheritsSize,
    requested: maxFontSizeMultiplier,
  });
  const fitProps: NativeTextProps = fit
    ? { ellipsizeMode: props.ellipsizeMode ?? "tail", numberOfLines: 1 }
    : {};
  return (
    <NativeText
      ref={ref}
      {...props}
      {...fitProps}
      allowFontScaling={false}
      style={[fit ? FIT_STYLE : null, style, scaled]}
    />
  );
});
