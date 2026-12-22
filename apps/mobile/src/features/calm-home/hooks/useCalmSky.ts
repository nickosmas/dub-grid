import { useMemo } from "react";
import { useIsDarkMode } from "../../../shared/providers/ThemeModeProvider";
import { footGround } from "../lib/foot";
import { moonAge } from "../art/moon";
import { calmPicture, outdoorDeal } from "../lib/picture";
import {
  calmDark,
  calmPillTone,
  deepenMarkup,
  deepenTop,
  groundUnderSwitch,
  pictureInk,
  seasonOf,
  type CalmScene,
} from "../lib/scene";
import { dayOfYear, placeForTimeZone, sunAt, timeOfDay, utcOffsetHours } from "../lib/sun";
import { useCalmDeal } from "./useCalmDeal";

/** The picture behind the calm Home right now, and the ink its words take from it. */
export function useCalmSky({
  scene,
  now,
  timeZone,
  todayDate,
  currentTime,
  holiday = false,
  seasonDate,
}: {
  scene: CalmScene;
  now: Date;
  timeZone: string | null | undefined;
  todayDate: string;
  currentTime: string;
  /** A holiday's touch will fill the sky, so the picture leaves out what is going on in it. */
  holiday?: boolean;
  /** The day whose season the picture shows, when the page is about another day than today. */
  seasonDate?: string;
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
  const season = seasonOf(seasonDate ?? todayDate);
  // The moon of the day the page is about, at this hour, to a tenth of a day.
  const moon = useMemo(() => {
    const ahead = seasonDate ? Date.parse(seasonDate) - Date.parse(todayDate) : 0;
    return Math.round(moonAge(new Date(minute * 60_000 + (ahead || 0))) * 10) / 10;
  }, [minute, seasonDate, todayDate]);
  return useMemo(() => {
    const shown = holiday ? outdoorDeal(scene, season, time, deal, moon) : deal;
    const whole = calmPicture(scene, season, time, shown, false, moon);
    const drawn =
      holiday && typeof whole.top !== "string"
        ? calmPicture(scene, season, time, shown, true, moon)
        : whole;
    const dark = calmDark(isDark, time, drawn.top);
    const art = {
      ...drawn,
      markup: deepenMarkup(drawn.markup, drawn.top, dark),
      top: deepenTop(drawn.top, dark),
    };
    return {
      isDark,
      scene,
      season,
      time,
      deal,
      /** The deal the picture is drawn from: on a holiday, the first outdoors from `deal` on. */
      pictureDeal: shown,
      moon,
      bare: drawn !== whole,
      art,
      dark,
      ink: pictureInk(art.top, dark),
      /** The color behind My schedule | Team, whose thumb takes its hue. */
      switchGround: groundUnderSwitch(art.top, dark),
      pill: calmPillTone(footGround(art.markup, dark), isDark),
    };
  }, [deal, holiday, isDark, moon, scene, season, time]);
}

export type CalmSky = ReturnType<typeof useCalmSky>;
