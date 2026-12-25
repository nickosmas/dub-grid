import { buildScheduleAssignmentOptions } from "@/lib/assignable-shifts";
import type { AbsenceType, FocusArea, JobDefinition, ShiftCategory } from "@/types";
import type { SampleScheduleInput } from "./sample-schedule";

/** A small organization the sample schedule's tests share. */
const ORG = "org";
export const TODAY = "2026-12-23"; // a Wednesday
export const areas = [1, 2].map((id) => ({
  id,
  orgId: ORG,
  name: `Area ${id}`,
  sortOrder: id,
})) as FocusArea[];
export const shift = (id: number, focusAreaId: number, startTime: string, endTime: string) =>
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
export const job = (id: number, extra: Partial<JobDefinition> = {}) =>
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

export const DAY_OFF = 70;
export const VACATION = 71;
const absenceTypes = [
  { id: DAY_OFF, orgId: ORG, name: "Off", label: "X" },
  { id: VACATION, orgId: ORG, name: "Vacation", label: "V" },
] as AbsenceType[];

type Person = SampleScheduleInput["people"][number];
export const person = (index: number, extra: Partial<Person> = {}): Person => ({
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

export function inputWith(extra: Partial<SampleScheduleInput> = {}): SampleScheduleInput {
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
