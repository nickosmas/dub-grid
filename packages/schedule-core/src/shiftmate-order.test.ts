import { describe, expect, it } from "vitest";
import { compareShiftmates, type ShiftmateRank } from "./team-schedule";

const order = (people: ShiftmateRank[]) =>
  [...people].sort(compareShiftmates).map((person) => person.name);

describe("compareShiftmates", () => {
  it("puts the more senior job first, then the more senior person", () => {
    expect(
      order([
        { name: "Ann", jobSortOrder: 1, jobName: "CNA", seniority: 1 },
        { name: "Bo", jobSortOrder: 0, jobName: "RN", seniority: 9 },
        { name: "Cy", jobSortOrder: 0, jobName: "RN", seniority: 2 },
      ]),
    ).toEqual(["Cy", "Bo", "Ann"]);
  });

  it("puts a job or person without a rank last, then orders by name", () => {
    expect(
      order([
        { name: "Zed", jobSortOrder: null, seniority: 0 },
        { name: "Bea", jobSortOrder: 2, seniority: null },
        { name: "Abe", jobSortOrder: 2, seniority: null },
        { name: "Cal", jobSortOrder: 2, seniority: 5 },
      ]),
    ).toEqual(["Cal", "Abe", "Bea", "Zed"]);
  });
});
