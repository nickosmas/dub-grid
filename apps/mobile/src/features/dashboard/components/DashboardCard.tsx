import { useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { SectionHeading } from "../../../shared/components/SectionHeading";
import { WashInk, WashInkOff } from "../../../shared/layout/WashInk";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileHomeGlass,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";

/**
 * A dashboard section as a grouped list draws one: a title (followed by a
 * chevron when it opens a fuller screen) over a flat card on the grouped
 * page. The figures inside are the content, and an optional sentence closes
 * the card under a hairline.
 *
 * `surface={false}` keeps the header and drops the box, for content that is
 * already made of its own shapes (the schedule's shift pills) and would only
 * be boxed twice.
 *
 * A card that shows part of its list ends in a row saying how much
 * ("3 of 7 short shifts") with See all (owner, 2026-12-16), so nobody takes
 * the preview for the whole list. The title and its chevron still open it.
 */
export function DashboardCard({
  title,
  onOpen,
  summary,
  surface = true,
  count,
  more,
  children,
}: {
  title: string;
  /** A quiet count at the heading's trailing edge: "3", "4 staff". */
  count?: string;
  /** Opens the full screen behind the card; renders the title as a link with a chevron. */
  onOpen?: () => void;
  /** A one-sentence reading of the card's figures, under a hairline at the bottom. */
  summary?: string;
  /** `false` lays the children straight on the page under the header. */
  surface?: boolean;
  /** The card holds rows back: what it shows out of how many, and where See all goes. */
  more?: { label: string; onPress: () => void };
  children: ReactNode;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <View style={styles.group}>
      <View style={styles.heading}>
        <SectionHeading
          accessory={
            count ? (
              <WashInk initial="light">
                {(tone) => (
                  <Text
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                    numberOfLines={1}
                    style={[styles.count, tone === "blue" ? styles.countOnBlue : null]}
                  >
                    {count}
                  </Text>
                )}
              </WashInk>
            ) : undefined
          }
          onOpen={onOpen}
          title={title}
          titleStyle={styles.title}
        />
      </View>
      {surface ? (
        <View style={styles.surface}>
          {/* The card's own ground: nothing on it follows Home's wash. */}
          <WashInkOff>
            <View style={styles.body}>{children}</View>
          </WashInkOff>
          {summary ? (
            <View style={styles.summary}>
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.summaryText}>
                {summary}
              </Text>
            </View>
          ) : null}
          {more ? (
            <WashInkOff>
              <PressableRow
                accessibilityLabel={`See all, ${more.label}`}
                onPress={more.onPress}
                style={styles.more}
              >
                <Text
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                  numberOfLines={1}
                  style={styles.moreLabel}
                >
                  {more.label}
                </Text>
                <View style={styles.moreLink}>
                  <Text fit="compact" style={styles.moreLinkText}>
                    See all
                  </Text>
                  <Ionicons color={mobileColors.brand} name="chevron-forward" size={15} />
                </View>
              </PressableRow>
            </WashInkOff>
          ) : null}
        </View>
      ) : (
        <View style={styles.body}>{children}</View>
      )}
    </View>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    surface: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      // No shadow: the card separates from the grouped page by its fill, with
      // a hairline in dark mode where the two are close.
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.cardBorder,
      paddingHorizontal: mobileSpace.lg,
      paddingVertical: mobileSpace.lg,
      overflow: "hidden",
    },
    group: {
      gap: mobileSpace.sm,
    },
    // A grouped list's header starts on the rows' text line, not the card edge.
    heading: {
      paddingHorizontal: IS_NATIVE_LIST ? mobileSpace.lg : 0,
    },
    // The platforms' prominent group header (17pt semibold) on device; the
    // web build keeps the larger drawn heading.
    title: {
      ...(IS_NATIVE_LIST ? mobileText.cardTitle : mobileText.title),
      color: mobileColors.textPrimary,
    },
    body: {
      gap: mobileSpace.md,
    },
    count: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    countOnBlue: {
      color: mobileHomeGlass.textSecondary,
    },
    summary: {
      marginTop: mobileSpace.lg,
      paddingTop: mobileSpace.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: mobileColors.borderSubtle,
    },
    // Full width under a hairline, down to the card's bottom edge, so the
    // whole strip is the target.
    more: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: mobileSpace.md,
      minHeight: 48,
      marginTop: mobileSpace.md,
      marginHorizontal: -mobileSpace.lg,
      marginBottom: -mobileSpace.lg,
      paddingHorizontal: mobileSpace.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: mobileColors.borderSubtle,
    },
    moreLabel: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
      flexShrink: 1,
    },
    moreLink: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.xs,
    },
    moreLinkText: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.brand,
    },
    summaryText: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
    },
  });
