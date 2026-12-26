import { useCallback, useEffect, useState } from "react";
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextLayoutEvent,
  type TextStyle,
} from "react-native";
import { MIN_FIT_SCALE } from "./FitText";
import { Text, type TextProps } from "./Text";
import { readFontSize, readLetterSpacing, readLineHeight, useFontScale } from "./text-scale";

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

/**
 * The text to lay out after `text` took `lineCount` lines at full size: text
 * that fits on one line keeps it; otherwise `wrapAs`, when given, chooses
 * where the lines break.
 */
export function textForLines(lineCount: number, text: string, wrapAs?: string): string {
  return lineCount > 1 && wrapAs != null ? wrapAs : text;
}

type Fit = { text: string; scale: number };

/** Fits already measured, so the same words in the same place never measure again in view. */
const knownFits = new Map<string, Fit>();
const MAX_KNOWN_FITS = 200;
/** Words never stay hidden for want of a measure. */
const HIDDEN_MAX_MS = 150;

function rememberFit(key: string, fit: Fit) {
  if (knownFits.size >= MAX_KNOWN_FITS) knownFits.clear();
  knownFits.set(key, fit);
}

type FitLinesProps = Omit<TextProps, "style" | "numberOfLines" | "children"> & {
  children: string;
  style?: StyleProp<TextStyle>;
  /** The most lines it may take; past these the font shrinks, by measurement. */
  maxLines: number;
  /**
   * The same words broken where they should break, shown only when `children`
   * won't fit on one line (a name on its own line rather than wherever the
   * words happen to wrap).
   */
  wrapAs?: string;
};

/**
 * Text that wraps, but never past `maxLines`: when it would, every line
 * shrinks together until it fits, floored at `MIN_FIT_SCALE`, where it
 * ellipsizes. Measured from the laid-out lines, as `FitText` measures, never
 * with `adjustsFontSizeToFit`, which the new architecture fits against height.
 * The words show once they are at their size, never while they are finding it.
 */
export function FitLines(props: FitLinesProps) {
  const fontScale = useFontScale();
  const [slotWidth, setSlotWidth] = useState<number | null>(null);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setSlotWidth(Math.round(event.nativeEvent.layout.width));
  }, []);
  const fitKey = `${props.children}|${props.wrapAs ?? ""}|${slotWidth ?? ""}|${fontScale}|${readFontSize(props.style) ?? ""}|${props.maxLines}`;
  return (
    <View onLayout={onLayout} style={styles.slot}>
      <FittedLines key={fitKey} fitKey={fitKey} slotWidth={slotWidth} {...props} />
    </View>
  );
}

function FittedLines({
  children,
  style,
  maxLines,
  slotWidth,
  fitKey,
  wrapAs,
  ...props
}: FitLinesProps & { slotWidth: number | null; fitKey: string }) {
  const known = knownFits.get(fitKey);
  const [text, setText] = useState(known?.text ?? children);
  const [scale, setScale] = useState(known?.scale ?? 1);
  const [isFitted, setIsFitted] = useState(known != null);
  useEffect(() => {
    if (isFitted || slotWidth == null) return;
    const timer = setTimeout(() => setIsFitted(true), HIDDEN_MAX_MS);
    return () => clearTimeout(timer);
  }, [isFitted, slotWidth]);
  const onTextLayout = useCallback(
    (event: TextLayoutEvent) => {
      const widths = event.nativeEvent.lines.map((line) => line.width);
      if (text === children) {
        const next = textForLines(widths.length, children, wrapAs);
        if (next !== text) {
          setText(next);
          return;
        }
      }
      const next = nextLinesScale(widths, slotWidth, maxLines, scale);
      if (next != null) {
        setScale(next);
      } else if (slotWidth != null) {
        rememberFit(fitKey, { text, scale });
        setIsFitted(true);
      }
    },
    [children, fitKey, maxLines, scale, slotWidth, text, wrapAs],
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
      style={[style, scaled, !isFitted && styles.finding]}
    >
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  // Unseen, but above the 0.01 under which iOS leaves a view out for VoiceOver:
  // a headline that began there stayed left out once it showed.
  finding: {
    opacity: 0.02,
  },
  slot: {
    alignSelf: "stretch",
    minWidth: 0,
  },
});
