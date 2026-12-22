import { MAX_MOBILE_SCHEDULE_RANGE_DAYS } from "@dubgrid/contracts";
import { addDaysToIsoDate } from "@dubgrid/schedule-core";

/** The days `useMyDaysAhead` reads, so startup can ask for them early under the same key. */
export function myDaysAheadRange(todayDate: string) {
  return {
    startDate: addDaysToIsoDate(todayDate, -1),
    endDate: addDaysToIsoDate(todayDate, MAX_MOBILE_SCHEDULE_RANGE_DAYS - 2),
  };
}
