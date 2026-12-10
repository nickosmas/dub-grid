import { useMemo } from "react";
import { useIsDarkMode } from "../../../shared/providers/ThemeModeProvider";
import { sceneInk, scenePalette, type CalmScene } from "../lib/scene";
import { dayOfYear, placeForTimeZone, sunAt, timeOfDay, utcOffsetHours } from "../lib/sun";

/** The sun over the organization right now, and the colors a scene takes from it. */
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
  // The minute, not the moment: the picture is redrawn as the clock moves on.
  const minute = Math.floor(now.getTime() / 60_000);
  return useMemo(() => {
    const [hours, minutes] = currentTime.split(":").map(Number);
    const hour = hours + minutes / 60;
    const utcOffset = utcOffsetHours(new Date(minute * 60_000), todayDate, hour);
    const sun = sunAt(placeForTimeZone(timeZone, utcOffset), dayOfYear(todayDate), hour, utcOffset);
    const time = timeOfDay(sun);
    return {
      sun,
      isDark,
      isDim: isDark || time === "night",
      palette: scenePalette(scene, time, isDark),
      ink: sceneInk(time, isDark),
    };
  }, [currentTime, isDark, minute, scene, timeZone, todayDate]);
}

export type CalmSky = ReturnType<typeof useCalmSky>;
