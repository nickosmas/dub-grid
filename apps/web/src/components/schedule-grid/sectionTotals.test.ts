import { describe, expect, it } from "vitest";
import type {
  AssignmentDefinition,
  CoverageRequirement,
  Employee,
  FocusArea,
  GridOpenShift,
  ShiftCategory,
} from "@/types";
import {
  buildSectionRequirements,
  buildSectionTotalRows,
  withOpenShiftNeeds,
} from "./sectionTotals";

const areas = [
  { id: 1, name: "North" },
  { id: 2, name: "South" },
] as FocusArea[];
const shifts = [
  { id: 10, name: "Evening", sortOrder: 2, focusAreaId: 1 },
  { id: 11, name: "Day", sortOrder: 1, focusAreaId: 1 },
  { id: 12, name: "Day", sortOrder: 3, focusAreaId: 2 },
] as ShiftCategory[];
const codes = [
  { id: 1, label: "E", categoryId: 10, focusAreaId: 1 },
  { id: 2, label: "D", categoryId: 11, focusAreaId: 1 },
  { id: 3, label: "D", categoryId: 12, focusAreaId: 2 },
] as AssignmentDefinition[];
const sunday = new Date(2024, 0, 7);
const monday = new Date(2024, 0, 8);

function totals(ids: (empId: string, date: Date) => number[]) {
  return buildSectionTotalRows({
    dates: [sunday, monday],
    employees: [{ id: "a" }, { id: "b" }] as Employee[],
    assignmentIdsForKey: ids,
    assignmentById: new Map(codes.map((code) => [code.id, code])),
    countableCodeIds: new Set(codes.map((code) => code.id)),
    shiftCategories: shifts,
    focusAreas: areas,
    sectionAreaId: 1,
  }).map(({ label, counts }) => ({ label, counts }));
}

describe("buildSectionTotalRows", () => {
  it("counts people on each shift per day, in the shifts' order", () => {
    expect(totals((id, date) => (id === "a" ? [2] : date === monday ? [1] : []))).toEqual([
      { label: "Day", counts: [1, 1] },
      { label: "Evening", counts: [0, 1] },
    ]);
  });

  it("names an area only on a shift from another one that shares the name", () => {
    expect(totals((id) => (id === "a" ? [2] : [3])).map((row) => row.label)).toEqual([
      "Day",
      "Day · South",
    ]);
  });
});

describe("buildSectionRequirements", () => {
  it("adds up what each shift needs, and leaves out a shift with no requirement", () => {
    const requirement = {
      focusAreaId: 1,
      assignmentId: 2,
      dayOfWeek: null,
      minStaff: 3,
    } as unknown as CoverageRequirement;
    const args = { dates: [sunday], sectionAreaId: 1, countable: codes };
    expect(buildSectionRequirements({ ...args, coverageRequirements: undefined })).toEqual([{}]);
    const [needed] = buildSectionRequirements({ ...args, coverageRequirements: [requirement] });
    expect(needed[10]).toBeUndefined();
    expect(needed[11]).toBe(3);
  });
});

describe("withOpenShiftNeeds", () => {
  const assignmentById = new Map(codes.map((code) => [code.id, code]));
  const open = [
    { assignmentIds: [1], shiftIds: [10], date: "2024-01-08", needed: 2 },
  ] as unknown as GridOpenShift[];
  const rowsWith = (ids: number[], openShifts = open) =>
    buildSectionTotalRows({
      dates: [sunday, monday],
      employees: [{ id: "a" }, { id: "b" }] as Employee[],
      assignmentIdsForKey: () => ids,
      assignmentById,
      countableCodeIds: new Set(codes.map((code) => code.id)),
      shiftCategories: shifts,
      focusAreas: areas,
      sectionAreaId: 1,
      openShifts,
    });
  const needs = (ids: number[], requirements: Record<number, number>[] = [{}, {}]) =>
    withOpenShiftNeeds({
      requirements,
      totalRows: rowsWith(ids),
      dates: [sunday, monday],
      openShifts: open,
      assignmentById,
    });

  it("asks for everyone there plus the people an open shift still needs", () => {
    expect(needs([1])).toEqual([{}, { 10: 4 }]);
    // Two are there for a need of three, yet two are missing: one is another job.
    expect(needs([1], [{}, { 10: 3 }])).toEqual([{}, { 10: 4 }]);
  });

  it("gives a shift nobody works yet a row of its own", () => {
    expect(rowsWith([2]).map(({ label, counts }) => ({ label, counts }))).toEqual([
      { label: "Day", counts: [2, 2] },
      { label: "Evening", counts: [0, 0] },
    ]);
    expect(needs([2])).toEqual([{}, { 10: 2 }]);
    expect(rowsWith([2], [])).toHaveLength(1);
  });
});
