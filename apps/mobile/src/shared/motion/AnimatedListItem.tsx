import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Animated from "react-native-reanimated";
import { fadeIn, riseIn } from "./entrance";
import { useMotionPreference } from "./useMotionPreference";
import { mobileMotion } from "../theme/tokens";

/**
 * Staggered entrance for rows in a list.
 *
 * The stagger is capped at `stagger.maxItems`, so a 200-row list doesn't ripple
 * for eight seconds; everything past the cap enters together with the last
 * staggered row.
 *
 * Nothing animates a row's position or its leaving. A layout transition on
 * every row slid each one whenever a row above it grew, and a leaving row
 * faded over the new ones: that is what made a page jitter as it filled in.
 */
export function AnimatedListItem({
  index,
  children,
  style,
  entrance = "rise",
}: {
  index: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /**
   * `rise` for a page's first content; `fade` for content that replaces what
   * was there, such as another week, which fades in place with no stagger.
   */
  entrance?: "rise" | "fade";
}) {
  const { enabled, d } = useMotionPreference();

  if (!enabled) {
    return <View style={style}>{children}</View>;
  }

  const delay = Math.min(index, mobileMotion.stagger.maxItems) * mobileMotion.stagger.list;

  return (
    <Animated.View
      entering={
        entrance === "rise"
          ? riseIn(d(mobileMotion.duration.base), d(delay))
          : fadeIn(d(mobileMotion.duration.fast))
      }
      style={style}
    >
      {children}
    </Animated.View>
  );
}
