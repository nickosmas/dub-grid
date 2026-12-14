import { useMemo, type ReactNode } from "react";
import { View, useWindowDimensions } from "react-native";
import type { MobileScheduleEntry, MobileScheduleEntrySegment } from "@dubgrid/contracts";
import { getAvatarTone } from "@dubgrid/design-tokens";
import { Text } from "../../../shared/components/Text";
import { useMobileColors, useThemeMode } from "../../../shared/providers/ThemeModeProvider";
import { mobileBorderColorFromText, type MobileColors } from "../../../shared/theme/tokens";
import {
  getMobileScheduleEntryDisplayFocusAreaName,
  getMobileScheduleEntrySegmentFocusAreaName,
  getScheduleEntryAbsenceTypeId,
  getScheduleEntrySegmentTimeRange,
  getScheduleEntrySegments,
  getScheduleEntryTimeRange,
  getScheduleEntryTitle,
} from "../lib/schedule";
import {
  buildAbsenceChip,
  buildJobChip,
  hasMentoredSegments,
  type JobChip,
} from "../lib/scheduleScreenChips";
import { getInitials, isGeneralDetailSegment } from "../lib/shiftDetailHelpers";
import { createStyles } from "../screens/shiftDetailScreenStyles";

export type EyebrowDisplay = "inside" | "outside";

export function getEntryJobChip(
  mobileColors: MobileColors,
  isDark: boolean,
  entry: MobileScheduleEntry,
): JobChip | null {
  if (getScheduleEntryAbsenceTypeId(entry) != null) {
    return buildAbsenceChip(mobileColors, isDark, getScheduleEntryTitle(entry), entry.presentation);
  }

  const primarySegment = getScheduleEntrySegments(entry)[0] ?? null;

  if (isGeneralDetailSegment(primarySegment)) {
    return null;
  }

  const segment = getScheduleEntrySegments(entry).find((item) => item.jobName) ?? null;
  const label = segment?.jobName?.trim() ?? "";

  if (!label) {
    return null;
  }

  return buildJobChip(mobileColors, isDark, label, segment);
}

export function buildSegmentJobChip(
  mobileColors: MobileColors,
  isDark: boolean,
  segment: MobileScheduleEntrySegment,
): JobChip | null {
  if (isGeneralDetailSegment(segment)) {
    return null;
  }

  const label = segment.jobName?.trim() ?? "";

  if (!label) {
    return null;
  }

  return buildJobChip(mobileColors, isDark, label, segment);
}

export function MentoredPill() {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <View accessibilityLabel="Mentored assignment" style={styles.mentoredPill}>
      <Text fit="compact" style={styles.mentoredPillText}>
        Mentored
      </Text>
    </View>
  );
}

export function DetailJobPill({
  chip,
  eyebrowDisplay = "inside",
  isMentored = false,
  prominent = false,
}: {
  chip: JobChip | null;
  eyebrowDisplay?: EyebrowDisplay;
  isMentored?: boolean;
  prominent?: boolean;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  if (!chip) {
    return isMentored ? <MentoredPill /> : null;
  }

  const accessibilityLabel = chip.eyebrowLabel
    ? `${chip.eyebrowLabel} ${chip.label}${isMentored ? " mentored assignment" : ""}`
    : `Job ${chip.label}${isMentored ? " mentored assignment" : ""}`;
  const shouldRenderEyebrowInsidePill = eyebrowDisplay === "inside" && chip.eyebrowLabel;
  const shouldRenderSingleLinePill = !chip.eyebrowLabel || eyebrowDisplay === "outside";
  const chipBorderColor =
    chip.kind === "general" ? mobileBorderColorFromText(chip.textColor) : chip.borderColor;

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.detailJobChip,
        prominent && styles.detailHeaderNameChip,
        {
          backgroundColor: chip.backgroundColor,
          borderColor: chipBorderColor,
        },
      ]}
    >
      {shouldRenderSingleLinePill ? (
        <View style={styles.detailJobChipInlineTextRow}>
          <Text
            fit="compact"
            style={[
              styles.detailJobChipText,
              prominent && styles.detailHeroTitle,
              prominent && styles.detailHeaderName,
              { color: chip.textColor },
            ]}
          >
            {chip.label}
          </Text>
          {isMentored ? (
            <Text
              fit="compact"
              style={[styles.detailJobChipMentoredInlineText, { color: chip.textColor }]}
            >
              (Mentored)
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.detailJobChipTextStack}>
          {shouldRenderEyebrowInsidePill ? (
            <Text
              fit="compact"
              style={[styles.detailJobChipEyebrowText, { color: chip.textColor }]}
            >
              {chip.eyebrowLabel}
            </Text>
          ) : null}
          <Text fit="compact" style={[styles.detailJobChipValueText, { color: chip.textColor }]}>
            {chip.label}
            {isMentored ? (
              <Text style={[styles.detailJobChipMentoredText, { color: chip.textColor }]}>
                {" "}
                (Mentored)
              </Text>
            ) : null}
          </Text>
        </View>
      )}
    </View>
  );
}

export function ShiftmateRow({
  entry,
  groupFocusAreaName,
  groupTimeRange,
  isFirst,
  linkedEmployeeId,
  matchedSegment,
  renderSegmentList,
}: {
  entry: MobileScheduleEntry;
  groupFocusAreaName: string | null;
  groupTimeRange: string | null;
  isFirst: boolean;
  linkedEmployeeId: string | null;
  matchedSegment?: MobileScheduleEntrySegment | null;
  /** A split shift's own lines under the name; shift detail draws them. */
  renderSegmentList?: (entry: MobileScheduleEntry) => ReactNode;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { resolvedTheme } = useThemeMode();
  const stackJobPill = useWindowDimensions().fontScale > 1;
  const avatarTone = getAvatarTone(
    entry.employeeId,
    resolvedTheme === "dark",
    entry.employeeAvatarColor,
  );
  const displayName = entry.employeeId === linkedEmployeeId ? "You" : entry.employeeName;
  const jobChip = matchedSegment
    ? buildSegmentJobChip(mobileColors, resolvedTheme === "dark", matchedSegment)
    : getEntryJobChip(mobileColors, resolvedTheme === "dark", entry);
  const entryTimeRange = matchedSegment
    ? getScheduleEntrySegmentTimeRange(matchedSegment)
    : getScheduleEntryTimeRange(entry);
  const entryFocusAreaName = matchedSegment
    ? getMobileScheduleEntrySegmentFocusAreaName(entry, matchedSegment)
    : getMobileScheduleEntryDisplayFocusAreaName(entry);
  const segments = getScheduleEntrySegments(entry);
  const shouldShowSegments = !matchedSegment && segments.length > 1;
  const isMentored = matchedSegment
    ? matchedSegment.isMentored === true
    : hasMentoredSegments(segments);
  const metaItems = [
    entryFocusAreaName && entryFocusAreaName !== groupFocusAreaName ? entryFocusAreaName : null,
    entryTimeRange && entryTimeRange !== groupTimeRange ? entryTimeRange : null,
  ].filter(Boolean);

  return (
    <View style={[styles.shiftmateRow, !isFirst && styles.shiftmateRowBorder]}>
      <View
        style={[
          styles.shiftmateAvatar,
          {
            backgroundColor: avatarTone.backgroundColor,
            borderColor: avatarTone.borderColor,
          },
        ]}
      >
        <Text fit="fixed" style={[styles.shiftmateAvatarText, { color: avatarTone.textColor }]}>
          {getInitials(entry.employeeName)}
        </Text>
      </View>
      <View style={styles.shiftmateContent}>
        {/* At a raised text size the pill moves under the name, the same
            way the Schedule tab's team rows do, so neither squeezes the other. */}
        <View style={[styles.shiftmateHeader, stackJobPill && styles.shiftmateHeaderStacked]}>
          <Text style={styles.shiftmateName}>{displayName}</Text>
          {jobChip || isMentored ? (
            <View style={[styles.shiftmateChipRow, stackJobPill && styles.shiftmateChipRowStacked]}>
              <DetailJobPill chip={jobChip} eyebrowDisplay="outside" isMentored={isMentored} />
            </View>
          ) : null}
        </View>
        {shouldShowSegments && renderSegmentList ? (
          renderSegmentList(entry)
        ) : metaItems.length > 0 ? (
          <Text style={styles.shiftmateMeta}>{metaItems.join(" · ")}</Text>
        ) : null}
      </View>
    </View>
  );
}
