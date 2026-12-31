import { describe, expect, it } from "vitest";
import { buildHomeShiftCard, defaultHomeCardDate, type HomeCardItem } from "./homeShiftCardModel";

const ME = "me";
const TODAY = "2026-12-01";

let seq = 0;
function item(overrides: Partial<HomeCardItem>): HomeCardItem {
  seq += 1;
  return {
    key: `k${seq}`,
    employeeId: ME,
    employeeName: "Aisha Rahman",
    dateKey: TODAY,
    isAbsence: false,
    absenceTypeId: null,
    title: "Day Shift",
    startTime: "07:00",
    endTime: "15:00",
    sortTime: overrides.startTime ?? "07:00",
    shiftId: 1,
    focusAreaId: 10,
    focusAreaName: "East Wing",
    jobName: "Certified Nursing Assistant",
    isMentored: false,
    isGeneral: false,
    isDeletedHistory: false,
    changeKind: null,
    previous: null,
    notes: [],
    ...overrides,
  };
}

const at = (hour: number, minute = 0) => hour * 60 + minute;

function card(
  items: HomeCardItem[],
  dateKey = TODAY,
  nowMinutes = at(14, 40),
  extra: Partial<Parameters<typeof buildHomeShiftCard>[0]> = {},
) {
  return buildHomeShiftCard({
    dateKey,
    todayKey: TODAY,
    nowMinutes,
    viewerId: ME,
    items,
    absenceNameById: new Map([
      [5, "Vacation"],
      [6, "Day off"],
      [7, "Sick"],
    ]),
    dayOffAbsenceTypeId: 6,
    areaLabel: "Wing",
    ...extra,
  });
}

describe("buildHomeShiftCard: shifts", () => {
  it("shows a shift on duty with its countdown, progress and facts", () => {
    const result = card([item({})]);
    expect(result.kind).toBe("shifts");
    expect(result.badge).toEqual({ label: "On duty", tone: "green" });
    const [shift] = result.shifts;
    expect(shift.time).toBe("7:00 AM - 3:00 PM");
    expect(shift.countdown).toBe("20m left");
    expect(shift.countdownTone).toBe("green");
    expect(shift.progress).toBeCloseTo(460 / 480);
    expect(shift.facts).toEqual([
      { label: "Job", value: "Certified Nursing Assistant" },
      { label: "Wing", value: "East Wing" },
      { label: "Hours", value: "8h" },
    ]);
  });

  it("names no job for a shift on its default job", () => {
    const [shift] = card([item({ jobName: null })]).shifts;
    expect(shift.facts.map((fact) => fact.label)).toEqual(["Wing", "Hours"]);
  });

  it("reads later today, tomorrow, upcoming and done", () => {
    expect(card([item({})], TODAY, at(5, 0)).badge?.label).toBe("Later today");
    expect(card([item({})], TODAY, at(5, 0)).shifts[0].countdown).toBe("Starting in 2h");
    expect(card([item({})], TODAY, at(4, 50)).shifts[0].countdown).toBe("Starting in 2h 10m");
    const tomorrow = card([item({ dateKey: "2026-12-02" })], "2026-12-02");
    expect(tomorrow.badge).toEqual({ label: "Tomorrow", tone: "blue" });
    expect(tomorrow.shifts[0].countdown).toBe("Starting in 16h 20m");
    const later = card([item({ dateKey: "2026-12-06" })], "2026-12-06");
    expect(later.badge?.label).toBe("Upcoming");
    expect(later.shifts[0].countdown).toBe("Starting in 4d 16h");
    const done = card([item({})], TODAY, at(16, 0));
    expect(done.badge).toEqual({ label: "Done", tone: "quiet" });
    expect(done.shifts[0].countdown).toBeNull();
    expect(card([item({ dateKey: "2026-11-30" })], "2026-11-30").badge?.label).toBe("Done");
  });

  it("reads a shift with no times by its date", () => {
    const general = (dateKey: string) =>
      card(
        [
          item({
            dateKey,
            title: "General shift",
            isGeneral: true,
            startTime: null,
            endTime: null,
          }),
        ],
        dateKey,
      ).badge;
    // No status line on its day (owner, 2026-12-19).
    expect(general(TODAY)).toBeNull();
    expect(general("2026-12-02")).toEqual({ label: "Tomorrow", tone: "blue" });
    expect(general("2026-12-05")).toEqual({ label: "Upcoming", tone: "blue" });
    expect(general("2026-11-30")).toEqual({ label: "Done", tone: "quiet" });
  });

  it("gives a shift with no set hours no status on its day, morning or night", () => {
    const office = item({ title: "Office", isGeneral: true, startTime: null, endTime: null });
    for (const now of [at(0, 5), at(10, 56), at(21)]) {
      expect(card([office], TODAY, now).badge).toBeNull();
    }
    const ahead = { ...office, dateKey: "2026-12-04" };
    expect(card([ahead], "2026-12-04", at(9)).badge?.label).toBe("Upcoming");
  });

  it("keeps a timed shift's status on a day it shares with a shift with no set hours", () => {
    const office = item({ title: "Office", isGeneral: true, startTime: null, endTime: null });
    const timed = item({ startTime: "13:00", endTime: "17:00", sortTime: "13:00:00" });
    expect(card([office, timed], TODAY, at(10)).badge?.label).toBe("Later today");
    expect(card([office, timed], TODAY, at(14)).badge?.label).toBe("On duty");
  });

  it("names a General shift by its job, without repeating it as a fact", () => {
    const result = card([
      item({ title: "Admin", jobName: "Admin", isGeneral: true, shiftId: null }),
    ]);
    expect(result.shifts[0].name).toBe("Admin");
    expect(result.shifts[0].facts).not.toContainEqual({ label: "Job", value: "Admin" });
    expect(result.shifts[0].facts).toContainEqual({ label: "Wing", value: "East Wing" });
  });

  it("boxes each shift of a two-shift day", () => {
    const result = card(
      [
        item({}),
        item({
          title: "Evening Shift",
          shiftId: 2,
          startTime: "15:00",
          endTime: "23:00",
          focusAreaName: "Memory Care",
          focusAreaId: 11,
        }),
      ],
      TODAY,
      at(10, 0),
    );
    expect(result.shifts).toHaveLength(2);
    expect(result.shifts[1].facts).toContainEqual({ label: "Wing", value: "Memory Care" });
    expect(result.shifts[1].countdown).toBe("Starting in 5h");
    expect(result.badge?.label).toBe("On duty");
    expect(result.daySpan).toBe("7:00 AM - 11:00 PM · 16h");
  });

  it("leaves out a shift already done unless the day was picked", () => {
    const day = [
      item({}),
      item({ title: "Evening Shift", shiftId: 2, startTime: "15:00", endTime: "23:00" }),
    ];
    const opened = card(day, TODAY, at(16, 0), { hideDone: true });
    expect(opened.shifts.map((shift) => shift.name)).toEqual(["Evening Shift"]);
    const picked = card(day, TODAY, at(16, 0));
    expect(picked.shifts.map((shift) => shift.name)).toEqual(["Day Shift", "Evening Shift"]);
    const allDone = card(day, TODAY, at(23, 30), { hideDone: true });
    expect(allDone.shifts).toHaveLength(2);
  });

  it("names both days for an overnight shift and keeps it on duty after midnight", () => {
    const night = item({
      dateKey: "2026-11-30",
      title: "Night Shift",
      shiftId: 3,
      startTime: "23:00",
      endTime: "07:00",
    });
    const result = card([night], "2026-11-30", at(2, 0));
    expect(result.shifts[0].time).toBe("Mon 11:00 PM - Tue 7:00 AM");
    expect(result.badge?.label).toBe("On duty");
    expect(result.shifts[0].countdown).toBe("5h left");
    expect(defaultHomeCardDate([night], ME, TODAY, at(2, 0))).toBe("2026-11-30");
  });

  it("tags no published change, says nothing of what it was, and leaves a removed shift off", () => {
    const previous = { before: "Day Shift" };
    const changed = card([item({ changeKind: "modified", previous, isMentored: true })]).shifts[0];
    // A publish's change is news on Home, told once in What changed (item 62).
    expect(changed.change).toBeNull();
    expect(changed.previous).toBe(previous);
    expect(changed).not.toHaveProperty("wasName");
    expect(changed).not.toHaveProperty("wasTime");
    expect(changed.facts).toContainEqual({ label: "Training", value: "Mentored" });
    expect(changed.facts).toContainEqual({ label: "Job", value: "Certified Nursing Assistant" });
    expect(card([item({ changeKind: "new" })]).shifts[0].change).toBeNull();
    // A removed shift is told in What changed, not shown.
    expect(
      card([item({ isDeletedHistory: true, changeKind: "deleted", removalHidden: true })]).badge
        ?.label,
    ).toBe("Nothing scheduled");
    expect(card([item({ isDeletedHistory: true, changeKind: "deleted" })]).shifts).toEqual([]);
  });

  it("places an absence beside a shift in the box it meets", () => {
    const leftEarly = card(
      [
        item({}),
        item({
          title: "Sick",
          isAbsence: true,
          startTime: "11:00",
          endTime: "15:00",
          sortTime: "11:00",
        }),
      ],
      TODAY,
      at(9, 0),
    );
    expect(leftEarly.shifts).toHaveLength(1);
    // The bar names and times it, so it leaves the absence lines.
    expect(leftEarly.shifts[0].absences).toEqual([]);
    expect(leftEarly.shifts[0].callOff).toEqual([
      { kind: "worked", name: "Worked", start: 420, end: 660 },
      { kind: "absent", name: "Sick", start: 660, end: 900 },
    ]);

    const twoShifts = card(
      [
        item({ startTime: "07:00", endTime: "11:00", sortTime: "07:00" }),
        item({
          title: "Evening Shift",
          shiftId: 2,
          startTime: "15:00",
          endTime: "23:00",
          sortTime: "15:00",
        }),
        item({
          title: "Personal",
          isAbsence: true,
          startTime: "15:00",
          endTime: "17:00",
          sortTime: "15:00",
        }),
      ],
      TODAY,
      at(9, 0),
    );
    expect(twoShifts.shifts[0].absences).toEqual([]);
    expect(twoShifts.shifts[0].callOff).toBeNull();
    expect(twoShifts.shifts[1].callOff?.map((part) => [part.kind, part.name])).toEqual([
      ["absent", "Personal"],
      ["worked", "Worked"],
    ]);

    const restOfDay = card([
      item({}),
      item({ title: "Sick", isAbsence: true, startTime: null, endTime: null, sortTime: "99:99" }),
    ]);
    expect(restOfDay.kind).toBe("shifts");
    expect(restOfDay.shifts[0].absences).toEqual([{ name: "Sick", time: "Rest of the day" }]);
  });

  it("lists who works the same shift and focus area, with their job, Mentored and notes", () => {
    const result = card([
      item({}),
      item({
        employeeId: "b",
        employeeUserId: "user-b",
        employeeAvatarColor: 14,
        employeeName: "Maria S.",
        jobName: "Registered Nurse",
      }),
      item({
        employeeId: "a",
        employeeName: "Jordan P.",
        startTime: "07:00",
        endTime: "11:00",
        isMentored: true,
        notes: ["Readings"],
      }),
      item({ employeeId: "c", employeeName: "Other Wing", focusAreaId: 99 }),
      item({ employeeId: "d", employeeName: "Sick Sam", isAbsence: true }),
      item({ employeeId: "b", employeeName: "Maria S." }),
    ]);
    expect(result.shifts[0].workingWith).toEqual([
      {
        key: "a",
        userId: null,
        avatarColor: null,
        name: "Jordan P.",
        job: "Certified Nursing Assistant",
        jobTone: null,
        mentored: true,
        notes: ["Readings"],
      },
      // Their stored color tints the avatar, as everywhere else in the app.
      {
        key: "b",
        userId: "user-b",
        avatarColor: 14,
        name: "Maria S.",
        job: "Registered Nurse",
        jobTone: null,
        mentored: false,
        notes: [],
      },
    ]);
  });

  it("lists Working with by job seniority, then staff seniority", () => {
    const result = card([
      item({}),
      item({ employeeId: "a", employeeName: "Ann CNA", jobRank: 1, employeeSeniority: 1 }),
      item({ employeeId: "b", employeeName: "Bo RN", jobRank: 0, employeeSeniority: 9 }),
      item({ employeeId: "c", employeeName: "Cy RN", jobRank: 0, employeeSeniority: 2 }),
      item({ employeeId: "d", employeeName: "Di", jobRank: null, employeeSeniority: 0 }),
    ]);
    expect(result.shifts[0].workingWith.map((mate) => mate.name)).toEqual([
      "Cy RN",
      "Bo RN",
      "Ann CNA",
      "Di",
    ]);
  });

  it("names the next shift after the day", () => {
    const result = card([item({}), item({ dateKey: "2026-12-03", title: "Evening Shift" })]);
    expect(result.next).toBe("Thu, Dec 3 · Evening Shift");
  });
});

describe("buildHomeShiftCard: days with no shift", () => {
  it("shows a whole-day absence with its run", () => {
    const vacation = ["2026-12-02", "2026-12-03", "2026-12-04"].map((dateKey) =>
      item({
        dateKey,
        title: "Vacation",
        isAbsence: true,
        absenceTypeId: 5,
        startTime: null,
        endTime: null,
      }),
    );
    const result = card(vacation, "2026-12-03");
    expect(result.kind).toBe("absence");
    expect(result.badge).toEqual({ label: "Vacation", tone: "quiet" });
    expect(result.summary).toEqual({ title: "Vacation", line: "All day · Dec 2 - 4" });
    expect(card([vacation[0]], "2026-12-02").summary?.line).toBe("All day");
  });

  it("reads the day off absence as Day off", () => {
    const result = card(
      [
        item({
          dateKey: "2026-12-02",
          title: "OFF",
          isAbsence: true,
          absenceTypeId: 6,
          startTime: null,
          endTime: null,
        }),
      ],
      "2026-12-02",
    );
    expect(result.kind).toBe("dayOff");
    expect(result.summary?.title).toBe("Day off");
  });

  it("shows Away with and without a return date", () => {
    const until = card([], "2026-12-02", at(9), {
      person: { status: "inactive", awayUntil: "2026-12-14" },
    });
    expect(until.kind).toBe("away");
    expect(until.summary?.title).toBe("Away until Mon, Dec 14");
    const open = card([], "2026-12-02", at(9), { person: { status: "inactive" } });
    expect(open.summary?.title).toBe("Away");
  });

  it("shows the first day ahead", () => {
    const result = card([], "2026-12-02", at(9), {
      person: { status: "active", firstDay: "2026-12-07" },
    });
    expect(result.kind).toBe("beforeFirstDay");
    expect(result.badge).toEqual({ label: "First day ahead", tone: "blue" });
    expect(result.summary?.title).toBe("Your first day is Mon, Dec 7");
  });

  it("says nothing is scheduled, with the next shift when there is one", () => {
    const withNext = card([item({ dateKey: "2026-12-03", title: "Evening Shift" })], "2026-12-02");
    expect(withNext.kind).toBe("empty");
    expect(withNext.summary).toEqual({
      title: "Nothing scheduled",
      line: "Next: Thu, Dec 3 · Evening Shift",
    });
    expect(card([], "2026-12-02").summary?.line).toBe("No shifts ahead yet");
  });
});

describe("defaultHomeCardDate", () => {
  it("opens on today while a shift is on or ahead, else the next day with a shift", () => {
    const items = [item({}), item({ dateKey: "2026-12-03" })];
    expect(defaultHomeCardDate(items, ME, TODAY, at(6))).toBe(TODAY);
    expect(defaultHomeCardDate(items, ME, TODAY, at(16))).toBe("2026-12-03");
    expect(defaultHomeCardDate([], ME, TODAY, at(16))).toBe(TODAY);
    expect(
      defaultHomeCardDate([item({ dateKey: "2026-12-05", employeeId: "other" })], ME, TODAY, at(9)),
    ).toBe(TODAY);
  });

  it("opens on today's absence rather than skipping to the next shift", () => {
    const vacation = item({
      isAbsence: true,
      absenceTypeId: 5,
      title: "Vacation",
      startTime: null,
      endTime: null,
    });
    const nextShift = item({ dateKey: "2026-12-03" });
    expect(defaultHomeCardDate([vacation, nextShift], ME, TODAY, at(9))).toBe(TODAY);
    expect(defaultHomeCardDate([nextShift], ME, TODAY, at(9))).toBe("2026-12-03");
  });

  it("holds today all day for a shift with no set hours", () => {
    const office = item({ title: "Office", isGeneral: true, startTime: null, endTime: null });
    const nextShift = item({ dateKey: "2026-12-03" });
    expect(defaultHomeCardDate([office, nextShift], ME, TODAY, at(8))).toBe(TODAY);
    expect(defaultHomeCardDate([office, nextShift], ME, TODAY, at(23, 30))).toBe(TODAY);
    const yesterday = item({ ...office, dateKey: "2026-11-30" });
    expect(defaultHomeCardDate([yesterday, nextShift], ME, TODAY, at(8))).toBe("2026-12-03");
  });
});

describe("buildHomeShiftCard: requests and publisher", () => {
  const tomorrow = "2026-12-02";
  const shift = () => item({ dateKey: tomorrow });
  const publishes = [
    {
      startDate: "2026-11-29",
      endDate: "2026-12-12",
      publishedAt: "2026-11-28T23:30:00Z",
      publishedBy: "p1",
    },
    {
      startDate: "2026-11-29",
      endDate: "2026-12-05",
      publishedAt: "2026-11-20T17:00:00Z",
      publishedBy: "p2",
    },
  ];
  const base = { publishes, timeZone: "America/Los_Angeles" };

  it("names the latest publish that covers the day, without a name when hidden", () => {
    const named = card([shift()], tomorrow, at(9), {
      ...base,
      nameById: new Map([["p1", "Marcus Lee"]]),
    });
    expect(named.published).toBe("Published Nov 28 at 3:30 PM by Marcus Lee");
    const hidden = card([shift()], tomorrow, at(9), {
      ...base,
      publishes: publishes.map((range) => ({ ...range, publishedBy: null })),
    });
    expect(hidden.published).toBe("Published Nov 28 at 3:30 PM");
    expect(card([shift()], tomorrow, at(9), { ...base, publishes: [] }).published).toBeNull();
    expect(card([], tomorrow, at(9), base).published).toBeNull();
  });

  it("shows a waiting request", () => {
    const request = (
      type: "pickup" | "swap" | "calloff",
      status = "open",
      targetName: string | null = null,
    ) => ({
      id: "r1",
      type,
      status,
      requesterEmpId: ME,
      requesterShiftDate: tomorrow,
      targetName,
    });
    const swap = card([shift()], tomorrow, at(9), {
      ...base,
      requests: [request("swap", "open", "Dana K.")],
    });
    expect(swap.requests).toEqual([
      {
        id: "r1",
        kind: "swap",
        text: "You asked Dana K. to swap this shift.",
        waiting: "Waiting for Dana K.",
      },
    ]);
    expect(
      card([shift()], tomorrow, at(9), {
        ...base,
        requests: [request("swap", "pending_approval", "Dana K.")],
      }).requests[0]?.waiting,
    ).toBe("Waiting for a manager");
    const drop = card([shift()], tomorrow, at(9), { ...base, requests: [request("pickup")] });
    expect(drop.requests[0]?.text).toBe("You offered this shift to your team.");
    expect(drop.requests[0]?.waiting).toBe("Waiting for someone to pick it up");
    const calloff = card([shift()], tomorrow, at(9), { ...base, requests: [request("calloff")] });
    // The request box says it waits; the status line keeps the shift's own timing.
    expect(calloff.badge).toEqual(drop.badge);
    expect(calloff.requests[0]?.kind).toBe("calloff");
    expect(
      card([shift()], tomorrow, at(9), { ...base, requests: [request("swap", "approved")] })
        .requests,
    ).toEqual([]);
    expect(
      card([shift()], tomorrow, at(9), {
        ...base,
        requests: [{ ...request("swap"), requesterEmpId: "someone-else" }],
      }).requests,
    ).toEqual([]);
  });

  it("says what each kind of request asks, and of whom", () => {
    const text = (request: Record<string, unknown>) =>
      card([shift()], tomorrow, at(9), {
        ...base,
        requests: [
          {
            id: "r1",
            type: "pickup" as const,
            status: "open",
            requesterEmpId: ME,
            requesterShiftDate: tomorrow,
            targetName: null,
            ...request,
          },
        ],
      }).requests.map((shown) => `${shown.text} ${shown.waiting}`)[0];

    expect(text({ targetName: "Dana K.", absenceTypeId: 4 })).toBe(
      "You asked Dana K. to cover this shift. Waiting for Dana K.",
    );
    expect(text({ targetName: "Dana K.", absenceTypeId: 4, status: "pending_approval" })).toBe(
      "Dana K. agreed to cover this shift. Waiting for a manager",
    );
    expect(text({ targetName: "Dana K.", status: "pending_approval" })).toBe(
      "Dana K. offered to take this shift. Waiting for a manager",
    );
    expect(text({ status: "pending_approval" })).toBe(
      "You asked to pick up an open shift. Waiting for a manager",
    );
    expect(text({ type: "calloff" })).toBe(
      "You asked to call off this shift. Waiting for a manager",
    );
    expect(
      text({ type: "swap", targetName: "Dana K.", swapFor: "Night Shift on Sat, Dec 5" }),
    ).toBe(
      "You asked Dana K. to swap this shift for their Night Shift on Sat, Dec 5. Waiting for Dana K.",
    );
  });

  it("shows every request of the day, each naming its shift, but not a call-off's open shift", () => {
    const offered = (id: string, shiftLabel: string, parentRequestId: string | null = null) => ({
      id,
      type: "pickup" as const,
      status: "open",
      requesterEmpId: ME,
      requesterShiftDate: tomorrow,
      targetName: null,
      parentRequestId,
      shiftLabel,
    });
    const day = card([shift(), item({ dateKey: tomorrow, key: "second" })], tomorrow, at(9), {
      ...base,
      requests: [
        offered("a", "Day Shift"),
        offered("b", "Evening Shift"),
        offered("c", "Night Shift", "call-off"),
      ],
    });
    expect(day.requests.map((request) => request.text)).toEqual([
      "You offered your Day Shift to your team.",
      "You offered your Evening Shift to your team.",
    ]);
  });

  it("marks what an approved request did", () => {
    const pickedUp = card([shift()], tomorrow, at(9), {
      ...base,
      outcome: { label: "Picked up", kind: "new", approvedBy: "Marcus Lee" },
    });
    expect(pickedUp.shifts[0].change).toEqual({ label: "Picked up", tone: "green" });
    expect(pickedUp.approvedBy).toBe("Marcus Lee");
    const swapped = card([shift()], tomorrow, at(9), {
      ...base,
      outcome: { label: "Swapped", kind: "modified" },
    });
    expect(swapped.shifts[0].change).toEqual({ label: "Swapped", tone: "amber" });
    const calledOff = card(
      [item({ dateKey: tomorrow, isDeletedHistory: true, changeKind: "deleted" })],
      tomorrow,
      at(9),
      { ...base, outcome: { label: "Called off", kind: "deleted" } },
    );
    expect(calledOff.badge).toEqual({ label: "Called off", tone: "red" });
    expect(calledOff.shifts[0].change).toEqual({ label: "Called off", tone: "red" });
    expect(calledOff.shifts[0].removed).toBe(true);
  });
});

describe("buildHomeShiftCard: an approved request on a two-shift day", () => {
  const tomorrow = "2026-12-02";
  const pickedUp = () =>
    item({
      dateKey: tomorrow,
      shiftId: 1,
      shiftKey: "k-day",
      startTime: "07:00",
      endTime: "15:30",
    });
  const own = () =>
    item({
      dateKey: tomorrow,
      title: "Evening Shift",
      shiftId: 2,
      shiftKey: "k-eve",
      startTime: "15:30",
      endTime: "00:00",
    });

  it("tags only the shift the request moved", () => {
    const result = card([pickedUp(), own()], tomorrow, at(9), {
      outcome: {
        label: "Picked up",
        kind: "modified",
        byShiftKey: new Map([["k-day", { label: "Picked up", kind: "new" as const }]]),
      },
    });
    expect(result.shifts.map((shift) => shift.change)).toEqual([
      { label: "Picked up", tone: "green" },
      null,
    ]);
  });

  it("tags the shift given away on a day that had only it", () => {
    const result = card(
      [{ ...pickedUp(), isDeletedHistory: true, changeKind: "deleted" }],
      tomorrow,
      at(9),
      {
        outcome: {
          label: "Given away",
          kind: "deleted",
          byShiftKey: new Map([["k-day", { label: "Given away", kind: "deleted" as const }]]),
        },
      },
    );
    expect(result.shifts[0]?.change).toEqual({ label: "Given away", tone: "red" });
    expect(result.badge).toEqual({ label: "Given away", tone: "red" });
  });
  it("tells a request's result in its shift's own banner, not a tag", () => {
    const pickup = {
      kind: "open_shift" as const,
      title: "Picked up as an open shift",
      approvedLine: "Approved",
    };
    const result = card([pickedUp(), own()], tomorrow, at(9), {
      outcome: {
        label: "Picked up",
        kind: "modified",
        byShiftKey: new Map([["k-day", { label: "Picked up", kind: "new" as const }]]),
      },
      resultForShift: (shiftKey) => (shiftKey === "k-day" ? pickup : null),
    });
    expect(result.shifts.map((shift) => [shift.change, shift.result])).toEqual([
      [null, pickup],
      [null, null],
    ]);
  });

  it("doesn't repeat a given-away result above its shift", () => {
    const given = {
      kind: "given" as const,
      title: "Picked up by Aisha Khan",
      approvedLine: "Approved",
    };
    const result = card(
      [{ ...pickedUp(), isDeletedHistory: true, changeKind: "deleted" }],
      tomorrow,
      at(9),
      {
        outcome: {
          label: "Given away",
          kind: "deleted",
          byShiftKey: new Map([["k-day", { label: "Given away", kind: "deleted" as const }]]),
        },
        resultForShift: (_key, removed) => (removed ? given : null),
      },
    );
    expect(result.shifts[0]?.result).toEqual(given);
    expect(result.badge?.label).not.toBe("Given away");
  });
});
