import { useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  CALM_PILL_HEIGHT,
  CALM_PILL_ICON_SIZE,
  CalmPill,
} from "../../calm-home/components/CalmPill";
import { calmPillTone } from "../../calm-home/lib/scene";
import { FitText } from "../../../shared/components/FitText";
import {
  getFootPillInset,
  getScreenGutter,
  getScreenSidePadding,
} from "../../../shared/components/screen-layout";
import { useScreenVisibleBottom } from "../../../shared/components/ScreenVisibleBottom";
import { Pressable } from "../../../shared/components/Pressable";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileListRow,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
  mobileElevation,
} from "../../../shared/theme/tokens";
import { AppIcon } from "../../../shared/components/AppIcon";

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
  plain = false,
  children,
}: {
  title: string;
  accessibilityLabel?: string;
  /** How many it holds in all, given when more than it shows; "25+" when unknown. */
  count?: number | string;
  /** A link at the header's end, such as See all. */
  action?: { label: string; accessibilityLabel?: string; onPress: () => void };
  /** Heads rows drawn straight on the page, so it starts where they do. */
  plain?: boolean;
  children: ReactNode;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <View style={styles.section}>
      <View style={[styles.header, plain && styles.headerPlain]}>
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
 * A stretch of a long list, such as Today or Next week: gray text of regular
 * weight straight on the page, so it never reads as one more row's title
 * (owner, 2026-12-21).
 */
export function RequestPeriodSection({
  title,
  count,
  children,
}: {
  title: string;
  /** Null while more of it may load. */
  count: number | null;
  children: ReactNode;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <View style={styles.period}>
      <View style={styles.periodHeader}>
        <Text accessibilityRole="header" style={styles.periodTitle}>
          {title}
        </Text>
        {count == null ? null : (
          <Text style={styles.periodCount}>{count.toLocaleString("en-US")}</Text>
        )}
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
  const visibleBottom = useScreenVisibleBottom();
  // Clear of the iPhone Duo's side column, where its tab bar stands.
  const side = getScreenSidePadding(useSafeAreaInsets(), getScreenGutter() + getFootPillInset());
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
        style={[
          pillStyles.place,
          { left: side.paddingLeft, right: side.paddingRight },
          top === null ? pillStyles.unplaced : { top },
        ]}
      >
        <PastRequestsButton onPress={onPress} />
      </View>
    </View>
  );
}

/** Past requests as the see-through pill itself, wherever its parent sets it. */
export function PastRequestsButton({ onPress }: { onPress: () => void }) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const tone = useMemo(
    () => calmPillTone([mobileColors.background], isDark),
    [mobileColors.background, isDark],
  );
  return (
    <CalmPill
      icon={(color) => <AppIcon color={color} name="history" size={CALM_PILL_ICON_SIZE + 2} />}
      label="Past requests"
      lift={mobileElevation("card", isDark)}
      tone={tone}
      onPress={onPress}
    />
  );
}

const pillStyles = StyleSheet.create({
  place: {
    position: "absolute",
  },
  unplaced: {
    bottom: 0,
    opacity: 0,
  },
});

/** A long list's own action, such as Load more: a tinted text row under its rows. */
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
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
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
  );
}

const createStyles = (mobileColors: MobileColors) =>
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
    headerPlain: {
      paddingHorizontal: 0,
    },
    period: {
      paddingBottom: mobileSpace.md,
    },
    periodHeader: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      gap: mobileSpace.sm,
      paddingTop: mobileSpace.sm,
    },
    periodTitle: {
      ...mobileTextWeighted("sectionTitle", "regular"),
      flexShrink: 1,
      color: mobileColors.textMuted,
    },
    periodCount: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    actionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
      marginHorizontal: -getScreenGutter(),
      paddingHorizontal: getScreenGutter(),
      paddingVertical: mobileListRow.paddingVertical,
    },
    actionLabel: {
      ...mobileTextWeighted("rowTitle", "regular"),
      color: mobileColors.brandText,
    },
    headerAction: {
      ...mobileTextWeighted("body", "semibold"),
      color: mobileColors.brandText,
    },
  });
