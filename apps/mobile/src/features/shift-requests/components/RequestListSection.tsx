import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import {
  CALM_PILL_HEIGHT,
  CALM_PILL_ICON_SIZE,
  CalmPill,
} from "../../calm-home/components/CalmPill";
import { calmPillTone } from "../../calm-home/lib/scene";
import { FitText } from "../../../shared/components/FitText";
import { getScreenGutter } from "../../../shared/components/screen-layout";
import { useScreenVisibleBottom } from "../../../shared/components/ScreenVisibleBottom";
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
  mobileElevation,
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
  /** How many it holds in all, given when more than it shows; "25+" when unknown. */
  count?: number | string;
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

/**
 * Room the page leaves under its content so its last row scrolls clear of
 * Past requests, which sits where Home's calm pill does.
 */
export const PAST_REQUESTS_PILL_CLEARANCE =
  CALM_PILL_HEIGHT + 2 * mobileSpace.md - mobileSpace["2xl"];

/**
 * Past requests: Liquid Glass at the page's very foot, just above the tab bar,
 * as Home's calm pill is, while the page scrolls under it (owner, 2026-12-20).
 * Drawn in a `Screen`'s overlay, which knows where its visible area ends.
 */
export function PastRequestsPill({ onPress }: { onPress: () => void }) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const tone = useMemo(
    () => calmPillTone([mobileColors.background], isDark),
    [mobileColors.background, isDark],
  );
  const visibleBottom = useScreenVisibleBottom();
  const layer = useRef<View>(null);
  const [layerTop, setLayerTop] = useState<number | null>(null);
  const top =
    visibleBottom === null || layerTop === null
      ? null
      : visibleBottom + mobileSpace["2xl"] - mobileSpace.md - CALM_PILL_HEIGHT - layerTop;

  return (
    <View
      ref={layer}
      onLayout={() => layer.current?.measureInWindow((_x, y) => setLayerTop(y))}
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
    >
      {/* Unseen until measured, so it never shows anywhere but the foot. */}
      <View
        pointerEvents={top === null ? "none" : "box-none"}
        style={[pillStyles.place, top === null ? pillStyles.unplaced : { top }]}
      >
        <CalmPill
          icon={(color) => (
            <MaterialIcons color={color} name="history" size={CALM_PILL_ICON_SIZE + 2} />
          )}
          label="Past requests"
          lift={mobileElevation("card", isDark)}
          tone={tone}
          onPress={onPress}
        />
      </View>
    </View>
  );
}

const pillStyles = StyleSheet.create({
  place: {
    position: "absolute",
    left: getScreenGutter(),
    right: getScreenGutter(),
  },
  unplaced: {
    bottom: 0,
    opacity: 0,
  },
});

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
      ...mobileElevation("card", isDark),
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
  });
