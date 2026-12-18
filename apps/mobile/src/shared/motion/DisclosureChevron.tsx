import { useEffect, useMemo } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useMotionPreference } from "./useMotionPreference";
import { mobileMotion } from "../theme/tokens";

/**
 * The chevron beside something that opens and closes in place. It turns as
 * the content opens, rather than swapping for another glyph: one arrow
 * turning is how the platforms show a disclosure, and a swap read as a
 * flicker beside the content's own movement.
 *
 * `closed` is the glyph at rest. Pointing forward it turns a quarter, down as
 * a list row's does; pointing down it turns over to point up.
 */
export function DisclosureChevron({
  open,
  closed = "chevron-down",
  color,
  size,
}: {
  open: boolean;
  closed?: "chevron-down" | "chevron-forward";
  color: string;
  size: number;
}) {
  const { timing } = useMotionPreference();
  const config = useMemo(() => timing("emphasized", mobileMotion.duration.base), [timing]);
  const turn = closed === "chevron-forward" ? 90 : 180;
  const progress = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(open ? 1 : 0, config);
  }, [config, open, progress]);

  const style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${progress.value * turn}deg` }],
  }));

  return (
    <Animated.View style={style}>
      <Ionicons color={color} name={closed} size={size} />
    </Animated.View>
  );
}
