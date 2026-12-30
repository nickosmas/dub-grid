import { describe, expect, it } from "vitest";
import { getScheduleEntrySegmentTimeRange, getScheduleEntryTimeRange } from "./entry-accessors";
import {
  addDaysToIsoDate,
  formatScheduleDateLabel,
  formatScheduleDayReference,
  formatScheduleSpan,
  getScheduleDateTileParts,
  getScheduleMonthHeadings,
  withScheduleWeekday,
  formatScheduleTimeRange,
  formatLocalDateKey,
  getIsoDateInTimeZone,
  getElapsedShiftMinutes,
  getTimeZoneOffsetMinutes,
  getZonedDayRangeUtc,
  getZonedInstant,
  getZonedMidnightUtc,
  isPastDateKey,
  parseLocalDateKey,
  overlapsAdjacentDays,
  timesOverlap,
} from "./dates";

const NEW_YORK = "America/New_York";

describe("parseLocalDateKey / formatLocalDateKey", () => {
  it("round-trips a key through parse then format unchanged", () => {
    for (const key of ["2026-01-01", "2026-08-23", "2026-12-31", "2024-02-29"]) {
      expect(formatLocalDateKey(parseLocalDateKey(key))).toBe(key);
    }
  });

  it("parses local calendar components matching the key, not UTC-shifted ones", () => {
    // Regression guard for the bug this pair replaced: a local-midnight Date
    // formatted back via `.toISOString()` shifts a full day backward on any
    // server timezone ahead of UTC. These assertions only pass if the parser
    // never routes through a UTC conversion.
    const date = parseLocalDateKey("2026-08-23");
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(7); // 0-indexed: August
    expect(date.getDate()).toBe(23);
  });

  it("formats a Date built from local calendar components without going through UTC", () => {
    expect(formatLocalDateKey(new Date(2026, 7, 23))).toBe("2026-08-23");
  });

  it("iterating with setDate stays on local calendar days across a range", () => {
    const start = parseLocalDateKey("2026-08-23");
    const end = parseLocalDateKey("2026-08-29");
    const keys: string[] = [];
    const cursor = new Date(start);
    while (cursor <= end) {
      keys.push(formatLocalDateKey(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    expect(keys).toEqual([
      "2026-08-23",
      "2026-08-24",
      "2026-08-25",
      "2026-08-26",
      "2026-08-27",
      "2026-08-28",
      "2026-08-29",
    ]);
  });
});

describe("getTimeZoneOffsetMinutes", () => {
  it("reports the offset that applies at the given instant", () => {
    expect(getTimeZoneOffsetMinutes(new Date("2026-07-01T12:00:00Z"), NEW_YORK)).toBe(-240);
    expect(getTimeZoneOffsetMinutes(new Date("2026-01-01T12:00:00Z"), NEW_YORK)).toBe(-300);
    expect(getTimeZoneOffsetMinutes(new Date("2026-07-01T12:00:00Z"), "Asia/Tokyo")).toBe(540);
    expect(getTimeZoneOffsetMinutes(new Date("2026-07-01T12:00:00Z"), "UTC")).toBe(0);
  });

  it("ignores milliseconds rather than returning a fractional minute", () => {
    expect(getTimeZoneOffsetMinutes(new Date("2026-07-01T12:00:00.500Z"), NEW_YORK)).toBe(-240);
  });

  it("falls back to UTC for a missing timezone", () => {
    expect(getTimeZoneOffsetMinutes(new Date("2026-07-01T12:00:00Z"), null)).toBe(0);
    expect(getTimeZoneOffsetMinutes(new Date("2026-07-01T12:00:00Z"))).toBe(0);
  });
});

describe("getZonedMidnightUtc", () => {
  it("resolves midnight behind and ahead of UTC", () => {
    expect(getZonedMidnightUtc("2026-09-06", NEW_YORK).toISOString()).toBe(
      "2026-09-06T04:00:00.000Z",
    );
    expect(getZonedMidnightUtc("2026-09-06", "Asia/Tokyo").toISOString()).toBe(
      "2026-09-05T15:00:00.000Z",
    );
    expect(getZonedMidnightUtc("2026-09-06", null).toISOString()).toBe("2026-09-06T00:00:00.000Z");
  });

  it("uses the first instant of the day when local midnight is skipped", () => {
    // Santiago springs forward at 00:00 on this date, so 00:00 never happens.
    const midnight = getZonedMidnightUtc("2026-09-06", "America/Santiago");
    expect(midnight.toISOString()).toBe("2026-09-06T04:00:00.000Z");
    expect(getIsoDateInTimeZone(midnight, "America/Santiago")).toBe("2026-09-06");
  });

  it("lands on the correct instant either side of a DST change", () => {
    expect(getZonedMidnightUtc("2026-03-08", NEW_YORK).toISOString()).toBe(
      "2026-03-08T05:00:00.000Z",
    );
    expect(getZonedMidnightUtc("2026-03-09", NEW_YORK).toISOString()).toBe(
      "2026-03-09T04:00:00.000Z",
    );
    expect(getZonedMidnightUtc("2026-11-01", NEW_YORK).toISOString()).toBe(
      "2026-11-01T04:00:00.000Z",
    );
    expect(getZonedMidnightUtc("2026-11-02", NEW_YORK).toISOString()).toBe(
      "2026-11-02T05:00:00.000Z",
    );
  });
});

describe("getZonedDayRangeUtc", () => {
  it("covers a whole day in the zone, inclusive of the last millisecond", () => {
    expect(getZonedDayRangeUtc("2026-09-06", "2026-09-06", NEW_YORK)).toEqual({
      startAt: "2026-09-06T04:00:00.000Z",
      endAt: "2026-09-07T03:59:59.999Z",
    });
  });

  it("keeps a 23 hour spring-forward day and a 25 hour fall-back day whole", () => {
    expect(getZonedDayRangeUtc("2026-03-08", "2026-03-08", NEW_YORK)).toEqual({
      startAt: "2026-03-08T05:00:00.000Z",
      endAt: "2026-03-09T03:59:59.999Z",
    });
    expect(getZonedDayRangeUtc("2026-11-01", "2026-11-01", NEW_YORK)).toEqual({
      startAt: "2026-11-01T04:00:00.000Z",
      endAt: "2026-11-02T04:59:59.999Z",
    });
  });

  it("spans a week containing a DST change", () => {
    expect(getZonedDayRangeUtc("2026-03-08", "2026-03-14", NEW_YORK)).toEqual({
      startAt: "2026-03-08T05:00:00.000Z",
      endAt: "2026-03-15T03:59:59.999Z",
    });
  });

  it("falls back to UTC days when the organization has no timezone", () => {
    expect(getZonedDayRangeUtc("2026-09-06", "2026-09-06", null)).toEqual({
      startAt: "2026-09-06T00:00:00.000Z",
      endAt: "2026-09-06T23:59:59.999Z",
    });
  });

  it("produces contiguous ranges, so no event can fall between two days", () => {
    for (const timeZone of [NEW_YORK, "Asia/Tokyo", "Australia/Lord_Howe"]) {
      let date = "2026-01-01";
      for (let index = 0; index < 400; index += 1) {
        const next = addDaysToIsoDate(date, 1);
        const { endAt } = getZonedDayRangeUtc(date, date, timeZone);
        expect(Date.parse(endAt) + 1, `${timeZone} ${date}`).toBe(
          getZonedMidnightUtc(next, timeZone).getTime(),
        );
        date = next;
      }
    }
  });
});

describe("timesOverlap", () => {
  it("runs an overnight shift past midnight instead of onto that morning", () => {
    const night = [{ start: "23:00", end: "07:00" }];
    expect(timesOverlap(night, [{ start: "06:00", end: "14:00" }])).toBe(false);
    expect(timesOverlap([{ start: "06:00", end: "14:00" }], night)).toBe(false);
    expect(timesOverlap(night, [{ start: "15:00", end: "23:30" }])).toBe(true);
    expect(timesOverlap(night, [{ start: "22:00", end: "06:00" }])).toBe(true);
    expect(
      timesOverlap([{ start: "07:00", end: "15:00" }], [{ start: "15:00", end: "23:00" }]),
    ).toBe(false);
  });
});

describe("overlapsAdjacentDays", () => {
  const night = [{ start: "23:00", end: "07:00" }];
  const early = [{ start: "05:00", end: "13:00" }];
  const day = [{ start: "07:00", end: "15:00" }];

  it("catches a night shift that runs into the next morning, from either side", () => {
    expect(overlapsAdjacentDays(early, { before: night, after: [] })).toBe(true);
    expect(overlapsAdjacentDays(night, { before: [], after: early })).toBe(true);
  });

  it("lets shifts that only meet, or never cross midnight, stand", () => {
    expect(overlapsAdjacentDays(day, { before: night, after: night })).toBe(false);
    expect(overlapsAdjacentDays(early, { before: day, after: day })).toBe(false);
    expect(overlapsAdjacentDays(night, { before: night, after: night })).toBe(false);
  });
});

describe("isPastDateKey", () => {
  it("is true only for a day before today", () => {
    expect(isPastDateKey("2026-10-27", "2026-10-28")).toBe(true);
    expect(isPastDateKey("2026-10-28", "2026-10-28")).toBe(false);
    expect(isPastDateKey("2026-10-29", "2026-10-28")).toBe(false);
    expect(isPastDateKey("2025-12-31", "2026-01-01")).toBe(true);
  });
});

describe("getZonedInstant", () => {
  it("names the instant a clock time means on an ordinary day", () => {
    expect(getZonedInstant("2026-06-15", "07:00", NEW_YORK).toISOString()).toBe(
      "2026-06-15T11:00:00.000Z",
    );
  });

  it("moves a time inside the spring-forward gap forward by the gap", () => {
    expect(getZonedInstant("2026-03-08", "02:30", NEW_YORK).toISOString()).toBe(
      "2026-03-08T07:30:00.000Z",
    );
  });

  it("takes the first occurrence of a time the fall-back hour repeats", () => {
    expect(getZonedInstant("2026-11-01", "01:30", NEW_YORK).toISOString()).toBe(
      "2026-11-01T05:30:00.000Z",
    );
  });

  it("resolves a skipped midnight forward", () => {
    expect(getZonedInstant("2026-09-06", "00:00", "America/Santiago").toISOString()).toBe(
      "2026-09-06T04:00:00.000Z",
    );
  });
});

describe("getElapsedShiftMinutes", () => {
  it("counts a night shift as the time actually worked across a DST change", () => {
    expect(getElapsedShiftMinutes("2026-03-07", "23:00", "07:00", NEW_YORK)).toBe(7 * 60);
    expect(getElapsedShiftMinutes("2026-10-31", "23:00", "07:00", NEW_YORK)).toBe(9 * 60);
    expect(getElapsedShiftMinutes("2026-06-13", "23:00", "07:00", NEW_YORK)).toBe(8 * 60);
  });

  it("leaves a day shift on a change day at its clock length", () => {
    expect(getElapsedShiftMinutes("2026-03-08", "07:00", "15:00", NEW_YORK)).toBe(8 * 60);
    expect(getElapsedShiftMinutes("2026-11-01", "07:00", "15:00", NEW_YORK)).toBe(8 * 60);
  });

  it("counts a start inside the gap from the moment it resolves to", () => {
    expect(getElapsedShiftMinutes("2026-03-08", "02:30", "07:00", NEW_YORK)).toBe(210);
  });

  it("runs a shift whose end equals its start for a full day", () => {
    expect(getElapsedShiftMinutes("2026-06-13", "07:00", "07:00", NEW_YORK)).toBe(24 * 60);
  });

  it("is clock arithmetic when the organization has no timezone", () => {
    expect(getElapsedShiftMinutes("2026-10-31", "23:00", "07:00", null)).toBe(8 * 60);
    expect(getElapsedShiftMinutes("2026-10-31", "07:30", "15:00", undefined)).toBe(450);
  });
});

describe("formatScheduleTimeRange", () => {
  it("names both days when a shift ends at or past midnight on a known day", () => {
    expect(formatScheduleTimeRange("14:30", "00:00", "2026-12-06")).toBe(
      "Sun 2:30 PM - Mon 12:00 AM",
    );
    expect(formatScheduleTimeRange("23:00:00", "07:00:00", "2026-12-12")).toBe(
      "Sat 11:00 PM - Sun 7:00 AM",
    );
  });

  it("keeps a same-day shift, or one with no day, to its times", () => {
    expect(formatScheduleTimeRange("07:00", "15:30", "2026-12-06")).toBe("7:00 AM - 3:30 PM");
    expect(formatScheduleTimeRange("14:30", "00:00")).toBe("2:30 PM - 12:00 AM");
  });
});

describe("entry time ranges with namesDays", () => {
  const entry = {
    employeeId: "e1",
    employeeName: "Ava Stone",
    date: "2026-12-06",
    presentation: {
      label: "E",
      shiftName: "Evening Shift",
      startTime: "15:30",
      endTime: "00:00",
      segments: [],
    },
  } as Parameters<typeof getScheduleEntryTimeRange>[0];

  it("names both days only when asked", () => {
    expect(getScheduleEntryTimeRange(entry)).toBe("3:30 PM - 12:00 AM");
    expect(getScheduleEntryTimeRange(entry, { namesDays: true })).toBe(
      "Sun 3:30 PM - Mon 12:00 AM",
    );
    expect(
      getScheduleEntrySegmentTimeRange({ startTime: "23:00", endTime: "07:00" }, "2026-12-06"),
    ).toBe("Sun 11:00 PM - Mon 7:00 AM");
  });
});

// Tue Dec 8, 2026: this week runs Sun Dec 6 to Sat Dec 12.
const TODAY = "2026-12-08";

describe("formatScheduleSpan", () => {
  it("names the month once inside one month, and both across two", () => {
    expect(formatScheduleSpan("2026-12-13", "2026-12-19", TODAY)).toBe("Dec 13 - 19");
    expect(formatScheduleSpan("2026-11-29", "2026-12-05", TODAY)).toBe("Nov 29 - Dec 5");
  });

  it("leaves the year off inside today's year, however far", () => {
    expect(formatScheduleSpan("2026-01-04", "2026-01-10", TODAY)).toBe("Jan 4 - 10");
  });

  it("names the year as soon as a day leaves today's year", () => {
    expect(formatScheduleSpan("2026-12-27", "2027-01-02", TODAY)).toBe("Dec 27 - Jan 2, 2027");
    expect(formatScheduleSpan("2027-01-03", "2027-01-09", TODAY)).toBe("Jan 3 - 9, 2027");
    expect(formatScheduleSpan("2025-12-21", "2025-12-27", TODAY)).toBe("Dec 21 - 27, 2025");
  });

  it("names each year when a span outside today's year crosses one", () => {
    expect(formatScheduleSpan("2025-12-28", "2026-01-03", TODAY)).toBe(
      "Dec 28, 2025 - Jan 3, 2026",
    );
  });

  it("leaves the year off while today is unknown", () => {
    expect(formatScheduleSpan("2027-06-06", "2027-06-12", null)).toBe("Jun 6 - 12");
  });
});

describe("getScheduleDateTileParts", () => {
  it("reads weekday over day inside this week", () => {
    expect(getScheduleDateTileParts("2026-12-12", TODAY)).toEqual({
      topLabel: "SAT",
      dayLabel: "12",
      yearLabel: null,
      namesMonth: false,
      accessibilityLabel: "Sat, Dec 12",
    });
    expect(getScheduleDateTileParts("2026-12-06", TODAY).topLabel).toBe("SUN");
  });

  it("names the month outside this week, either way", () => {
    expect(getScheduleDateTileParts("2026-12-05", TODAY)).toMatchObject({
      topLabel: "DEC",
      dayLabel: "5",
      namesMonth: true,
      yearLabel: null,
    });
    expect(getScheduleDateTileParts("2026-09-26", TODAY).topLabel).toBe("SEP");
    expect(getScheduleDateTileParts("2027-01-04", TODAY)).toMatchObject({
      topLabel: "JAN",
      yearLabel: null,
    });
  });

  it("adds the year only more than 6 months away", () => {
    expect(getScheduleDateTileParts("2026-06-08", TODAY).yearLabel).toBeNull();
    expect(getScheduleDateTileParts("2026-06-07", TODAY)).toMatchObject({
      topLabel: "JUN",
      yearLabel: "2026",
      accessibilityLabel: "Sun, Jun 7, 2026",
    });
    expect(getScheduleDateTileParts("2025-11-14", TODAY).yearLabel).toBe("2025");
    expect(getScheduleDateTileParts("2027-06-09", TODAY).yearLabel).toBe("2027");
  });

  it("keeps the weekday where the surface names the month, or today is unknown", () => {
    expect(getScheduleDateTileParts("2025-11-14", TODAY, { monthShown: true })).toMatchObject({
      topLabel: "FRI",
      yearLabel: null,
      namesMonth: false,
    });
    expect(getScheduleDateTileParts("2025-11-14", null).topLabel).toBe("FRI");
  });
});

describe("date text", () => {
  it("adds the year past 6 months", () => {
    expect(formatScheduleDateLabel("2026-09-26", TODAY)).toBe("Sat, Sep 26");
    expect(formatScheduleDateLabel("2025-11-14", TODAY)).toBe("Fri, Nov 14, 2025");
  });

  it("names a day by weekday alone only inside this week", () => {
    expect(formatScheduleDayReference("2026-12-06", TODAY)).toBe("Sun");
    expect(formatScheduleDayReference("2027-01-03", TODAY)).toBe("Sun, Jan 3");
  });

  it("adds the weekday to a time line unless it already names it", () => {
    expect(withScheduleWeekday("7:00 AM - 3:30 PM", "2026-09-26")).toBe("Sat 7:00 AM - 3:30 PM");
    expect(withScheduleWeekday("Sun 3:30 PM - Mon 12:00 AM", "2026-09-27")).toBe(
      "Sun 3:30 PM - Mon 12:00 AM",
    );
  });
});

describe("getScheduleMonthHeadings", () => {
  it("heads each month once the list leaves this week", () => {
    expect(getScheduleMonthHeadings(["2026-12-10", "2026-12-28", "2027-01-02"], TODAY)).toEqual([
      "December",
      null,
      "January",
    ]);
    expect(getScheduleMonthHeadings(["2027-01-02", "2027-01-09"], TODAY)).toEqual([
      "January",
      null,
    ]);
  });

  it("adds no heading while every day is in this week", () => {
    expect(getScheduleMonthHeadings(["2026-12-09", "2026-12-12"], TODAY)).toEqual([null, null]);
    expect(getScheduleMonthHeadings(["2026-12-09"], null)).toEqual([null]);
  });

  it("names the year of a month more than 6 months away", () => {
    expect(getScheduleMonthHeadings(["2025-11-14"], TODAY)).toEqual(["November 2025"]);
  });
});
