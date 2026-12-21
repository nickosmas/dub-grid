/** Where on Earth, roughly: enough for how high the sun stands, never asked of the phone. */
export type Place = { latitude: number; longitude: number };

// The middle of each zone's people. Anything else is placed by its UTC offset,
// at the latitude of the middle of the US.
const PLACES: Record<string, Place> = {
  "America/New_York": { latitude: 39.5, longitude: -77 },
  "America/Detroit": { latitude: 42.5, longitude: -83.5 },
  "America/Indiana/Indianapolis": { latitude: 39.8, longitude: -86.2 },
  "America/Kentucky/Louisville": { latitude: 38.2, longitude: -85.8 },
  "America/Toronto": { latitude: 43.7, longitude: -79.4 },
  "America/Chicago": { latitude: 38, longitude: -91 },
  "America/Winnipeg": { latitude: 49.9, longitude: -97.1 },
  "America/Denver": { latitude: 39.7, longitude: -105.5 },
  "America/Boise": { latitude: 43.6, longitude: -116.2 },
  "America/Phoenix": { latitude: 33.4, longitude: -112 },
  "America/Edmonton": { latitude: 51.5, longitude: -113.8 },
  "America/Los_Angeles": { latitude: 36, longitude: -119.5 },
  "America/Vancouver": { latitude: 49.3, longitude: -123.1 },
  "America/Anchorage": { latitude: 61.2, longitude: -149.9 },
  "America/Puerto_Rico": { latitude: 18.4, longitude: -66.1 },
  "Pacific/Honolulu": { latitude: 21.3, longitude: -157.9 },
};
const FALLBACK_LATITUDE = 38;

/** The place a time zone stands for; `utcOffset` in hours, for a zone not listed. */
export function placeForTimeZone(timeZone: string | null | undefined, utcOffset: number): Place {
  return (
    (timeZone ? PLACES[timeZone] : undefined) ?? {
      latitude: FALLBACK_LATITUDE,
      longitude: utcOffset * 15,
    }
  );
}

export type Sun = {
  /** Degrees above the horizon; negative once it has set. */
  elevation: number;
  /** The highest it gets today. */
  noonElevation: number;
  /** How far through the day: 0 at sunrise, 1 at sunset. */
  dayProgress: number;
  /** Along the horizon: 0 where it rises, 1 where it sets. */
  bearing: number;
};

const RAD = Math.PI / 180;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The sun from a place, by NOAA's approximation; `hour` is the local clock, 13.5 for 1:30 PM. */
export function sunAt(place: Place, dayOfYear: number, hour: number, utcOffset: number): Sun {
  const g = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (hour - 12) / 24);
  const equationOfTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const declination =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const raw = (hour * 60 + equationOfTime + 4 * place.longitude - 60 * utcOffset) / 4 - 180;
  const hourAngle = ((((raw + 180) % 360) + 360) % 360) - 180;
  const latitude = place.latitude * RAD;
  const elevation =
    Math.asin(
      Math.sin(latitude) * Math.sin(declination) +
        Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle * RAD),
    ) / RAD;
  // Clamped for a place and season where the sun never rises or never sets.
  const halfDay = Math.max(
    1,
    Math.acos(
      clamp(
        (Math.sin(-0.833 * RAD) - Math.sin(latitude) * Math.sin(declination)) /
          (Math.cos(latitude) * Math.cos(declination)),
        -1,
        1,
      ),
    ) / RAD,
  );
  const azimuth = (angle: number) =>
    Math.atan2(
      Math.sin(angle * RAD),
      Math.cos(angle * RAD) * Math.sin(latitude) - Math.tan(declination) * Math.cos(latitude),
    ) / RAD;
  const edge = azimuth(halfDay);
  return {
    elevation,
    noonElevation: 90 - Math.abs(place.latitude - declination / RAD),
    dayProgress: (hourAngle + halfDay) / (2 * halfDay),
    bearing: clamp((azimuth(clamp(hourAngle, -halfDay, halfDay)) + edge) / (2 * edge), 0, 1),
  };
}

/** "2026-12-10" to 344. */
export function dayOfYear(isoDate: string): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86_400_000) + 1;
}

/** The clock's hours ahead of UTC, from a moment and what the wall clock reads then. */
export function utcOffsetHours(now: Date, isoDate: string, hour: number): number {
  const local = Date.parse(`${isoDate}T00:00:00Z`) + hour * 3_600_000;
  return Math.round(((local - now.getTime()) / 3_600_000) * 4) / 4;
}

export type TimeOfDay = "dawn" | "day" | "evening" | "night";

export function timeOfDay(sun: Sun): TimeOfDay {
  if (sun.elevation < -6) return "night";
  if (sun.elevation > 9) return "day";
  return sun.dayProgress < 0.5 ? "dawn" : "evening";
}

/** Whether the sun is down at `hour` on `todayDate`, near where `timeZone` is. */
export function isSunDown(
  todayDate: string,
  hour: number,
  timeZone: string | null | undefined,
): boolean {
  const utcOffset = utcOffsetHours(new Date(), todayDate, hour);
  const place = placeForTimeZone(timeZone, utcOffset);
  return timeOfDay(sunAt(place, dayOfYear(todayDate), hour, utcOffset)) === "night";
}
