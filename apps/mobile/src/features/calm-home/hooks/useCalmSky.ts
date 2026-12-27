import type { HolidayArt } from "@dubgrid/domain";
import { useMemo } from "react";
import { useIsDarkMode } from "../../../shared/providers/ThemeModeProvider";
import { footGround } from "../lib/foot";
import { moonAge } from "../art/moon";
import { sceneHoliday } from "../art/holiday-skies";
import { calmHolidayPicture, calmPicture } from "../lib/picture";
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
  holiday = null,
  seasonDate,
}: {
  scene: CalmScene;
  now: Date;
  timeZone: string | null | undefined;
  todayDate: string;
  currentTime: string;
  /** The holiday the page's sentence enjoys, whose own scene stands behind it. */
  holiday?: HolidayArt | null;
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
  const scened = sceneHoliday(holiday);
  // New Year's shows the year that begins there, whichever side of midnight the page is on.
  const [pageYear, pageMonth] = (seasonDate ?? todayDate).split("-").map(Number);
  const year = pageMonth === 12 ? pageYear + 1 : pageYear;
  return useMemo(() => {
    /** The picture again, fitted to a page: its sky brought down to `skyFloor`, or run on past both sides. */
    const draw = (skyFloor?: number, wide = false) =>
      scened
        ? calmHolidayPicture(scened, time, { moonAge: moon, skyFloor, wide, year })
        : calmPicture(scene, season, time, deal, moon, skyFloor, wide);
    const drawn = draw();
    const dark = calmDark(isDark, time, drawn.top, scened);
    const art = {
      ...drawn,
      markup: deepenMarkup(drawn.markup, drawn.top, dark),
      top: deepenTop(drawn.top, dark),
    };
    return {
      isDark,
      /** Whether a holiday's own scene stands behind the page. */
      isHoliday: scened != null,
      scene,
      season,
      time,
      deal,
      moon,
      draw,
      art,
      dark,
      ink: pictureInk(art.top, dark),
      /** The color behind My schedule | Team, whose thumb takes its hue. */
      switchGround: groundUnderSwitch(art.top, dark),
      pill: calmPillTone(footGround(art.markup, dark), isDark),
    };
  }, [deal, isDark, moon, scene, scened, season, time, year]);
}

export type CalmSky = ReturnType<typeof useCalmSky>;
