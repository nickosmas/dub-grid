import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import {
  SkeletonCircle,
  SkeletonGroup,
  SkeletonIcon,
  SkeletonLine,
  SkeletonPill,
  skeletonRows,
  useSkeletonFillCount,
} from "../../../shared/components/skeleton";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileControl,
  mobileSpacing,
  type MobileColors,
  mobileSpace,
} from "../../../shared/theme/tokens";
import {
  createStyles as createShiftDetailStyles,
  SHIFTMATE_ROW_MIN_HEIGHT,
} from "../screens/shiftDetailScreenStyles";
import { SCHEDULE_DATE_TILE_FRAME } from "./ScheduleDateTile";

/**
 * A single shift's detail page.
 *
 * Shiftmate rows are part of this placeholder rather than a second skeleton
 * that appeared after the card resolved: the screen now waits on the team
 * schedule too, so there is one skeleton and one swap.
 */
export function ShiftDetailSkeleton({
  infoRows = 2,
  shiftmates,
  showActions = true,
  showDateTile = false,
  showShiftmates = true,
}: {
  infoRows?: number;
  /** Defaults to enough rows to reach the bottom of the screen under the card. */
  shiftmates?: number;
  /** Drop and Swap exist on the viewer's own shift only. */
  showActions?: boolean;
  /** Only a split's pane has it; the page's header names the day. */
  showDateTile?: boolean;
  /** "Working with" needs the team schedule permission. */
  showShiftmates?: boolean;
}) {
  // Reserved for the header, the card and the section title above the list.
  const fillShiftmates = useSkeletonFillCount(SHIFTMATE_ROW_MIN_HEIGHT, 470);
  const shiftmateCount = shiftmates ?? fillShiftmates;
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const detailStyles = useMemo(
    () => createShiftDetailStyles(mobileColors, isDark),
    [mobileColors, isDark],
  );
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <SkeletonGroup style={styles.page}>
      <View style={detailStyles.shiftDetailCard}>
        <View style={detailStyles.detailSummaryRow}>
          <View style={detailStyles.detailSummaryContent}>
            {/* The card as it renders: the shift name alone at heroMetric
                (its subtitle is a teammate's name, shown only on their
                shift), then each info row's label over its value beside its
                icon. */}
            <View style={detailStyles.detailHeroHeader}>
              <View style={detailStyles.detailHeroCopy}>
                <SkeletonLine variant="heroMetric" width="56%" />
              </View>
            </View>
            <View style={styles.facts}>
              {skeletonRows(infoRows, (index) => (
                <View key={`detail-info-${index}`} style={styles.fact}>
                  <SkeletonIcon />
                  <View style={styles.factCopy}>
                    <SkeletonLine variant="label" width={index === 0 ? 64 : 76} />
                    <SkeletonLine
                      variant={index === 0 ? "rowTitle" : "body"}
                      width={index === 0 ? "62%" : "44%"}
                    />
                  </View>
                </View>
              ))}
            </View>
          </View>
          {showDateTile ? (
            <View style={styles.dateTile}>
              <SkeletonLine variant="label" width={28} />
              <SkeletonLine variant="heroMetric" width={24} />
            </View>
          ) : null}
        </View>
        {showActions ? (
          <View style={detailStyles.detailActionsRow}>
            <SkeletonPill height={mobileControl.md} style={styles.action} />
            <SkeletonPill height={mobileControl.md} style={styles.action} />
          </View>
        ) : null}
      </View>

      {showShiftmates ? (
        <View style={detailStyles.sectionBlock}>
          <SkeletonLine variant="screenTitle" width="48%" />
          <View style={detailStyles.shiftmatesList}>
            {skeletonRows(shiftmateCount, (index) => (
              <View key={`shiftmate-skeleton-${index}`} style={detailStyles.shiftmateRow}>
                <SkeletonCircle size={42} />
                <View
                  style={[
                    detailStyles.shiftmateContent,
                    index > 0 ? detailStyles.shiftmateRowBorder : null,
                  ]}
                >
                  <SkeletonLine variant="rowTitle" width={index % 2 === 0 ? "54%" : "42%"} />
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </SkeletonGroup>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    page: {
      gap: mobileSpacing.sectionGap,
    },
    facts: {
      gap: mobileSpace.lg,
    },
    fact: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
    },
    factCopy: {
      flex: 1,
      minWidth: 0,
    },
    dateTile: {
      ...SCHEDULE_DATE_TILE_FRAME,
      borderColor: mobileColors.border,
      backgroundColor: mobileColors.surface,
    },
    action: {
      flex: 1,
    },
  });
