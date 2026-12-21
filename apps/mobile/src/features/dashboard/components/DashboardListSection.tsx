import { useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileRadii,
  mobileSpace,
  mobileText,
  type MobileColors,
  mobileElevation,
} from "../../../shared/theme/tokens";

/**
 * The full list behind a dashboard card, as the platforms draw a list: one
 * grouped card on the page. Its caption reads as the title's subtitle, close
 * under it and on its edge, with the card a clear step below (owner,
 * 2026-12-16).
 */
export function DashboardListSection({
  caption,
  children,
}: {
  caption: string;
  children: ReactNode;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <View style={styles.group}>
      <Text style={styles.caption}>{caption}</Text>
      <View style={styles.surface}>{children}</View>
    </View>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    group: {
      gap: mobileSpace.lg,
    },
    caption: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    surface: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      // Dark mode keeps a hairline, where the page and the card are close.
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.cardBorder,
      paddingHorizontal: mobileSpace.lg,
      overflow: "hidden",
      ...mobileElevation("card", isDark),
    },
  });
