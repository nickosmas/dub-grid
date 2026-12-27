import { useMemo } from "react";
import { getHeroTiming } from "../../../schedule/lib/scheduleScreenHelpers";
import { useInvitedFirstName } from "../../lib/invited-first-name";
import { getTourGreeting } from "../../lib/tour-greeting";
import {
  PREVIEW_TIME,
  buildPreviewHomeWeek,
  buildPreviewShiftmates,
  getPreviewToday,
} from "./sample-data";

// The greeting goes with the clock the previews show, not the hour it is.
const PREVIEW_HOUR = Number(PREVIEW_TIME.slice(0, 2));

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
      shiftmates: buildPreviewShiftmates(today),
    };
  }, []);
  const invitedFirstName = useInvitedFirstName();
  const greeting = useMemo(
    () => getTourGreeting(sample.today, PREVIEW_HOUR, invitedFirstName),
    [sample.today, invitedFirstName],
  );
  return { sample, greeting };
}
