import { describe, expect, it } from "vitest";

import { createShiftJobCompatibilityMaps } from "@/lib/shift-job-segments";
import {
  asCopiedScheduleCellInput,
  buildScheduleCellEntry,
  buildScheduleCellSnapshot,
  mapNormalizedScheduleCellRowToScheduleEntry,
  resolveScheduleCellSnapshotFromInput,
  scheduleCellSnapshotToInput,
  toPublishedShiftMap,
} from "@/lib/schedule-cells";
import type { DbScheduleCell } from "@/lib/db/types";
import type { JobDefinition, ShiftCategory, AssignmentDefinition } from "@/types";

const shiftCategories: ShiftCategory[] = [
  {
    id: 10,
    orgId: "org-1",
    name: "Day Shift",
    abbr: "D",
    startTime: "07:00",
    endTime: "15:00",
    sortOrder: 0,
    focusAreaId: 1,
  },
];

const jobs: JobDefinition[] = [
  {
    id: 100,
    orgId: "org-1",
    name: "Staff",
    abbr: "ST",
    showOnGrid: true,
    eligibleRoleIds: [],
    requiredCertificationIds: [],
    color: "#DBEAFE",
    border: "#93C5FD",
    text: "#1E40AF",
    sortOrder: 0,
    systemKey: null,
  },
];

const assignments: AssignmentDefinition[] = [
  {
    id: 1,
    orgId: "org-1",
    label: "DST",
    name: "Day Staff",
    color: "#DBEAFE",
    border: "#93C5FD",
    text: "#1E40AF",
    categoryId: 10,
    shiftId: 10,
    jobId: 100,
    focusAreaId: 1,
    sortOrder: 0,
  },
];

function makeCell(overrides: Partial<DbScheduleCell> = {}): DbScheduleCell {
  return {
    id: "cell-1",
    emp_id: "emp-1",
    date: "2026-04-15",
    org_id: "org-1",
    version: 4,
    series_id: null,
    from_recurring: false,
    created_by: "creator-1",
    updated_by: "editor-1",
    created_at: "2026-04-01T00:00:00.000Z",
    updated_at: "2026-04-02T00:00:00.000Z",
    snapshots: [],
    ...overrides,
  };
}

describe("mapNormalizedScheduleCellRowToScheduleEntry", () => {
  const segmentCompatibility = createShiftJobCompatibilityMaps({
    assignments,
    shiftCategories,
    jobs,
    shiftDisplayMode: "code",
  });
  const assignmentLabelMap = new Map([[1, "DST"]]);

  it("builds draft, published, and effective snapshots from normalized records", () => {
    const entry = mapNormalizedScheduleCellRowToScheduleEntry(
      makeCell({
        snapshots: [
          {
            id: "snap-draft",
            cell_id: "cell-1",
            org_id: "org-1",
            snapshot_kind: "draft",
            state_kind: "worked",
            absence_type_id: null,
            custom_start_time: "08:00",
            custom_end_time: "16:00",
            segments: [
              {
                id: "seg-draft",
                snapshot_id: "snap-draft",
                org_id: "org-1",
                position: 0,
                shift_id: 10,
                job_id: 100,
              },
            ],
          },
          {
            id: "snap-published",
            cell_id: "cell-1",
            org_id: "org-1",
            snapshot_kind: "published",
            state_kind: "worked",
            absence_type_id: null,
            custom_start_time: "07:00",
            custom_end_time: "15:00",
            segments: [
              {
                id: "seg-published",
                snapshot_id: "snap-published",
                org_id: "org-1",
                position: 0,
                shift_id: 10,
                job_id: 100,
              },
            ],
          },
        ],
      }),
      {
        isScheduler: true,
        assignmentLabelMap,
        segmentCompatibility,
      },
    );

    expect(entry).toMatchObject({
      label: "DST",
      assignmentIds: [1],
      draftKind: "modified",
      customStartTime: "08:00",
      customEndTime: "16:00",
      publishedCustomStartTime: "07:00",
      publishedCustomEndTime: "15:00",
    });
    expect(entry?.draft).toMatchObject({
      kind: "worked",
      assignmentIds: [1],
      label: "DST",
    });
    expect(entry?.published).toMatchObject({
      kind: "worked",
      assignmentIds: [1],
      label: "DST",
    });
    expect(entry?.effective).toMatchObject({
      kind: "worked",
      assignmentIds: [1],
      customStartTime: "08:00",
      customEndTime: "16:00",
    });
  });

  it("treats a draft delete snapshot as a deleted draft while keeping published content", () => {
    const entry = mapNormalizedScheduleCellRowToScheduleEntry(
      makeCell({
        snapshots: [
          {
            id: "snap-draft",
            cell_id: "cell-1",
            org_id: "org-1",
            snapshot_kind: "draft",
            state_kind: "deleted",
            absence_type_id: null,
            custom_start_time: null,
            custom_end_time: null,
            segments: [],
          },
          {
            id: "snap-published",
            cell_id: "cell-1",
            org_id: "org-1",
            snapshot_kind: "published",
            state_kind: "worked",
            absence_type_id: null,
            custom_start_time: "07:00",
            custom_end_time: "15:00",
            segments: [
              {
                id: "seg-published",
                snapshot_id: "snap-published",
                org_id: "org-1",
                position: 0,
                shift_id: 10,
                job_id: 100,
              },
            ],
          },
        ],
      }),
      {
        isScheduler: true,
        assignmentLabelMap,
        segmentCompatibility,
      },
    );

    expect(entry).toMatchObject({
      label: "OFF",
      draftKind: "deleted",
      isDelete: true,
      publishedLabel: "DST",
    });
    expect(entry?.draft).toMatchObject({ kind: "deleted" });
    expect(entry?.published).toMatchObject({ kind: "worked", label: "DST" });
  });
});

describe("a worked cell with a rest-of-day absence (item 45)", () => {
  const segmentCompatibility = createShiftJobCompatibilityMaps({
    assignments,
    shiftCategories,
    jobs,
    shiftDisplayMode: "code",
  });

  function workedSnapshot(
    kind: "draft" | "published",
    absenceTypeId: number | null,
    times: { absence_start_time?: string; absence_end_time?: string } = {},
  ) {
    return {
      id: `snap-${kind}`,
      cell_id: "cell-1",
      org_id: "org-1",
      snapshot_kind: kind,
      state_kind: "worked" as const,
      absence_type_id: absenceTypeId,
      custom_start_time: null,
      custom_end_time: null,
      ...times,
      segments: [
        {
          id: `seg-${kind}`,
          snapshot_id: `snap-${kind}`,
          org_id: "org-1",
          position: 0,
          shift_id: 10,
          job_id: 100,
        },
      ],
    };
  }

  it("keeps the rest-of-day absence apart from the whole-day absence id", () => {
    const entry = mapNormalizedScheduleCellRowToScheduleEntry(
      makeCell({ snapshots: [workedSnapshot("draft", 7), workedSnapshot("published", null)] }),
      { isScheduler: true, assignmentLabelMap: new Map([[1, "DST"]]), segmentCompatibility },
    );

    expect(entry?.effective).toMatchObject({
      kind: "worked",
      assignmentIds: [1],
      absenceTypeId: null,
      restOfDayAbsenceTypeId: 7,
    });
    expect(entry?.published).toMatchObject({ absenceTypeId: null, restOfDayAbsenceTypeId: null });
    expect(entry?.absenceTypeId).toBeNull();
    expect(entry).toMatchObject({
      restOfDayAbsenceTypeId: 7,
      publishedRestOfDayAbsenceTypeId: null,
    });
    expect(entry?.draftKind).toBe("modified");
  });

  it("carries the absence's own times, and a change to them alone is a draft change (50b)", () => {
    const entry = mapNormalizedScheduleCellRowToScheduleEntry(
      makeCell({
        snapshots: [
          workedSnapshot("draft", 7, { absence_start_time: "07:00", absence_end_time: "09:00" }),
          workedSnapshot("published", 7, {
            absence_start_time: "13:00",
            absence_end_time: "15:00",
          }),
        ],
      }),
      { isScheduler: true, assignmentLabelMap: new Map([[1, "DST"]]), segmentCompatibility },
    );

    expect(entry).toMatchObject({
      restOfDayAbsenceStartTime: "07:00",
      restOfDayAbsenceEndTime: "09:00",
      publishedRestOfDayAbsenceStartTime: "13:00",
      publishedRestOfDayAbsenceEndTime: "15:00",
    });
    expect(entry?.draftKind).toBe("modified");
  });

  it("round-trips the absence's times between a snapshot and saved input (50b)", () => {
    const snapshot = resolveScheduleCellSnapshotFromInput(
      {
        kind: "worked",
        segments: [{ shiftId: 10, jobId: 100, position: 0, isMentored: false }],
        absenceTypeId: 7,
        customStartTime: "09:00",
        customEndTime: "15:00",
        absenceStartTime: "07:00",
        absenceEndTime: "09:00",
        seriesId: null,
        fromRecurring: false,
      },
      { segmentCompatibility },
    );

    expect(snapshot).toMatchObject({
      restOfDayAbsenceStartTime: "07:00",
      restOfDayAbsenceEndTime: "09:00",
    });
    expect(scheduleCellSnapshotToInput(snapshot)).toMatchObject({
      absenceStartTime: "07:00",
      absenceEndTime: "09:00",
    });
  });

  it("round-trips the rest-of-day absence between a snapshot and saved input", () => {
    const snapshot = resolveScheduleCellSnapshotFromInput(
      {
        kind: "worked",
        segments: [{ shiftId: 10, jobId: 100, position: 0, isMentored: false }],
        absenceTypeId: 7,
        customStartTime: "07:00",
        customEndTime: "12:00",
        seriesId: null,
        fromRecurring: false,
      },
      { segmentCompatibility },
    );

    expect(snapshot).toMatchObject({ absenceTypeId: null, restOfDayAbsenceTypeId: 7 });
    expect(scheduleCellSnapshotToInput(snapshot)).toMatchObject({
      kind: "worked",
      absenceTypeId: 7,
      customStartTime: "07:00",
      customEndTime: "12:00",
    });
  });
});

describe("toPublishedShiftMap", () => {
  const labels = new Map([
    [1, "E"],
    [2, "N"],
  ]);
  const worked = (id: number) =>
    buildScheduleCellSnapshot({ kind: "worked", assignmentIds: [id], assignmentLabelMap: labels });

  it("shows an editor's drafted cell as its published version and drops one never published", () => {
    const changed = buildScheduleCellEntry({
      draft: worked(2),
      published: worked(1),
      isScheduler: true,
      draftKind: "modified",
    })!;
    const added = buildScheduleCellEntry({
      draft: worked(2),
      published: null,
      isScheduler: true,
      draftKind: "new",
    })!;
    const live = buildScheduleCellEntry({
      draft: null,
      published: worked(1),
      isScheduler: true,
      draftKind: null,
    })!;
    expect(changed.assignmentIds).toEqual([2]);

    const result = toPublishedShiftMap({
      "e1_2026-12-03": changed,
      "e1_2026-12-04": added,
      "e1_2026-12-05": live,
    });

    expect(Object.keys(result)).toEqual(["e1_2026-12-03", "e1_2026-12-05"]);
    expect(result["e1_2026-12-03"]).toMatchObject({
      assignmentIds: [1],
      isDraft: false,
      draftKind: null,
    });
    expect(result["e1_2026-12-05"]).toBe(live);
  });
});

describe("asCopiedScheduleCellInput", () => {
  const copied = {
    kind: "worked" as const,
    segments: [
      { shiftId: 10, jobId: 100, position: 0, isMentored: false, shiftKey: "key-day" },
      { shiftId: 11, jobId: 100, position: 1, isMentored: true, shiftKey: "key-evening" },
    ],
    absenceTypeId: null,
    customStartTime: null,
    customEndTime: null,
    seriesId: null,
    fromRecurring: false,
  };

  // F-278: a paste that kept the source shift's key was refused as "That
  // shift isn't on this day" and read as someone else's change.
  it("pastes as new shifts, with no lasting key from the shift it copied", () => {
    const pasted = asCopiedScheduleCellInput(copied);
    expect(pasted.segments.map((segment) => "shiftKey" in segment)).toEqual([false, false]);
    expect(pasted.segments).toEqual([
      { shiftId: 10, jobId: 100, position: 0, isMentored: false },
      { shiftId: 11, jobId: 100, position: 1, isMentored: true },
    ]);
    expect(JSON.stringify(pasted)).not.toContain("shiftKey");
    expect(copied.segments[0].shiftKey).toBe("key-day");
  });

  it("returns a keyless cell unchanged", () => {
    const absence = { ...copied, kind: "absence" as const, segments: [], absenceTypeId: 7 };
    expect(asCopiedScheduleCellInput(absence)).toBe(absence);
  });
});
