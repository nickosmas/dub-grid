import { describe, expect, it } from "vitest";
import {
  buildWeeklyHoursSummary,
  formatShiftClockChange,
  getShiftClockChange,
  getFeaturedMeScheduleSegment,
  findNextShiftStart,
  getSegmentScheduledMinutes,
  getScheduleMonthWeekIndexForDate,
  hasShiftStartedAtTimeRanges,
} from "./index";
import type { ScheduleEntryLike } from "./types";

describe("hasShiftStartedAtTimeRanges", () => {
  // 2026-05-14, 14:30 UTC
  const now = new Date("2026-05-14T14:30:00Z");
  const timeZone = "UTC";

  it("returns false when the shift date has no value", () => {
    expect(
      hasShiftStartedAtTimeRanges({
        shiftDate: null,
        timeRanges: [{ start: "07:00" }],
        now,
        timeZone,
      }),
    ).toBe(false);
  });

  it("treats a past-dated shift as started", () => {
    expect(
      hasShiftStartedAtTimeRanges({
        shiftDate: "2026-05-13",
        timeRanges: [{ start: "23:00" }],
        now,
        timeZone,
      }),
    ).toBe(true);
  });

  it("treats a future-dated shift as not started", () => {
    expect(
      hasShiftStartedAtTimeRanges({
        shiftDate: "2026-05-15",
        timeRanges: [{ start: "01:00" }],
        now,
        timeZone,
      }),
    ).toBe(false);
  });

  it("treats a same-day shift past its start time as started", () => {
    expect(
      hasShiftStartedAtTimeRanges({
        shiftDate: "2026-05-14",
        timeRanges: [{ start: "07:00" }],
        now,
        timeZone,
      }),
    ).toBe(true);
  });

  it("treats a same-day shift before its start time as not started", () => {
    expect(
      hasShiftStartedAtTimeRanges({
        shiftDate: "2026-05-14",
        timeRanges: [{ start: "15:00" }],
        now,
        timeZone,
      }),
    ).toBe(false);
  });

  // Regression: a single-digit hour ("7:00") must not be string-compared
  // against the zero-padded current time ("14:30") — "14:30" < "7:00"
  // lexically, which previously left already-started shifts visible.
  it("handles unpadded single-digit hour start times", () => {
    expect(
      hasShiftStartedAtTimeRanges({
        shiftDate: "2026-05-14",
        timeRanges: [{ start: "7:00" }],
        now,
        timeZone,
      }),
    ).toBe(true);
    expect(
      hasShiftStartedAtTimeRanges({
        shiftDate: "2026-05-14",
        timeRanges: [{ start: "9:30" }],
        now,
        timeZone,
      }),
    ).toBe(true);
  });

  // Regression: the earliest start must be picked numerically, not by
  // lexical string sort (which would rank "15:00" before "7:00").
  it("uses the numerically earliest range start", () => {
    expect(
      hasShiftStartedAtTimeRanges({
        shiftDate: "2026-05-14",
        timeRanges: [{ start: "15:00" }, { start: "7:00" }],
        now,
        timeZone,
      }),
    ).toBe(true);
  });

  it("treats a same-day shift with no resolvable times as started", () => {
    expect(
      hasShiftStartedAtTimeRanges({
        shiftDate: "2026-05-14",
        timeRanges: [],
        now,
        timeZone,
      }),
    ).toBe(true);
  });
});

describe("getFeaturedMeScheduleSegment", () => {
  const todayDate = "2026-05-14";

  const endedTodayEntry: ScheduleEntryLike = {
    employeeId: "emp-1",
    employeeName: "Jordan Lee",
    date: todayDate,
    shiftName: "Night Shift",
    startTime: "00:00",
    endTime: "08:00",
    absenceTypeId: null,
  };

  // Regression: a shift today that already ended must still surface as the
  // featured item, not be treated as "nothing scheduled" just because there's
  // no active/upcoming/away item today and no shift on a later day.
  it("surfaces an already-ended shift today instead of reporting empty", () => {
    const result = getFeaturedMeScheduleSegment({
      currentTime: "20:06",
      entries: [endedTodayEntry],
      rangeStartDate: "2026-05-10",
      selectedDate: todayDate,
      todayDate,
    });

    expect(result.status).toBe("scheduled");
    expect(result.item?.date).toBe(todayDate);
  });

  describe("Upcoming is only the next shift", () => {
    const day = (date: string, startTime = "07:00"): ScheduleEntryLike => ({
      employeeId: "emp-1",
      employeeName: "Jordan Lee",
      date,
      shiftName: "Day Shift",
      startTime,
      endTime: "15:00",
      absenceTypeId: null,
    });
    const week = [day("2026-05-15"), day("2026-05-16"), day("2026-05-18")];
    const pick = (
      selectedDate: string,
      extra: { nextShift?: { date: string; time: string } | null } = {},
    ) =>
      getFeaturedMeScheduleSegment({
        currentTime: "20:06",
        entries: week,
        rangeStartDate: "2026-05-10",
        selectedDate,
        todayDate,
        ...extra,
      });

    it("calls the next shift Upcoming and every later one Scheduled", () => {
      expect(pick(todayDate).status).toBe("upcoming");
      expect(pick("2026-05-15").status).toBe("upcoming");
      expect(pick("2026-05-16").status).toBe("scheduled");
      expect(pick("2026-05-18").status).toBe("scheduled");
    });

    it("trusts the look ahead over the days on screen", () => {
      const earlier = { nextShift: { date: "2026-05-14", time: "21:00" } };
      expect(pick("2026-05-15", earlier).status).toBe("scheduled");
      expect(pick("2026-05-15", { nextShift: null }).status).toBe("scheduled");
    });

    it("keeps a future week's first shift Upcoming only when nothing comes before it", () => {
      const future = (nextShift: { date: string; time: string }) =>
        getFeaturedMeScheduleSegment({
          currentTime: "20:06",
          entries: [day("2026-05-25")],
          nextShift,
          rangeStartDate: "2026-05-24",
          selectedDate: "2026-05-24",
          todayDate,
        }).status;
      expect(future({ date: "2026-05-25", time: "07:00" })).toBe("upcoming");
      expect(future({ date: "2026-05-15", time: "07:00" })).toBe("scheduled");
    });
  });

  describe("findNextShiftStart", () => {
    it("skips absences and shifts that have started", () => {
      const entries: ScheduleEntryLike[] = [
        { ...endedTodayEntry, startTime: "08:00", endTime: "16:00" },
        {
          ...endedTodayEntry,
          date: "2026-05-15",
          shiftName: "Vacation",
          startTime: null,
          endTime: null,
          absenceTypeId: 3,
        },
        { ...endedTodayEntry, date: "2026-05-16", startTime: "19:00:00", endTime: "07:00" },
      ];
      expect(findNextShiftStart(entries, todayDate, "09:30:00")).toEqual({
        date: "2026-05-16",
        time: "19:00",
      });
      expect(findNextShiftStart(entries, todayDate, "07:59")).toEqual({
        date: todayDate,
        time: "08:00",
      });
      expect(findNextShiftStart([], todayDate, "07:59")).toBeNull();
    });
  });

  describe("a shift with no set hours", () => {
    const office = (date: string): ScheduleEntryLike => ({
      employeeId: "emp-1",
      employeeName: "Jordan Lee",
      date,
      shiftName: "Office",
      startTime: null,
      endTime: null,
      absenceTypeId: null,
    });
    const tomorrow = {
      ...endedTodayEntry,
      date: "2026-05-15",
      startTime: "07:00",
      endTime: "15:00",
    };
    const feature = (
      currentTime: string,
      selectedDate = todayDate,
      entries = [office(todayDate), tomorrow],
    ) =>
      getFeaturedMeScheduleSegment({
        currentTime,
        entries,
        rangeStartDate: "2026-05-10",
        selectedDate,
        todayDate,
      });

    it("leads Home on its day with no status, morning and night", () => {
      for (const time of ["00:05", "10:56", "21:00"]) {
        const result = feature(time);
        expect(result.status).toBe("scheduled");
        expect(result.item?.segment.shiftName).toBe("Office");
      }
    });

    it("is Upcoming before its day when it is the next shift", () => {
      expect(feature("18:00", "2026-05-15", [office("2026-05-15")]).status).toBe("upcoming");
    });

    it("stops being the next shift once its day starts", () => {
      expect(findNextShiftStart([office(todayDate), tomorrow], todayDate, "10:56")).toEqual({
        date: "2026-05-15",
        time: "07:00",
      });
      expect(findNextShiftStart([office("2026-05-15")], todayDate, "18:00")).toEqual({
        date: "2026-05-15",
        time: "99:99",
      });
    });
  });

  it("reports empty when there are truly no entries for the week", () => {
    const result = getFeaturedMeScheduleSegment({
      currentTime: "20:06",
      entries: [],
      rangeStartDate: "2026-05-10",
      selectedDate: todayDate,
      todayDate,
    });

    expect(result.status).toBe("empty");
    expect(result.item).toBeNull();
  });

  it("features the first absence of a future week that holds nothing else", () => {
    const result = getFeaturedMeScheduleSegment({
      currentTime: "09:00",
      entries: [
        {
          employeeId: "emp-1",
          employeeName: "Jordan Lee",
          date: "2026-05-19",
          shiftName: "Vacation",
          startTime: null,
          endTime: null,
          absenceTypeId: 3,
        },
      ],
      rangeStartDate: "2026-05-17",
      selectedDate: "2026-05-17",
      todayDate,
    });

    expect(result.status).toBe("absence");
    expect(result.item?.date).toBe("2026-05-19");
  });

  it("keeps last night's overnight shift on duty until it ends, and tonight's out of it", () => {
    const overnight = (date: string): ScheduleEntryLike => ({
      employeeId: "emp-1",
      employeeName: "Jordan Lee",
      date,
      shiftName: "Night Shift",
      startTime: "22:00",
      endTime: "06:00",
      absenceTypeId: null,
    });
    const stillRunning = getFeaturedMeScheduleSegment({
      currentTime: "02:00",
      entries: [overnight("2026-05-13"), overnight(todayDate)],
      rangeStartDate: "2026-05-10",
      selectedDate: todayDate,
      todayDate,
    });
    expect(stillRunning.status).toBe("active");
    expect(stillRunning.item?.date).toBe("2026-05-13");

    const tonightNotYet = getFeaturedMeScheduleSegment({
      currentTime: "02:00",
      entries: [overnight(todayDate)],
      rangeStartDate: "2026-05-10",
      selectedDate: todayDate,
      todayDate,
    });
    expect(tonightNotYet.status).toBe("upcoming");
  });

  it("ends last night's shift at its end minute, whatever the seconds", () => {
    const lastNight: ScheduleEntryLike = {
      employeeId: "emp-1",
      employeeName: "Jordan Lee",
      date: "2026-05-13",
      shiftName: "Night Shift",
      startTime: "23:00:00",
      endTime: "07:00:00",
      absenceTypeId: null,
    };
    const at = (currentTime: string) =>
      getFeaturedMeScheduleSegment({
        currentTime,
        entries: [lastNight],
        rangeStartDate: "2026-05-10",
        selectedDate: todayDate,
        todayDate,
      }).status;
    expect(at("06:59")).toBe("active");
    expect(at("07:00")).not.toBe("active");
    expect(at("07:00:00")).not.toBe("active");
  });

  it("does not call a finished shift upcoming when browsing an earlier day", () => {
    const result = getFeaturedMeScheduleSegment({
      currentTime: "09:00",
      entries: [{ ...endedTodayEntry, date: "2026-05-12" }],
      rangeStartDate: "2026-05-10",
      selectedDate: "2026-05-11",
      todayDate,
    });

    expect(result.status).toBe("scheduled");
    expect(result.item?.date).toBe("2026-05-12");
  });

  it("does not feature a future deleted publication as an upcoming shift", () => {
    const result = getFeaturedMeScheduleSegment({
      currentTime: "20:06",
      entries: [
        {
          ...endedTodayEntry,
          date: "2026-05-16",
          change: { kind: "deleted", previousPresentation: null },
        },
      ],
      rangeStartDate: "2026-05-10",
      selectedDate: todayDate,
      todayDate,
    });

    expect(result).toEqual({ status: "empty", item: null });
  });
});

describe("getScheduleMonthWeekIndexForDate", () => {
  // May 2026: May 1 is a Friday, so the grid's first row starts Sun Apr 26.
  it("returns 0 for the month's start date", () => {
    expect(getScheduleMonthWeekIndexForDate("2026-05-01", "2026-05-01")).toBe(0);
  });

  it("returns 0 for a leading day from the previous month in the first grid row", () => {
    expect(getScheduleMonthWeekIndexForDate("2026-05-01", "2026-04-27")).toBe(0);
  });

  it("returns the correct row for a date later in the month", () => {
    // 2026-05-14 falls in the grid row starting 2026-05-10 (row index 2).
    expect(getScheduleMonthWeekIndexForDate("2026-05-01", "2026-05-14")).toBe(2);
  });
});

describe("a day where only one of two shifts has its own time", () => {
  const day = (customStartTime: string, customEndTime: string): ScheduleEntryLike => ({
    employeeId: "emp-1",
    employeeName: "Jordan Lee",
    date: "2026-11-10",
    shiftName: "Day / Evening",
    startTime: "07:00",
    endTime: "23:00",
    customStartTime,
    customEndTime,
    absenceTypeId: null,
    segments: [
      { startTime: "07:00", endTime: "15:00" },
      { startTime: "15:00", endTime: "23:00" },
    ],
  });

  it("counts the time on the shift that has it", () => {
    expect(buildWeeklyHoursSummary([day("|18:15", "|20:45")]).scheduledHours).toBe(10.5);
    expect(buildWeeklyHoursSummary([day("08:00|", "12:00|")]).scheduledHours).toBe(12);
  });
});

describe("hours across a DST change", () => {
  const NEW_YORK = "America/New_York";
  const night = (overrides: Partial<ScheduleEntryLike> = {}): ScheduleEntryLike => ({
    employeeId: "emp-1",
    employeeName: "Jordan Lee",
    date: "2026-10-31",
    shiftName: "Night Shift",
    startTime: "23:00",
    endTime: "07:00",
    absenceTypeId: null,
    ...overrides,
  });

  it("counts the fall-back night's repeated hour in a segment", () => {
    const segment = { startTime: "23:00", endTime: "07:00" };
    expect(getSegmentScheduledMinutes(night(), segment, null, null, NEW_YORK)).toBe(9 * 60);
    expect(getSegmentScheduledMinutes(night(), segment)).toBe(8 * 60);
  });

  it("totals a week with the real hours of a night across the change", () => {
    const entries = [night({ customStartTime: "23:00", customEndTime: "07:00", segments: [] })];
    expect(buildWeeklyHoursSummary(entries, 40, NEW_YORK).scheduledHours).toBe(9);
    expect(buildWeeklyHoursSummary(entries, 40).scheduledHours).toBe(8);
  });
});

describe("getShiftClockChange", () => {
  const LA = "America/Los_Angeles";

  it("names the hour the clocks move during a night across a change", () => {
    expect(getShiftClockChange("23:00", "07:00", { date: "2026-10-31", timeZone: LA })).toBe(60);
    expect(getShiftClockChange("23:00", "07:00", { date: "2026-03-07", timeZone: LA })).toBe(-60);
    expect(formatShiftClockChange(60)).toBe("clocks go back 1 hour");
    expect(formatShiftClockChange(-60)).toBe("clocks go forward 1 hour");
    expect(formatShiftClockChange(30)).toBe("clocks go back 30 minutes");
  });

  it("is null when the clocks don't move or the shift has no times", () => {
    expect(getShiftClockChange("07:00", "15:00", { date: "2026-11-01", timeZone: LA })).toBeNull();
    expect(getShiftClockChange("23:00", "07:00", { date: "2026-06-13", timeZone: LA })).toBeNull();
    expect(
      getShiftClockChange("23:00", "07:00", { date: "2026-10-31", timeZone: null }),
    ).toBeNull();
    expect(getShiftClockChange(null, "07:00", { date: "2026-10-31", timeZone: LA })).toBeNull();
  });
});
