import { useMemo } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import { useAnimatedCount } from "../../../shared/motion/useAnimatedCount";
import type { MobileDashboardResponse } from "@dubgrid/contracts";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { Pressable } from "../../../shared/components/Pressable";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileRadii,
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { createToneTextColors } from "../lib/tone-text";
import { CoverageSectionRow } from "./CoverageSectionRow";
import { DashboardCard } from "./DashboardCard";
import {
  DASHBOARD_CARD_PREVIEW_LIMIT,
  DashboardRowList,
  hasMoreDashboardRows,
} from "./DashboardRowList";

/**
 * A secondary figure under the coverage meter: the number in its tone's
 * colour, the label beneath, a chevron when it opens something.
 */
function MetricStat({
  label,
  value,
  tone,
  onPress,
}: {
  label: string;
  /** Null when there is nothing to count yet; the figure reads as a dash. */
  value: number | null;
  /** Colours the figure only when it is non-zero; a zero is plain, not green. */
  tone: "warning" | "danger";
  onPress?: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const toneColors = useMemo(() => createToneTextColors(mobileColors), [mobileColors]);
  const color = value != null && value > 0 ? toneColors[tone] : mobileColors.textPrimary;
  const displayedValue = useAnimatedCount(value ?? 0);

  return (
    <Pressable
      accessibilityLabel={value == null ? `${label}, not published yet` : `${value} ${label}`}
      accessibilityRole={onPress ? "button" : undefined}
      android_ripple={onPress ? { color: mobileColors.rippleNeutral } : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.stat, pressed && onPress && styles.statPressed]}
    >
      <View style={styles.statFigureRow}>
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.statValue, { color }]}>
          {value == null ? "-" : displayedValue}
        </Text>
        {onPress ? (
          <Ionicons color={mobileColors.textMuted} name="chevron-forward" size={14} />
        ) : null}
      </View>
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} numberOfLines={1} style={styles.statLabel}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * The coverage card: the period's coverage broken down by focus area, and
 * at the foot the two counts that need a hand. The period's one big figure
 * and its meter are Home's header, just above (owner, 2026-12-01). One card for all of it; a second "Coverage by wings" card
 * said the same thing twice, and "See all" opens the full breakdown, but
 * only while there are more focus areas than the card previews.
 *
 * A null percentage means there is nothing to measure. For a period not
 * published yet the card says so in place of the meter, as the open shifts
 * card does, and the open-gap count reads as a dash; with no coverage
 * requirements the card asks for them in place of both. A figure in either
 * case would read as fully staffed rather than as nothing to measure.
 */
export function DashboardHeroCard({
  metrics,
  sections = [],
  onOpenCoverage,
  onOpenGaps,
  onOpenApprovals,
  showPendingApprovals = true,
}: {
  metrics: MobileDashboardResponse["metrics"];
  /** Per-focus-area coverage; the card previews the first three. */
  sections?: MobileDashboardResponse["coverageBySection"];
  onOpenCoverage?: () => void;
  onOpenGaps?: () => void;
  onOpenApprovals?: () => void;
  /** False for an admin who can't approve requests; web drops the figure for them too. */
  showPendingApprovals?: boolean;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const coverage = metrics.coveragePct;
  const coverageWindow = metrics.coverageWindow ?? "published";
  const unpublished = coverageWindow === "unpublished";
  const configured = coverage != null;
  const showGaps = configured || unpublished;
  // The figure and its meter live in Home's header above this card, so a
  // configured, fully published period opens straight on its breakdown.
  const hasLead = unpublished || !configured || coverageWindow === "partial";
  const leadsWithBreakdown = !hasLead && sections.length > 0;
  const leadsWithStats = !hasLead && sections.length === 0;

  return (
    <DashboardCard
      title="Coverage"
      onOpen={hasMoreDashboardRows(sections.length) ? onOpenCoverage : undefined}
    >
      {unpublished ? (
        <EmptyStateCard
          body="Coverage and open shifts show here once this period is published."
          compact
          title="Not published yet"
        />
      ) : !configured ? (
        <EmptyStateCard
          body="Set how many people each shift needs in Settings on the web."
          compact
          title="Set staffing needs"
        />
      ) : coverageWindow === "partial" ? (
        // Home's header carries the figure, but not that it counts only the
        // published dates.
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.partialNote}>
          Counts the published dates only.
        </Text>
      ) : null}
      {sections.length > 0 ? (
        <View style={[styles.breakdown, leadsWithBreakdown && styles.firstSection]}>
          <DashboardRowList
            items={sections}
            keyExtractor={(section) => String(section.focusAreaId)}
            limit={DASHBOARD_CARD_PREVIEW_LIMIT}
            renderItem={(section) => <CoverageSectionRow section={section} />}
          />
        </View>
      ) : null}
      {showGaps || showPendingApprovals ? (
        <View style={[styles.statRow, leadsWithStats && styles.firstSection]}>
          {showGaps ? (
            <MetricStat
              label={!unpublished && metrics.openGapCount === 1 ? "open gap" : "open gaps"}
              onPress={!unpublished && metrics.openGapCount > 0 ? onOpenGaps : undefined}
              tone="danger"
              value={unpublished ? null : metrics.openGapCount}
            />
          ) : null}
          {showGaps && showPendingApprovals ? <View style={styles.statDivider} /> : null}
          {showPendingApprovals ? (
            <MetricStat
              label={metrics.pendingApprovalsCount === 1 ? "pending approval" : "pending approvals"}
              onPress={metrics.pendingApprovalsCount > 0 ? onOpenApprovals : undefined}
              tone="warning"
              value={metrics.pendingApprovalsCount}
            />
          ) : null}
        </View>
      ) : null}
    </DashboardCard>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    partialNote: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
    // The section that opens the card needs no hairline under the title.
    firstSection: {
      borderTopWidth: 0,
      paddingTop: 0,
    },
    // A hairline above the stats so they read as the card's closing section
    // rather than another line of it.
    statRow: {
      flexDirection: "row",
      alignItems: "stretch",
      gap: mobileSpace.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: mobileColors.borderSubtle,
      paddingTop: mobileSpace.lg,
    },
    stat: {
      flex: 1,
      alignItems: "center",
      gap: mobileSpace.xs,
      borderRadius: mobileRadii.control,
      marginVertical: -mobileSpace.xs,
      paddingVertical: mobileSpace.xs,
    },
    statPressed: {
      backgroundColor: mobileColors.selectedRowBg,
    },
    statFigureRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: mobileSpace.xs,
    },
    statValue: {
      ...mobileText.title,
    },
    statLabel: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
      textAlign: "center",
    },
    statDivider: {
      width: StyleSheet.hairlineWidth,
      backgroundColor: mobileColors.borderSubtle,
    },
    // The rows carry their own vertical padding, so the section only pads
    // the first row off the hairline and gives back part of the last row's
    // padding, leaving the stats' hairline 16pt below the last row's text.
    breakdown: {
      paddingTop: mobileSpace.xs,
      marginBottom: -mobileSpace.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: mobileColors.borderSubtle,
    },
  });
