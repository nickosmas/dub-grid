import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { Text } from "../../../../shared/components/Text";
import { useIsDarkMode, useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import { ShiftmateRow } from "../../../schedule/components/ShiftmateRow";
import { getScheduleEntryTimeRange } from "../../../schedule/lib/schedule";
import { createStyles } from "../../../schedule/screens/shiftDetailScreenStyles";
import {
  buildPreviewScheduleEntry,
  getPreviewToday,
  PREVIEW_EMPLOYEE_ID,
  PREVIEW_SHIFTMATES,
} from "./sample-data";

const AREA = "Sheltered Care";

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
 * Shift detail's own Working with section, for a sample Day Shift: the same
 * heading and rows, so the tour shows the team the way the app does.
 */
export function TeamPreview() {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const { yours, teammates } = useMemo(() => {
    const day = getPreviewToday();
    return {
      yours: buildPreviewScheduleEntry(PREVIEW_EMPLOYEE_ID, "You", day),
      teammates: TEAMMATES.map((person) =>
        withJob(buildPreviewScheduleEntry(person.id, person.name, day), person.job),
      ),
    };
  }, []);
  const timeRange = getScheduleEntryTimeRange(yours);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={local.stage}
    >
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionTitle}>Working with</Text>
        <View style={styles.shiftmatesList}>
          {teammates.map((entry, index) => (
            <ShiftmateRow
              key={entry.employeeId}
              entry={entry}
              groupFocusAreaName={AREA}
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
  stage: {
    flex: 1,
    justifyContent: "center",
  },
});
