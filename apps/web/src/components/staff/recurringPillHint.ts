import { formatScheduleTimeRange } from "@dubgrid/schedule-core";

/** One shift on a recurring day, named in full whatever the grid shows. */
export interface RecurringPillHintShift {
  name: string;
  jobName: string | null;
  startTime: string | null;
  endTime: string | null;
}

/**
 * The lines a recurring schedule pill's hint reads: what the pill is in full
 * ("Day Shift, Charge Nurse, 7:00 AM - 3:00 PM", or the absence's name), then
 * "Not saved yet" for the dashed outline. A day cleared and not saved reads
 * "Cleared, not saved yet". Null when there is nothing to say.
 */
export function recurringPillHintLines(input: {
  shift: RecurringPillHintShift | null;
  absenceName: string | null;
  isDirty: boolean;
}): string[] | null {
  const { shift, absenceName, isDirty } = input;
  if (!shift && !absenceName) return isDirty ? ["Cleared, not saved yet"] : null;
  let first = absenceName ?? "";
  if (shift) {
    const parts = [shift.name];
    if (shift.jobName && shift.jobName !== shift.name) parts.push(shift.jobName);
    const time = formatScheduleTimeRange(shift.startTime, shift.endTime);
    if (time) parts.push(time);
    first = parts.join(", ");
  }
  return isDirty ? [first, "Not saved yet"] : [first];
}
