import type { MobileOpenShift, MobileScheduleEntry, MobileShiftRequest } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import {
  workingThatWeek,
  offersTeamView,
  homeNeeds,
  isHomeWeekEmpty,
  showsWeekCard,
  workingThatDay,
  type HomeNeedsInput,
} from "./home-day";

const entry = (employeeId: string, date: string, extra: Partial<MobileScheduleEntry> = {}) =>
  ({ employeeId, date, ...extra }) as MobileScheduleEntry;

describe("workingThatDay", () => {
  it("lists everyone on that day but the viewer, once each", () => {
    const team = [
      entry("me", "2026-11-03"),
      entry("ana", "2026-11-03"),
      entry("ana", "2026-11-03"),
      entry("ben", "2026-11-04"),
    ];
    expect(workingThatDay(team, "2026-11-03", "me").map((e) => e.employeeId)).toEqual(["ana"]);
  });
});

const NOW = new Date("2026-11-09T12:00:00Z");

const request = (
  id: string,
  extra: Partial<MobileShiftRequest> & Pick<MobileShiftRequest, "type" | "status">,
) =>
  ({
    id,
    requesterEmpId: "ana",
    requesterName: "Ana Diaz",
    requesterShiftDate: "2026-11-12",
    targetEmpId: null,
    targetName: null,
    targetShiftDate: null,
    createdAt: "2026-11-01T00:00:00Z",
    ...extra,
  }) as MobileShiftRequest;

const openShift = (id: string, date: string): MobileOpenShift =>
  ({
    id,
    date,
    focusAreaId: 2,
    focusAreaName: "East Wing",
    needed: 1,
    state: {
      kind: "worked",
      segments: [{ shiftId: 2, jobId: 11, position: 0 }],
      absenceTypeId: null,
      customStartTime: null,
      customEndTime: null,
      seriesId: null,
      fromRecurring: false,
    },
    presentation: {
      label: "Evening Shift",
      focusAreaId: 2,
      focusAreaName: "East Wing",
      displayFocusAreaName: "East Wing",
      startTime: "15:00:00",
      endTime: "23:00:00",
      segments: [],
    },
  }) as unknown as MobileOpenShift;

const needsInput = (extra: Partial<HomeNeedsInput> = {}): HomeNeedsInput => ({
  requests: [],
  openShifts: [],
  entries: [],
  viewerId: "me",
  canApprove: false,
  now: NOW,
  timeZone: "UTC",
  ...extra,
});

describe("homeNeeds", () => {
  const swapAskedOfMe = request("swap", {
    type: "swap",
    status: "open",
    targetEmpId: "me",
    targetName: "Me",
    targetShiftDate: "2026-11-13",
  });
  const callOff = request("calloff", { type: "calloff", status: "pending_approval" });
  const mine = request("mine", {
    type: "calloff",
    status: "pending_approval",
    requesterEmpId: "me",
    requesterName: "Me",
  });

  it("puts what waits on your answer first and your own requests apart", () => {
    const needs = homeNeeds(
      needsInput({ requests: [swapAskedOfMe, callOff, mine] }),
      "2026-11-08",
      "2026-11-14",
    );
    expect(needs.needsYou.map((r) => r.id)).toEqual(["swap"]);
    expect(needs.yours.map((r) => r.id)).toEqual(["mine"]);
  });

  it("counts a request waiting on approval as yours to answer when you approve", () => {
    const needs = homeNeeds(
      needsInput({ requests: [callOff, mine], canApprove: true }),
      "2026-11-08",
      "2026-11-14",
    );
    expect(needs.needsYou.map((r) => r.id)).toEqual(["calloff"]);
    expect(needs.yours.map((r) => r.id)).toEqual(["mine"]);
  });

  it("finds a swap on either of its days", () => {
    const input = needsInput({ requests: [swapAskedOfMe] });
    expect(homeNeeds(input, "2026-11-13", "2026-11-13").needsYou).toHaveLength(1);
    expect(homeNeeds(input, "2026-11-12", "2026-11-12").needsYou).toHaveLength(1);
    expect(homeNeeds(input, "2026-11-14", "2026-11-14").needsYou).toHaveLength(0);
  });

  it("leaves out a request whose shift has started or that is settled", () => {
    const started = request("started", {
      type: "swap",
      status: "open",
      targetEmpId: "me",
      requesterShiftDate: "2026-11-02",
    });
    const approved = request("approved", { type: "calloff", status: "approved" });
    const needs = homeNeeds(
      needsInput({ requests: [started, approved], canApprove: true }),
      "2026-11-01",
      "2026-11-30",
    );
    expect(needs.needsYou).toEqual([]);
  });

  it("offers the open shifts of the range you could take", () => {
    const needs = homeNeeds(
      needsInput({ openShifts: [openShift("tue", "2026-11-10"), openShift("next", "2026-11-17")] }),
      "2026-11-08",
      "2026-11-14",
    );
    expect(needs.openShifts.map((item) => item.key)).toHaveLength(1);
    expect(needs.openShifts[0]).toMatchObject({ kind: "open_shift", date: "2026-11-10" });
  });
});

describe("workingThatWeek", () => {
  it("counts each person once and leaves out the viewer, absences and removals", () => {
    const team = [
      entry("me", "2026-11-10"),
      entry("ana", "2026-11-10"),
      entry("ana", "2026-11-11"),
      entry("ben", "2026-11-12", { absenceTypeId: 4 } as Partial<MobileScheduleEntry>),
    ];
    expect(workingThatWeek(team, "me").map((person) => person.employeeId)).toEqual(["ana"]);
  });
});

describe("isHomeWeekEmpty", () => {
  const none = { needsYou: [], yours: [], openShifts: [] };

  it("is empty with no shift of yours and nothing needing you", () => {
    expect(isHomeWeekEmpty({ entries: [], weekNeeds: none })).toBe(true);
  });

  it("keeps the pane while something in the week needs you", () => {
    expect(
      isHomeWeekEmpty({
        entries: [],
        weekNeeds: { ...none, yours: [request("mine", { type: "calloff", status: "open" })] },
      }),
    ).toBe(false);
  });

  it("keeps the split while you have a shift that week", () => {
    expect(isHomeWeekEmpty({ entries: [entry("me", "2026-11-12")], weekNeeds: none })).toBe(false);
  });
});

describe("showsWeekCard", () => {
  const TODAY = "2026-12-10";
  const item = (absenceTypeId: number | null) =>
    ({
      entry: { state: { kind: absenceTypeId ? "absence" : "worked", absenceTypeId } },
    }) as unknown as NonNullable<Parameters<typeof showsWeekCard>[0]["featured"]>;
  const shows = (
    startDate: string,
    endDate: string,
    absenceTypeId: number | null,
    hasItems = true,
  ) =>
    showsWeekCard({
      range: { startDate, endDate },
      todayDate: TODAY,
      featured: hasItems ? item(absenceTypeId) : null,
      hasItems,
    });

  it("leaves a past week to its days", () => {
    expect(shows("2026-11-29", "2026-12-05", null)).toBe(false);
    expect(shows("2026-11-29", "2026-12-05", 4)).toBe(false);
  });

  it("leads a week ahead with a shift, never an absence", () => {
    expect(shows("2026-12-13", "2026-12-19", null)).toBe(true);
    expect(shows("2026-12-13", "2026-12-19", 4)).toBe(false);
  });

  it("keeps this week's card, and any empty week's", () => {
    expect(shows("2026-12-06", "2026-12-12", 4)).toBe(true);
    expect(shows("2026-11-29", "2026-12-05", null, false)).toBe(true);
  });
});

describe("offersTeamView", () => {
  const absent = (id: string) =>
    entry(id, "2026-11-10", { absenceTypeId: 4 } as Partial<MobileScheduleEntry>);
  it("offers Team while anyone, you included, works that week", () => {
    expect(
      offersTeamView({ entries: [], teamEntries: [entry("ana", "2026-11-10")], known: true }),
    ).toBe(true);
    expect(
      offersTeamView({ entries: [entry("me", "2026-11-10")], teamEntries: [], known: true }),
    ).toBe(true);
  });
  it("hides it when nobody works, absences alone included", () => {
    expect(offersTeamView({ entries: [], teamEntries: [], known: true })).toBe(false);
    expect(
      offersTeamView({ entries: [absent("me")], teamEntries: [absent("ana")], known: true }),
    ).toBe(false);
  });
  it("keeps it until the week is known", () => {
    expect(offersTeamView({ entries: [], teamEntries: [], known: false })).toBe(true);
  });
});
