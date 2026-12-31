import { describe, expect, it } from "vitest";
import {
  buildShiftRecords,
  shiftRecordStateLabel,
  shiftRecordsToCsv,
  type ShiftRecordLookups,
} from "./shift-records";
import type {
  AbsenceType,
  AssignmentDefinition,
  FocusArea,
  JobDefinition,
  ShiftCategory,
  ShiftMap,
} from "@/types";

const lookups: ShiftRecordLookups = {
  assignmentById: new Map([
    [
      1,
      {
        id: 1,
        name: "Day Sup",
        shiftId: 10,
        categoryId: 10,
        jobId: 100,
        focusAreaId: 5,
      } as AssignmentDefinition,
    ],
    [
      2,
      {
        id: 2,
        name: "Eve",
        shiftId: 11,
        categoryId: 11,
        jobId: null,
        focusAreaId: 5,
      } as AssignmentDefinition,
    ],
    ...(
      [
        [3, 10, 101, 5],
        [4, 10, 102, 5],
        [5, 12, 101, 6],
        [6, 11, 101, 5],
      ] as const
    ).map(
      ([id, shiftId, jobId, focusAreaId]) =>
        [id, { id, name: `Option ${id}`, shiftId, categoryId: shiftId, jobId, focusAreaId }] as [
          number,
          AssignmentDefinition,
        ],
    ),
  ]),
  shiftById: new Map([
    [
      12,
      {
        id: 12,
        name: "Day Shift",
        startTime: "07:00",
        endTime: "15:00",
        focusAreaId: 6,
      } as ShiftCategory,
    ],
    [10, { id: 10, name: "Day Shift", startTime: "07:00", endTime: "15:00" } as ShiftCategory],
    [11, { id: 11, name: "Evening Shift", startTime: "15:00", endTime: "23:00" } as ShiftCategory],
  ]),
  jobById: new Map([
    [100, { id: 100, name: "Day Shift Supervisor" } as JobDefinition],
    [101, { id: 101, name: "Mentor" } as JobDefinition],
    [102, { id: 102, name: "Nurse" } as JobDefinition],
  ]),
  focusAreaById: new Map([
    [5, { id: 5, name: "Skilled Nursing" } as FocusArea],
    [6, { id: 6, name: "Memory Care" } as FocusArea],
  ]),
  absenceById: new Map([[7, { id: 7, name: "Sick", label: "S" } as AbsenceType]]),
};

function cell(overrides: Partial<ShiftMap[string]>): ShiftMap[string] {
  return {
    assignmentIds: [1],
    publishedAssignmentDefinitionIds: [1],
    isDraft: false,
    isDelete: false,
    draftKind: null,
    ...overrides,
  } as ShiftMap[string];
}

const RANGE = { startDate: "2026-10-01", endDate: "2026-10-31" };

describe("buildShiftRecords", () => {
  it("lists worked days newest first, spelled out, with hours", () => {
    const records = buildShiftRecords(
      "emp",
      {
        "emp_2026-10-02": cell({}),
        "emp_2026-10-05": cell({ assignmentIds: [2], publishedAssignmentDefinitionIds: [2] }),
        "emp_2026-11-01": cell({}),
        "emp_2026-10-06": cell({ assignmentIds: [], publishedAssignmentDefinitionIds: [] }),
      },
      RANGE,
      lookups,
    );
    expect(records.map((record) => record.date)).toEqual(["2026-10-05", "2026-10-02"]);
    expect(records[1]).toMatchObject({
      shifts: [{ name: "Day Shift", jobName: "Day Shift Supervisor", time: "7:00 AM - 3:00 PM" }],
      focusArea: "Skilled Nursing",
      hours: 8,
      state: "published",
    });
  });

  it("reads each shift's own times on a double (F-367)", () => {
    const [record] = buildShiftRecords(
      "emp",
      {
        "emp_2026-10-02": cell({
          assignmentIds: [1, 2],
          publishedAssignmentDefinitionIds: [1, 2],
          customStartTime: "08:00|",
          customEndTime: "14:00|22:00",
        }),
      },
      RANGE,
      lookups,
    );
    expect(record?.shifts.map((shift) => shift.time)).toEqual([
      "8:00 AM - 2:00 PM",
      "3:00 PM - 10:00 PM",
    ]);
  });

  describe("what a draft changed", () => {
    const day = { shiftId: 10, jobId: 101 };
    const drafted = (overrides: Partial<ShiftMap[string]>) =>
      buildShiftRecords(
        "emp",
        {
          "emp_2026-10-09": cell({
            assignmentIds: [3],
            segments: [day],
            publishedAssignmentDefinitionIds: [3],
            publishedSegments: [day],
            isDraft: true,
            draftKind: "modified",
            ...overrides,
          } as Partial<ShiftMap[string]>),
        },
        RANGE,
        lookups,
      )[0];

    it("names the old time when only the time moved", () => {
      const record = drafted({ customStartTime: "09:00" });
      expect(record.shifts[0].time).toBe("9:00 AM - 3:00 PM");
      expect(record.was).toBe("7:00 AM - 3:00 PM");
      expect(shiftRecordStateLabel(record)).toBe("Draft: changed");
    });

    it("reads the published day's own times", () => {
      const record = drafted({
        publishedCustomStartTime: "08:00",
        publishedCustomEndTime: "14:00",
      });
      expect(record.was).toBe("8:00 AM - 2:00 PM");
    });

    it("names the old job when only the job moved", () => {
      const record = drafted({
        assignmentIds: [4],
        segments: [{ shiftId: 10, jobId: 102 }],
      } as Partial<ShiftMap[string]>);
      expect(record.was).toBe("Mentor");
    });

    it("names the old schedule area when only the area moved", () => {
      const record = drafted({
        assignmentIds: [5],
        segments: [{ shiftId: 12, jobId: 101 }],
      } as Partial<ShiftMap[string]>);
      expect(record.focusArea).toBe("Memory Care");
      expect(record.was).toBe("Skilled Nursing");
    });

    it("names the old shift and its time when both moved", () => {
      const record = drafted({
        assignmentIds: [6],
        segments: [{ shiftId: 11, jobId: 101 }],
      } as Partial<ShiftMap[string]>);
      expect(record.was).toBe("Day Shift, 7:00 AM - 3:00 PM");
    });

    it("names the absence a shift replaced", () => {
      const record = drafted({
        publishedAssignmentDefinitionIds: [],
        publishedSegments: [],
        publishedAbsenceTypeId: 7,
      });
      expect(record.was).toBe("Sick (all day)");
    });

    it("spells out the whole old day when a second shift is added", () => {
      const record = drafted({
        assignmentIds: [3, 6],
        segments: [day, { shiftId: 11, jobId: 101 }],
      } as Partial<ShiftMap[string]>);
      expect(record.was).toBe("Day Shift, Mentor, Skilled Nursing, 7:00 AM - 3:00 PM (8 hrs)");
    });

    it("says nothing when the draft reads the same as the published day", () => {
      expect(drafted({}).was).toBeNull();
    });

    it("shows a removed shift at its published times, with its absence", () => {
      const record = drafted({
        assignmentIds: [],
        segments: [],
        isDelete: true,
        draftKind: "deleted",
        publishedCustomStartTime: "08:00",
        publishedCustomEndTime: "14:00",
        publishedRestOfDayAbsenceTypeId: 7,
      });
      expect(record).toMatchObject({ was: null, hours: 0, absenceName: "Sick" });
      expect(record.shifts[0].time).toBe("8:00 AM - 2:00 PM");
    });
  });

  it("keeps a shift a draft removes, at no hours", () => {
    const [removed] = buildShiftRecords(
      "emp",
      {
        "emp_2026-10-09": cell({
          assignmentIds: [],
          isDelete: true,
          isDraft: true,
          draftKind: "deleted",
        }),
      },
      RANGE,
      lookups,
    );
    expect(removed).toMatchObject({ draftKind: "deleted", hours: 0 });
    expect(removed.shifts[0].name).toBe("Day Shift");
    expect(shiftRecordStateLabel(removed)).toBe("Draft: removed");
  });

  it("marks a corrected day, its absence beside the shift, and its notes", () => {
    const [record] = buildShiftRecords(
      "emp",
      {
        "emp_2026-10-12": cell({
          restOfDayAbsenceTypeId: 7,
          customStartTime: "07:00",
          customEndTime: "11:00",
        }),
      },
      RANGE,
      lookups,
      {
        corrections: new Map([
          ["2026-10-12", { reason: "Left early", correctedFrom: "Was Day Shift" }],
        ]),
        noteCounts: new Map([["2026-10-12", 2]]),
      },
    );
    expect(record).toMatchObject({
      state: "corrected",
      correctionReason: "Left early",
      correctedFrom: "Was Day Shift",
      absenceName: "Sick",
      noteCount: 2,
      hours: 4,
    });
    expect(record.shifts[0].time).toBe("7:00 AM - 11:00 AM");
  });
});

describe("shiftRecordsToCsv", () => {
  it("writes a header and one escaped row per record", () => {
    const records = buildShiftRecords("emp", { "emp_2026-10-02": cell({}) }, RANGE, lookups);
    expect(shiftRecordsToCsv(records).split("\r\n")).toEqual([
      "\uFEFFDate,Shift,Job,Time,Schedule area,Hours,State,Was,Absence",
      "2026-10-02,Day Shift,Day Shift Supervisor,7:00 AM - 3:00 PM,Skilled Nursing,8,Published,,",
    ]);
  });
});
