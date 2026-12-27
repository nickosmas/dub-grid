import { useMemo } from "react";
import { getHeroTiming } from "../../../schedule/lib/scheduleScreenHelpers";
import { useInvitedFirstName } from "../../lib/invited-first-name";
import { getTourGreeting } from "../../lib/tour-greeting";
import {
  PREVIEW_SHIFTMATES,
  PREVIEW_TIME,
  buildPreviewHomeWeek,
  buildPreviewScheduleEntry,
  getPreviewToday,
} from "./sample-data";

/** The tour's sample week, as Home draws it: today, the greeting and the shift on duty. */
export function usePreviewHome() {
  const sample = useMemo(() => {
    const today = getPreviewToday();
    const week = buildPreviewHomeWeek(today);
    const featured = week.featuredItem;
    return {
      today,
      week,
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
      shiftmates: PREVIEW_SHIFTMATES.map(([id, name]) =>
        buildPreviewScheduleEntry(id, name, today),
      ),
    };
  }, []);
  const invitedFirstName = useInvitedFirstName();
  const greeting = useMemo(
    () => getTourGreeting(sample.today, new Date().getHours(), invitedFirstName),
    [sample.today, invitedFirstName],
  );
  return { sample, greeting };
}
