import { describe, expect, it } from "vitest";
import {
  easterSunday,
  everydayGreetings,
  holidaysOn,
  HOLIDAY_SEASON,
  HOLIDAY_SEASON_GREETINGS,
  isHolidaySeason,
  pickHomeGreeting,
  seasonMoment,
  seasonStart,
  spokenHolidayOn,
} from "./holidays";

const ids = (isoDate: string, zone?: string) => holidaysOn(isoDate, zone).map((h) => h.id);
const first = () => 0;
const last = () => 0.999;

describe("holidaysOn", () => {
  it("names the fixed days", () => {
    expect(ids("2027-01-01")).toEqual(["new_years_day"]);
    expect(ids("2027-02-14")).toEqual(["valentines_day"]);
    expect(ids("2028-02-29")).toEqual(["leap_day"]);
    expect(ids("2027-03-17")).toEqual(["st_patricks_day"]);
    expect(ids("2027-07-04")).toEqual(["independence_day"]);
    expect(ids("2027-10-31")).toEqual(["halloween"]);
    expect(ids("2026-12-24")).toEqual(["christmas_eve"]);
    expect(ids("2026-12-25")).toEqual(["christmas"]);
    expect(ids("2026-12-31")).toEqual(["new_years_eve"]);
  });

  it("works out the days that move", () => {
    expect(ids("2026-11-26")).toEqual(["thanksgiving"]);
    expect(ids("2027-11-25")).toEqual(["thanksgiving"]);
    expect(ids("2026-09-07")).toEqual(["labor_day"]);
    expect(ids("2027-09-06")).toEqual(["labor_day"]);
    expect(ids("2027-03-28")).toEqual(["easter"]);
  });

  it("names only the holidays most Americans celebrate", () => {
    expect(ids("2027-06-19")).toEqual([]); // Juneteenth
    expect(ids("2027-02-06")).toEqual([]); // Lunar New Year
    expect(ids("2026-11-08")).toEqual([]); // Diwali
    expect(ids("2026-12-05")).toEqual([]); // Hanukkah
    expect(ids("2027-05-09")).toEqual([]); // Mother's Day
  });

  it("finds the first day of each season in the organization's time zone", () => {
    expect(seasonStart(2026, "spring", "America/New_York")).toBe("2026-03-20");
    expect(seasonStart(2026, "summer", "America/Los_Angeles")).toBe("2026-06-21");
    expect(seasonStart(2026, "fall", "America/Chicago")).toBe("2026-09-22");
    expect(seasonStart(2026, "winter", "America/New_York")).toBe("2026-12-21");
    expect(ids("2026-12-21", "America/New_York")).toEqual(["winter"]);
  });

  it("times each season within minutes of the published moment", () => {
    const published: [number, "spring" | "summer" | "fall" | "winter", string][] = [
      [2024, "spring", "2024-03-20T03:06Z"],
      [2024, "winter", "2024-12-21T09:20Z"],
      [2025, "summer", "2025-06-21T02:42Z"],
      [2025, "fall", "2025-09-22T18:19Z"],
      [2026, "spring", "2026-03-20T14:46Z"],
      [2026, "summer", "2026-06-21T08:24Z"],
      [2026, "fall", "2026-09-23T00:05Z"],
      [2026, "winter", "2026-12-21T20:50Z"],
      [2027, "winter", "2027-12-22T02:42Z"],
      [2028, "summer", "2028-06-20T20:02Z"],
    ];
    for (const [year, season, moment] of published) {
      const minutesOff =
        Math.abs(seasonMoment(year, season).getTime() - Date.parse(moment)) / 60_000;
      expect(minutesOff, `${season} ${year}`).toBeLessThan(3);
    }
    // The day itself follows the organization: winter 2027 starts on the 21st in New York.
    expect(seasonStart(2027, "winter", "America/New_York")).toBe("2027-12-21");
    expect(seasonStart(2027, "winter", "UTC")).toBe("2027-12-22");
  });

  it("works out Easter for any year", () => {
    const published = {
      2025: "2025-04-20",
      2028: "2028-04-16",
      2029: "2029-04-01",
      2030: "2030-04-21",
      2033: "2033-04-17",
      2035: "2035-03-25",
      2038: "2038-04-25",
      2049: "2049-04-18",
    };
    for (const [year, date] of Object.entries(published)) {
      expect(easterSunday(Number(year))).toBe(date);
    }
  });

  it("never runs out, since every day comes from a rule", () => {
    expect(ids("2061-11-24")).toEqual(["thanksgiving"]);
    expect(ids("2061-09-05")).toEqual(["labor_day"]);
    expect(ids("2100-02-29")).toEqual([]); // not a leap year
    expect(ids("2096-02-29")).toEqual(["leap_day"]);
    for (let year = 2025; year < 2125; year += 1) {
      const thanksgiving = [22, 23, 24, 25, 26, 27, 28].filter((d) =>
        ids(`${year}-11-${d}`).includes("thanksgiving"),
      );
      const laborDay = [1, 2, 3, 4, 5, 6, 7].filter((d) =>
        ids(`${year}-09-0${d}`).includes("labor_day"),
      );
      expect(thanksgiving.length, `${year}`).toBe(1);
      expect(new Date(Date.UTC(year, 10, thanksgiving[0])).getUTCDay()).toBe(4);
      expect(laborDay.length, `${year}`).toBe(1);
      expect(new Date(Date.UTC(year, 8, laborDay[0])).getUTCDay()).toBe(1);
    }
  });

  it("says Cheers to the year New Year's Eve brings", () => {
    const [eve] = holidaysOn("2026-12-31");
    expect(eve?.greeting).toBe("Cheers to 2027,");
    expect(eve?.greetings).toContain("Happy New Year's Eve,");
    expect(eve?.enjoy).toBe("Enjoy New Year's Eve!");
    expect(holidaysOn("2027-01-01")[0]?.greetings).toContain("Welcome to 2027,");
  });

  it("spells out each day in greetings that stay short and calm", () => {
    for (let day = 0; day < 366 * 4; day += 1) {
      const date = new Date(Date.UTC(2027, 0, 1 + day)).toISOString().slice(0, 10);
      for (const holiday of holidaysOn(date)) {
        expect(holiday.greetings.length, holiday.id).toBeGreaterThan(1);
        for (const greeting of holiday.greetings) {
          expect(greeting, holiday.id).toMatch(/^[^!{}]{4,32},$/);
        }
        // The calm page's happy line: it alone ends in "!", and always enjoys.
        expect(holiday.enjoy, holiday.id).toMatch(/^Enjoy [^!{}]+!$/);
      }
    }
    expect(holidaysOn("2027-09-23")[0]?.greeting).toBe("Happy first day of fall,");
  });

  it("leaves ordinary days alone, and somber ones unnamed", () => {
    expect(ids("2026-12-11", "America/New_York")).toEqual([]);
    expect(ids("2027-05-31")).toEqual([]); // Memorial Day
    expect(ids("2027-11-11")).toEqual([]); // Veterans Day
    expect(ids("2027-08-10")).toEqual([]);
  });

  it("offers a gentle phrase only where it reads well", () => {
    const [christmas] = holidaysOn("2026-12-25");
    expect(christmas?.gentle).toBe("this Christmas");
    expect(holidaysOn("2027-07-04")[0]?.gentle).toBeNull();
  });
});

describe("easterSunday", () => {
  it("matches the published dates", () => {
    expect(easterSunday(2026)).toBe("2026-04-05");
    expect(easterSunday(2027)).toBe("2027-03-28");
    expect(easterSunday(2028)).toBe("2028-04-16");
    expect(easterSunday(2030)).toBe("2030-04-21");
  });
});

describe("isHolidaySeason", () => {
  it("covers Dec 20 to 30", () => {
    expect(isHolidaySeason("2026-12-19")).toBe(false);
    expect(isHolidaySeason("2026-12-20")).toBe(true);
    expect(isHolidaySeason("2026-12-30")).toBe(true);
    expect(isHolidaySeason("2026-12-31")).toBe(false);
  });
});

describe("everydayGreetings", () => {
  it("follows the hour", () => {
    expect(everydayGreetings("2026-12-09", 2)).toEqual(["Hello,"]);
    expect(everydayGreetings("2026-12-09", 6)).toEqual(["Good morning,", "Morning,"]);
    expect(everydayGreetings("2026-12-09", 10)).toEqual(["Good morning,"]);
    expect(everydayGreetings("2026-12-09", 14)).toEqual(["Good afternoon,", "Hello,"]);
    expect(everydayGreetings("2026-12-09", 19)).toEqual(["Good evening,", "Evening,"]);
    expect(everydayGreetings("2026-12-09", 23)).toEqual(["Good evening,", "Hello,"]);
  });

  it("adds the weekend and Fridays to the draw", () => {
    expect(everydayGreetings("2026-12-11", 10)).toContain("Happy Friday,");
    expect(everydayGreetings("2026-12-12", 10)).toContain("Happy Saturday,");
    expect(everydayGreetings("2026-12-13", 10)).toContain("Happy Sunday,");
  });

  it("never uses an em dash, an exclamation or an emoji", () => {
    for (let hour = 0; hour < 24; hour += 1) {
      for (const greeting of everydayGreetings("2026-12-25", hour)) {
        expect(greeting).toMatch(/^[A-Za-z' .]+,$/);
      }
    }
  });
});

describe("pickHomeGreeting", () => {
  it("lets a named day win", () => {
    expect(pickHomeGreeting({ isoDate: "2026-12-25", hour: 9, random: first })).toMatchObject({
      greeting: "Merry Christmas,",
      look: "christmas",
      art: "christmas",
    });
    expect(pickHomeGreeting({ isoDate: "2026-12-25", hour: 9, random: last })).toMatchObject({
      greeting: "Wishing you a merry Christmas,",
      look: "christmas",
      art: "christmas",
    });
  });

  it("gives Christmas Eve and New Year's Eve drawings of their own", () => {
    expect(pickHomeGreeting({ isoDate: "2026-12-24", hour: 9 }).art).toBe("christmas_eve");
    expect(pickHomeGreeting({ isoDate: "2026-12-31", hour: 9 }).art).toBe("new_years_eve");
    expect(pickHomeGreeting({ isoDate: "2027-01-01", hour: 9 }).art).toBe("new_years_day");
  });

  it("draws an everyday greeting with no look on an ordinary day", () => {
    expect(pickHomeGreeting({ isoDate: "2026-12-02", hour: 6, random: first })).toEqual({
      greeting: "Good morning,",
      holiday: null,
      look: null,
      art: null,
    });
    expect(pickHomeGreeting({ isoDate: "2026-12-02", hour: 6, random: last }).greeting).toBe(
      "Morning,",
    );
  });

  it("keeps the holidays' look through late December", () => {
    expect(pickHomeGreeting({ isoDate: "2026-12-22", hour: 10, random: first }).look).toBe(
      "holidays",
    );
  });

  it("always speaks of the holidays while Home wears them", () => {
    for (let hour = 0; hour < 24; hour += 1) {
      for (const random of [first, last, () => 0.5]) {
        expect(HOLIDAY_SEASON_GREETINGS).toContain(
          pickHomeGreeting({ isoDate: "2026-12-22", hour, random }).greeting,
        );
      }
    }
    for (const greeting of HOLIDAY_SEASON_GREETINGS) {
      expect(greeting).toMatch(/^[A-Za-z' .]+,$/);
    }
  });

  it("wishes the holidays on a late-December day with no name of its own", () => {
    expect(spokenHolidayOn("2026-12-22")).toBe(HOLIDAY_SEASON);
    expect(spokenHolidayOn("2026-12-25")?.id).toBe("christmas");
    expect(spokenHolidayOn("2026-12-09")).toBeNull();
  });

  it("keeps today's blue on a named day that has no look", () => {
    expect(pickHomeGreeting({ isoDate: "2028-02-29", hour: 10 }).look).toBeNull();
    expect(pickHomeGreeting({ isoDate: "2028-02-29", hour: 10 }).art).toBeNull();
  });
});
