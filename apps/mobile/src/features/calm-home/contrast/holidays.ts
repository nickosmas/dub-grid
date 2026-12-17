import type { HolidayId } from "@dubgrid/domain";
import type { PictureSeason } from "../art/scenery";

const SEASON: Record<HolidayId, PictureSeason> = {
  new_years_day: "winter",
  valentines_day: "winter",
  leap_day: "winter",
  st_patricks_day: "winter",
  spring: "spring",
  easter: "spring",
  summer: "summer",
  independence_day: "summer",
  labor_day: "summer",
  fall: "fall",
  halloween: "fall",
  thanksgiving: "fall",
  winter: "winter",
  christmas_eve: "winter",
  christmas: "winter",
  new_years_eve: "winter",
};

/** Every holiday with the season it falls in. */
export const HOLIDAY_IDS = (Object.entries(SEASON) as [HolidayId, PictureSeason][]).map(
  ([id, season]) => ({ id, season }),
);
