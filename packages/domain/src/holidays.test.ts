import { describe, expect, it } from "vitest";
import {
  easterSunday,
  everydayGreetings,
  holidaysOn,
  isHolidaySeason,
  pickHomeGreeting,
  seasonStart,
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
    expect(ids("2027-06-19")).toEqual(["juneteenth"]);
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

  it("reads the moon calendars", () => {
    expect(ids("2027-02-06")).toEqual(["lunar_new_year"]);
    expect(ids("2026-11-08")).toEqual(["diwali"]);
    expect(ids("2027-10-29")).toEqual(["diwali"]);
  });

  it("keeps Hanukkah for its eight days, across the new year too", () => {
    expect(ids("2026-12-04")).toEqual([]);
    expect(ids("2026-12-05")).toEqual(["hanukkah"]);
    expect(ids("2026-12-11")).toEqual(["hanukkah"]);
    expect(ids("2026-12-12")).toEqual(["hanukkah"]);
    expect(ids("2026-12-13")).toEqual([]);
    expect(ids("2027-12-25")).toEqual(["christmas", "hanukkah"]);
    expect(ids("2028-01-01")).toEqual(["new_years_day", "hanukkah"]);
    expect(ids("2028-01-02")).toEqual([]);
  });

  it("finds the first day of each season in the organization's time zone", () => {
    expect(seasonStart(2026, "spring", "America/New_York")).toBe("2026-03-20");
    expect(seasonStart(2026, "summer", "America/Los_Angeles")).toBe("2026-06-21");
    expect(seasonStart(2026, "fall", "America/Chicago")).toBe("2026-09-22");
    expect(seasonStart(2026, "winter", "America/New_York")).toBe("2026-12-21");
    expect(ids("2026-12-21", "America/New_York")).toEqual(["winter"]);
  });

  it("says Cheers to the year New Year's Eve brings", () => {
    expect(holidaysOn("2026-12-31")[0]?.greeting).toBe("Cheers to 2027,");
  });

  it("leaves ordinary days alone, and somber ones unnamed", () => {
    expect(ids("2026-12-11", "America/New_York")).toEqual(["hanukkah"]);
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

  it("adds the weekend, Fridays and the holidays to the draw", () => {
    expect(everydayGreetings("2026-12-11", 10)).toContain("Happy Friday,");
    expect(everydayGreetings("2026-12-12", 10)).toContain("Happy Saturday,");
    expect(everydayGreetings("2026-12-13", 10)).toContain("Happy Sunday,");
    expect(everydayGreetings("2026-12-22", 10)).toContain("Happy holidays,");
    expect(everydayGreetings("2026-12-09", 10)).not.toContain("Happy holidays,");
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
    expect(pickHomeGreeting({ isoDate: "2026-12-25", hour: 9, random: last })).toMatchObject({
      greeting: "Merry Christmas,",
      look: "christmas",
    });
  });

  it("draws between two named days and keeps the look with its greeting", () => {
    const a = pickHomeGreeting({ isoDate: "2027-12-25", hour: 9, random: first });
    const b = pickHomeGreeting({ isoDate: "2027-12-25", hour: 9, random: last });
    expect([a.greeting, b.greeting]).toEqual(["Merry Christmas,", "Happy Hanukkah,"]);
    expect([a.look, b.look]).toEqual(["christmas", "hanukkah"]);
  });

  it("draws an everyday greeting with no look on an ordinary day", () => {
    expect(pickHomeGreeting({ isoDate: "2026-12-02", hour: 6, random: first })).toEqual({
      greeting: "Good morning,",
      holiday: null,
      look: null,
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

  it("keeps today's blue on a named day that has no look", () => {
    expect(pickHomeGreeting({ isoDate: "2028-02-29", hour: 10 }).look).toBeNull();
  });
});
