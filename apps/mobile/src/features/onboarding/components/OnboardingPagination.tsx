import { StyleSheet, View } from "react-native";
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { DAY_PAGE_IDLE_DOT } from "../../../shared/theme/day-page";

// UIPageControl's geometry: round dots of one size, the current one at full
// strength and the rest faded, in the label colour rather than a tint.
const DOT_SIZE = 8;
const DOT_GAP = 9;

// Room around the dots that nothing on the page falls into.
const CLEAR = 12;

/** The page's room for the dots, centred on `centre` with their top at `top`. */
export function paginationClearing(count: number, centre: number, top: number) {
  const width = count * DOT_SIZE + (count - 1) * DOT_GAP + CLEAR * 2;
  return { x: centre - width / 2, y: top - CLEAR, width, height: DOT_SIZE + CLEAR * 2 };
}

export function OnboardingPagination({
  activeIndex,
  count,
  pageWidth,
  scrollX,
}: {
  activeIndex: number;
  count: number;
  pageWidth: number;
  scrollX: SharedValue<number>;
}) {
  return (
    <View accessible accessibilityLabel={`Page ${activeIndex + 1} of ${count}`} style={styles.row}>
      {Array.from({ length: count }, (_, index) => (
        <Dot key={index} index={index} pageWidth={pageWidth} scrollX={scrollX} />
      ))}
    </View>
  );
}

function Dot({
  index,
  pageWidth,
  scrollX,
}: {
  index: number;
  pageWidth: number;
  scrollX: SharedValue<number>;
}) {
  const mobileColors = useMobileColors();
  const animatedStyle = useAnimatedStyle(() => {
    const progress = pageWidth > 0 ? scrollX.value / pageWidth : 0;
    const distance = Math.abs(progress - index);
    const proximity = Math.min(distance, 1);

    return { opacity: interpolate(proximity, [0, 1], [1, DAY_PAGE_IDLE_DOT]) };
  }, [index, pageWidth]);

  return (
    <Animated.View
      style={[styles.dot, { backgroundColor: mobileColors.textPrimary }, animatedStyle]}
    />
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: DOT_GAP,
  },
  dot: {
    height: DOT_SIZE,
    width: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
  },
});
