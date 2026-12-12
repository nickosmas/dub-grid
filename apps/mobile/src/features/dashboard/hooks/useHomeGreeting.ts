import { useMemo, useState } from "react";
import { pickHomeGreeting, type HomeGreeting } from "@dubgrid/domain";
import {
  dayOfYear,
  placeForTimeZone,
  sunAt,
  timeOfDay,
  utcOffsetHours,
} from "../../calm-home/lib/sun";

/**
 * Home's greeting and the look its top wears, in the organization's time
 * zone. The everyday greeting is drawn once per visit to Home, so it holds
 * still while the page is open and the greeting and its colors always agree.
 * `night` is whether the sun is down where the organization is, which a
 * holiday's drawing follows (fireworks only after dark).
 */
export function useHomeGreeting({
  todayDate,
  hour,
  timeZone,
}: {
  todayDate: string;
  hour: number;
  timeZone: string | null | undefined;
}): HomeGreeting & { night: boolean } {
  const [draw] = useState(Math.random);
  return useMemo(() => {
    const utcOffset = utcOffsetHours(new Date(), todayDate, hour);
    const sun = sunAt(placeForTimeZone(timeZone, utcOffset), dayOfYear(todayDate), hour, utcOffset);
    return {
      ...pickHomeGreeting({ isoDate: todayDate, hour, timeZone, random: () => draw }),
      night: timeOfDay(sun) === "night",
    };
  }, [draw, hour, timeZone, todayDate]);
}
