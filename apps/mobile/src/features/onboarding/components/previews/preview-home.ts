import { useMemo } from "react";
import { smoothGradient } from "@dubgrid/design-tokens";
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

/** `color` with nothing of it showing, for a fade to start from. */
/** A gradient that melts into the page's ground, leaving no line where it starts. */
export function fadeInto(ground: string) {
  return smoothGradient([transparent(ground), ground], [0, 1], { startsFlat: true });
}

export function transparent(color: string): string {
  const hex = color.replace("#", "");
  if (hex.length !== 6) return "rgba(0, 0, 0, 0)";
  const channel = (start: number) => parseInt(hex.slice(start, start + 2), 16);
  return `rgba(${channel(0)}, ${channel(2)}, ${channel(4)}, 0)`;
}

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
