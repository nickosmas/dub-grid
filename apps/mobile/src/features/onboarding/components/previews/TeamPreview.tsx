import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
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
import { DuoHomeList, DuoPane } from "./DuoHomePreview";
import { OpenDuoFrame, PhoneFrame } from "./PreviewFrames";
import { usePreviewHome } from "./preview-home";
import { PREVIEW_EMPLOYEE_ID, PREVIEW_SHIFTMATES, buildPreviewScheduleEntry } from "./sample-data";

/** One job with a color of its own; a plain shift shows no pill. */
const SUPERVISOR = {
  jobName: "Supervisor",
  jobColor: "#ECFEFF",
  jobBorderColor: "#A5F3FC",
  jobTextColor: "#0E7490",
};
const PUBLISHER = "Maria Lopez";
// No organization is known before sign-in, so the default name for an area.
const AREA_LABEL = capitalizeFirst(singularLabelNoun(DEFAULT_ORGANIZATION_LABELS.focusArea));
const noop = () => undefined;

function withJob(entry: MobileScheduleEntry, job: typeof SUPERVISOR | undefined) {
  if (!job) return entry;
  return {
    ...entry,
    presentation: {
      ...entry.presentation,
      segments: entry.presentation.segments.map((segment) => ({ ...segment, ...job })),
    },
  };
}

/**
 * Today's shift as its own page draws it (`ShiftDetailScreen`), then who is
 * working with you. On a phone the page stands in a phone, named by its date;
 * on the open iPhone Duo it is the right pane beside Home's week, where the
 * card keeps its date tile since the pane has no title.
 */
export function TeamPreview() {
  const split = useSplitLayout();
  if (split) {
    return (
      <OpenDuoFrame
        wash
        detail={
          <DuoPane detail>
            <ShiftPage pane />
          </DuoPane>
        }
        list={<DuoHomeList />}
        tab="home"
        tools={["alerts", "back", "forward"]}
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
  const teammates = useMemo(
    () =>
      PREVIEW_SHIFTMATES.map(([id, name], index) =>
        withJob(
          buildPreviewScheduleEntry(id, name, sample.today),
          index === 0 ? SUPERVISOR : undefined,
        ),
      ),
    [sample.today],
  );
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
  const title = new Date(`${sample.today}T12:00:00`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  return (
    <View style={[local.page, !pane && { paddingHorizontal: getScreenGutter() }]}>
      {pane ? null : (
        <View style={local.bar}>
          <View style={[local.back, { backgroundColor: mobileColors.surfaceSecondary }]}>
            <AppIcon color={mobileColors.textPrimary} name="back" size={20} />
          </View>
          <Text style={[local.barTitle, { color: mobileColors.textPrimary }]}>{title}</Text>
          <View style={local.backSlot} />
        </View>
      )}
      <View style={styles.shiftDetailCard}>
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
          {pane ? <ScheduleDateTile date={sample.today} todayDate={sample.today} /> : null}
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
          {teammates.map((entry, index) => (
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
