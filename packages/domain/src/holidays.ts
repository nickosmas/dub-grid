/** Home's own colors and drawing for a day worth a word. */
export type HolidayLook =
  | "newyear"
  | "lunar"
  | "valentine"
  | "stpatrick"
  | "spring"
  | "summer"
  | "juneteenth"
  | "fourth"
  | "labor"
  | "fall"
  | "halloween"
  | "diwali"
  | "thanksgiving"
  | "hanukkah"
  | "winter"
  | "holidays"
  | "christmas";

/** What the calm page adds to its picture on a happy day off. */
export type HolidayAccent = "fireworks" | "fireworksGold" | "lanterns" | "garland" | "diyas";

export type Holiday = {
  id: string;
  /** The greeting's first line: "Merry Christmas,". */
  greeting: string;
  /** The calm page's sentence on a happy day off: "Enjoy Christmas!". */
  enjoy: string;
  /** What a sick day says it in: "this Christmas"; null where that reads oddly. */
  gentle: string | null;
  look: HolidayLook | null;
  accent: HolidayAccent | null;
};

type Spec = Omit<Holiday, "id">;

const DAYS: Record<string, Spec> = {
  new_years_day: {
    greeting: "Happy New Year,",
    enjoy: "Enjoy New Year's Day!",
    gentle: "this New Year's Day",
    look: "newyear",
    accent: "fireworksGold",
  },
  lunar_new_year: {
    greeting: "Happy Lunar New Year,",
    enjoy: "Enjoy the Lunar New Year!",
    gentle: "this Lunar New Year",
    look: "lunar",
    accent: "lanterns",
  },
  valentines_day: {
    greeting: "Happy Valentine's Day,",
    enjoy: "Enjoy Valentine's Day!",
    gentle: null,
    look: "valentine",
    accent: null,
  },
  leap_day: {
    greeting: "Happy Leap Day,",
    enjoy: "Enjoy your extra day!",
    gentle: null,
    look: null,
    accent: null,
  },
  st_patricks_day: {
    greeting: "Happy St. Patrick's Day,",
    enjoy: "Enjoy St. Patrick's Day!",
    gentle: null,
    look: "stpatrick",
    accent: null,
  },
  spring: {
    greeting: "Happy spring,",
    enjoy: "Enjoy the first day of spring!",
    gentle: null,
    look: "spring",
    accent: null,
  },
  easter: {
    greeting: "Happy Easter,",
    enjoy: "Enjoy Easter!",
    gentle: "this Easter",
    look: "spring",
    accent: null,
  },
  juneteenth: {
    greeting: "Happy Juneteenth,",
    enjoy: "Enjoy Juneteenth!",
    gentle: null,
    look: "juneteenth",
    accent: null,
  },
  summer: {
    greeting: "Happy summer,",
    enjoy: "Enjoy the first day of summer!",
    gentle: null,
    look: "summer",
    accent: null,
  },
  independence_day: {
    greeting: "Happy Fourth,",
    enjoy: "Enjoy the Fourth!",
    gentle: null,
    look: "fourth",
    accent: "fireworks",
  },
  labor_day: {
    greeting: "Happy Labor Day,",
    enjoy: "Enjoy Labor Day!",
    gentle: null,
    look: "labor",
    accent: null,
  },
  fall: {
    greeting: "Happy fall,",
    enjoy: "Enjoy the first day of fall!",
    gentle: null,
    look: "fall",
    accent: null,
  },
  diwali: {
    greeting: "Happy Diwali,",
    enjoy: "Enjoy Diwali!",
    gentle: "this Diwali",
    look: "diwali",
    accent: "diyas",
  },
  halloween: {
    greeting: "Happy Halloween,",
    enjoy: "Enjoy Halloween!",
    gentle: null,
    look: "halloween",
    accent: null,
  },
  thanksgiving: {
    greeting: "Happy Thanksgiving,",
    enjoy: "Enjoy Thanksgiving!",
    gentle: "this Thanksgiving",
    look: "thanksgiving",
    accent: null,
  },
  hanukkah: {
    greeting: "Happy Hanukkah,",
    enjoy: "Enjoy Hanukkah!",
    gentle: "this Hanukkah",
    look: "hanukkah",
    accent: null,
  },
  winter: {
    greeting: "Happy winter,",
    enjoy: "Enjoy the first day of winter!",
    gentle: null,
    look: "winter",
    accent: null,
  },
  christmas_eve: {
    greeting: "Merry Christmas,",
    enjoy: "Enjoy Christmas Eve!",
    gentle: "this Christmas Eve",
    look: "christmas",
    accent: "garland",
  },
  christmas: {
    greeting: "Merry Christmas,",
    enjoy: "Enjoy Christmas!",
    gentle: "this Christmas",
    look: "christmas",
    accent: "garland",
  },
  new_years_eve: {
    greeting: "",
    enjoy: "Enjoy New Year's Eve!",
    gentle: "this New Year's Eve",
    look: "newyear",
    accent: "fireworksGold",
  },
};

// Moon calendars have no formula worth trusting here; past these years the
// day simply goes unmarked. Hanukkah is its first full day (first candle the
// evening before), and lasts eight.
const LUNAR_NEW_YEAR: Record<number, string> = {
  2025: "01-29",
  2026: "02-17",
  2027: "02-06",
  2028: "01-26",
  2029: "02-13",
  2030: "02-03",
  2031: "01-23",
  2032: "02-11",
  2033: "01-31",
  2034: "02-19",
  2035: "02-08",
};
const DIWALI: Record<number, string> = {
  2025: "10-20",
  2026: "11-08",
  2027: "10-29",
  2028: "10-17",
  2029: "11-05",
  2030: "10-26",
  2031: "11-14",
  2032: "11-02",
  2033: "10-22",
  2034: "11-10",
  2035: "10-30",
};
const HANUKKAH: Record<number, string> = {
  2025: "12-15",
  2026: "12-05",
  2027: "12-25",
  2028: "12-13",
  2029: "12-02",
  2030: "12-21",
  2031: "12-10",
};
const HANUKKAH_DAYS = 8;

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return iso(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** The `nth` `weekday` (0 is Sunday) of a month. */
function nthWeekday(year: number, month: number, weekday: number, nth: number): string {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return iso(year, month, 1 + ((weekday - first + 7) % 7) + 7 * (nth - 1));
}

/** Western Easter (the anonymous Gregorian computus). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(year, month, day);
}

// Meeus, Astronomical Algorithms, table 27.A: the mean equinoxes and solstices
// of 2000 to 3000, as Julian days. Within about twenty minutes of the true
// moment, which only matters when it falls at midnight.
const SEASON_TERMS = {
  spring: [2451623.80984, 365242.37404, 0.05169, -0.00411, -0.00057],
  summer: [2451716.56767, 365241.62603, 0.00325, 0.00888, -0.0003],
  fall: [2451810.21715, 365242.01767, -0.11575, 0.00337, 0.00078],
  winter: [2451900.05952, 365242.74049, -0.06223, -0.00823, 0.00032],
} as const;

/** The day a season starts on, in a time zone. */
export function seasonStart(
  year: number,
  season: keyof typeof SEASON_TERMS,
  timeZone: string,
): string {
  const y = (year - 2000) / 1000;
  const julianDay = SEASON_TERMS[season].reduce((sum, term, power) => sum + term * y ** power, 0);
  return isoDateIn(new Date((julianDay - 2440587.5) * 86_400_000), timeZone);
}

function isoDateIn(moment: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(moment);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

const DEFAULT_ZONE = "America/New_York";

/**
 * The days worth a word on a date, in the organization's time zone (which
 * only moves the first days of the seasons). Most dates have none; Hanukkah
 * can share a day with Christmas or New Year's.
 */
export function holidaysOn(isoDate: string, timeZone?: string | null): Holiday[] {
  const zone = timeZone || DEFAULT_ZONE;
  const year = Number(isoDate.slice(0, 4));
  const monthDay = isoDate.slice(5);
  const ids: string[] = [];
  const fixed: Record<string, string> = {
    "01-01": "new_years_day",
    "02-14": "valentines_day",
    "02-29": "leap_day",
    "03-17": "st_patricks_day",
    "06-19": "juneteenth",
    "07-04": "independence_day",
    "10-31": "halloween",
    "12-24": "christmas_eve",
    "12-25": "christmas",
    "12-31": "new_years_eve",
  };
  if (fixed[monthDay]) ids.push(fixed[monthDay]);
  if (LUNAR_NEW_YEAR[year] === monthDay) ids.push("lunar_new_year");
  if (DIWALI[year] === monthDay) ids.push("diwali");
  if (easterSunday(year) === isoDate) ids.push("easter");
  if (nthWeekday(year, 9, 1, 1) === isoDate) ids.push("labor_day");
  if (nthWeekday(year, 11, 4, 4) === isoDate) ids.push("thanksgiving");
  for (const season of ["spring", "summer", "fall", "winter"] as const) {
    if (seasonStart(year, season, zone) === isoDate) ids.push(season);
  }
  for (const startYear of [year - 1, year]) {
    const start = HANUKKAH[startYear];
    if (!start) continue;
    const first = `${startYear}-${start}`;
    if (isoDate >= first && isoDate < addDays(first, HANUKKAH_DAYS)) ids.push("hanukkah");
  }
  return ids.map((id) => {
    const spec = DAYS[id];
    // New Year's Eve looks ahead to the year it brings.
    return id === "new_years_eve"
      ? { id, ...spec, greeting: `Cheers to ${year + 1},` }
      : { id, ...spec };
  });
}

/** Dec 20 to 30: the holidays, on a day that has no name of its own. */
export function isHolidaySeason(isoDate: string): boolean {
  const monthDay = isoDate.slice(5);
  return monthDay >= "12-20" && monthDay <= "12-30";
}

function weekdayOf(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The everyday greetings for an hour and weekday, all equally likely. */
export function everydayGreetings(isoDate: string, hour: number): string[] {
  const byHour =
    hour < 4
      ? ["Hello,"]
      : hour < 9
        ? ["Good morning,", "Morning,"]
        : hour < 12
          ? ["Good morning,"]
          : hour < 17
            ? ["Good afternoon,", "Hello,"]
            : hour < 22
              ? ["Good evening,", "Evening,"]
              : ["Good evening,", "Hello,"];
  const weekday = ["Happy Sunday,", null, null, null, null, "Happy Friday,", "Happy Saturday,"][
    weekdayOf(isoDate)
  ];
  return [
    ...byHour,
    ...(weekday ? [weekday] : []),
    ...(isHolidaySeason(isoDate) ? ["Happy holidays,"] : []),
  ];
}

export type HomeGreeting = {
  greeting: string;
  /** The day the greeting names; null on an everyday one. */
  holiday: Holiday | null;
  /** Home's colors and drawing: the day's, or the holidays' through late December. */
  look: HolidayLook | null;
};

/**
 * The greeting's first line for today, in the organization's time zone: a
 * day worth a word always wins, otherwise one everyday greeting drawn at
 * random. `random` returns [0, 1); pick once per visit to Home.
 */
export function pickHomeGreeting({
  isoDate,
  hour,
  timeZone,
  random = Math.random,
}: {
  isoDate: string;
  hour: number;
  timeZone?: string | null;
  random?: () => number;
}): HomeGreeting {
  const draw = <T>(items: readonly T[]): T =>
    items[Math.min(items.length - 1, Math.floor(random() * items.length))];
  const named = holidaysOn(isoDate, timeZone);
  const seasonLook: HolidayLook | null = isHolidaySeason(isoDate) ? "holidays" : null;
  if (named.length > 0) {
    const holiday = draw(named);
    return { greeting: holiday.greeting, holiday, look: holiday.look ?? seasonLook };
  }
  return { greeting: draw(everydayGreetings(isoDate, hour)), holiday: null, look: seasonLook };
}
