import { useCallback, useEffect, useRef, useState } from "react";
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextLayoutEvent,
  type TextStyle,
} from "react-native";
import { FIT_TEXT_MEASURE_TEST_ID } from "./fit-text-measure-id";
import { Text, type TextProps } from "./Text";
import { readFontSize, readLineHeight, useFontScale } from "./text-scale";

/** How far a label may shrink before it gives up and truncates. */
export const MIN_FIT_SCALE = 0.5;

/**
 * The font scale that fits a label of `naturalWidth` into `slotWidth`, given
 * the scale it renders at now. Only ever smaller: a label that fits keeps its
 * scale, and one that does not shrinks by the ratio, floored at `MIN_FIT_SCALE`.
 */
export function resolveFitScale(
  naturalWidth: number | null,
  slotWidth: number | null,
  currentScale: number,
): number {
  if (naturalWidth == null || slotWidth == null || naturalWidth <= 0 || slotWidth <= 0) {
    return currentScale;
  }
  // A label a tenth of a point wider than its slot is truncated, so at full
  // size it gets no slack. Once shrunk it gets half a point: its slot hugs its
  // own text, and chasing that text's rounding would never settle.
  const slack = currentScale < 1 ? 0.5 : 0;
  if (naturalWidth * currentScale <= slotWidth + slack) return currentScale;
  return Math.min(currentScale, Math.max(MIN_FIT_SCALE, slotWidth / naturalWidth));
}

/**
 * A one-line control label that shrinks its font to the width it has rather
 * than wrapping or ellipsizing. React Native's own `adjustsFontSizeToFit` is
 * not used: on the new architecture it ignores `minimumFontScale` and fits
 * against the container's height as well as its width, so a label at a raised
 * text size collapsed to a fraction of its base. This measures instead.
 *
 * A hidden copy of the label, laid out without a width limit, reports the
 * label's natural width. The visible copy reports the width it was given. When
 * the natural width is larger, the font scales by the ratio, floored at
 * `MIN_FIT_SCALE`, below which the ellipsis returns. The wrapper's width
 * follows the visible text, so a shrink is applied once from the unscaled
 * measurement and never chases its own result; `containerWidth` growing past
 * the width it had at that shrink restores the full size for a fresh measure.
 */
type FitTextProps = Omit<TextProps, "style" | "numberOfLines" | "children"> & {
  /** Text only: the fit is measured per label, and an element has no stable label to key on. */
  children: string | number;
  style?: StyleProp<TextStyle>;
  /** The enclosing control's width; growth past the width at the last shrink re-measures. */
  containerWidth?: number;
  /** Where the label sits in a wider slot: centred, as on a button, or at the start, as a line of a card. */
  align?: "center" | "start";
  /**
   * The label's slot is the rest of its row, not the width of its own text, so
   * the fit follows that width both ways. For a label beside one that changes,
   * as a shift's time beside its countdown: a slot that hugs the text cannot
   * tell a width half a point too small from its own rounding.
   */
  fill?: boolean;
  /** Shows the label only once it is at its size: for a large figure, whose cut-off first frame shows. */
  waitsForFit?: boolean;
};

export function FitText(props: FitTextProps) {
  const fontScale = useFontScale();
  // A new label, font size or OS text size is measured from scratch. Resetting in place kept
  // the slot width of the label before it: one Button across sign-in's stages
  // went from "Continue" to "Verify and sign in", the longer label was judged
  // against the shorter one's slot and shrank to the floor, and a full-width
  // button never grows to undo it.
  return (
    <FittedText
      key={`${props.children}|${readFontSize(props.style) ?? ""}|${fontScale}`}
      {...props}
    />
  );
}

function FittedText({
  style,
  containerWidth,
  align,
  fill = false,
  waitsForFit = false,
  children,
  ...props
}: FitTextProps) {
  const [scale, setScale] = useState(1);
  const [isMeasured, setIsMeasured] = useState(!waitsForFit);
  const naturalWidth = useRef<number | null>(null);
  const slotWidth = useRef<number | null>(null);
  const scaleRef = useRef(1);
  const shrunkAtWidth = useRef<number | null>(null);

  const fontSize = readFontSize(style);
  const lineHeight = readLineHeight(style);

  const apply = useCallback(() => {
    const from = fill ? 1 : scaleRef.current;
    const next = resolveFitScale(naturalWidth.current, slotWidth.current, from);
    if (fill ? next !== scaleRef.current : next < scaleRef.current) {
      scaleRef.current = next;
      shrunkAtWidth.current = containerWidth ?? null;
      setScale(next);
    }
    if (naturalWidth.current != null && slotWidth.current != null) setIsMeasured(true);
  }, [containerWidth, fill]);

  const onSlotLayout = useCallback(
    (event: LayoutChangeEvent) => {
      slotWidth.current = event.nativeEvent.layout.width;
      apply();
    },
    [apply],
  );

  const onMeasure = useCallback(
    (event: TextLayoutEvent) => {
      const line = event.nativeEvent.lines[0];
      naturalWidth.current = line ? line.width : null;
      apply();
    },
    [apply],
  );

  const reset = useCallback(() => {
    scaleRef.current = 1;
    naturalWidth.current = null;
    shrunkAtWidth.current = null;
    setScale(1);
  }, []);

  // So does a container that has grown since the label shrank. Only growth
  // counts: a hugging container's width follows the label, so it narrows
  // right after a shrink, and resetting on that would oscillate.
  useEffect(() => {
    if (containerWidth == null || scaleRef.current === 1) return;
    const shrunkAt = shrunkAtWidth.current;
    // The slot can shrink the label before the container has reported at
    // all; that first report is the baseline, not growth.
    if (shrunkAt == null) {
      shrunkAtWidth.current = containerWidth;
      return;
    }
    if (containerWidth > shrunkAt + 1) reset();
  }, [containerWidth, reset]);

  const scaledStyle =
    scale < 1 && fontSize
      ? {
          fontSize: fontSize * scale,
          ...(lineHeight ? { lineHeight: lineHeight * scale } : null),
        }
      : null;

  return (
    <View
      onLayout={onSlotLayout}
      style={[styles.slot, align === "start" && styles.slotStart, fill && styles.slotFill]}
    >
      <Text
        {...props}
        fit={props.fit ?? "compact"}
        style={[style, scaledStyle, !isMeasured && styles.unmeasured]}
      >
        {children}
      </Text>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={styles.measureHost}
        testID={FIT_TEXT_MEASURE_TEST_ID}
      >
        <Text {...props} fit={props.fit ?? "compact"} onTextLayout={onMeasure} style={style}>
          {children}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: {
    flexShrink: 1,
    minWidth: 0,
    alignItems: "center",
  },
  slotStart: {
    alignItems: "flex-start",
  },
  slotFill: {
    flex: 1,
  },
  // Above the 0.01 under which iOS leaves a view out for VoiceOver (see `FitLines`).
  unmeasured: {
    opacity: 0.02,
  },
  // Wide enough that the copy inside never truncates, invisible, and out of
  // the slot's own layout so it cannot hold the slot open.
  measureHost: {
    position: "absolute",
    left: 0,
    top: 0,
    width: 4096,
    opacity: 0,
  },
});
