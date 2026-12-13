import type { MobileScheduleEntry, MobileShiftRequest } from "@dubgrid/contracts";
import { holidaysOn } from "@dubgrid/domain";
import { describe, expect, it, vi } from "vitest";
import { buildCalmHome, formatShiftWhen, type CalmHomeInput } from "./calm-home";

// Each holiday test asks for its own day, so TODAY stays an ordinary one.
vi.mock("@dubgrid/domain", async (actual) => ({
  ...(await actual<typeof import("@dubgrid/domain")>()),
  holidaysOn: vi.fn(() => []),
}));

const TODAY = "2026-12-10"; // a Thursday

type Beside = { name: string; startTime?: string; endTime?: string; arrivedLate?: boolean };

const shift = (date: string, startTime = "07:00:00", endTime = "14:30:00", beside?: Beside) =>
  ({
    employeeId: "me",
    employeeName: "Me",
    date,
    change: null,
    state: { kind: "worked", segments: [], absenceTypeId: beside ? 9 : null },
    presentation: {
      label: "D",
      shiftName: "Day",
      startTime,
      endTime,
      segments: [{ shiftId: 1, jobId: 1, shiftName: "Day", startTime, endTime }],
      restOfDayAbsence: beside ? { absenceTypeId: 9, label: "X", ...beside } : null,
    },
  }) as unknown as MobileScheduleEntry;

const absence = (date: string, name: string, extra: Partial<MobileScheduleEntry> = {}) =>
  ({
    employeeId: "me",
    employeeName: "Me",
    date,
    change: null,
    state: { kind: "absence", segments: [], absenceTypeId: 9 },
    presentation: { label: "X", shiftName: name, startTime: null, endTime: null, segments: [] },
    ...extra,
  }) as unknown as MobileScheduleEntry;

const calm = (days: MobileScheduleEntry[], extra: Partial<CalmHomeInput> = {}) =>
  buildCalmHome({
    todayDate: TODAY,
    currentTime: "09:30",
    linkedEmployeeId: "me",
    weekEntries: days.filter((day) => day.date >= "2026-12-06" && day.date <= "2026-12-12"),
    aheadEntries: days.filter((day) => day.date >= "2026-12-09"),
    aheadEndDate: "2027-01-09",
    requests: [],
    away: null,
    ...extra,
  });

describe("buildCalmHome", () => {
  it("says a day off and the next shift", () => {
    expect(calm([absence(TODAY, "Off"), shift("2026-12-11")])).toEqual({
      headline: "Enjoy your day off!",
      headlines: expect.arrayContaining(["Today is all yours", "A day just for you"]),
      line: null,
      lines: expect.arrayContaining([null, "Off"]),
      scene: "off",
      accent: undefined,
      next: { label: "Next shift", when: "Tomorrow, 7:00 AM", date: "2026-12-11" },
      isWeekEmpty: false,
    });
  });

  it("leaves Home as it is on a day with a shift, before, during and after it", () => {
    for (const currentTime of ["05:00", "09:30", "20:00"]) {
      expect(calm([shift(TODAY)], { currentTime })).toBeNull();
    }
  });

  it("leaves Home as it is until last night's shift ends", () => {
    const days = [shift("2026-12-09", "23:00:00", "07:00:00"), absence(TODAY, "Off")];
    expect(calm(days, { currentTime: "05:00" })).toBeNull();
    expect(calm(days, { currentTime: "07:30" })?.headline).toBe("Enjoy your day off!");
  });

  it("counts days in a row to the last one", () => {
    const off = ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];
    expect(calm(off.map((date) => absence(date, "Vacation")))).toMatchObject({
      headline: "Enjoy your vacation!",
      line: "Dec 10 - 13",
    });
    expect(calm(off.map((date) => absence(date, "PTO")))?.headline).toBe(
      "You're off through Sunday",
    );
  });

  it("shows no dates for one day of an absence before another begins", () => {
    expect(calm([absence(TODAY, "Vacation"), absence("2026-12-11", "Off")])?.line).toBeNull();
  });

  it("claims no end for an absence that goes past what was read", () => {
    expect(
      calm([absence(TODAY, "FMLA"), absence("2026-12-11", "FMLA")], {
        aheadEndDate: "2026-12-11",
      }),
    ).toMatchObject({ headline: "You're on leave", line: "FMLA" });
  });

  it("turns today into tonight in the evening", () => {
    expect(calm([absence(TODAY, "PTO")], { currentTime: "18:00" })?.headline).toBe(
      "You're off tonight",
    );
  });

  it("sees a Saturday night shift still running on Sunday", () => {
    const days = [shift("2026-12-12", "23:00:00", "07:00:00"), absence("2026-12-13", "Off")];
    const sunday = { todayDate: "2026-12-13", weekEntries: [days[1]!], aheadEntries: days };
    expect(calm(days, { ...sunday, currentTime: "02:00" })).toBeNull();
    expect(calm(days, { ...sunday, currentTime: "08:00" })?.headline).toBe("Enjoy your day off!");
  });

  it("never puts jury duty or training at night", () => {
    for (const name of ["Jury Duty", "Training"]) {
      expect(calm([absence(TODAY, name)], { currentTime: "18:00" })?.headline).not.toMatch(
        /tonight/,
      );
    }
  });

  it("is quiet about a called-off shift", () => {
    const calloff = {
      type: "calloff",
      status: "approved",
      requesterEmpId: "me",
      requesterShiftDate: TODAY,
    } as MobileShiftRequest;
    expect(calm([absence(TODAY, "Vacation")], { requests: [calloff] })).toMatchObject({
      headline: "No shift today",
      line: "Vacation · Called off",
      scene: "other",
    });
    expect(calm([], { requests: [calloff] })).toMatchObject({
      headline: "No shift today",
      line: "Called off",
    });
  });

  describe("an absence beside a shift", () => {
    const leftEarly = shift(TODAY, "07:00:00", "11:00:00", {
      name: "Sick",
      startTime: "11:00",
      endTime: "14:30",
    });
    const late = shift(TODAY, "11:00:00", "14:30:00", {
      name: "Personal",
      startTime: "07:00",
      endTime: "11:00",
      arrivedLate: true,
    });

    it("goes calm once they leave early, with no more shifts that day", () => {
      expect(calm([leftEarly], { currentTime: "10:30" })).toBeNull();
      expect(calm([leftEarly, shift("2026-12-12")], { currentTime: "11:00" })).toMatchObject({
        headline: "Take care today",
        line: "Sick from 11:00 AM",
        next: { when: "Saturday, 7:00 AM" },
      });
    });

    it("says when they start while they arrive late, then goes back", () => {
      expect(calm([late], { currentTime: "09:00" })).toMatchObject({
        headline: "You start at 11:00 AM",
        line: "Personal until then",
        next: { label: "Your shift", date: TODAY },
      });
      expect(calm([late], { currentTime: "11:00" })).toBeNull();
    });

    it("waits for the early hours when the part missed falls past midnight", () => {
      const tonight = shift(TODAY, "23:00:00", "02:00:00", {
        name: "Sick",
        startTime: "02:00",
        endTime: "07:00",
      });
      expect(calm([tonight], { currentTime: "10:00" })).toBeNull();
      const lastNight = { ...tonight, date: "2026-12-09" };
      expect(calm([lastNight, absence(TODAY, "Off")], { currentTime: "01:00" })).toBeNull();
      expect(calm([lastNight, absence(TODAY, "Off")], { currentTime: "02:30" })).toMatchObject({
        headline: "Take care tonight",
        line: "Sick from 2:00 AM",
      });
      expect(calm([lastNight, absence(TODAY, "Off")], { currentTime: "09:00" })?.headline).toBe(
        "Enjoy your day off!",
      );
    });

    it("says when they start past midnight", () => {
      const lateNight = shift("2026-12-09", "02:00:00", "07:00:00", {
        name: "Personal",
        startTime: "23:00",
        endTime: "02:00",
        arrivedLate: true,
      });
      expect(calm([lateNight, absence(TODAY, "Off")], { currentTime: "01:00" })).toMatchObject({
        headline: "You start at 2:00 AM",
        next: { when: "Today, 2:00 AM", date: "2026-12-09" },
      });
    });

    it("goes calm after leaving a shift that ends at midnight", () => {
      const evening = shift(TODAY, "15:30:00", "20:00:00", {
        name: "Sick",
        startTime: "20:00",
        endTime: "00:00",
      });
      expect(calm([evening], { currentTime: "19:00" })).toBeNull();
      expect(calm([evening], { currentTime: "20:30" })?.headline).toBe("Take care tonight");
    });

    it("stays the usual Home when it has no times", () => {
      expect(calm([shift(TODAY, "07:00:00", "14:30:00", { name: "Sick" })])).toBeNull();
    });
  });

  it("says you're away and when you're back", () => {
    expect(calm([], { away: { returnDate: "2027-01-05" } })).toMatchObject({
      headline: "You're away",
      line: "Back Tue, Jan 5",
      scene: "leave",
    });
    expect(calm([], { away: { returnDate: null } })?.line).toBeNull();
  });

  it("says a week with nothing in it, and a day with nothing in a busier one", () => {
    expect(calm([])).toMatchObject({
      headline: "You have the whole week free",
      line: "Your shifts show here once they're published.",
      isWeekEmpty: true,
    });
    expect(calm([shift("2026-12-21")])).toMatchObject({
      line: null,
      next: { when: "Mon, Dec 21, 7:00 AM" },
    });
    expect(calm([shift("2026-12-08")])).toMatchObject({
      headline: "You have the whole day free",
      next: null,
      isWeekEmpty: false,
    });
  });

  it("doesn't count a removed shift", () => {
    const removed = { ...shift(TODAY), change: { kind: "deleted" } } as MobileScheduleEntry;
    expect(calm([removed, shift("2026-12-12")])?.headline).toBe("You have the whole day free");
  });
});

describe("formatShiftWhen", () => {
  it("leaves out a time the shift doesn't have", () => {
    expect(formatShiftWhen({ date: "2026-12-14", time: "99:99" }, TODAY)).toBe("Monday");
  });

  describe("on a holiday", () => {
    const on = async (isoDate: string) => {
      const { holidaysOn: real } =
        await vi.importActual<typeof import("@dubgrid/domain")>("@dubgrid/domain");
      vi.mocked(holidaysOn).mockReturnValue(real(isoDate));
    };

    it("enjoys the holiday on a happy or free day, with its touch on the picture", async () => {
      await on("2026-12-25");
      expect(calm([absence(TODAY, "Vacation"), shift("2026-12-11")])).toMatchObject({
        headline: "Enjoy a merry little Christmas!",
        line: "Vacation",
        scene: "vacation",
        accent: "christmas",
      });
      expect(calm([shift("2026-12-11")])?.headline).toBe("Enjoy a merry little Christmas!");
      await on("2027-07-04");
      expect(calm([absence(TODAY, "Off"), shift("2026-12-11")])).toMatchObject({
        headline: "Enjoy the Fourth of July!",
        accent: "independence_day",
      });
    });

    it("wishes care through it on a sick day, where that reads well", async () => {
      await on("2026-12-25");
      expect(calm([absence(TODAY, "Sick"), shift("2026-12-11")])).toMatchObject({
        headline: "Take care this Christmas",
        scene: "sick",
      });
      expect(calm([absence(TODAY, "Sick"), shift("2026-12-11")])?.accent).toBeUndefined();
      await on("2027-07-04");
      expect(calm([absence(TODAY, "Sick"), shift("2026-12-11")])?.headline).toBe("Take care today");
    });

    it("stays quiet for grief and a call-off", async () => {
      await on("2026-12-25");
      expect(calm([absence(TODAY, "Bereavement"), shift("2026-12-11")])?.headline).toBe(
        "Take the time you need",
      );
      const calloff = {
        type: "calloff",
        status: "approved",
        requesterEmpId: "me",
        requesterShiftDate: TODAY,
      } as unknown as MobileShiftRequest;
      expect(
        calm([absence(TODAY, "Vacation"), shift("2026-12-11")], { requests: [calloff] })?.headline,
      ).not.toMatch(/Christmas|Enjoy/);
      vi.mocked(holidaysOn).mockReturnValue([]);
    });
  });
});
