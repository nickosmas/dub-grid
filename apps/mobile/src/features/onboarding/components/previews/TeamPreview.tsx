import { useContext, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { DayPageHead } from "../../../../shared/components/DayPage";
import { Text } from "../../../../shared/components/Text";
import { getScreenGutter } from "../../../../shared/components/screen-layout";
import { useIsDarkMode, useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import { mobileSpace } from "../../../../shared/theme/tokens";
import { MeHeroCard } from "../../../schedule/components/MyScheduleSections";
import { ShiftmateRow } from "../../../schedule/components/ShiftmateRow";
import { getScheduleEntryTimeRange } from "../../../schedule/lib/schedule";
import { getHeroTiming } from "../../../schedule/lib/scheduleScreenHelpers";
import { createStyles } from "../../../schedule/screens/shiftDetailScreenStyles";
import { OnboardingPreviewStage } from "./OnboardingPreviewStage";
import { PreviewOnColorContext } from "./preview-ground";
import {
  PREVIEW_EMPLOYEE_ID,
  PREVIEW_SHIFTMATES,
  PREVIEW_TIME,
  buildPreviewHomeWeek,
  buildPreviewScheduleEntry,
  getPreviewToday,
} from "./sample-data";

const AREA = "Sheltered Care";
/** The list fades out from the second-to-last person down. */
const FADED_ROWS = 2;
/** Bands the faded rows are cut into; enough that the steps read as one fade. */
const FADE_BANDS = 32;
const NO_SHIFTMATES: MobileScheduleEntry[] = [];

/** One job with a color of its own; a plain shift shows no pill. */
const SUPERVISOR = {
  jobName: "Supervisor",
  jobColor: "#ECFEFF",
  jobBorderColor: "#A5F3FC",
  jobTextColor: "#0E7490",
};

/** Slide 1's "Working with" faces, now by name: the same team on both slides. */
const TEAMMATES = PREVIEW_SHIFTMATES.map(([id, name], index) => ({
  id,
  name,
  job: index === 0 ? SUPERVISOR : undefined,
}));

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
 * The children fading out from top to bottom, whatever lies behind them.
 * The tour's backdrop is a gradient, so a color laid over the rows would show
 * its own edge; instead they are drawn as thin bands, each a little more
 * transparent than the one above.
 */
function FadeOut({ children }: { children: ReactNode }) {
  const [height, setHeight] = useState(0);
  if (height === 0) {
    return (
      <View
        onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
        style={local.measuring}
      >
        {children}
      </View>
    );
  }
  const band = height / FADE_BANDS;
  return (
    <View style={{ height }}>
      {Array.from({ length: FADE_BANDS }, (_, index) => (
        <View
          key={index}
          style={[local.band, { height: band, opacity: 1 - (index + 0.5) / FADE_BANDS }]}
        >
          <View style={{ marginTop: -index * band }}>{children}</View>
        </View>
      ))}
    </View>
  );
}

/**
 * Your shift as Home's card draws it, then shift detail's own Working with
 * for it: the same heading and rows, fading out over the last two.
 */
export function TeamPreview() {
  const onColor = useContext(PreviewOnColorContext);
  const sample = useMemo(() => {
    const today = getPreviewToday();
    const featured = buildPreviewHomeWeek(today).featuredItem;
    return {
      today,
      featured,
      timing: featured
        ? getHeroTiming(
            featured.entry,
            featured.segment.startTime,
            featured.segment.endTime,
            "active",
            today,
            PREVIEW_TIME,
          )
        : null,
      timeRange: getScheduleEntryTimeRange(
        buildPreviewScheduleEntry(PREVIEW_EMPLOYEE_ID, "You", today),
      ),
      teammates: TEAMMATES.map((person) =>
        withJob(buildPreviewScheduleEntry(person.id, person.name, today), person.job),
      ),
    };
  }, []);
  const workingWith = <WorkingWith teammates={sample.teammates} timeRange={sample.timeRange} />;

  return (
    <OnboardingPreviewStage>
      <View style={local.content}>
        <MeHeroCard
          currentDate={sample.today}
          currentTime={PREVIEW_TIME}
          featuredItem={sample.featured}
          shiftmates={NO_SHIFTMATES}
          status="active"
          surface
          timing={sample.timing}
        />
        {onColor ? <DayPageHead>{workingWith}</DayPageHead> : workingWith}
      </View>
    </OnboardingPreviewStage>
  );
}

/**
 * Shift detail's own Working with, in the colors of whatever it stands on, so
 * it reads on the day's color where nothing is drawn behind it.
 */
function WorkingWith({
  teammates,
  timeRange,
}: {
  teammates: MobileScheduleEntry[];
  timeRange: string | null;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const renderRows = (entries: MobileScheduleEntry[], firstIndex: number) =>
    entries.map((entry, index) => (
      <ShiftmateRow
        key={entry.employeeId}
        entry={entry}
        groupFocusAreaName={AREA}
        groupTimeRange={timeRange}
        isFirst={firstIndex + index === 0}
        linkedEmployeeId={PREVIEW_EMPLOYEE_ID}
      />
    ));
  return (
    <View style={styles.sectionBlock}>
      <Text style={styles.sectionTitle}>Working with you</Text>
      <View style={styles.shiftmatesList}>
        {renderRows(teammates.slice(0, -FADED_ROWS), 0)}
        <FadeOut>{renderRows(teammates.slice(-FADED_ROWS), teammates.length - FADED_ROWS)}</FadeOut>
      </View>
    </View>
  );
}

const local = StyleSheet.create({
  // The `Screen` shell's own gutter, so the card is as wide as on Home.
  content: {
    gap: mobileSpace["2xl"],
    paddingHorizontal: getScreenGutter(),
  },
  band: {
    overflow: "hidden",
  },
  // Drawn once, unseen, to learn the row's height before it is cut into bands.
  measuring: {
    opacity: 0,
  },
});
