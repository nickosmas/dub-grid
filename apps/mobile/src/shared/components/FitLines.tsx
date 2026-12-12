import { useCallback, useState } from "react";
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextLayoutEvent,
  type TextStyle,
} from "react-native";
import { MIN_FIT_SCALE } from "./FitText";
import { readFontSize, readLetterSpacing, readLineHeight, Text, type TextProps } from "./Text";

/**
 * The scale to try next for text that took `lineWidths` at `scale` in a slot
 * `slotWidth` wide, wanting no more than `maxLines`: null once it fits, or
 * once it is already as small as it may go. A first guess shrinks by how far
 * over the lines run, and each try after it a step more, since words wrap
 * where they can rather than where the guess assumes.
 */
export function nextLinesScale(
  lineWidths: readonly number[],
  slotWidth: number | null,
  maxLines: number,
  scale: number,
): number | null {
  if (lineWidths.length <= maxLines || scale <= MIN_FIT_SCALE) return null;
  const total = lineWidths.reduce((sum, width) => sum + width, 0);
  const guess =
    slotWidth != null && slotWidth > 0 && total > 0
      ? (scale * maxLines * slotWidth) / total
      : scale;
  const next = Math.min(scale - 0.03, guess);
  return Math.max(MIN_FIT_SCALE, Math.floor(next * 100) / 100);
}

type FitLinesProps = Omit<TextProps, "style" | "numberOfLines" | "children"> & {
  children: string;
  style?: StyleProp<TextStyle>;
  /** The most lines it may take; past these the font shrinks, by measurement. */
  maxLines: number;
};

/**
 * Text that wraps, but never past `maxLines`: when it would, every line
 * shrinks together until it fits, floored at `MIN_FIT_SCALE`, where it
 * ellipsizes. Measured from the laid-out lines, as `FitText` measures, never
 * with `adjustsFontSizeToFit`, which the new architecture fits against height.
 */
export function FitLines(props: FitLinesProps) {
  const [slotWidth, setSlotWidth] = useState<number | null>(null);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setSlotWidth(Math.round(event.nativeEvent.layout.width));
  }, []);
  return (
    <View onLayout={onLayout} style={styles.slot}>
      <FittedLines key={`${props.children}|${slotWidth ?? ""}`} slotWidth={slotWidth} {...props} />
    </View>
  );
}

function FittedLines({
  children,
  style,
  maxLines,
  slotWidth,
  ...props
}: FitLinesProps & { slotWidth: number | null }) {
  const [scale, setScale] = useState(1);
  const onTextLayout = useCallback(
    (event: TextLayoutEvent) => {
      const widths = event.nativeEvent.lines.map((line) => line.width);
      const next = nextLinesScale(widths, slotWidth, maxLines, scale);
      if (next != null) setScale(next);
    },
    [maxLines, scale, slotWidth],
  );

  const fontSize = readFontSize(style);
  const lineHeight = readLineHeight(style);
  const letterSpacing = readLetterSpacing(style);
  const scaled =
    scale < 1 && fontSize
      ? {
          fontSize: fontSize * scale,
          ...(lineHeight ? { lineHeight: lineHeight * scale } : null),
          ...(letterSpacing ? { letterSpacing: letterSpacing * scale } : null),
        }
      : null;

  return (
    <Text
      {...props}
      numberOfLines={scale <= MIN_FIT_SCALE ? maxLines : undefined}
      onTextLayout={onTextLayout}
      style={[style, scaled]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  slot: {
    alignSelf: "stretch",
    minWidth: 0,
  },
});
