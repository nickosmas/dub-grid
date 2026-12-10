import { describe, expect, it } from "vitest";
import type { DayTimelineOpenShift } from "./day-timeline";
import {
  buildDayTimeline,
  dayTimelineShownHours,
  dayTimelineTicks,
  nowLabelCoversDigits,
  type DayTimelineCell,
  type DayTimelineInput,
} from "./day-timeline";

const DAY_SHIFT = 1;
const EVENING = 2;
const NIGHT = 3;
const DEFAULT_JOB = 100;
const SUPERVISOR = 101;
const OFFICE = 102;
const HIDDEN_ON_GRID = 103;
const NURSING = 10;
const MEMORY = 20;
const SICK = 7;

const worked = (
  shiftId: number | null,
  extra: Partial<DayTimelineCell> = {},
  jobId = DEFAULT_JOB,
): DayTimelineCell => ({
  segments: [{ shiftId, jobId, position: 0, isShiftless: shiftId == null }],
  ...extra,
});

function input(
  cells: Record<string, DayTimelineCell>,
  overrides: Partial<DayTimelineInput> = {},
): DayTimelineInput {
  return {
    dateKey: "2026-12-06",
    people: [
      { id: "maria", name: "Maria Santos", certification: "RN", focusAreaIds: [NURSING] },
      { id: "leo", name: "Leo Martins", certification: "CNA", focusAreaIds: [MEMORY] },
    ],
    viewerEmployeeId: null,
    cellFor: (employeeId, dateKey) => cells[`${employeeId}_${dateKey}`] ?? null,
    focusAreas: [
      { id: NURSING, name: "Skilled Nursing" },
      { id: MEMORY, name: "Memory Care" },
    ],
    shifts: new Map([
      [DAY_SHIFT, { name: "Day", startTime: "07:00", endTime: "15:00" }],
      [EVENING, { name: "Evening", startTime: "15:00", endTime: "23:00" }],
      [NIGHT, { name: "Night", startTime: "23:00", endTime: "07:00" }],
    ]),
    jobs: new Map([
      [
        DEFAULT_JOB,
        { name: "Default shift job", shown: false, pickable: false, durationMinutes: null },
      ],
      [SUPERVISOR, { name: "Supervisor", shown: true, pickable: true, durationMinutes: null }],
      [OFFICE, { name: "Office", shown: true, pickable: true, durationMinutes: 480 }],
      [HIDDEN_ON_GRID, { name: "Aide", shown: false, pickable: true, durationMinutes: null }],
    ]),
    absenceNames: new Map([[SICK, "Sick"]]),
    openShifts: [],
    nowMinute: null,
    ...overrides,
  };
}

const onlyBar = (model: ReturnType<typeof buildDayTimeline>) => model.areas[0].rows[0].bars;

describe("buildDayTimeline", () => {
  it("names a shift on its regular hours by its name alone", () => {
    const model = buildDayTimeline(input({ "maria_2026-12-06": worked(DAY_SHIFT) }));
    expect(model.areas.map((area) => area.name)).toEqual(["Skilled Nursing"]);
    expect(onlyBar(model)).toEqual([
      expect.objectContaining({ kind: "work", start: 420, end: 900, label: "Day" }),
    ]);
    expect(model.workingCount).toBe(1);
    expect(model.onDutyCount).toBeNull();
  });

  it("adds the job unless it's the default", () => {
    const model = buildDayTimeline(
      input({ "maria_2026-12-06": worked(DAY_SHIFT, {}, SUPERVISOR) }),
    );
    expect(onlyBar(model)[0].label).toBe("Day · Supervisor");
  });

  it("shows times only when they differ from the shift's", () => {
    const model = buildDayTimeline(
      input({
        "maria_2026-12-06": worked(DAY_SHIFT, { customStartTime: "09:00", customEndTime: "13:00" }),
      }),
    );
    expect(onlyBar(model)[0]).toMatchObject({
      start: 540,
      end: 780,
      label: "Day · 9:00 AM - 1:00 PM",
    });
  });

  it("runs a shift past midnight and stretches the axis to its end", () => {
    const model = buildDayTimeline(input({ "maria_2026-12-06": worked(NIGHT) }));
    expect(onlyBar(model)[0]).toMatchObject({ start: 1380, end: 1860, label: "Night" });
    expect(onlyBar(model)[0].title).toBe("Maria Santos · Night · 11:00 PM - Mon 7:00 AM");
    expect(model.axisEnd).toBe(1860);
  });

  it("shows the night before from midnight, as it ends", () => {
    const model = buildDayTimeline(input({ "maria_2026-12-05": worked(NIGHT) }));
    expect(onlyBar(model)[0]).toMatchObject({
      start: 0,
      end: 420,
      clippedStart: true,
      label: "Night · from Sat 11:00 PM",
    });
  });

  it("leaves out a shift from the day before that ended by midnight", () => {
    const model = buildDayTimeline(input({ "maria_2026-12-05": worked(EVENING) }));
    expect(model.areas).toEqual([]);
    expect(model.workingCount).toBe(0);
  });

  it("draws an absence that cut a shift short beside it, without the cut as own hours", () => {
    const model = buildDayTimeline(
      input({
        "maria_2026-12-06": worked(DAY_SHIFT, {
          customEndTime: "11:00",
          restOfDayAbsenceTypeId: SICK,
          restOfDayAbsenceStartTime: "11:00",
          restOfDayAbsenceEndTime: "15:00",
        }),
      }),
    );
    expect(onlyBar(model)).toEqual([
      expect.objectContaining({ kind: "work", start: 420, end: 660, label: "Day" }),
      expect.objectContaining({
        kind: "absence",
        start: 660,
        end: 900,
        label: "Sick · 11:00 AM - 3:00 PM",
      }),
    ]);
  });

  it("draws an absence before a shift someone arrived late to", () => {
    const model = buildDayTimeline(
      input({
        "maria_2026-12-06": worked(DAY_SHIFT, {
          customStartTime: "10:00",
          restOfDayAbsenceTypeId: SICK,
          restOfDayAbsenceStartTime: "07:00",
          restOfDayAbsenceEndTime: "10:00",
        }),
      }),
    );
    expect(onlyBar(model).map((bar) => [bar.kind, bar.start, bar.end, bar.label])).toEqual([
      ["work", 600, 900, "Day"],
      ["absence", 420, 600, "Sick · 7:00 AM - 10:00 AM"],
    ]);
  });

  it("puts work with no set hours in its own group, naming its area", () => {
    const model = buildDayTimeline(input({ "leo_2026-12-06": worked(null, {}, OFFICE) }));
    expect(model.areas).toEqual([]);
    expect(model.noSetHours).toEqual([
      expect.objectContaining({
        personId: "leo",
        name: "Leo Martins",
        text: "Office · 8h · Memory Care",
      }),
    ]);
    expect(model.workingCount).toBe(1);
  });

  it("adds an open shift to its area after the people who start with it", () => {
    const model = buildDayTimeline(
      input(
        { "maria_2026-12-06": worked(EVENING) },
        {
          openShifts: [
            {
              id: "o1",
              date: "2026-12-06",
              focusAreaId: NURSING,
              shiftIds: [EVENING],
              jobIds: [DEFAULT_JOB],
              customStartTime: null,
              customEndTime: null,
              calledOffBy: "Ana Ruiz",
            },
            {
              id: "o2",
              date: "2026-12-07",
              focusAreaId: NURSING,
              shiftIds: [DAY_SHIFT],
              customStartTime: null,
              customEndTime: null,
            },
          ],
        },
      ),
    );
    const rows = model.areas[0].rows;
    expect(rows.map((row) => row.kind)).toEqual(["person", "open"]);
    expect(rows[1].bars[0].label).toBe("Open Evening shift · Ana Ruiz called off");
    expect(model.areas[0].headcount).toBe(1);
    expect(model.openShiftCount).toBe(1);
  });

  /** The label of a lone open shift whose shift has the given name. */
  function openShiftRow(openShift: DayTimelineOpenShift, shiftName: string): string {
    const base = input({}, { openShifts: [openShift] });
    const shifts = new Map(base.shifts);
    shifts.set(DAY_SHIFT, { ...shifts.get(DAY_SHIFT)!, name: shiftName });
    return buildDayTimeline({ ...base, shifts }).areas[0].rows[0].bars[0].label;
  }

  it("lists an area nobody works only for someone who can add open shifts to it", () => {
    expect(buildDayTimeline(input({})).areas).toEqual([]);
    expect(
      buildDayTimeline({ ...input({}), listEveryArea: true }).areas.map((area) => [
        area.name,
        area.rows.length,
      ]),
    ).toEqual(input({}).focusAreas.map((area) => [area.name, 0]));
  });

  it("names an open shift's job, even one hidden on the grid", () => {
    const labelFor = (jobId: number) =>
      buildDayTimeline(
        input(
          {},
          {
            openShifts: [
              {
                id: "o1",
                date: "2026-12-06",
                focusAreaId: NURSING,
                shiftIds: [DAY_SHIFT],
                jobIds: [jobId],
                customStartTime: null,
                customEndTime: null,
              },
            ],
          },
        ),
      ).areas[0].rows[0].bars[0].label;
    expect(labelFor(SUPERVISOR)).toBe("Open Day shift · Supervisor");
    expect(labelFor(HIDDEN_ON_GRID)).toBe("Open Day shift · Aide");
    expect(labelFor(DEFAULT_JOB)).toBe("Open Day shift");
    expect(
      onlyBar(
        buildDayTimeline(input({ "maria_2026-12-06": worked(DAY_SHIFT, {}, HIDDEN_ON_GRID) })),
      )[0].label,
    ).toBe("Day");
  });

  it("splits an open shift the draft adds to, and lets Remove take back an added one", () => {
    const openShift = {
      id: "o1",
      date: "2026-12-06",
      focusAreaId: NURSING,
      shiftIds: [DAY_SHIFT],
      jobIds: [DEFAULT_JOB],
      customStartTime: null,
      customEndTime: null,
      needed: 3,
    };
    const split = buildDayTimeline(
      input({}, { openShifts: [{ ...openShift, added: { unpublished: 2, removable: 2 } }] }),
    ).areas[0];
    expect(split.focusAreaId).toBe(NURSING);
    expect(
      split.rows.map((row) => [
        row.bars[0].label,
        row.bars[0].needed,
        row.bars[0].draft,
        row.removable !== null,
      ]),
    ).toEqual([
      ["Open Day shift", "1 needed", null, false],
      ["Open Day shift · Not published", "2 needed", "new", true],
    ]);
    expect(split.rows[1].removable).toEqual({
      focusAreaId: NURSING,
      shiftId: DAY_SHIFT,
      jobId: DEFAULT_JOB,
    });

    // Published already: one row, and Remove drafts taking one back.
    const published = buildDayTimeline(
      input({}, { openShifts: [{ ...openShift, added: { unpublished: 0, removable: 1 } }] }),
    );
    expect(
      published.areas[0].rows.map((row) => [row.bars[0].needed, row.removable != null]),
    ).toEqual([["3 needed", true]]);
    expect(published.openShiftCount).toBe(3);

    // A shift named "... Shift" isn't called a shift twice.
    expect(openShiftRow({ ...openShift, needed: 1 }, "Evening Shift")).toBe("Open Evening Shift");

    // A weekly requirement's gap has nothing to take back.
    const weekly = buildDayTimeline(input({}, { openShifts: [openShift] }));
    expect(weekly.areas[0].rows[0].removable).toBeNull();
  });

  it("lets only someone who can work an open shift claim it", () => {
    const openShift = {
      id: "o1",
      date: "2026-12-06",
      focusAreaId: NURSING,
      shiftIds: [DAY_SHIFT],
      jobIds: [DEFAULT_JOB],
      customStartTime: null,
      customEndTime: null,
    };
    const claimable = (viewerAction?: "assign" | "volunteer" | "details") =>
      buildDayTimeline(input({}, { openShifts: [{ ...openShift, viewerAction }] })).areas[0].rows[0]
        .claimable;
    expect(claimable("volunteer")).toBe("o1");
    expect(claimable("assign")).toBeNull();
    expect(claimable("details")).toBeNull();
    expect(claimable()).toBeNull();
  });

  it("counts who is on duty now and fades what's over, on today", () => {
    const model = buildDayTimeline(
      input(
        {
          "maria_2026-12-06": worked(DAY_SHIFT),
          "leo_2026-12-05": worked(NIGHT),
        },
        { nowMinute: 640, viewerEmployeeId: "maria" },
      ),
    );
    expect(model.onDutyCount).toBe(1);
    expect(model.areas.map((area) => [area.name, area.onDutyCount])).toEqual([
      ["Skilled Nursing", 1],
      ["Memory Care", 0],
    ]);
    expect(model.areas[0].rows[0]).toMatchObject({
      name: "Maria Santos",
      isYou: true,
      onDuty: true,
    });
    expect(model.areas[0].rows[0].bars[0].title).toContain("Maria Santos (You)");
    expect(model.areas[1].rows[0].bars[0].past).toBe(true);
    expect(model.workingCount).toBe(2);
  });

  it("drops areas the viewer filtered away", () => {
    const model = buildDayTimeline(
      input(
        { "maria_2026-12-06": worked(DAY_SHIFT), "leo_2026-12-06": worked(DAY_SHIFT) },
        { focusAreas: [{ id: MEMORY, name: "Memory Care" }] },
      ),
    );
    expect(model.areas.map((area) => area.name)).toEqual(["Memory Care"]);
    expect(model.workingCount).toBe(1);
  });

  it("is empty on a day nobody works", () => {
    const model = buildDayTimeline(input({}));
    expect(model).toMatchObject({ areas: [], noSetHours: [], workingCount: 0, axisEnd: 1440 });
  });
});

describe("dayTimelineTicks", () => {
  const labelAt = (axisEnd: number, minute: number) =>
    dayTimelineTicks("2026-12-06", axisEnd).find((tick) => tick.minute === minute)?.label;

  it("marks every hour and names the next day at its midnight and at 1 AM", () => {
    const ticks = dayTimelineTicks("2026-12-06", 1860);
    expect(ticks[0]).toEqual({ minute: 0, label: "12 AM" });
    expect(ticks[8]).toEqual({ minute: 480, label: "8 AM" });
    expect(labelAt(1860, 1440)).toBe("Mon 12 AM");
    expect(labelAt(1860, 1500)).toBe("Mon 1 AM");
    expect(labelAt(1860, 1560)).toBe("2 AM");
    expect(ticks.at(-1)).toEqual({ minute: 1860, label: "7 AM" });
  });

  it("leaves the day off the midnight the axis ends on", () => {
    expect(labelAt(1440, 1440)).toBe("12 AM");
    expect(labelAt(1500, 1500)).toBe("Mon 1 AM");
  });
});

describe("dayTimelineShownHours", () => {
  const shown = (now: number | null, covered: number[] = [], axisEnd = 1440) => {
    const hours = [];
    for (let minute = 0; minute <= axisEnd; minute += 60)
      hours.push({ minute, covered: covered.includes(minute) });
    return [...dayTimelineShownHours(hours, now, axisEnd)].map((minute) => minute / 60);
  };
  const EVENS = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22];

  it("shows the even hours on another day, or when the time covers none", () => {
    expect(shown(null)).toEqual(EVENS);
    expect(shown(765)).toEqual(EVENS);
  });

  it("goes odd after the time while it covers the next even hour", () => {
    expect(shown(795, [780, 840])).toEqual([0, 2, 4, 6, 8, 10, 12, 15, 17, 19, 21, 23]);
    expect(shown(1270, [1260, 1320])).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 23]);
  });

  it("stays even when the hour behind the next even one is covered too", () => {
    expect(shown(835, [840, 900])).toEqual([0, 2, 4, 6, 8, 10, 12, 16, 18, 20, 22]);
  });

  it("stays even when only an hour already past is covered", () => {
    expect(shown(840, [840])).toEqual([0, 2, 4, 6, 8, 10, 12, 16, 18, 20, 22]);
    expect(shown(860, [840, 900])).toEqual([0, 2, 4, 6, 8, 10, 12, 16, 18, 20, 22]);
  });

  it("goes odd from the start of the day", () => {
    expect(shown(30, [0, 60, 120])).toEqual([3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23]);
  });

  it("ends on midnight when no other hour is left after the time", () => {
    expect(shown(1335, [1320, 1380])).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 24]);
    expect(shown(1400, [1380, 1440])).toEqual(EVENS);
  });

  it("carries odd hours past midnight", () => {
    expect(shown(1265, [1260, 1320], 1860).slice(-4)).toEqual([23, 25, 27, 29]);
  });
});

describe("nowLabelCoversDigits", () => {
  const now = { left: 100, right: 160 };

  it("keeps an hour whose digits are clear, even with its PM covered", () => {
    expect(nowLabelCoversDigits(now, { left: 80, right: 90 })).toBe(false);
    expect(nowLabelCoversDigits(now, { left: 90, right: 100 })).toBe(false);
    expect(nowLabelCoversDigits(now, { left: 160, right: 175 })).toBe(false);
  });

  it("hides an hour whose digits are covered in part or whole", () => {
    expect(nowLabelCoversDigits(now, { left: 92, right: 101 })).toBe(true);
    expect(nowLabelCoversDigits(now, { left: 155, right: 170 })).toBe(true);
    expect(nowLabelCoversDigits(now, { left: 120, right: 130 })).toBe(true);
  });
});

describe("buildDayTimeline details a supervisor shouldn't miss", () => {
  it("names a mentored shift in parentheses and spells out its notes", () => {
    const model = buildDayTimeline(
      input(
        {
          "maria_2026-12-06": {
            segments: [{ shiftId: DAY_SHIFT, jobId: DEFAULT_JOB, position: 0, isMentored: true }],
          },
        },
        {
          notesFor: (employeeId, dateKey, focusAreaId) =>
            employeeId === "maria" && dateKey === "2026-12-06" && focusAreaId === null
              ? [{ name: "Readings", color: "#2563eb" }]
              : [],
        },
      ),
    );
    expect(onlyBar(model)[0].label).toBe("Day (Mentored)");
    expect(onlyBar(model)[0].tags).toEqual([
      { kind: "note", text: "Readings", color: "#2563eb", waitingOn: null },
    ]);
    expect(onlyBar(model)[0].title).toContain("Schedule note: Readings");
  });

  it("names a waiting request on the shift it's about, and counts it once", () => {
    const request = {
      id: "r1",
      kind: "Call-off",
      waitingOn: "manager" as const,
      body: "Maria asked to call off.",
      asked: "Today, 8:12 AM",
      segmentIndexes: [0],
    };
    const model = buildDayTimeline(
      input(
        { "maria_2026-12-06": worked(DAY_SHIFT) },
        {
          requestsFor: (employeeId, dateKey) =>
            employeeId === "maria" && dateKey === "2026-12-06"
              ? { waitingOn: "manager", requests: [request] }
              : null,
        },
      ),
    );
    expect(onlyBar(model)[0]).toMatchObject({
      fold: "manager",
      tags: [{ kind: "request", text: "Call-off waiting", waitingOn: "manager" }],
    });
    expect(model.requestsWaiting).toBe(1);
  });

  it("gives each bar the grid's hover card, one row per detail", () => {
    const model = buildDayTimeline(
      input(
        {
          "maria_2026-12-06": {
            segments: [{ shiftId: DAY_SHIFT, jobId: SUPERVISOR, position: 0, isMentored: true }],
            customStartTime: "09:00",
            customEndTime: "13:00",
            draft: { kind: "changed", was: "Evening" },
          },
        },
        {
          viewerEmployeeId: "maria",
          notesFor: () => [{ name: "Readings", color: "#2563eb" }],
          requestsFor: (employeeId, dateKey) =>
            employeeId === "maria" && dateKey === "2026-12-06"
              ? {
                  waitingOn: "manager",
                  requests: [
                    {
                      id: "r1",
                      kind: "Call-off",
                      waitingOn: "manager",
                      status: "Call-off waiting on a manager",
                      body: "Maria asked to call off.",
                      asked: "Today, 8:12 AM",
                      segmentIndexes: [0],
                    },
                  ],
                }
              : null,
        },
      ),
    );
    expect(onlyBar(model)[0].hover).toEqual({
      name: "Maria Santos",
      isYou: true,
      dateKey: "2026-12-06",
      entry: {
        label: "Day",
        jobName: "Supervisor",
        focusAreaName: "Skilled Nursing",
        timeLabel: "9:00 AM - 1:00 PM · 4 hrs",
        isCustomTime: true,
        isMentored: true,
      },
      notes: ["Readings"],
      requests: [
        {
          waitingOn: "manager",
          status: "Call-off waiting on a manager",
          body: "Maria asked to call off.",
          asked: "Today, 8:12 AM",
        },
      ],
      details: ["Changed in the draft. Staff still see Evening."],
    });
  });

  it("says how a picked-up shift was got, on that shift only", () => {
    const lines = {
      kind: "taken" as const,
      title: "Picked up from Ana Ruiz",
      approvedLine: "Approved by Dana Lee, Dec 6, 2:14 PM",
    };
    const model = buildDayTimeline(
      input(
        {
          "maria_2026-12-06": {
            segments: [
              { shiftId: DAY_SHIFT, jobId: DEFAULT_JOB, position: 0, shiftKey: "day-key" },
              { shiftId: EVENING, jobId: DEFAULT_JOB, position: 1, shiftKey: "evening-key" },
            ],
          },
        },
        {
          requestResultFor: (employeeId, segment) =>
            employeeId === "maria" && segment.shiftKey === "day-key" ? lines : null,
        },
      ),
    );
    const entries = onlyBar(model).map((bar) => [
      bar.hover.entry.label,
      bar.hover.entry.requestResult,
    ]);
    expect(entries).toEqual([
      ["Day", lines],
      ["Evening", undefined],
    ]);
  });

  it("names the default job and last night's date in the card", () => {
    const model = buildDayTimeline(input({ "maria_2026-12-05": worked(NIGHT) }));
    expect(onlyBar(model)[0].hover).toMatchObject({
      dateKey: "2026-12-05",
      entry: {
        label: "Night",
        jobName: "Default shift job",
        timeLabel: "11:00 PM - 7:00 AM · 8 hrs",
      },
    });
  });

  it("names an unpublished change, and a removed shift neither works nor counts", () => {
    const model = buildDayTimeline(
      input({
        "maria_2026-12-06": worked(EVENING, { draft: { kind: "changed", was: "Day" } }),
        "leo_2026-12-06": worked(DAY_SHIFT, { draft: { kind: "removed", was: null } }),
      }),
    );
    const [nursing, memory] = model.areas;
    expect(nursing.rows[0].bars[0]).toMatchObject({
      draft: "changed",
      tags: [{ kind: "draft", text: "Changed from Day, not published" }],
    });
    expect(memory.rows[0]).toMatchObject({ removed: true });
    expect(memory.rows[0].bars[0].tags[0].text).toBe("Removed, not published");
    expect(memory.headcount).toBe(0);
    expect(model.workingCount).toBe(1);
    expect(model.unpublishedCount).toBe(2);
  });

  it("lists who is off all day, and why, under Absent", () => {
    const model = buildDayTimeline(
      input(
        { "maria_2026-12-06": worked(DAY_SHIFT) },
        {
          absenceFor: (employeeId) =>
            employeeId === "leo"
              ? { name: "Away", absenceTypeId: null, detail: "Until Thu, Dec 12" }
              : { name: "Sick", absenceTypeId: SICK, detail: null },
        },
      ),
    );
    expect(model.absent).toEqual([
      expect.objectContaining({
        personId: "leo",
        text: "Away",
        detail: "Until Thu, Dec 12 · Memory Care",
      }),
    ]);
    expect(model.workingCount).toBe(1);
  });
});
