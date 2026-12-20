import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { useMemo, type ComponentProps, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { FitText } from "../../../shared/components/FitText";
import { Pressable } from "../../../shared/components/Pressable";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileListRow,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";

/**
 * One group of request cards under its header: a section of the Requests
 * page, or a day of open shifts. A count, when given, sits beside the title
 * rather than as a badge; an action, such as See all, at the header's end.
 */
export function RequestListSection({
  title,
  accessibilityLabel,
  count,
  action,
  children,
}: {
  title: string;
  accessibilityLabel?: string;
  count?: number;
  /** A link at the header's end, such as See all. */
  action?: { label: string; accessibilityLabel?: string; onPress: () => void };
  children: ReactNode;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text
          accessibilityLabel={accessibilityLabel}
          accessibilityRole="header"
          style={styles.title}
        >
          {title}
        </Text>
        {count != null ? <Text style={styles.count}>{count}</Text> : null}
        <View style={styles.headerSpacer} />
        {action ? (
          <Pressable
            accessibilityLabel={action.accessibilityLabel ?? action.label}
            accessibilityRole="link"
            // A short word: the slop makes it a full-size target.
            hitSlop={{ top: 14, bottom: 14, left: 16, right: 16 }}
            onPress={action.onPress}
          >
            <Text fit="compact" numberOfLines={1} style={styles.headerAction}>
              {action.label}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** A row that opens a page of its own, such as Past requests: an icon, its name and a chevron. */
export function RequestListLinkRow({
  icon,
  label,
  onPress,
}: {
  icon?: ComponentProps<typeof MaterialIcons>["name"];
  label: string;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <View style={styles.actionCard}>
      <PressableRow
        accessibilityLabel={label}
        accessibilityRole="link"
        onPress={onPress}
        style={styles.actionRow}
      >
        {icon ? <MaterialIcons color={mobileColors.textSecondary} name={icon} size={22} /> : null}
        <View style={styles.linkLabelSlot}>
          <FitText ellipsizeMode="tail" style={styles.linkLabel}>
            {label}
          </FitText>
        </View>
        <Ionicons color={mobileColors.textMuted} name="chevron-forward" size={18} />
      </PressableRow>
    </View>
  );
}

/** A list's own action, such as Load more: a tinted text row in a card of its own. */
export function RequestListActionRow({
  label,
  loading = false,
  onPress,
}: {
  label: string;
  loading?: boolean;
  onPress: () => void | Promise<unknown>;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <View style={styles.actionCard}>
      <PressableRow
        accessibilityLabel={label}
        disabled={loading}
        onPress={onPress}
        style={styles.actionRow}
      >
        {loading ? <ActivityIndicator color={mobileColors.brand} size="small" /> : null}
        <FitText ellipsizeMode="tail" style={styles.actionLabel}>
          {label}
        </FitText>
      </PressableRow>
    </View>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    section: {
      gap: mobileSpace.sm,
    },
    header: {
      flexDirection: "row",
      alignItems: "baseline",
      gap: mobileSpace.sm,
      paddingHorizontal: mobileSpace.lg,
      paddingTop: mobileSpace.sm,
    },
    title: {
      ...mobileTextWeighted("sectionTitle", "semibold"),
      flexShrink: 1,
      minWidth: 0,
      color: mobileColors.textPrimary,
    },
    // The count sits beside the title; an action, such as See all, at the end.
    headerSpacer: {
      flex: 1,
    },
    // Material 3: a list subheader in the brand colour.
    count: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    actionCard: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.borderSubtle,
      overflow: "hidden",
    },
    actionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
      paddingHorizontal: mobileSpace.lg,
      paddingVertical: mobileListRow.paddingVertical,
    },
    actionLabel: {
      ...mobileTextWeighted("rowTitle", "regular"),
      color: mobileColors.brand,
    },
    headerAction: {
      ...mobileTextWeighted("body", "semibold"),
      color: mobileColors.brand,
    },
    linkLabelSlot: {
      flex: 1,
      minWidth: 0,
      alignItems: "flex-start",
    },
    linkLabel: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      color: mobileColors.textPrimary,
    },
  });
