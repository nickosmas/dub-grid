import { useMemo, useState } from "react";
import { pickHomeGreeting, type HomeGreeting } from "@dubgrid/domain";

/**
 * Home's greeting and the look its top wears, in the organization's time
 * zone. The everyday greeting is drawn once per visit to Home, so it holds
 * still while the page is open and the greeting and its colors always agree.
 */
export function useHomeGreeting({
  todayDate,
  hour,
  timeZone,
}: {
  todayDate: string;
  hour: number;
  timeZone: string | null | undefined;
}): HomeGreeting {
  const [draw] = useState(Math.random);
  return useMemo(
    () => pickHomeGreeting({ isoDate: todayDate, hour, timeZone, random: () => draw }),
    [draw, hour, timeZone, todayDate],
  );
}
