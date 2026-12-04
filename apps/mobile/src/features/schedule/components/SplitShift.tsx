import { Fragment, useMemo, type ReactNode } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, View } from "react-native";
import { FitText } from "../../../shared/components/FitText";
import { Text } from "../../../shared/components/Text";
import { Chip } from "../../../shared/components/Chip";
import type { MobileScheduleEntrySegment } from "@dubgrid/contracts";
import { getScheduleEntrySegmentTimeRange, getSplitShiftBadgeLabel } from "../lib/schedule";
import { HERO_INVERSE_CHIP_FILL } from "../lib/heroCardTheme";
import {
  mobileOnAccent,
  mobileRadii,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
  mobileSpace,
} from "../../../shared/theme/tokens";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";

type SplitShiftVariant = "compact" | "hero" | "detail" | "supporting";
const SPLIT_SHIFT_DIVIDER_DASHES = Array.from({ length: 18 });

/**
 * The "also on another shift" tag. Off the hero it is the shared `Chip`, so it
 * sits beside a change chip or a role pill as one family rather than a third
 * bordered box; `inverse` keeps the hero gradient's translucent version.
 */
export function SplitShiftBadge({
  count,
  inverse = false,
  label: customLabel,
}: {
  count: number;
  inverse?: boolean;
  label?: string | null;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const label = customLabel ?? getSplitShiftBadgeLabel(count);
  if (!label) {
    return null;
  }

  const accessibilityLabel = customLabel ? label : `Multiple shifts, ${label}`;

  if (!inverse) {
    return (
      <Chip accessibilityLabel={accessibilityLabel} icon="layers-outline" tone="brand">
        {label}
      </Chip>
    );
  }

  return (
    <View accessibilityLabel={accessibilityLabel} style={[styles.badge, styles.badgeInverse]}>
      <Ionicons color={mobileColors.textInverse} name="layers-outline" size={15} />
      <Text fit="compact" style={[styles.badgeText, styles.badgeTextInverse]}>
        {label}
      </Text>
    </View>
  );
}

export function SplitShiftSegmentList({
  dashedDividers = false,
  getSegmentTimingLabel,
  getSegmentStatusLabel,
  inverse = false,
  leadingDivider = false,
  renderSegmentChip,
  renderSegmentFooter,
  segmentLabelTotalCount,
  segments,
  showWhenSingle = false,
  suppressCountAccessibilityLabel = false,
  variant,
}: {
  dashedDividers?: boolean;
  getSegmentTimingLabel?: (segment: MobileScheduleEntrySegment, index: number) => string | null;
  getSegmentStatusLabel?: (segment: MobileScheduleEntrySegment, index: number) => string | null;
  inverse?: boolean;
  leadingDivider?: boolean;
  renderSegmentChip?: (segment: MobileScheduleEntrySegment, index: number) => ReactNode;
  /** Under a shift's own lines, such as the bar of a shift partly called off. */
  renderSegmentFooter?: (segment: MobileScheduleEntrySegment, index: number) => ReactNode;
  segmentLabelTotalCount?: number;
  segments: ReadonlyArray<MobileScheduleEntrySegment>;
  showWhenSingle?: boolean;
  suppressCountAccessibilityLabel?: boolean;
  variant: SplitShiftVariant;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  if (segments.length <= 1 && !showWhenSingle) {
    return null;
  }

  const isHero = variant === "hero";
  const isDetail = variant === "detail";
  const isSupporting = variant === "supporting";
  const segmentCount = segments.length;
  const labelTotalCount = segmentLabelTotalCount ?? segmentCount;

  return (
    <View
      accessibilityLabel={
        labelTotalCount > 1 && !suppressCountAccessibilityLabel
          ? `Multiple shifts with ${labelTotalCount} shifts`
          : undefined
      }
      style={[
        styles.segmentList,
        isHero && styles.segmentListHero,
        isDetail && styles.segmentListDetail,
      ]}
    >
      {leadingDivider && dashedDividers ? <SplitShiftDashedDivider inverse={inverse} /> : null}
      {segments.map((segment, index) => {
        const title = segment.shiftName?.trim() || segment.label?.trim() || "Shift";
        const timeRange = getScheduleEntrySegmentTimeRange(segment);
        const timingLabel = getSegmentTimingLabel?.(segment, index) ?? null;
        const statusLabel = getSegmentStatusLabel?.(segment, index) ?? null;
        const chip = renderSegmentChip?.(segment, index) ?? null;
        const heroCaption = getHeroSegmentCaption(segment);
        const focusAreaName =
          segment.shiftId === null ? null : segment.displayFocusAreaName?.trim() || null;
        const metaIconColor = inverse ? mobileOnAccent.secondary : mobileColors.textMuted;
        const hasDivider = index > 0;

        return (
          <Fragment
            key={`${title}-${segment.startTime ?? "none"}-${segment.endTime ?? "none"}-${index}`}
          >
            {hasDivider && dashedDividers ? <SplitShiftDashedDivider inverse={inverse} /> : null}
            <View
              style={[
                styles.segmentBlock,
                isHero && styles.segmentBlockHero,
                isDetail && styles.segmentBlockDetail,
                isSupporting && styles.segmentBlockSupporting,
                hasDivider &&
                  !dashedDividers &&
                  (isHero ? styles.segmentDividerHero : styles.segmentDivider),
              ]}
            >
              {isHero ? (
                <View style={styles.segmentHeroBody}>
                  <View style={styles.segmentHeroShiftGroup}>
                    <View style={styles.segmentHeroTitleRow}>
                      {/* Two lines rather than shrink-to-fit: with a raised text
                          size the shrink undid the reader's setting and left a
                          shift name tiny beside its badge. */}
                      <Text
                        numberOfLines={2}
                        style={[
                          styles.segmentHeroPrimaryText,
                          styles.segmentHeroTitleText,
                          inverse && styles.segmentHeroPrimaryTextInverse,
                        ]}
                      >
                        {title}
                      </Text>
                      {statusLabel ? (
                        <SplitShiftBadge
                          count={labelTotalCount}
                          inverse={inverse}
                          label={statusLabel}
                        />
                      ) : null}
                    </View>
                    {chip ? <View style={styles.segmentHeroChipRow}>{chip}</View> : null}
                    {!chip && heroCaption ? (
                      <Text
                        numberOfLines={2}
                        style={[
                          styles.segmentHeroCaptionText,
                          inverse && styles.segmentHeroCaptionTextInverse,
                        ]}
                      >
                        {heroCaption}
                      </Text>
                    ) : null}
                  </View>
                  {focusAreaName || timeRange || timingLabel ? (
                    <View style={styles.segmentHeroContextGroup}>
                      {focusAreaName ? (
                        <View style={styles.segmentHeroFocusRow}>
                          <Ionicons color={metaIconColor} name="location-outline" size={16} />
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.segmentHeroCaptionText,
                              inverse && styles.segmentHeroCaptionTextInverse,
                            ]}
                          >
                            {focusAreaName}
                          </Text>
                        </View>
                      ) : null}
                      {timeRange || timingLabel ? (
                        <View style={styles.segmentHeroTimingRow}>
                          {timeRange ? (
                            <Ionicons color={metaIconColor} name="time-outline" size={16} />
                          ) : null}
                          {timeRange ? (
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.segmentHeroCaptionText,
                                inverse && styles.segmentHeroCaptionTextInverse,
                              ]}
                            >
                              {timeRange}
                            </Text>
                          ) : null}
                          {timingLabel ? (
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.segmentHeroCaptionText,
                                styles.segmentHeroTimingText,
                                styles.segmentHeroTimingLabel,
                                inverse && styles.segmentHeroCaptionTextInverse,
                              ]}
                            >
                              {timingLabel}
                            </Text>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ) : (
                <>
                  <View style={styles.segmentShiftGroup}>
                    <View style={styles.segmentTitleRow}>
                      <Text
                        numberOfLines={2}
                        style={[
                          styles.segmentTitle,
                          styles.segmentTitleMain,
                          inverse && styles.segmentTitleInverse,
                          isDetail && styles.segmentTitleDetail,
                          isSupporting && styles.segmentTitleSupporting,
                        ]}
                      >
                        {title}
                      </Text>
                      {statusLabel ? (
                        <SplitShiftBadge count={labelTotalCount} label={statusLabel} />
                      ) : null}
                    </View>
                    {chip ? <View style={styles.segmentChipRow}>{chip}</View> : null}
                  </View>
                  {focusAreaName || timeRange || timingLabel ? (
                    <View style={styles.segmentContextGroup}>
                      {focusAreaName ? (
                        <View style={styles.segmentFocusRow}>
                          <Ionicons color={metaIconColor} name="location-outline" size={16} />
                          <Text
                            style={[
                              styles.segmentMeta,
                              isDetail && styles.segmentAreaDetail,
                              inverse && styles.segmentMetaInverse,
                            ]}
                          >
                            {focusAreaName}
                          </Text>
                        </View>
                      ) : null}
                      {timeRange || timingLabel ? (
                        <View style={styles.segmentTimingRow}>
                          {timeRange ? (
                            <>
                              <Ionicons color={metaIconColor} name="time-outline" size={16} />
                              <FitText
                                align="start"
                                style={[
                                  styles.segmentMeta,
                                  isDetail && styles.segmentTimeDetail,
                                  inverse && styles.segmentMetaInverse,
                                ]}
                              >
                                {timeRange}
                              </FitText>
                            </>
                          ) : null}
                          {timingLabel ? (
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.segmentTiming,
                                isDetail && styles.segmentTimingDetail,
                                inverse && styles.segmentTimingInverse,
                              ]}
                            >
                              {timingLabel}
                            </Text>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </>
              )}
              {renderSegmentFooter?.(segment, index) ?? null}
            </View>
          </Fragment>
        );
      })}
    </View>
  );
}

function getHeroSegmentCaption(segment: MobileScheduleEntrySegment): string | null {
  const role = segment.jobName?.trim();
  const fallback = segment.shiftId !== null ? segment.displayFocusAreaName?.trim() : null;
  const baseCaption = role || fallback;

  if (segment.isMentored) {
    return baseCaption ? `${baseCaption} (Mentored)` : "Mentored";
  }

  return baseCaption || null;
}

function SplitShiftDashedDivider({ inverse }: { inverse: boolean }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  return (
    <View
      pointerEvents="none"
      style={styles.segmentDashedDivider}
      testID="split-shift-dashed-divider"
    >
      {SPLIT_SHIFT_DIVIDER_DASHES.map((_, index) => (
        <View
          key={index}
          style={[
            styles.segmentDashedDividerSegment,
            inverse && styles.segmentDashedDividerSegmentInverse,
          ]}
        />
      ))}
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    badge: {
      alignSelf: "flex-start",
      alignItems: "center",
      borderRadius: mobileRadii.pill,
      flexDirection: "row",
      gap: mobileSpace.xs,
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.xs,
    },
    badgeInverse: {
      backgroundColor: HERO_INVERSE_CHIP_FILL,
    },
    badgeText: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.brand,
      textTransform: "none",
    },
    badgeTextInverse: {
      color: mobileColors.textInverse,
    },
    segmentList: {
      gap: mobileSpace.md,
    },
    segmentListHero: {
      gap: 12,
    },
    segmentListDetail: {
      width: "100%",
      gap: 12,
    },
    segmentBlock: {
      gap: mobileSpace.xs,
    },
    segmentBlockHero: {
      gap: mobileSpace.sm,
      width: "100%",
    },
    // Each shift of the day under a dashed rule in the one card, as the
    // "Shift detail" canvas draws it, not boxed apart.
    segmentBlockDetail: {
      width: "100%",
      gap: 12,
    },
    segmentBlockSupporting: {
      gap: 4,
    },
    segmentDivider: {
      borderTopColor: mobileColors.borderSubtle,
      borderTopWidth: 1,
      paddingTop: mobileSpace.md,
    },
    segmentDividerHero: {
      borderTopColor: mobileOnAccent.hairline,
      borderTopWidth: 1,
      paddingTop: 12,
    },
    segmentDashedDivider: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    segmentDashedDividerSegment: {
      flex: 1,
      height: 1,
      borderRadius: 999,
      backgroundColor: mobileColors.borderSubtle,
    },
    segmentDashedDividerSegmentInverse: {
      backgroundColor: mobileOnAccent.fill,
    },
    segmentHeroBody: {
      width: "100%",
      gap: mobileSpace.md,
    },
    segmentHeroShiftGroup: {
      gap: 4,
    },
    segmentHeroTitleRow: {
      width: "100%",
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
    },
    segmentHeroTitleText: {
      flexShrink: 1,
      minWidth: 0,
    },
    segmentHeroChipRow: {
      alignItems: "flex-start",
    },
    segmentHeroFocusRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
    },
    segmentHeroContextGroup: {
      gap: 8,
    },
    segmentHeroTimingRow: {
      width: "100%",
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    segmentHeroTimingText: {
      ...mobileTextWeighted("meta", "bold"),
    },
    segmentHeroTimingLabel: {
      marginLeft: "auto",
      textAlign: "right",
    },
    segmentHeroPrimaryText: {
      // The hero's later segments name a shift just like its 24px headline, so
      // they sit a step under it rather than down at section-title size.
      ...mobileText.screenTitle,
      color: mobileColors.textPrimary,
    },
    segmentHeroPrimaryTextInverse: {
      color: mobileColors.textInverse,
    },
    segmentHeroCaptionText: {
      ...mobileTextWeighted("body", "medium"),
      color: mobileColors.textMuted,
    },
    segmentHeroCaptionTextInverse: {
      color: mobileOnAccent.secondary,
    },
    segmentEyebrow: {
      ...mobileText.meta,
      color: mobileColors.brand,
    },
    segmentTitle: {
      ...mobileText.rowTitle,
      color: mobileColors.textPrimary,
    },
    segmentShiftGroup: {
      gap: 4,
    },
    segmentTitleRow: {
      width: "100%",
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    segmentTitleMain: {
      flexShrink: 1,
      minWidth: 0,
    },
    segmentTimingRow: {
      width: "100%",
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    segmentFocusRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
    },
    segmentContextGroup: {
      gap: 8,
    },
    segmentTitleDetail: {
      ...mobileTextWeighted("sectionTitle", "bold"),
    },
    segmentTitleInverse: {
      color: mobileColors.textInverse,
    },
    segmentTitleSupporting: {
      ...mobileTextWeighted("meta", "bold"),
      color: mobileColors.textSecondary,
    },
    segmentMeta: {
      ...mobileTextWeighted("meta", "medium"),
      color: mobileColors.textMuted,
    },
    segmentMetaInverse: {
      color: mobileOnAccent.secondary,
    },
    segmentTiming: {
      ...mobileTextWeighted("meta", "bold"),
      color: mobileColors.brand,
    },
    segmentAreaDetail: {
      ...mobileTextWeighted("body", "medium"),
      color: mobileColors.textPrimary,
    },
    segmentTimeDetail: {
      ...mobileTextWeighted("body", "bold"),
      color: mobileColors.textPrimary,
    },
    segmentTimingDetail: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.textSecondary,
      marginLeft: "auto",
      textAlign: "right",
    },
    segmentTimingInverse: {
      color: mobileColors.textInverse,
    },
    segmentChipRow: {
      alignItems: "flex-start",
    },
  });
