import type { ShiftChangeAlertDay } from "@dubgrid/schedule-core";
import {
  BottomSheetModal,
  SheetActions,
  SheetHeader,
} from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { useLastValue } from "../../../shared/hooks/useLastValue";
import { useOrgToday } from "../../auth/hooks/useOrgToday";
import { ChangedDayList, ShiftChangeDay } from "../../schedule/components/ScheduleChanges";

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
  const todayDate = useOrgToday();
  const shownDays = useLastValue(days);
  return (
    <BottomSheetModal
      accessibilityLabel="Dismiss what changed"
      debugName="Alert: what changed"
      footer={
        <SheetActions primaryAction={<Button label="Done" onPress={onDismiss} tone="primary" />}>
          <Button label="Open day" onPress={onOpenSchedule} tone="secondary" />
        </SheetActions>
      }
      header={<SheetHeader title="What changed" />}
      scrollable
      visible={days !== null}
      onDismiss={onDismiss}
    >
      <ChangedDayList
        days={shownDays ?? []}
        renderDay={(day, today) => (
          <ShiftChangeDay change={day.change} date={day.date} todayDate={today} />
        )}
        todayDate={todayDate}
      />
    </BottomSheetModal>
  );
}
