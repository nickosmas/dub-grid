import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { mobileHomeGlass, mobileSpace, mobileText } from "../../../shared/theme/tokens";

/**
 * How far each layer drifts, as a fraction of the page width. The visual moves
 * further than the copy, which is what reads as depth: nearer things travel
 * faster than distant ones.
 */
const VISUAL_DRIFT = 0.3;
const COPY_DRIFT = 0.12;
const VISUAL_MIN_SCALE = 0.9;
const PAGE_PADDING_TOP = mobileSpace["2xl"];
// The copy sits on the day's color, in white either way the theme goes.
const ON_COLOR = "rgba(255, 255, 255, 0.98)";

export function OnboardingCard({
  visual,
  title,
  body,
  width,
  index,
  scrollX,
  onCopyLayout,
}: {
  visual: ReactNode;
  title: string;
  body: string;
  width: number;
  index: number;
  scrollX: SharedValue<number>;
  /** The copy's foot, from the top of the slide. Absent, the copy stands beside the slides instead. */
  onCopyLayout?: (bottom: number) => void;
}) {
  const { enabled: motionEnabled } = useMotionPreference();

  // The slide's own offset range: one page either side of where it sits.
  const range = [(index - 1) * width, index * width, (index + 1) * width];

  const visualStyle = useAnimatedStyle(() => {
    if (!motionEnabled) return {};
    return {
      transform: [
        {
          translateX: interpolate(
            scrollX.value,
            range,
            [-width * VISUAL_DRIFT, 0, width * VISUAL_DRIFT],
            Extrapolation.CLAMP,
          ),
        },
        {
          scale: interpolate(
            scrollX.value,
            range,
            [VISUAL_MIN_SCALE, 1, VISUAL_MIN_SCALE],
            Extrapolation.CLAMP,
          ),
        },
      ],
    };
  }, [motionEnabled, width, index]);

  const copyStyle = useAnimatedStyle(() => {
    if (!motionEnabled) return {};
    return {
      opacity: interpolate(scrollX.value, range, [0, 1, 0], Extrapolation.CLAMP),
      transform: [
        {
          translateX: interpolate(
            scrollX.value,
            range,
            [-width * COPY_DRIFT, 0, width * COPY_DRIFT],
            Extrapolation.CLAMP,
          ),
        },
      ],
    };
  }, [motionEnabled, width, index]);

  return (
    <View style={[styles.page, { width }]}>
      <View style={styles.content}>
        {onCopyLayout ? (
          <Animated.View
            style={[styles.copy, copyStyle]}
            onLayout={({ nativeEvent: { layout } }) =>
              onCopyLayout(PAGE_PADDING_TOP + layout.y + layout.height)
            }
          >
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            <Text style={styles.body}>{body}</Text>
          </Animated.View>
        ) : null}
        <Animated.View style={[styles.visualFrame, visualStyle]}>{visual}</Animated.View>
      </View>
    </View>
  );
}

/**
 * A slide's words where they stay put beside the slides, on an iPhone Duo
 * opened out: each fades into the next as its preview comes in.
 */
export function OnboardingSideCopy({
  title,
  body,
  width,
  index,
  isActive,
  scrollX,
  onHeight,
}: {
  title: string;
  body: string;
  width: number;
  index: number;
  isActive: boolean;
  scrollX: SharedValue<number>;
  onHeight: (height: number) => void;
}) {
  const fade = useAnimatedStyle(
    () => ({
      opacity: interpolate(
        scrollX.value,
        [(index - 0.5) * width, index * width, (index + 0.5) * width],
        [0, 1, 0],
        Extrapolation.CLAMP,
      ),
    }),
    [index, width],
  );
  return (
    <Animated.View
      accessibilityElementsHidden={!isActive}
      importantForAccessibility={isActive ? "auto" : "no-hide-descendants"}
      style={[styles.sideCopy, fade]}
      onLayout={({ nativeEvent: { layout } }) => onHeight(layout.height)}
    >
      <Text accessibilityRole="header" style={[styles.title, styles.leading]}>
        {title}
      </Text>
      <Text style={[styles.body, styles.leading]}>{body}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sideCopy: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    gap: mobileSpace.md,
  },
  leading: {
    textAlign: "left",
  },
  page: {
    flex: 1,
    paddingHorizontal: mobileSpace["2xl"],
    paddingTop: PAGE_PADDING_TOP,
    alignItems: "center",
    justifyContent: "flex-start",
    // The visual drifts by a third of a page, which is far more slack than
    // its own margins have — without this, a neighbouring slide's mock-up
    // hangs over the one being read. The copy fades to zero across the same
    // range, so only the visual layer ever spills. Clipping to the page turns
    // that drift into what it is meant to be: parallax inside a window.
    overflow: "hidden",
  },
  content: {
    flex: 1,
    alignItems: "center",
    gap: mobileSpace.lg,
    maxWidth: 360,
    width: "100%",
  },
  // Takes the rest of the slide, so a live preview knows how tall it may
  // be; stretches so a card inside can bleed out to the app's own screen
  // gutter, where an auto-width frame would shrink-wrap it back to the
  // copy's measure. The copy above keeps the slide's wider padding.
  visualFrame: {
    flex: 1,
    minHeight: 0,
    alignSelf: "stretch",
    marginTop: mobileSpace.xs,
  },
  copy: {
    alignItems: "center",
    gap: mobileSpace.md,
    width: "100%",
  },
  title: {
    ...mobileText.display,
    color: mobileHomeGlass.text,
    textAlign: "center",
  },
  body: {
    ...mobileText.body,
    color: ON_COLOR,
    textAlign: "center",
  },
});
