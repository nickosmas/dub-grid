import { useMemo } from "react";
import { useIsDarkMode } from "../../../shared/providers/ThemeModeProvider";
import { calmPicture } from "../lib/picture";
import { calmDim, pictureInk, seasonOf, type CalmScene } from "../lib/scene";
import { dayOfYear, placeForTimeZone, sunAt, timeOfDay, utcOffsetHours } from "../lib/sun";
import { useCalmDeal } from "./useCalmDeal";

/** The picture behind the calm Home right now, and the ink its words take from it. */
export function useCalmSky({
  scene,
  now,
  timeZone,
  todayDate,
  currentTime,
}: {
  scene: CalmScene;
  now: Date;
  timeZone: string | null | undefined;
  todayDate: string;
  currentTime: string;
}) {
  const isDark = useIsDarkMode();
  const deal = useCalmDeal();
  // The minute, not the moment: the picture is redrawn as the clock moves on.
  const minute = Math.floor(now.getTime() / 60_000);
  const time = useMemo(() => {
    const [hours, minutes] = currentTime.split(":").map(Number);
    const hour = hours + minutes / 60;
    const utcOffset = utcOffsetHours(new Date(minute * 60_000), todayDate, hour);
    return timeOfDay(
      sunAt(placeForTimeZone(timeZone, utcOffset), dayOfYear(todayDate), hour, utcOffset),
    );
  }, [currentTime, minute, timeZone, todayDate]);
  const season = seasonOf(todayDate);
  return useMemo(() => {
    const art = calmPicture(scene, season, time, deal);
    const dim = calmDim(isDark, time);
    return { isDark, scene, season, time, deal, art, dim, ink: pictureInk(art.top, dim) };
  }, [deal, isDark, scene, season, time]);
}

export type CalmSky = ReturnType<typeof useCalmSky>;
