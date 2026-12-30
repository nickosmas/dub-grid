import { describe, expect, it } from "vitest";
import {
  buildAssignableShiftDisplayMap,
  buildScheduleAssignmentOptions,
  UNPLACED_PAIR_ARCHIVED_AT,
} from "@/lib/assignable-shifts";
import { addsJobKeptOnlyWhereHeld, jobIdIsArchived } from "@/lib/archived-jobs";
import { buildPublishedSegmentDetails } from "@/lib/published-shifts";
import {
  buildShiftJobPairKey,
  createAssignmentDefinitionIdByPairMap,
  createShiftJobCompatibilityMaps,
  resolveShiftJobSegments,
} from "@/lib/shift-job-segments";
import type { FocusArea, JobDefinition, ScheduleCellInput, ShiftCategory } from "@/types";

const ORG = "org-1";
const ARCHIVED_AT = "2026-11-01T00:00:00Z";

const focusAreas: FocusArea[] = [
  { id: 1, orgId: ORG, departmentId: null, name: "Acute Care", sortOrder: 0 },
];

const shiftCategories: ShiftCategory[] = [
  {
    id: 10,
    orgId: ORG,
    name: "Night Shift",
    abbr: "N",
    startTime: "19:00",
    endTime: "07:00",
    sortOrder: 0,
    focusAreaId: 1,
  },
];

function job(id: number, name: string, extra: Partial<JobDefinition> = {}): JobDefinition {
  return {
    id,
    orgId: ORG,
    name,
    abbr: name.slice(0, 3).toUpperCase(),
    showOnGrid: true,
    eligibleRoleIds: [],
    requiredCertificationIds: [],
    color: "#DBEAFE",
    border: "#93C5FD",
    text: "#1E40AF",
    sortOrder: id,
    systemKey: null,
    ...extra,
  };
}

const staff = job(35, "Staff", { archivedAt: ARCHIVED_AT });
const office = job(36, "Office", {
  archivedAt: ARCHIVED_AT,
  assignmentMode: "shiftless",
  defaultDurationHours: 8,
});
const charge = job(37, "Charge");
const jobs = [staff, office, charge];

const allAssignments = buildScheduleAssignmentOptions({
  orgId: ORG,
  focusAreas,
  shiftCategories,
  jobs,
  includeArchived: true,
});
const archivedNight = allAssignments.find(
  (option) => option.shiftId === 10 && option.jobId === 35,
)!;
const archivedOffice = allAssignments.find(
  (option) => option.shiftId == null && option.jobId === 36,
)!;

describe("a cell that holds an archived job", () => {
  it("has archived assignments to resolve against", () => {
    expect(archivedNight.archivedAt).toBe(ARCHIVED_AT);
    expect(archivedOffice.archivedAt).toBe(ARCHIVED_AT);
  });

  it("is named in the grid's label map, not shown as ?", () => {
    const labels = buildAssignableShiftDisplayMap({
      assignments: allAssignments,
      shiftCategories,
      jobs,
      focusAreas,
      shiftDisplayMode: "code",
    });
    expect(labels.get(archivedNight.id)).toBeTruthy();
    expect(labels.get(archivedOffice.id)).toBeTruthy();
  });

  it("resolves its stored pair to the archived assignment's id", () => {
    const idByPair = createAssignmentDefinitionIdByPairMap(allAssignments);
    expect(idByPair.get(buildShiftJobPairKey(10, 35))).toBe(archivedNight.id);
    expect(idByPair.get(buildShiftJobPairKey(null, 36))).toBe(archivedOffice.id);
    expect(
      createAssignmentDefinitionIdByPairMap(allAssignments, { includeArchived: false }).has(
        buildShiftJobPairKey(10, 35),
      ),
    ).toBe(false);
  });

  it("prefers an active assignment for the same pair", () => {
    const active = { ...archivedNight, id: 999, archivedAt: null };
    expect(
      createAssignmentDefinitionIdByPairMap([archivedNight, active]).get(
        buildShiftJobPairKey(10, 35),
      ),
    ).toBe(999);
    expect(
      createAssignmentDefinitionIdByPairMap([active, archivedNight]).get(
        buildShiftJobPairKey(10, 35),
      ),
    ).toBe(999);
  });

  it("keeps its assignment, color and times when the segment is resolved", () => {
    const maps = createShiftJobCompatibilityMaps({
      assignments: allAssignments,
      shiftCategories,
      jobs,
    });
    const [segment] = resolveShiftJobSegments({ shiftIds: [10], jobIds: [35] }, maps);
    expect(segment).toMatchObject({
      assignmentId: archivedNight.id,
      startTime: "19:00",
      endTime: "07:00",
    });
    expect(maps.assignmentByPair.get(buildShiftJobPairKey(null, 36))?.id).toBe(archivedOffice.id);
  });

  it("keeps its hours and times in published output (calendar feed, CSV)", () => {
    const details = buildPublishedSegmentDetails({ shiftCategories, jobs });
    expect(details.get(buildShiftJobPairKey(10, 35))).toMatchObject({
      startTime: "19:00",
      endTime: "07:00",
      durationHours: 12,
    });
    expect(details.get(buildShiftJobPairKey(null, 36))).toMatchObject({ durationHours: 8 });
  });
});

describe("a published day on a shift archived since", () => {
  it("keeps its hours and times", () => {
    const details = buildPublishedSegmentDetails({
      shiftCategories: [{ ...shiftCategories[0], archivedAt: ARCHIVED_AT }],
      jobs: [charge],
    });
    expect(details.get(buildShiftJobPairKey(10, 37))).toMatchObject({
      startTime: "19:00",
      endTime: "07:00",
      durationHours: 12,
    });
  });

  it("keeps a job's day on a shift the job no longer applies to", () => {
    const details = buildPublishedSegmentDetails({
      shiftCategories: [
        ...shiftCategories,
        { ...shiftCategories[0], id: 11, name: "Day Shift", startTime: "07:00", endTime: "15:00" },
      ],
      jobs: [job(38, "Aide", { applicableShiftIds: [10] })],
    });
    expect(details.get(buildShiftJobPairKey(11, 38))).toMatchObject({ durationHours: 8 });
  });
});

describe("a scheduled shift whose job is no longer placed on it", () => {
  const day = {
    ...shiftCategories[0],
    id: 11,
    name: "Day Shift",
    abbr: "D",
    startTime: "07:00",
    endTime: "15:00",
    sortOrder: 1,
  };
  const options = (applicableShiftIds: number[], includeArchived: boolean) =>
    buildScheduleAssignmentOptions({
      orgId: ORG,
      focusAreas,
      shiftCategories: [...shiftCategories, day],
      jobs: [job(38, "Aide", { applicableShiftIds })],
      includeArchived,
    });

  it("still resolves with its times, and nothing offers it", () => {
    const after = options([10], true);
    const unplaced = after.find((option) => option.shiftId === 11 && option.jobId === 38)!;
    expect(unplaced).toMatchObject({
      archivedAt: UNPLACED_PAIR_ARCHIVED_AT,
      defaultStartTime: "07:00",
      defaultEndTime: "15:00",
    });
    expect(createAssignmentDefinitionIdByPairMap(after).get(buildShiftJobPairKey(11, 38))).toBe(
      unplaced.id,
    );
    expect(after.filter((option) => !option.archivedAt).map((option) => option.shiftId)).toEqual([
      10,
    ]);
    expect(options([10], false).some((option) => option.shiftId === 11)).toBe(false);
  });

  it("keeps the id it had while it was placed", () => {
    const idOf = (applicableShiftIds: number[]) =>
      createAssignmentDefinitionIdByPairMap(options(applicableShiftIds, true)).get(
        buildShiftJobPairKey(11, 38),
      );
    expect(idOf([10])).toBe(idOf([10, 11]));
  });

  it("resolves on a shift after the job becomes one without shifts, and the other way", () => {
    const pairs = (assignmentMode: "with_shift" | "shiftless") =>
      createAssignmentDefinitionIdByPairMap(
        buildScheduleAssignmentOptions({
          orgId: ORG,
          focusAreas,
          shiftCategories,
          jobs: [job(38, "Aide", { assignmentMode })],
          includeArchived: true,
        }),
      );
    expect(pairs("shiftless").has(buildShiftJobPairKey(10, 38))).toBe(true);
    expect(pairs("with_shift").has(buildShiftJobPairKey(null, 38))).toBe(true);
  });
});

describe("new work with an archived job", () => {
  const archived = jobIdIsArchived(jobs);
  const worked = (
    segments: Array<{ shiftId: number | null; jobId: number }>,
  ): ScheduleCellInput => ({
    kind: "worked",
    segments: segments.map((segment, position) => ({ ...segment, position })),
    absenceTypeId: null,
    customStartTime: null,
    customEndTime: null,
    seriesId: null,
    fromRecurring: false,
  });

  it("tells archived jobs apart by id", () => {
    expect(archived(35)).toBe(true);
    expect(archived(37)).toBe(false);
    expect(archived(null)).toBe(false);
    expect(archived(404)).toBe(false);
  });

  it("is refused on a cell that doesn't hold it", () => {
    expect(addsJobKeptOnlyWhereHeld(worked([{ shiftId: 10, jobId: 35 }]), [], archived)).toBe(true);
    expect(
      addsJobKeptOnlyWhereHeld(
        worked([{ shiftId: 10, jobId: 35 }]),
        [{ shiftId: null, jobId: 35 }],
        archived,
      ),
    ).toBe(true);
  });

  it("is kept on a cell that already holds it", () => {
    expect(
      addsJobKeptOnlyWhereHeld(
        worked([{ shiftId: 10, jobId: 35 }]),
        [{ shiftId: 10, jobId: 35 }],
        archived,
      ),
    ).toBe(false);
  });

  it("leaves active jobs and absences alone", () => {
    expect(addsJobKeptOnlyWhereHeld(worked([{ shiftId: 10, jobId: 37 }]), [], archived)).toBe(
      false,
    );
    expect(
      addsJobKeptOnlyWhereHeld({ ...worked([]), kind: "absence", absenceTypeId: 4 }, [], archived),
    ).toBe(false);
  });
});
