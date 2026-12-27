import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { DEFAULT_ORGANIZATION_LABELS, capitalizeFirst, singularLabelNoun } from "@dubgrid/domain";
import { AppIcon } from "../../../../shared/components/AppIcon";
import { Button } from "../../../../shared/components/Button";
import { Text } from "../../../../shared/components/Text";
import { getScreenGutter } from "../../../../shared/components/screen-layout";
import { useSplitLayout } from "../../../../shared/layout/SplitView";
import { useIsDarkMode, useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import { mobileSpace, mobileTextWeighted } from "../../../../shared/theme/tokens";
import { HeroStatusBadge } from "../../../schedule/components/MyScheduleSections";
import { PublishedFooter } from "../../../schedule/components/PublishedFooter";
import { ScheduleDateTile } from "../../../schedule/components/ScheduleDateTile";
import { ShiftFactRow, ShiftTimeFact } from "../../../schedule/components/ShiftFactRows";
import { DetailJobPill, ShiftmateRow } from "../../../schedule/components/ShiftmateRow";
import { formatShiftHours } from "../../../schedule/lib/dayShiftSummary";
import {
  getScheduleItemFocusArea,
  getScheduleItemShiftName,
  getScheduleItemTimeRange,
  getVisibleScheduleItemTypeChip,
} from "../../../schedule/lib/scheduleScreenChips";
import { createStyles } from "../../../schedule/screens/shiftDetailScreenStyles";
import { DuoHomeHeader, DuoHomeList } from "./DuoHomePreview";
import { OpenDuoFrame, PhoneFrame } from "./PreviewFrames";
import { usePreviewHome } from "./preview-home";
import { PREVIEW_EMPLOYEE_ID } from "./sample-data";

const PUBLISHER = "Maria Lopez";
// No organization is known before sign-in, so the default name for an area.
const AREA_LABEL = capitalizeFirst(singularLabelNoun(DEFAULT_ORGANIZATION_LABELS.focusArea));
const noop = () => undefined;

/**
 * Today's shift as its own page draws it (`ShiftDetailScreen`), then who is
 * working with you: the card's corner holds the date box. On a phone the page
 * stands in a phone under its title, Shift; on the open iPhone Duo it is the
 * right pane beside Home's week.
 */
export function TeamPreview() {
  const split = useSplitLayout();
  if (split) {
    return (
      <OpenDuoFrame
        wash
        detail={
          <View style={local.pane}>
            <ShiftPage pane />
          </View>
        }
        header={<DuoHomeHeader />}
        list={<DuoHomeList />}
        tab="home"
        // An open shift's Back stands in place of the week's arrows.
        toolGroups={[["alerts"], ["back"]]}
      />
    );
  }
  return (
    <PhoneFrame testID="preview-shift-phone">
      <ShiftPage pane={false} />
    </PhoneFrame>
  );
}

function ShiftPage({ pane }: { pane: boolean }) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const { sample } = usePreviewHome();
  const item = sample.week.featuredItem;
  const publishedAt = useMemo(() => {
    // Late on a weekday afternoon a few days back, in the phone's own time.
    const published = new Date();
    published.setDate(published.getDate() - 4);
    published.setHours(16, 12, 0, 0);
    return published.toISOString();
  }, []);
  if (!item) return null;

  const chip = getVisibleScheduleItemTypeChip(mobileColors, isDark, item);
  const name = getScheduleItemShiftName(item);
  const area = getScheduleItemFocusArea(item);
  const timeRange = getScheduleItemTimeRange(item);
  const hours = formatShiftHours(item.segment.startTime ?? null, item.segment.endTime ?? null);

  return (
    <View style={[local.page, !pane && { paddingHorizontal: getScreenGutter() }]}>
      {pane ? null : (
        <View style={local.bar}>
          <View style={[local.back, { backgroundColor: mobileColors.surfaceSecondary }]}>
            <AppIcon color={mobileColors.textPrimary} name="back" size={20} />
          </View>
          <Text style={[local.barTitle, { color: mobileColors.textPrimary }]}>Shift</Text>
          <View style={local.backSlot} />
        </View>
      )}
      <View style={[styles.shiftDetailCard, pane && styles.shiftDetailCardFlush]}>
        <View style={styles.detailSummaryRow}>
          <View style={styles.detailSummaryContent}>
            <View style={styles.detailHeroHeader}>
              <View style={styles.detailHeroCopy}>
                <HeroStatusBadge status="active" />
                <View style={styles.detailHeroTitleRow}>
                  {name ? (
                    <Text style={[styles.detailHeroTitle, styles.detailHeroTitleInline]}>
                      {name}
                    </Text>
                  ) : null}
                  <DetailJobPill chip={chip} />
                </View>
              </View>
            </View>
          </View>
          <ScheduleDateTile date={sample.today} todayDate={sample.today} />
        </View>
        {area ? (
          <ShiftFactRow icon="area" label={AREA_LABEL}>
            {area}
          </ShiftFactRow>
        ) : null}
        {timeRange ? (
          <ShiftTimeFact hours={hours} timeRange={timeRange} timing={sample.timing} />
        ) : null}
        <View style={styles.detailActionsRow}>
          <View style={styles.detailActionButtonWrap}>
            <Button
              fullWidth
              icon="dropShift"
              label="Drop shift"
              onPress={noop}
              shape="pill"
              size="md"
              tone="neutral"
            />
          </View>
          <View style={styles.detailActionButtonWrap}>
            <Button
              fullWidth
              icon="swap"
              label="Swap"
              onPress={noop}
              shape="pill"
              size="md"
              tone="neutral"
            />
          </View>
        </View>
        <PublishedFooter
          publishedAt={publishedAt}
          publishedByName={PUBLISHER}
          timeZone={Intl.DateTimeFormat().resolvedOptions().timeZone}
        />
      </View>
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionTitle}>Working with you</Text>
        <View style={styles.shiftmatesList}>
          {sample.shiftmates.map((entry, index) => (
            <ShiftmateRow
              key={entry.employeeId}
              entry={entry}
              groupFocusAreaName={area}
              groupTimeRange={timeRange}
              isFirst={index === 0}
              linkedEmployeeId={PREVIEW_EMPLOYEE_ID}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

const local = StyleSheet.create({
  // Runs past the frame as a scrolling page does, at its own height.
  pane: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: getScreenGutter(),
  },
  page: {
    gap: mobileSpace["2xl"],
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: mobileSpace.xs,
  },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  backSlot: {
    width: 40,
  },
  barTitle: mobileTextWeighted("cardTitle", "semibold"),
});
