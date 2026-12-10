import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { isDeletedScheduleHistory } from "@dubgrid/schedule-core";
import { useMemo } from "react";
import { View } from "react-native";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { MAX_FONT_SCALE } from "../../../shared/theme/tokens";
import { departedShiftLinesForEntry, requestResultLinesForEntry } from "../lib/requestResultLines";
import { createStyles } from "../screens/shiftDetailScreenStyles";
import { RequestResultBanner } from "./RequestResultBanner";

export function RequestResultDetailRows({
  entry,
  timeZone,
  showResults,
}: {
  entry: MobileScheduleEntry;
  timeZone?: string;
  /** A day of two shifts tells each result under its own shift instead. */
  showResults: boolean;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const results =
    showResults && !isDeletedScheduleHistory(entry)
      ? requestResultLinesForEntry(entry, timeZone)
      : [];
  const departed = departedShiftLinesForEntry(entry, timeZone);
  return (
    <>
      {results.map((line) => (
        <RequestResultBanner key={line.key} result={line.lines} />
      ))}
      {departed.map((line) => {
        const detail = [line.display.jobName, line.display.focusAreaName]
          .filter(Boolean)
          .join(" · ");
        return (
          <View key={line.key} style={styles.departedShift} testID="shift-detail-departed-shift">
            <View accessible accessibilityLabel={`${line.display.label}, no longer yours`}>
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.departedShiftName}>
                {line.display.label}
              </Text>
              {detail ? (
                <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.departedShiftLine}>
                  {detail}
                </Text>
              ) : null}
              {line.display.timeLabel ? (
                <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.departedShiftLine}>
                  {line.display.timeLabel}
                </Text>
              ) : null}
            </View>
            <RequestResultBanner result={line.lines} testID="shift-detail-departed-result" />
          </View>
        );
      })}
    </>
  );
}
