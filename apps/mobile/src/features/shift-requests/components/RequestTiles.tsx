import Ionicons from "@expo/vector-icons/Ionicons";
import { REQUEST_SECTION_TITLES, type RequestSectionKey } from "@dubgrid/domain";
import { useMemo, type ComponentProps } from "react";
import { StyleSheet, View } from "react-native";
import { Pressable } from "../../../shared/components/Pressable";
import { Text } from "../../../shared/components/Text";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileElevation,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";

// The same in both themes, deep enough for the white symbol, as a request's
// status disc is.
const MARK: Record<
  RequestSectionKey,
  { fill: string; icon: ComponentProps<typeof Ionicons>["name"] }
> = {
  "needs-you": { fill: "#B45309", icon: "checkmark" },
  "open-shifts": { fill: "#15803D", icon: "add" },
  yours: { fill: "#2563EB", icon: "swap-horizontal" },
  team: { fill: "#52525B", icon: "people" },
};
const MARK_SIZE = 34;

/**
 * Many requests as one tile for each kind that has any, with how many: the
 * page's way into each list, two to a row.
 */
export function RequestTiles({
  tiles,
  onOpen,
}: {
  tiles: ReadonlyArray<{ key: RequestSectionKey; count: number }>;
  onOpen: (key: RequestSectionKey) => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  return (
    <View style={styles.grid}>
      {tiles.map(({ key, count }, index) => (
        <Pressable
          key={key}
          accessibilityLabel={`${REQUEST_SECTION_TITLES[key]}, ${count.toLocaleString("en-US")}`}
          accessibilityRole="button"
          onPress={() => onOpen(key)}
          style={({ pressed }) => [
            styles.tile,
            // An odd last one takes the row.
            index === tiles.length - 1 && tiles.length % 2 === 1 && styles.wide,
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.top}>
            <View style={[styles.mark, { backgroundColor: MARK[key].fill }]}>
              <Ionicons color="#FFFFFF" name={MARK[key].icon} size={20} />
            </View>
            <Text fit="compact" numberOfLines={1} style={styles.count}>
              {count.toLocaleString("en-US")}
            </Text>
          </View>
          <Text fit="compact" style={styles.label}>
            {REQUEST_SECTION_TITLES[key]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: mobileSpace.md,
    },
    tile: {
      flexBasis: "45%",
      flexGrow: 1,
      gap: mobileSpace.sm,
      padding: mobileSpace.lg,
      paddingVertical: mobileSpace.md,
      borderRadius: mobileRadii.card,
      backgroundColor: mobileColors.surface,
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.borderSubtle,
      ...mobileElevation("card", isDark),
    },
    wide: {
      flexBasis: "100%",
    },
    pressed: {
      backgroundColor: mobileColors.selectedRowBg,
    },
    top: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: mobileSpace.sm,
    },
    mark: {
      width: MARK_SIZE,
      height: MARK_SIZE,
      borderRadius: MARK_SIZE / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    count: {
      ...mobileText.screenTitle,
      color: mobileColors.textPrimary,
    },
    label: {
      ...mobileTextWeighted("body", "semibold"),
      color: mobileColors.textSecondary,
    },
  });
