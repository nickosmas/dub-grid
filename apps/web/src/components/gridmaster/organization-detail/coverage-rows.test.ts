import { describe, expect, it } from "vitest";
import type { CoverageRequirement } from "@/types";
import { coverageRows } from "./coverage-rows";

let id = 0;
const requirement = (over: Partial<CoverageRequirement>): CoverageRequirement => ({
  id: ++id,
  orgId: "org-1",
  focusAreaId: 1,
  jobId: 2,
  preferredShiftId: 3,
  dayOfWeek: null,
  minStaff: 2,
  maxStaff: null,
  ...over,
});

describe("coverageRows", () => {
  it("joins the days that need the same staff, in week order", () => {
    const rows = coverageRows([
      requirement({ dayOfWeek: 5 }),
      requirement({ dayOfWeek: 1 }),
      requirement({ dayOfWeek: 0, minStaff: 1 }),
    ]);
    expect(rows.map(({ days, staff }) => [days, staff])).toEqual([
      ["Mon, Fri", "At least 2"],
      ["Sun", "At least 1"],
    ]);
  });

  it("reads all seven days, or no day named, as every day", () => {
    const week = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => requirement({ dayOfWeek }));
    expect(coverageRows(week).map(({ days }) => days)).toEqual(["Every day"]);
    expect(coverageRows([requirement({})])[0]!.days).toBe("Every day");
  });

  it("shows a range, or one number when the most is the least", () => {
    expect(coverageRows([requirement({ maxStaff: 4 })])[0]!.staff).toBe("2 to 4");
    expect(coverageRows([requirement({ maxStaff: 2 })])[0]!.staff).toBe("2");
    expect(coverageRows([requirement({ minStaff: 0 })])[0]!.staff).toBe("No minimum");
  });

  it("keeps a job with no shift apart from the same job on one", () => {
    const rows = coverageRows([requirement({}), requirement({ preferredShiftId: null })]);
    expect(rows.map(({ shiftId }) => shiftId)).toEqual([3, null]);
  });
});
