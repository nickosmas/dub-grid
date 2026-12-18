import { getScheduleRangeForDate } from "@dubgrid/schedule-core";
import { router } from "expo-router";
import { PUSHED_BY_FOLD_PARAM } from "../../../shared/layout/fold-rule";

/** Opens your own shift on a day as its page, whichever week it's in. */
export function openMyShift(employeeId: string, date: string) {
  const range = getScheduleRangeForDate(date);
  router.push({
    pathname: "/shift/[employeeId]/[date]",
    params: {
      employeeId,
      date,
      rangeStart: range.startDate,
      rangeEnd: range.endDate,
      source: "mine",
      // Steps back into Home's split if the Duo opens.
      [PUSHED_BY_FOLD_PARAM]: "1",
    },
  });
}
