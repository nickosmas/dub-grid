import { StyleSheet, View } from "react-native";
import { SkeletonLine } from "../../../shared/components/skeleton";
import { mobileHomeGlass, mobileSpace } from "../../../shared/theme/tokens";

/**
 * Home's top while it isn't known whether it wears the day's colors or the
 * calm page: neither one, on the plain page, so nothing shown has to be taken
 * back (owner, 2026-12-20). It takes the top's own room, so the cards under it
 * stand about where they will.
 */
export function HomeTopSkeleton({ isShown }: { isShown: boolean }) {
  return (
    <View style={styles.top} testID="home-top-skeleton">
      {isShown ? (
        // The cards' own placeholder under it says the page is loading.
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.group}
        >
          <SkeletonLine variant="body" width="42%" />
          <SkeletonLine variant="display" width="76%" />
          <View style={styles.week}>
            <SkeletonLine variant="title" width="34%" />
            <SkeletonLine variant="body" width="50%" />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: {
    paddingTop: mobileSpace.sm,
    minHeight: mobileHomeGlass.type.headline.lineHeight * 2 + mobileSpace["5xl"] * 3,
  },
  group: {
    gap: mobileSpace.md,
  },
  week: {
    gap: mobileSpace.sm,
    marginTop: mobileSpace.xl,
  },
});
