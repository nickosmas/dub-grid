import fc from "fast-check";
import { addDaysToIsoDate } from "@dubgrid/schedule-core";
import { describe, expect, it } from "vitest";
import type { LessonId } from "@/features/guides/guides";
import { buildScheduleAssignmentOptions } from "@/lib/assignable-shifts";
import {
  idleRequirements,
  lessonsWithoutExample,
  missingSetup,
  planSampleSchedule,
} from "./sample-plan";
import { areas, inputWith, job, person, shift } from "./sample-fixtures";
import type { SampleScheduleInput } from "./sample-schedule";

const STAFF: LessonId[] = [
  "offer-shift",
  "swap-shift",
  "pick-up-shift",
  "call-off",
  "answer-teammate",
];
const SCHEDULER: LessonId[] = [
  "auto-build",
  "change-day",
  "fill-day",
  "copy-shift",
  "fill-week",
  "publish-changes",
  "correct-day",
  "answer-requests",
  "add-person",
  "change-status",
];
const WEEK = Array.from({ length: 7 }, (_, day) => addDaysToIsoDate("2026-12-20", day));
const longShifts = [
  shift(11, 1, "07:00", "19:30"),
  shift(12, 1, "19:00", "07:30"),
  shift(21, 2, "07:00", "19:30"),
];
const LONG_SHIFTS = {
  shiftCategories: longShifts,
  assignments: buildScheduleAssignmentOptions({
    orgId: "org",
    focusAreas: areas,
    shiftCategories: longShifts,
    jobs: inputWith().jobs,
  }),
};
const me = (extra = {}) => person(0, { userId: "me", ...extra });
const needs = (rows: Array<Partial<SampleScheduleInput["requirements"][number]>>) =>
  rows.map((row) => ({
    focusAreaId: 1,
    jobId: 5,
    preferredShiftId: 11,
    dayOfWeek: null,
    minStaff: 1,
    ...row,
  }));

describe("planSampleSchedule", () => {
  it("adds nobody when the organization's own staff are enough", () => {
    const plan = planSampleSchedule(inputWith(), [...STAFF, ...SCHEDULER]);
    expect(plan.missingLessons).toEqual([]);
    expect(plan.practiceTeammates).toEqual([]);
  });

  const situations: Record<string, Partial<SampleScheduleInput>> = {
    "a one-person team": { people: [me()] },
    "a team of two": { people: [me(), person(2)] },
    "an area where nobody else works": {
      people: [me(), ...[1, 3, 5, 7, 9].map((index) => person(index))],
    },
    "the only person with a certification their job needs": {
      people: [me({ certificationId: 9 }), ...[2, 4, 6, 8].map((index) => person(index))],
      jobs: [job(6, { requiredCertificationIds: [9] })],
    },
    "requirements that never ask for their work": {
      requirements: needs([{ focusAreaId: 2, preferredShiftId: 21 }]),
    },
    "requirements for more people than there are": {
      people: [me(), person(2), person(4)],
      requirements: needs([{ minStaff: 10 }]),
    },
    "requirements on weekdays only": {
      people: [me(), person(2), person(4)],
      requirements: needs([1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek }))),
    },
    "teammates who are all away or not started": {
      people: [
        me(),
        person(2, { status: "inactive" }),
        person(4, { firstDay: "2027-02-01" }),
        person(6, { plannedStatus: "removed", plannedFrom: "2026-12-28" }),
      ],
    },
  };
  for (const [name, situation] of Object.entries(situations)) {
    it.each(WEEK)(`has every lesson's example for ${name}, on %s`, (todayKey) => {
      const input = inputWith({ ...situation, todayKey });
      expect(planSampleSchedule(input, STAFF).missingLessons).toEqual([]);
      expect(planSampleSchedule(input, SCHEDULER).missingLessons).toEqual([]);
    });
  }

  it.each(WEEK)("staffs a schedule for a manager who isn't on it, on %s", (todayKey) => {
    for (const people of [[], [person(0)], [me({ focusAreaIds: [] })]]) {
      const plan = planSampleSchedule(inputWith({ people, todayKey }), SCHEDULER);
      expect(plan.missingLessons).toEqual([]);
      expect(plan.practiceTeammates.length).toBeGreaterThan(0);
    }
  });

  it("gives practice teammates the owner's own qualifications", () => {
    const owner = me({ certificationId: 9, roleIds: [3] });
    const { practiceTeammates } = planSampleSchedule(inputWith({ people: [owner] }), STAFF);
    expect(practiceTeammates.length).toBeGreaterThan(0);
    for (const teammate of practiceTeammates) {
      expect(teammate).toMatchObject({
        userId: null,
        focusAreaIds: owner.focusAreaIds,
        certificationId: 9,
        roleIds: [3],
      });
    }
  });

  it("names a lesson it can't make an example for", () => {
    const withoutReasons = inputWith({ absenceTypes: [], dayOffAbsenceTypeId: null });
    expect(planSampleSchedule(withoutReasons, STAFF).missingLessons).toEqual(["call-off"]);
    const withoutShifts = inputWith({ assignments: [] });
    expect(planSampleSchedule(withoutShifts, STAFF).missingLessons).toEqual(STAFF);
  });

  it("has a past shift to correct when full weeks of long shifts leave nobody room", () => {
    const input = inputWith({
      ...LONG_SHIFTS,
      people: [me()],
      requirements: needs([
        { dayOfWeek: 6, minStaff: 5 },
        { dayOfWeek: 1, minStaff: 2 },
        { dayOfWeek: 5, minStaff: 5 },
        { preferredShiftId: 12, dayOfWeek: 1, minStaff: 3 },
      ]),
      todayKey: "2026-12-21",
      dayOffAbsenceTypeId: null,
    });
    expect(planSampleSchedule(input, STAFF).missingLessons).toEqual([]);
    expect(planSampleSchedule(input, SCHEDULER).missingLessons).toEqual([]);
  });

  it("has a shift to swap when a one-person team needs six people a day", () => {
    const input = inputWith({
      people: [me({ focusAreaIds: [1] })],
      requirements: needs([
        { preferredShiftId: 12, dayOfWeek: 6 },
        { minStaff: 5 },
        { dayOfWeek: 1 },
        { preferredShiftId: 12, dayOfWeek: 3 },
      ]),
      todayKey: "2026-12-20",
      dayOffAbsenceTypeId: null,
    });
    expect(planSampleSchedule(input, STAFF).missingLessons).toEqual([]);
    expect(planSampleSchedule(input, SCHEDULER).missingLessons).toEqual([]);
  });

  it("has every example whoever the staff are", { timeout: 60_000 }, () => {
    const areaIds = fc.constantFrom<number[][]>([1], [2], [1, 2]);
    const staff = fc.record({
      focusAreaIds: areaIds,
      certificationId: fc.constantFrom(null, 9),
      status: fc.constantFrom("active" as const, "active" as const, "inactive" as const),
      firstDay: fc.constantFrom(null, null, "2026-12-29"),
    });
    const requirement = fc.record({
      focusAreaId: fc.constant(1),
      jobId: fc.constantFrom(5, 6),
      preferredShiftId: fc.constantFrom(11, 12),
      dayOfWeek: fc.constantFrom(null, 0, 1, 2, 3, 4, 5, 6),
      minStaff: fc.integer({ min: 1, max: 5 }),
    });
    fc.assert(
      fc.property(
        fc.array(staff, { maxLength: 12 }),
        fc.record({ focusAreaIds: areaIds }),
        fc.uniqueArray(requirement, {
          maxLength: 5,
          selector: (row) => `${row.jobId}:${row.preferredShiftId}:${row.dayOfWeek}`,
        }),
        fc.constantFrom(...WEEK),
        fc.boolean(),
        fc.boolean(),
        (others, owner, requirements, todayKey, hasDayOff, worksLongShifts) => {
          const input = inputWith({
            ...(worksLongShifts ? LONG_SHIFTS : {}),
            people: [me(owner), ...others.map((other, index) => person(index + 1, other))],
            requirements,
            todayKey,
            ...(hasDayOff ? {} : { dayOffAbsenceTypeId: null }),
          });
          expect(planSampleSchedule(input, STAFF).missingLessons).toEqual([]);
          expect(planSampleSchedule(input, SCHEDULER).missingLessons).toEqual([]);
        },
      ),
      { numRuns: Number(process.env.SAMPLE_RUNS ?? 300) },
    );
  });
});

describe("lessonsWithoutExample", () => {
  it("notices an example that was taken away", () => {
    const input = inputWith();
    const { sample } = planSampleSchedule(input, STAFF);
    const without = (changes: Partial<typeof sample>, lessons: LessonId[]) =>
      lessonsWithoutExample(input, { ...sample, ...changes }, lessons);
    expect(without({ swap: null, pickup: null }, ["answer-teammate", "answer-requests"])).toEqual([
      "answer-teammate",
      "answer-requests",
    ]);
    expect(without({ shifts: [] }, ["offer-shift", "correct-day", "fill-week"])).toEqual([
      "offer-shift",
      "correct-day",
      "fill-week",
    ]);
  });
});

describe("idleRequirements", () => {
  it("finds the ones that ask for nobody on any day", () => {
    const [weekday, sunday, nobody] = needs([
      { minStaff: 2 },
      { dayOfWeek: 0, minStaff: 0 },
      { preferredShiftId: 12, minStaff: 0 },
    ]);
    expect(idleRequirements([weekday!, sunday!, nobody!])).toEqual([nobody]);
  });
});

describe("missingSetup", () => {
  const withSetup = (
    shiftCategories: SampleScheduleInput["shiftCategories"],
    jobs: SampleScheduleInput["jobs"],
    people = [me()],
  ) =>
    missingSetup(
      inputWith({
        people,
        jobs,
        shiftCategories,
        assignments: buildScheduleAssignmentOptions({
          orgId: "org",
          focusAreas: areas,
          shiftCategories,
          jobs,
        }),
      }),
    );
  const day = shift(11, 1, "07:00", "15:30");

  it("asks for shifts where there are none the owner could have", () => {
    expect(withSetup([], [job(5)])).toBe("shifts");
    expect(withSetup([shift(21, 2, "07:00", "15:30")], [job(5)])).toBe("shifts");
    expect(withSetup([shift(21, 2, "07:00", "15:30")], [job(5)], [])).toBe(null);
    expect(withSetup([shift(11, 1, "", "")], [job(5)])).toBe("shifts");
  });

  it("asks for a job when the owner qualifies for none", () => {
    expect(withSetup([day], [])).toBe("job");
    expect(withSetup([day], [job(6, { requiredCertificationIds: [9] })])).toBe("job");
    expect(withSetup([day], [job(5, { assignmentMode: "shiftless" })])).toBe("job");
    expect(withSetup([day], [job(5)])).toBe(null);
  });

  it("asks for a job when the only one is hidden on the grid, so the shift picker has none", () => {
    expect(withSetup([day], [job(5, { showOnGrid: false })])).toBe("job");
    const shiftOnly = job(5, { showOnGrid: false, systemKey: "default_shift_job" });
    expect(withSetup([day], [shiftOnly])).toBe(null);
  });

  it("needs only a job somebody could do when the owner isn't on the schedule", () => {
    const nurse = job(6, { requiredCertificationIds: [9], eligibleRoleIds: [3] });
    expect(withSetup([day], [nurse], [])).toBe(null);
  });
});
