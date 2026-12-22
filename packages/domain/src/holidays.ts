/** Home's own colors and drawing for a day worth a word. */
export type HolidayLook =
  | "newyear"
  | "valentine"
  | "stpatrick"
  | "spring"
  | "summer"
  | "fourth"
  | "labor"
  | "fall"
  | "halloween"
  | "thanksgiving"
  | "winter"
  | "holidays"
  | "christmas";

/** A named day: New Year's Day through New Year's Eve. */
export type HolidayId = keyof typeof DAYS;

/** Which drawing a day gets: its own, or the holidays' through late December. */
export type HolidayArt = HolidayId | "holidays";

type Spec = {
  /**
   * The greeting's first line, one drawn per visit: "Merry Christmas,". The
   * first is the plain one. `{year}` is the year, `{next}` the one after.
   */
  greetings: readonly string[];
  /** The calm page's sentence on a happy day off, always "Enjoy ...!": "Enjoy a merry little Christmas!". */
  enjoy: string;
  /** What a sick day says it in: "this Christmas"; null where that reads oddly. */
  gentle: string | null;
  look: HolidayLook | null;
};

export type Holiday = Spec & {
  id: HolidayId;
  /** The plain greeting: the first of `greetings`. */
  greeting: string;
};

const DAYS = {
  new_years_day: {
    greetings: ["Happy New Year,", "Here's to a fresh start,", "Welcome to {year},"],
    enjoy: "Enjoy a fresh start to {year}!",
    gentle: "this New Year's Day",
    look: "newyear",
  },
  valentines_day: {
    greetings: ["Happy Valentine's Day,", "Sending love your way,", "Love is in the air,"],
    enjoy: "Enjoy a day full of love!",
    gentle: null,
    look: "valentine",
  },
  leap_day: {
    greetings: ["Happy Leap Day,", "It's a bonus day,"],
    enjoy: "Enjoy your bonus day!",
    gentle: null,
    look: null,
  },
  st_patricks_day: {
    greetings: ["Happy St. Patrick's Day,", "Luck of the Irish to you,"],
    enjoy: "Enjoy the luck of the Irish!",
    gentle: null,
    look: "stpatrick",
  },
  spring: {
    greetings: ["Happy first day of spring,", "Spring is here,"],
    enjoy: "Enjoy the first day of spring!",
    gentle: null,
    look: "spring",
  },
  easter: {
    greetings: ["Happy Easter,", "Hoppy Easter,"],
    enjoy: "Enjoy a hoppy Easter!",
    gentle: "this Easter",
    look: "spring",
  },
  summer: {
    greetings: ["Happy first day of summer,", "Summer is here,"],
    enjoy: "Enjoy the longest day of the year!",
    gentle: null,
    look: "summer",
  },
  independence_day: {
    greetings: ["Happy Fourth of July,", "Happy Independence Day,"],
    enjoy: "Enjoy the Fourth of July!",
    gentle: null,
    look: "fourth",
  },
  labor_day: {
    greetings: ["Happy Labor Day,", "Thanks for all you do,"],
    enjoy: "Enjoy a well-earned Labor Day!",
    gentle: null,
    look: "labor",
  },
  fall: {
    greetings: ["Happy first day of fall,", "Sweater weather is here,"],
    enjoy: "Enjoy the first day of fall!",
    gentle: null,
    look: "fall",
  },
  halloween: {
    greetings: ["Happy Halloween,", "Trick or treat,", "Have a spooky one,"],
    enjoy: "Enjoy a spooky Halloween!",
    gentle: null,
    look: "halloween",
  },
  thanksgiving: {
    greetings: ["Happy Thanksgiving,", "Grateful for you,", "Happy Turkey Day,"],
    enjoy: "Enjoy a cozy Thanksgiving!",
    gentle: "this Thanksgiving",
    look: "thanksgiving",
  },
  winter: {
    greetings: ["Happy first day of winter,", "Stay warm and cozy,"],
    enjoy: "Enjoy the first day of winter!",
    gentle: null,
    look: "winter",
  },
  christmas_eve: {
    greetings: ["Merry Christmas Eve,", "Santa's on his way,"],
    enjoy: "Enjoy a magical Christmas Eve!",
    gentle: "this Christmas Eve",
    look: "christmas",
  },
  christmas: {
    greetings: ["Merry Christmas,", "Wishing you a merry Christmas,"],
    enjoy: "Enjoy a merry little Christmas!",
    gentle: "this Christmas",
    look: "christmas",
  },
  new_years_eve: {
    greetings: ["Cheers to {next},", "Ringing in {next},", "Here's to {next},"],
    enjoy: "Enjoy ringing in {next}!",
    gentle: "this New Year's Eve",
    look: "newyear",
  },
} satisfies Record<string, Spec>;

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;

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

// Meeus, Astronomical Algorithms, chapter 27: the mean equinoxes and solstices
// of 2000 to 3000 (table 27.A) corrected by the 24 periodic terms of table
// 27.C, then from Terrestrial to Universal Time. Within a minute of the true
// moment, so the day is right in every time zone unless it falls at midnight.
const SEASON_TERMS = {
  spring: [2451623.80984, 365242.37404, 0.05169, -0.00411, -0.00057],
  summer: [2451716.56767, 365241.62603, 0.00325, 0.00888, -0.0003],
  fall: [2451810.21715, 365242.01767, -0.11575, 0.00337, 0.00078],
  winter: [2451900.05952, 365242.74049, -0.06223, -0.00823, 0.00032],
} as const;
type Season = keyof typeof SEASON_TERMS;

// [A, B, C] of table 27.C: A cos(B + C T), degrees.
const PERIODIC: readonly (readonly [number, number, number])[] = [
  [485, 324.96, 1934.136],
  [203, 337.23, 32964.467],
  [199, 342.08, 20.186],
  [182, 27.85, 445267.112],
  [156, 73.14, 45036.886],
  [136, 171.52, 22518.443],
  [77, 222.54, 65928.934],
  [74, 296.72, 3034.906],
  [70, 243.58, 9037.513],
  [58, 119.81, 33718.147],
  [52, 297.17, 150.678],
  [50, 21.02, 2281.226],
  [45, 247.54, 29929.562],
  [44, 325.15, 31555.956],
  [29, 60.93, 4443.417],
  [18, 155.12, 67555.328],
  [17, 288.79, 4562.452],
  [16, 198.04, 62894.029],
  [14, 199.76, 31436.921],
  [12, 95.39, 14577.848],
  [12, 287.11, 31931.756],
  [12, 320.81, 34777.259],
  [9, 227.73, 1222.114],
  [8, 15.45, 16859.074],
];
const RAD = Math.PI / 180;

/** Terrestrial minus Universal Time in seconds (Espenak and Meeus, 2005 to 2150). */
function deltaTSeconds(year: number): number {
  if (year < 2050) {
    const t = year - 2000;
    return 62.92 + 0.32217 * t + 0.005589 * t * t;
  }
  return -20 + 32 * ((year - 1820) / 100) ** 2 - 0.5628 * (2150 - year);
}

/** The moment a season starts. */
export function seasonMoment(year: number, season: Season): Date {
  const y = (year - 2000) / 1000;
  const mean = SEASON_TERMS[season].reduce((sum, term, power) => sum + term * y ** power, 0);
  const t = (mean - 2451545) / 36525;
  const w = (35999.373 * t - 2.47) * RAD;
  const dLambda = 1 + 0.0334 * Math.cos(w) + 0.0007 * Math.cos(2 * w);
  const s = PERIODIC.reduce((sum, [a, b, c]) => sum + a * Math.cos((b + c * t) * RAD), 0);
  const terrestrial = mean + (0.00001 * s) / dLambda;
  return new Date((terrestrial - 2440587.5) * 86_400_000 - deltaTSeconds(year) * 1000);
}

/** The day a season starts on, in a time zone. */
export function seasonStart(year: number, season: Season, timeZone: string): string {
  return isoDateIn(seasonMoment(year, season), timeZone);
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

/** Where a day falls in a year; null when it has none that year (Leap Day). */
type Rule = (year: number, timeZone: string) => string | null;

const fixed =
  (month: number, day: number): Rule =>
  (year) => {
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCMonth() === month - 1 ? iso(year, month, day) : null;
  };
const nth =
  (month: number, weekday: number, n: number): Rule =>
  (year) =>
    nthWeekday(year, month, weekday, n);
const seasonRule =
  (season: Season): Rule =>
  (year, zone) =>
    seasonStart(year, season, zone);

const RULES: Record<keyof typeof DAYS, Rule> = {
  new_years_day: fixed(1, 1),
  valentines_day: fixed(2, 14),
  leap_day: fixed(2, 29),
  st_patricks_day: fixed(3, 17),
  spring: seasonRule("spring"),
  easter: (year) => easterSunday(year),
  summer: seasonRule("summer"),
  independence_day: fixed(7, 4),
  labor_day: nth(9, 1, 1),
  fall: seasonRule("fall"),
  halloween: fixed(10, 31),
  thanksgiving: nth(11, 4, 4),
  winter: seasonRule("winter"),
  christmas_eve: fixed(12, 24),
  christmas: fixed(12, 25),
  new_years_eve: fixed(12, 31),
};

const DEFAULT_ZONE = "America/New_York";
const yearCache = new Map<string, Map<string, string[]>>();

/** Every named day of a year, by date: each rule runs once per year and zone. */
function calendarOf(year: number, zone: string): Map<string, string[]> {
  const key = `${year}|${zone}`;
  let byDate = yearCache.get(key);
  if (!byDate) {
    byDate = new Map();
    for (const [id, rule] of Object.entries(RULES)) {
      const date = rule(year, zone);
      if (date) byDate.set(date, [...(byDate.get(date) ?? []), id]);
    }
    yearCache.set(key, byDate);
  }
  return byDate;
}

/**
 * The days worth a word on a date, in the organization's time zone (which
 * only moves the first days of the seasons). Each comes from a rule, so the
 * calendar never runs out.
 */
export function holidaysOn(isoDate: string, timeZone?: string | null): Holiday[] {
  const zone = timeZone || DEFAULT_ZONE;
  const year = Number(isoDate.slice(0, 4));
  return (calendarOf(year, zone).get(isoDate) ?? []).map((id) => {
    const holidayId = id as HolidayId;
    const spec: Spec = DAYS[holidayId];
    const fill = (text: string) =>
      text.replace("{year}", String(year)).replace("{next}", String(year + 1));
    const greetings = spec.greetings.map(fill);
    return { id: holidayId, ...spec, greetings, greeting: greetings[0], enjoy: fill(spec.enjoy) };
  });
}

/** The day a named day falls on in a year; null in a year without it (Leap Day). */
export function holidayDate(id: HolidayId, year: number, timeZone?: string | null): string | null {
  return RULES[id](year, timeZone || DEFAULT_ZONE);
}

/** Dec 20 to 30: the holidays, on a day that has no name of its own. */
export function isHolidaySeason(isoDate: string): boolean {
  const monthDay = isoDate.slice(5);
  return monthDay >= "12-20" && monthDay <= "12-30";
}

/**
 * Late December's own greetings. Home wears the holidays then, and words
 * beside a holiday's colors and drawing always speak of it (owner, 2026-12-20).
 */
export const HOLIDAY_SEASON_GREETINGS = [
  "Happy holidays,",
  "Season's greetings,",
  "Happy holiday season,",
  "Warm wishes,",
] as const;

/** A day the calm page may wish well: a named one, or the holidays themselves. */
export type SpokenHoliday = Pick<Holiday, "enjoy" | "gentle"> & { id: HolidayArt };

/** The holidays, from Dec 20 to 30, as the calm page wishes them. */
export const HOLIDAY_SEASON: SpokenHoliday = {
  id: "holidays",
  enjoy: "Enjoy the holidays!",
  gentle: null,
};

/** The first day named on a date, or the holidays on a late-December one. */
export function spokenHolidayOn(isoDate: string, timeZone?: string | null): SpokenHoliday | null {
  return holidaysOn(isoDate, timeZone)[0] ?? (isHolidaySeason(isoDate) ? HOLIDAY_SEASON : null);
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
  return [...byHour, ...(weekday ? [weekday] : [])];
}

export type HomeGreeting = {
  greeting: string;
  /** The day the greeting names; null on an everyday one. */
  holiday: Holiday | null;
  /** Home's colors: the day's, or the holidays' through late December. */
  look: HolidayLook | null;
  /** Home's drawing, likewise; Leap Day has none. */
  art: HolidayArt | null;
};

/**
 * The greeting's first line for today, in the organization's time zone: a
 * day worth a word always wins, then late December's own greetings,
 * otherwise one everyday greeting drawn at random. `random` returns [0, 1); pick once per visit to Home.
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
  const season = isHolidaySeason(isoDate);
  const seasonLook: HolidayLook | null = season ? "holidays" : null;
  const seasonArt: HolidayArt | null = season ? "holidays" : null;
  if (named.length > 0) {
    const holiday = draw(named);
    const art = holiday.look ? holiday.id : seasonArt;
    return { greeting: draw(holiday.greetings), holiday, look: holiday.look ?? seasonLook, art };
  }
  return {
    greeting: draw(season ? HOLIDAY_SEASON_GREETINGS : everydayGreetings(isoDate, hour)),
    holiday: null,
    look: seasonLook,
    art: seasonArt,
  };
}
