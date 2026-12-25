import { describe, expect, it } from "vitest";
import { resolveRequirementByJobShift, addDaysToIsoDate } from "@dubgrid/schedule-core";
import { buildScheduleAssignmentOptions } from "@/lib/assignable-shifts";
import type { AbsenceType, FocusArea, JobDefinition, ShiftCategory } from "@/types";
import { buildSampleSchedule, type SampleScheduleInput } from "./sample-schedule";

const ORG = "org";
const TODAY = "2026-12-23"; // a Wednesday
const areas = [1, 2].map((id) => ({
  id,
  orgId: ORG,
  name: `Area ${id}`,
  sortOrder: id,
})) as FocusArea[];
const shift = (id: number, focusAreaId: number, startTime: string, endTime: string) =>
  ({
    id,
    orgId: ORG,
    name: `Shift ${id}`,
    abbr: `S${id}`,
    startTime,
    endTime,
    sortOrder: id,
    focusAreaId,
    breakMinutes: 30,
  }) as ShiftCategory;
const shiftCategories = [
  shift(11, 1, "07:00", "15:30"),
  shift(12, 1, "23:00", "07:30"),
  shift(21, 2, "07:00", "15:30"),
];
const job = (id: number, extra: Partial<JobDefinition> = {}) =>
  ({
    id,
    orgId: ORG,
    name: `Job ${id}`,
    abbr: `J${id}`,
    showOnGrid: true,
    assignmentMode: "with_shift",
    eligibilityMode: "and",
    focusAreaIds: [],
    departmentIds: [],
    applicableShiftIds: [],
    eligibleRoleIds: [],
    requiredCertificationIds: [],
    sortOrder: id,
    systemKey: null,
    ...extra,
  }) as JobDefinition;
const jobs = [
  job(5, { systemKey: "default_shift_job" }),
  job(6, { requiredCertificationIds: [9] }),
];

const DAY_OFF = 70;
const VACATION = 71;
const absenceTypes = [
  { id: DAY_OFF, orgId: ORG, name: "Off", label: "X" },
  { id: VACATION, orgId: ORG, name: "Vacation", label: "V" },
] as AbsenceType[];

type Person = SampleScheduleInput["people"][number];
const person = (index: number, extra: Partial<Person> = {}): Person => ({
  id: `emp-${index}`,
  userId: null,
  status: "active",
  archivedAt: null,
  firstDay: null,
  plannedStatus: null,
  plannedFrom: null,
  focusAreaIds: [index % 2 === 0 ? 1 : 2],
  roleIds: [],
  certificationId: null,
  ...extra,
});

function inputWith(extra: Partial<SampleScheduleInput> = {}): SampleScheduleInput {
  const usedJobs = extra.jobs ?? jobs;
  return {
    todayKey: TODAY,
    ownerUserId: "me",
    people: [
      person(0, { userId: "me" }),
      ...Array.from({ length: 23 }, (_, index) => person(index + 1)),
    ],
    assignments: buildScheduleAssignmentOptions({
      orgId: ORG,
      focusAreas: areas,
      shiftCategories,
      jobs: usedJobs,
    }),
    shiftCategories,
    jobs: usedJobs,
    requirements: [],
    absenceTypes,
    dayOffAbsenceTypeId: DAY_OFF,
    defaultShiftEnabled: true,
    ...extra,
  };
}

/** How many staff each requirement still needs, by day. */
function shortBy(input: SampleScheduleInput) {
  const sample = buildSampleSchedule(input);
  const requirements = sample.addedRequirements.length
    ? sample.addedRequirements
    : input.requirements;
  const short = new Map<string, number>();
  for (let day = 0; day < 14; day += 1) {
    const dateKey = addDaysToIsoDate(sample.startDate, day);
    let missing = 0;
    for (const need of requirements) {
      const { minStaff } = resolveRequirementByJobShift(
        requirements,
        need.focusAreaId,
        need.jobId,
        need.preferredShiftId,
        day % 7,
      )!;
      const working = sample.shifts.filter(
        (placed) =>
          placed.dateKey === dateKey &&
          placed.shiftId === need.preferredShiftId &&
          placed.jobId === need.jobId,
      ).length;
      missing += Math.max(0, minStaff - working);
    }
    short.set(dateKey, missing);
  }
  return { sample, short: [...short.values()] };
}

describe("buildSampleSchedule", () => {
  it("staffs this week and leaves next week one shift a day short", () => {
    const { sample, short } = shortBy(inputWith());
    expect([sample.startDate, sample.endDate]).toEqual(["2026-12-20", "2027-01-02"]);
    expect(short).toEqual([0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1]);
  });

  it("reaches back a week on a Sunday, so there is a past day to correct", () => {
    const sample = buildSampleSchedule(inputWith({ todayKey: "2026-12-27" }));
    expect([sample.startDate, sample.endDate]).toEqual(["2026-12-20", "2027-01-09"]);
    expect(sample.shifts.some(({ dateKey }) => dateKey === "2026-12-26")).toBe(true);
    expect(sample.pickup!.shift.dateKey >= "2027-01-03").toBe(true);
  });

  it("is the same every time", () => {
    expect(buildSampleSchedule(inputWith())).toEqual(buildSampleSchedule(inputWith()));
  });

  it("keeps an organization's own requirements", () => {
    const requirements = [
      { focusAreaId: 1, jobId: 5, preferredShiftId: 11, dayOfWeek: null, minStaff: 2 },
      { focusAreaId: 1, jobId: 5, preferredShiftId: 11, dayOfWeek: 0, minStaff: 1 },
    ];
    const { sample, short } = shortBy(inputWith({ requirements: [requirements[0]!] }));
    expect(sample.addedRequirements).toEqual([]);
    expect(short.slice(0, 7)).toEqual([0, 0, 0, 0, 0, 0, 0]);

    const sundays = buildSampleSchedule(inputWith({ requirements })).shifts.filter(
      (placed) => placed.dateKey === "2026-12-20" && placed.shiftId === 11,
    );
    expect(sundays).toHaveLength(1);
  });

  it("gives nobody more than five days a week or a day shift right after a night", () => {
    const { shifts } = buildSampleSchedule(inputWith());
    const byPerson = Map.groupBy(shifts, (placed) => placed.employeeId);
    for (const days of byPerson.values()) {
      expect(new Set(days.map((day) => day.dateKey)).size).toBe(days.length);
      for (const week of ["2026-12-20", "2026-12-27"]) {
        const end = addDaysToIsoDate(week, 6);
        expect(
          days.filter((day) => day.dateKey >= week && day.dateKey <= end).length,
        ).toBeLessThanOrEqual(5);
      }
      for (const night of days.filter((day) => day.shiftId === 12)) {
        const next = addDaysToIsoDate(night.dateKey, 1);
        expect(days.some((day) => day.dateKey === next && day.shiftId !== 12)).toBe(false);
      }
    }
  });

  it("gives the owner shifts next week, even when no requirement asks for their work", () => {
    const own = (input: SampleScheduleInput) =>
      buildSampleSchedule(input).shifts.filter(
        (placed) => placed.employeeId === "emp-0" && placed.dateKey >= "2026-12-27",
      ).length;
    expect(own(inputWith())).toBeGreaterThanOrEqual(3);
    const requirements = [
      { focusAreaId: 2, jobId: 5, preferredShiftId: 21, dayOfWeek: null, minStaff: 1 },
    ];
    expect(own(inputWith({ requirements }))).toBe(3);
  });

  it("has a pickup waiting between two teammates, never the owner", () => {
    const { pickup, shifts } = buildSampleSchedule(inputWith());
    expect(pickup!.shift.dateKey).toBe("2026-12-30");
    expect(shifts).toContainEqual(pickup!.shift);
    expect([pickup!.shift.employeeId, pickup!.claimerId]).not.toContain("emp-0");
    expect(
      shifts.some(
        (placed) =>
          placed.employeeId === pickup!.claimerId && placed.dateKey === pickup!.shift.dateKey,
      ),
    ).toBe(false);
  });

  it("has a teammate's swap waiting for the owner, on days both are free to trade", () => {
    const { swap, pickup, shifts, absences } = buildSampleSchedule(inputWith());
    const { theirs, owners } = swap!;
    expect(owners.employeeId).toBe("emp-0");
    expect(shifts).toEqual(expect.arrayContaining([theirs, owners]));
    expect(theirs).not.toEqual(pickup!.shift);
    // The database refuses a swap onto a day someone has off.
    const taken = [...shifts, ...absences].map(
      ({ employeeId, dateKey }) => `${employeeId}:${dateKey}`,
    );
    expect(taken).not.toContain(`emp-0:${theirs.dateKey}`);
    expect(taken).not.toContain(`${theirs.employeeId}:${owners.dateKey}`);
    // Their first shift that week is left without a request, for the other lessons.
    const own = shifts.filter(
      ({ employeeId, dateKey }) => employeeId === "emp-0" && dateKey >= "2026-12-27",
    );
    expect(own.some(({ dateKey }) => dateKey < owners.dateKey)).toBe(true);
  });

  it("offers a swap for an earlier shift when no teammate can take the owner's last one", () => {
    const people = [
      person(0, { userId: "me", focusAreaIds: [2] }),
      ...Array.from({ length: 9 }, (_, index) =>
        person(index + 1, { focusAreaIds: [index % 4 === 0 ? 2 : 1] }),
      ),
    ];
    const { swap, shifts } = buildSampleSchedule(inputWith({ people }));
    const own = shifts
      .filter(({ employeeId, dateKey }) => employeeId === "emp-0" && dateKey >= "2026-12-27")
      .map(({ dateKey }) => dateKey)
      .sort();
    expect(own.slice(1, -1)).toContain(swap?.owners.dateKey);
  });

  it("puts one teammate on vacation for three days next week", () => {
    const { absences, shifts } = buildSampleSchedule(inputWith());
    const vacation = absences.filter((absence) => absence.absenceTypeId === VACATION);
    expect(vacation.map((absence) => absence.dateKey)).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
    ]);
    const [{ employeeId }] = vacation as [(typeof vacation)[number]];
    expect(employeeId).not.toBe("emp-0");
    expect(new Set(vacation.map((absence) => absence.employeeId)).size).toBe(1);
    expect(
      shifts.some(
        (placed) =>
          placed.employeeId === employeeId &&
          vacation.some((absence) => absence.dateKey === placed.dateKey),
      ),
    ).toBe(false);
  });

  it("leaves days empty only where someone could fill a short shift, take the pickup or swap", () => {
    const input = inputWith();
    const { absences, shifts, pickup } = buildSampleSchedule(input);
    const taken = new Set(
      [...shifts, ...absences].map(({ employeeId, dateKey }) => `${employeeId}:${dateKey}`),
    );
    expect(taken.size).toBe(shifts.length + absences.length);
    const empty = input.people.flatMap(({ id }) =>
      Array.from({ length: 14 }, (_, day) => addDaysToIsoDate("2026-12-20", day))
        .filter((dateKey) => !taken.has(`${id}:${dateKey}`))
        .map((dateKey) => ({ id, dateKey })),
    );
    expect(empty.every(({ dateKey }) => dateKey >= "2026-12-27")).toBe(true);
    expect(empty).toContainEqual({ id: pickup!.claimerId, dateKey: pickup!.shift.dateKey });
    const teammates = empty.filter(({ id }) => id !== "emp-0");
    // One person free for each day that's short, the one asking for the pickup and the one asking to swap.
    expect(teammates).toHaveLength(9);
  });

  it("leaves days without work empty when the organization has no day off absence", () => {
    const { absences } = buildSampleSchedule(
      inputWith({ dayOffAbsenceTypeId: null, absenceTypes: [] }),
    );
    expect(absences).toEqual([]);
  });

  it("schedules only people who work the whole period", () => {
    const people = [
      person(0),
      person(2, { status: "inactive" }),
      person(4, { firstDay: "2026-12-28" }),
      person(6, { plannedStatus: "removed", plannedFrom: "2027-01-01" }),
      person(8, { plannedStatus: "away", plannedFrom: "2027-02-01" }),
    ];
    const scheduled = new Set(
      buildSampleSchedule(inputWith({ people })).shifts.map((placed) => placed.employeeId),
    );
    expect([...scheduled].sort()).toEqual(["emp-0", "emp-8"]);
  });

  it("uses only jobs people qualify for, and no default job when those are off", () => {
    const people = Array.from({ length: 12 }, (_, index) =>
      person(index, { certificationId: index < 6 ? 9 : null }),
    );
    const { shifts } = buildSampleSchedule(inputWith({ people, defaultShiftEnabled: false }));
    expect(shifts.length).toBeGreaterThan(0);
    for (const placed of shifts) {
      expect(placed.jobId).toBe(6);
      expect(Number(placed.employeeId.slice(4))).toBeLessThan(6);
    }
  });

  it("is empty for an organization with no staff or no shifts yet", () => {
    expect(buildSampleSchedule(inputWith({ people: [] }))).toMatchObject({
      shifts: [],
      pickup: null,
    });
    expect(buildSampleSchedule(inputWith({ assignments: [] }))).toMatchObject({
      addedRequirements: [],
      shifts: [],
    });
  });
});
