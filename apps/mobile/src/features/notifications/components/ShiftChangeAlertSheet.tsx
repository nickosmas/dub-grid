import { StyleSheet, View } from "react-native";
import type { ShiftChangeAlertDay } from "@dubgrid/schedule-core";
import {
  BottomSheetModal,
  SheetActions,
  SheetHeader,
} from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { mobileSpace } from "../../../shared/theme/tokens";
import { ShiftChangeDay } from "../../schedule/components/ScheduleChanges";

/**
 * A shift change alert opened to each day's Before and After (item 63), as
 * the web's Alerts page unfolds it, with the way to the day on the schedule.
 */
export function ShiftChangeAlertSheet({
  days,
  onDismiss,
  onOpenSchedule,
}: {
  /** The alert's days; null while the sheet is closed. */
  days: ShiftChangeAlertDay[] | null;
  onDismiss: () => void;
  onOpenSchedule: () => void;
}) {
  return (
    <BottomSheetModal
      accessibilityLabel="Dismiss what changed"
      debugName="Alert: what changed"
      footer={
        <SheetActions primaryAction={<Button label="Done" onPress={onDismiss} tone="primary" />}>
          <Button label="Open schedule" onPress={onOpenSchedule} tone="secondary" />
        </SheetActions>
      }
      header={<SheetHeader title="What changed" />}
      scrollable
      visible={days !== null}
      onDismiss={onDismiss}
    >
      <View style={styles.days}>
        {(days ?? []).map((day) => (
          <ShiftChangeDay key={day.date} change={day.change} date={day.date} />
        ))}
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  days: {
    gap: mobileSpace.md,
  },
});
