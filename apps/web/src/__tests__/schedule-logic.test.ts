import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import {
  isEmployeeQualified,
  getDisqualificationReasons,
  hasVisibleGridShiftEntry,
  rangesOverlap,
  timesOverlap,
  checkCrossDateOverlap,
  checkCrossDateOverlaps,
  checkSameDayOverlaps,
  resolveRequirementByAssignment,
  computeCoverageStatus,
  buildAssignmentDefinitionIdsByFocusArea as buildAssignmentIdsByFocusArea,
  computeCoverageGaps,
  buildPublishedDateSet,
  filterPublishedDates,
  getPublishedWindowState,
  filterAndSortEmployees,
  createCoverageCreditResolver,
  createPublishedAssignmentIdsResolver,
  createPublishedCoverageCreditResolver,
} from "@/lib/schedule-logic";
import type { ShiftMap } from "@/types";
import {
  makeEmployee,
  makeAssignmentDefinition as makeAssignmentDefinition,
  makeFocusArea,
  makeShiftCategory,
  makeCoverageRequirement,
} from "./factories";
import { formatDateKey } from "@/lib/utils";

// ── filterAndSortEmployees ───────────────────────────────────────────────────

describe("filterAndSortEmployees", () => {
  const bob = makeEmployee({ id: "bob", firstName: "Bob", lastName: "Zephyr", seniority: 3 });
  const alice = makeEmployee({ id: "alice", firstName: "Alice", lastName: "Young", seniority: 1 });
  const charlie = makeEmployee({
    id: "charlie",
    firstName: "Charlie",
    lastName: "Xavier",
    seniority: 2,
  });
  const employees = [bob, alice, charlie];

  it("defaults to sorting by seniority (ascending) when sortBy is omitted", () => {
    const result = filterAndSortEmployees(employees, null);
    expect(result.map((e) => e.id)).toEqual(["alice", "charlie", "bob"]);
  });

  it("sorts by seniority (ascending) when sortBy is 'seniority'", () => {
    const result = filterAndSortEmployees(employees, null, "seniority");
    expect(result.map((e) => e.id)).toEqual(["alice", "charlie", "bob"]);
  });

  it("sorts alphabetically by first then last name when sortBy is 'name'", () => {
    const result = filterAndSortEmployees(employees, null, "name");
    expect(result.map((e) => e.id)).toEqual(["alice", "bob", "charlie"]);
  });

  it("still excludes employees with no focus areas and applies the focus-area filter under both sort modes", () => {
    const noFocusArea = makeEmployee({ id: "no-focus", focusAreaIds: [] });
    const otherFocusArea = makeEmployee({ id: "other-focus", focusAreaIds: [2] });
    const inFocusArea = makeEmployee({ id: "in-focus", focusAreaIds: [1] });
    const pool = [noFocusArea, otherFocusArea, inFocusArea];

    expect(filterAndSortEmployees(pool, 1, "name").map((e) => e.id)).toEqual(["in-focus"]);
    expect(filterAndSortEmployees(pool, 1, "seniority").map((e) => e.id)).toEqual(["in-focus"]);
  });
});

// ── isEmployeeQualified ──────────────────────────────────────────────────────

describe("isEmployeeQualified", () => {
  it("returns true when shift has no restrictions", () => {
    const emp = makeEmployee({ certificationId: null, focusAreaIds: [1] });
    const code = makeAssignmentDefinition({ requiredCertificationIds: [], focusAreaId: null });
    expect(isEmployeeQualified(emp, code)).toBe(true);
  });

  it("returns true when shift has undefined requiredCertificationIds", () => {
    const emp = makeEmployee({ certificationId: null, focusAreaIds: [1] });
    const code = makeAssignmentDefinition({
      requiredCertificationIds: undefined,
      focusAreaId: null,
    });
    expect(isEmployeeQualified(emp, code)).toBe(true);
  });

  it("returns true when employee has matching cert and focus area", () => {
    const emp = makeEmployee({ certificationId: 5, focusAreaIds: [1, 2] });
    const code = makeAssignmentDefinition({ requiredCertificationIds: [5, 6], focusAreaId: 2 });
    expect(isEmployeeQualified(emp, code)).toBe(true);
  });

  it("returns false when employee lacks required certification", () => {
    const emp = makeEmployee({ certificationId: 3, focusAreaIds: [1] });
    const code = makeAssignmentDefinition({ requiredCertificationIds: [5, 6], focusAreaId: null });
    expect(isEmployeeQualified(emp, code)).toBe(false);
  });

  it("returns false when employee has null certificationId and shift requires certs", () => {
    const emp = makeEmployee({ certificationId: null, focusAreaIds: [1] });
    const code = makeAssignmentDefinition({ requiredCertificationIds: [5], focusAreaId: null });
    expect(isEmployeeQualified(emp, code)).toBe(false);
  });

  it("returns false when employee is not in the shift focus area", () => {
    const emp = makeEmployee({ certificationId: null, focusAreaIds: [1, 3] });
    const code = makeAssignmentDefinition({ requiredCertificationIds: [], focusAreaId: 2 });
    expect(isEmployeeQualified(emp, code)).toBe(false);
  });

  it("returns false when employee has empty focusAreaIds and shift requires focus area", () => {
    const emp = makeEmployee({ certificationId: null, focusAreaIds: [] });
    const code = makeAssignmentDefinition({ focusAreaId: 1 });
    expect(isEmployeeQualified(emp, code)).toBe(false);
  });

  it("returns false when both cert and focus area fail", () => {
    const emp = makeEmployee({ certificationId: 1, focusAreaIds: [1] });
    const code = makeAssignmentDefinition({ requiredCertificationIds: [5], focusAreaId: 2 });
    expect(isEmployeeQualified(emp, code)).toBe(false);
  });
});

describe("hasVisibleGridShiftEntry", () => {
  it("returns true for a scheduled shift", () => {
    expect(
      hasVisibleGridShiftEntry({
        label: "D",
        assignmentIds: [1],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [1],
        publishedLabel: "D",
      }),
    ).toBe(true);
  });

  it("returns true for an absence entry", () => {
    expect(
      hasVisibleGridShiftEntry({
        label: "VAC",
        assignmentIds: [],
        absenceTypeId: 3,
        isDraft: true,
        draftKind: "new",
        publishedAssignmentDefinitionIds: [],
        publishedLabel: "",
      }),
    ).toBe(true);
  });

  it("returns false for a draft-deleted row", () => {
    expect(
      hasVisibleGridShiftEntry({
        label: "OFF",
        assignmentIds: [],
        isDelete: true,
        isDraft: true,
        draftKind: "deleted",
        publishedAssignmentDefinitionIds: [1],
        publishedLabel: "D",
      }),
    ).toBe(false);
  });

  it("returns false for an empty cell", () => {
    expect(hasVisibleGridShiftEntry(undefined)).toBe(false);
  });
});

// ── getDisqualificationReasons ───────────────────────────────────────────────

describe("getDisqualificationReasons", () => {
  it("returns empty array for qualified employee", () => {
    const emp = makeEmployee({ certificationId: 5, focusAreaIds: [2] });
    const code = makeAssignmentDefinition({ requiredCertificationIds: [5], focusAreaId: 2 });
    expect(getDisqualificationReasons(emp, code)).toEqual([]);
  });

  it("returns focus area reason with name from map", () => {
    const emp = makeEmployee({ focusAreaIds: [1] });
    const code = makeAssignmentDefinition({ focusAreaId: 2 });
    const faNames = new Map([[2, "Emergency"]]);
    const reasons = getDisqualificationReasons(emp, code, faNames);
    expect(reasons).toEqual(["not assigned to Emergency"]);
  });

  it("returns focus area reason with fallback ID when no name map", () => {
    const emp = makeEmployee({ focusAreaIds: [1] });
    const code = makeAssignmentDefinition({ focusAreaId: 2 });
    const reasons = getDisqualificationReasons(emp, code);
    expect(reasons).toEqual(["not assigned to schedule area #2"]);
  });

  it("returns certification reason with name from map", () => {
    const emp = makeEmployee({ certificationId: null, focusAreaIds: [1] });
    const code = makeAssignmentDefinition({ requiredCertificationIds: [5], focusAreaId: null });
    const certNames = new Map([[5, "RN"]]);
    const reasons = getDisqualificationReasons(emp, code, undefined, certNames);
    expect(reasons).toEqual(["requires RN"]);
  });

  it("returns certification reason with fallback ID when no name map", () => {
    const emp = makeEmployee({ certificationId: null, focusAreaIds: [1] });
    const code = makeAssignmentDefinition({ requiredCertificationIds: [5, 6], focusAreaId: null });
    const reasons = getDisqualificationReasons(emp, code);
    expect(reasons).toEqual(["requires cert #5 or cert #6"]);
  });

  it("returns both reasons when both fail", () => {
    const emp = makeEmployee({ certificationId: null, focusAreaIds: [1] });
    const code = makeAssignmentDefinition({ requiredCertificationIds: [5], focusAreaId: 2 });
    const reasons = getDisqualificationReasons(emp, code);
    expect(reasons).toHaveLength(2);
    expect(reasons[0]).toContain("not assigned to");
    expect(reasons[1]).toContain("requires");
  });

  it("consistency: reasons is empty iff isEmployeeQualified is true", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(null, 1, 2, 3, 5, 6),
        fc.array(fc.constantFrom(1, 2, 3), { minLength: 0, maxLength: 3 }),
        fc.array(fc.constantFrom(1, 2, 5, 6), { minLength: 0, maxLength: 3 }),
        fc.constantFrom(null as number | null, 1, 2, 3),
        (certId, focusAreaIds, reqCerts, focusAreaId) => {
          const emp = makeEmployee({ certificationId: certId, focusAreaIds });
          const code = makeAssignmentDefinition({
            requiredCertificationIds: reqCerts,
            focusAreaId,
          });
          const qualified = isEmployeeQualified(emp, code);
          const reasons = getDisqualificationReasons(emp, code);
          expect(reasons.length === 0).toBe(qualified);
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ── rangesOverlap ────────────────────────────────────────────────────────────

describe("rangesOverlap", () => {
  it("returns false for non-overlapping daytime ranges", () => {
    expect(rangesOverlap({ start: "07:00", end: "15:00" }, { start: "15:00", end: "23:00" })).toBe(
      false,
    );
  });

  it("returns true for overlapping daytime ranges", () => {
    expect(rangesOverlap({ start: "07:00", end: "16:00" }, { start: "15:00", end: "23:00" })).toBe(
      true,
    );
  });

  it("returns true for identical ranges", () => {
    expect(rangesOverlap({ start: "07:00", end: "15:00" }, { start: "07:00", end: "15:00" })).toBe(
      true,
    );
  });

  it("returns true when one range contains the other", () => {
    expect(rangesOverlap({ start: "06:00", end: "20:00" }, { start: "08:00", end: "16:00" })).toBe(
      true,
    );
  });

  it("returns false for overnight shift a vs non-overlapping daytime b", () => {
    // 22:00-06:00 overnight; 10:00-18:00 daytime — no overlap
    expect(rangesOverlap({ start: "22:00", end: "06:00" }, { start: "10:00", end: "18:00" })).toBe(
      false,
    );
  });

  it("returns true for overnight shift a vs early morning b", () => {
    // 22:00-06:00 overnight; 04:00-08:00 early morning — overlaps in 04:00-06:00
    expect(rangesOverlap({ start: "22:00", end: "06:00" }, { start: "04:00", end: "08:00" })).toBe(
      true,
    );
  });

  it("returns true for overnight shift a vs late evening b", () => {
    // 22:00-06:00 overnight; 20:00-23:00 late evening — overlaps in 22:00-23:00
    expect(rangesOverlap({ start: "22:00", end: "06:00" }, { start: "20:00", end: "23:00" })).toBe(
      true,
    );
  });

  it("returns true for both overnight shifts overlapping", () => {
    expect(rangesOverlap({ start: "22:00", end: "06:00" }, { start: "23:00", end: "07:00" })).toBe(
      true,
    );
  });

  it("returns false for adjacent but non-overlapping ranges (strict <)", () => {
    // start < end is strict, so 15:00 === 15:00 is not less than
    expect(rangesOverlap({ start: "07:00", end: "15:00" }, { start: "15:00", end: "23:00" })).toBe(
      false,
    );
  });

  it("is commutative: overlap(a, b) === overlap(b, a)", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 23 }),
        fc.integer({ min: 0, max: 23 }),
        fc.integer({ min: 0, max: 23 }),
        fc.integer({ min: 0, max: 23 }),
        (h1, h2, h3, h4) => {
          const pad = (n: number) => String(n).padStart(2, "0") + ":00";
          const a = { start: pad(h1), end: pad(h2) };
          const b = { start: pad(h3), end: pad(h4) };
          expect(rangesOverlap(a, b)).toBe(rangesOverlap(b, a));
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ── timesOverlap ─────────────────────────────────────────────────────────────

describe("timesOverlap", () => {
  it("returns false for empty arrays", () => {
    expect(timesOverlap([], [])).toBe(false);
  });

  it("returns false when one array is empty", () => {
    expect(timesOverlap([{ start: "07:00", end: "15:00" }], [])).toBe(false);
  });

  it("returns true when one pair overlaps", () => {
    const a = [{ start: "07:00", end: "16:00" }];
    const b = [{ start: "15:00", end: "23:00" }];
    expect(timesOverlap(a, b)).toBe(true);
  });

  it("returns false when no pairs overlap", () => {
    const a = [{ start: "07:00", end: "12:00" }];
    const b = [{ start: "13:00", end: "18:00" }];
    expect(timesOverlap(a, b)).toBe(false);
  });

  it("runs an overnight shift past midnight instead of onto that morning", () => {
    const night = [{ start: "23:00", end: "07:00" }];
    expect(timesOverlap(night, [{ start: "06:00", end: "14:00" }])).toBe(false);
    expect(timesOverlap([{ start: "06:00", end: "14:00" }], night)).toBe(false);
    expect(timesOverlap(night, [{ start: "15:00", end: "23:30" }])).toBe(true);
    expect(timesOverlap(night, [{ start: "22:00", end: "06:00" }])).toBe(true);
  });
});

// ── checkCrossDateOverlap ────────────────────────────────────────────────────

describe("checkCrossDateOverlap", () => {
  it("returns empty when normal daytime shift and no adjacent", () => {
    const warnings = checkCrossDateOverlap(
      { start: "07:00", end: "15:00" },
      { prev: null, next: null },
    );
    expect(warnings).toEqual([]);
  });

  it("returns empty when normal daytime shift with non-overnight adjacent", () => {
    const warnings = checkCrossDateOverlap(
      { start: "07:00", end: "15:00" },
      { prev: { start: "07:00", end: "15:00" }, next: { start: "07:00", end: "15:00" } },
    );
    expect(warnings).toEqual([]);
  });

  it("warns when overnight new shift overlaps next day shift", () => {
    // New: 22:00-06:00 (overnight), next day: 04:00-12:00 — tail 00:00-06:00 overlaps 04:00-12:00
    const warnings = checkCrossDateOverlap(
      { start: "22:00", end: "06:00" },
      { next: { start: "04:00", end: "12:00" } },
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("next day");
  });

  it("no warning when overnight new shift tail does not overlap next day", () => {
    // New: 22:00-02:00 (overnight), next day: 07:00-15:00 — no overlap
    const warnings = checkCrossDateOverlap(
      { start: "22:00", end: "02:00" },
      { next: { start: "07:00", end: "15:00" } },
    );
    expect(warnings).toEqual([]);
  });

  it("warns when previous day overnight shift bleeds into today", () => {
    // Prev: 22:00-06:00 (overnight), new: 04:00-12:00 — prev tail 00:00-06:00 overlaps 04:00-12:00
    const warnings = checkCrossDateOverlap(
      { start: "04:00", end: "12:00" },
      { prev: { start: "22:00", end: "06:00" } },
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("yesterday");
  });

  it("no warning when previous day overnight shift tail does not overlap", () => {
    // Prev: 22:00-02:00, new: 07:00-15:00 — prev tail 00:00-02:00 doesn't overlap 07:00-15:00
    const warnings = checkCrossDateOverlap(
      { start: "07:00", end: "15:00" },
      { prev: { start: "22:00", end: "02:00" } },
    );
    expect(warnings).toEqual([]);
  });

  it("normalizes 00:00 end time to 24:00", () => {
    // End of "00:00" means end-of-day (24:00), not start of day
    // New: 20:00-00:00 → 20:00-24:00 (NOT overnight), next: 07:00-15:00 → no overlap
    const warnings = checkCrossDateOverlap(
      { start: "20:00", end: "00:00" },
      { next: { start: "07:00", end: "15:00" } },
    );
    expect(warnings).toEqual([]);
  });
});

// ── checkSameDayOverlaps ─────────────────────────────────────────────────────

describe("checkSameDayOverlaps", () => {
  it("returns empty for non-overlapping pair", () => {
    const warnings = checkSameDayOverlaps(
      [
        { start: "07:00", end: "12:00" },
        { start: "13:00", end: "18:00" },
      ],
      ["Day", "Eve"],
    );
    expect(warnings).toEqual([]);
  });

  it("returns warning for overlapping pair", () => {
    const warnings = checkSameDayOverlaps(
      [
        { start: "07:00", end: "16:00" },
        { start: "14:00", end: "22:00" },
      ],
      ["Day", "Eve"],
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toBe("Day and Eve times overlap");
  });

  it("returns multiple warnings when all three overlap", () => {
    const warnings = checkSameDayOverlaps(
      [
        { start: "06:00", end: "14:00" },
        { start: "10:00", end: "18:00" },
        { start: "12:00", end: "20:00" },
      ],
      ["A", "B", "C"],
    );
    // All 3 pairs overlap: A-B, A-C, B-C
    expect(warnings).toHaveLength(3);
  });

  it("returns empty for single range", () => {
    const warnings = checkSameDayOverlaps([{ start: "07:00", end: "15:00" }], ["Day"]);
    expect(warnings).toEqual([]);
  });

  it("reads an overnight shift by its real times, past midnight", () => {
    expect(
      checkSameDayOverlaps(
        [
          { start: "05:00", end: "13:00" },
          { start: "23:00", end: "07:00" },
        ],
        ["Early", "Night"],
      ),
    ).toEqual([]);
    expect(
      checkSameDayOverlaps(
        [
          { start: "15:00", end: "23:00" },
          { start: "22:00", end: "06:00" },
        ],
        ["Evening", "Night"],
      ),
    ).toEqual(["Evening and Night times overlap"]);
  });
});

describe("checkCrossDateOverlaps", () => {
  it("checks the second shift of a double against the next day", () => {
    expect(
      checkCrossDateOverlaps(
        [
          { start: "05:00", end: "13:00" },
          { start: "23:00", end: "07:00" },
        ],
        { prev: [], next: [{ start: "06:00", end: "14:00" }] },
      ),
    ).toEqual(["This overnight shift overlaps with the next day\u2019s shift"]);
  });

  it("checks a previous day whose second shift is overnight, warning once", () => {
    expect(
      checkCrossDateOverlaps(
        [
          { start: "05:00", end: "13:00" },
          { start: "06:00", end: "10:00" },
        ],
        {
          prev: [
            { start: "05:00", end: "13:00" },
            { start: "23:00", end: "07:00" },
          ],
          next: [],
        },
      ),
    ).toEqual(["Overlaps with yesterday\u2019s overnight shift"]);
  });
});

// ── resolveRequirement ───────────────────────────────────────────────────────

describe("resolveRequirementByAssignment", () => {
  it("returns day-specific match", () => {
    const reqs = [
      makeCoverageRequirement({ focusAreaId: 1, assignmentId: 10, dayOfWeek: 1, minStaff: 5 }),
    ];
    const result = resolveRequirementByAssignment(reqs, 1, 10, 1);
    expect(result).toEqual({ minStaff: 5 });
  });

  it("falls back to every-day when no day-specific match", () => {
    const reqs = [
      makeCoverageRequirement({ focusAreaId: 1, assignmentId: 10, dayOfWeek: null, minStaff: 3 }),
    ];
    const result = resolveRequirementByAssignment(reqs, 1, 10, 2);
    expect(result).toEqual({ minStaff: 3 });
  });

  it("returns null when neither day-specific nor every-day match", () => {
    const reqs = [
      makeCoverageRequirement({ focusAreaId: 1, assignmentId: 10, dayOfWeek: 1, minStaff: 5 }),
    ];
    const result = resolveRequirementByAssignment(reqs, 1, 10, 3);
    expect(result).toBeNull();
  });

  it("day-specific takes precedence over every-day", () => {
    const reqs = [
      makeCoverageRequirement({
        id: 1,
        focusAreaId: 1,
        assignmentId: 10,
        dayOfWeek: null,
        minStaff: 3,
      }),
      makeCoverageRequirement({
        id: 2,
        focusAreaId: 1,
        assignmentId: 10,
        dayOfWeek: 1,
        minStaff: 7,
      }),
    ];
    const result = resolveRequirementByAssignment(reqs, 1, 10, 1);
    expect(result).toEqual({ minStaff: 7 });
  });

  it("returns null when focusAreaId does not match", () => {
    const reqs = [
      makeCoverageRequirement({ focusAreaId: 2, assignmentId: 10, dayOfWeek: null, minStaff: 3 }),
    ];
    const result = resolveRequirementByAssignment(reqs, 1, 10, 0);
    expect(result).toBeNull();
  });
});

// ── computeCoverageStatus ────────────────────────────────────────────────────

describe("computeCoverageStatus", () => {
  const date = new Date(2024, 0, 15);

  it("reports met when actual >= required", () => {
    const emp1 = makeEmployee({ id: "emp-1" });
    const emp2 = makeEmployee({ id: "emp-2" });
    const idsForKey = () => [10];
    const result = computeCoverageStatus({
      employees: [emp1, emp2],
      date,
      assignmentIdsForKey: idsForKey,
      sectionCodeIds: new Set([10]),
      eligibleAssignmentDefinitionIds: [10],
      requirement: {
        minStaff: 2,
      },
    });
    expect(result.actual).toBe(2);
    expect(result.required).toBe(2);
    expect(result.isMet).toBe(true);
    expect(result.hasRequirement).toBe(true);
  });

  it("reports not met when actual < required", () => {
    const emp1 = makeEmployee({ id: "emp-1" });
    const idsForKey = () => [10];
    const result = computeCoverageStatus({
      employees: [emp1],
      date,
      assignmentIdsForKey: idsForKey,
      sectionCodeIds: new Set([10]),
      eligibleAssignmentDefinitionIds: [10],
      requirement: {
        minStaff: 3,
      },
    });
    expect(result.actual).toBe(1);
    expect(result.required).toBe(3);
    expect(result.isMet).toBe(false);
  });

  it("reports no requirement when minStaff is 0", () => {
    const result = computeCoverageStatus({
      employees: [],
      date,
      assignmentIdsForKey: () => [],
      sectionCodeIds: new Set([10]),
      eligibleAssignmentDefinitionIds: [10],
      requirement: { minStaff: 0 },
    });
    expect(result.hasRequirement).toBe(false);
    expect(result.isMet).toBe(true);
  });

  it("returns actual 0 when no employees", () => {
    const result = computeCoverageStatus({
      employees: [],
      date,
      assignmentIdsForKey: () => [10],
      sectionCodeIds: new Set([10]),
      eligibleAssignmentDefinitionIds: [10],
      requirement: {
        minStaff: 2,
      },
    });
    expect(result.actual).toBe(0);
  });

  it("only counts employees with the matching shift code in sectionCodeIds", () => {
    const emp1 = makeEmployee({ id: "emp-1" });
    const emp2 = makeEmployee({ id: "emp-2" });
    // emp1 has shift 10, emp2 has shift 20
    const idsForKey = (empId: string) => (empId === "emp-1" ? [10] : [20]);
    const result = computeCoverageStatus({
      employees: [emp1, emp2],
      date,
      assignmentIdsForKey: idsForKey,
      sectionCodeIds: new Set([10, 20]),
      eligibleAssignmentDefinitionIds: [10],
      requirement: {
        minStaff: 1,
      },
    });
    expect(result.actual).toBe(1); // only emp1 on shift 10
  });

  it("counts an employee once when any eligible shift code matches", () => {
    const emp1 = makeEmployee({ id: "emp-1" });
    const emp2 = makeEmployee({ id: "emp-2" });
    const idsForKey = (empId: string) => (empId === "emp-1" ? [10] : [11]);
    const result = computeCoverageStatus({
      employees: [emp1, emp2],
      date,
      assignmentIdsForKey: idsForKey,
      sectionCodeIds: new Set([10, 11]),
      eligibleAssignmentDefinitionIds: [10, 11],
      requirement: { minStaff: 2 },
    });
    expect(result.actual).toBe(2);
    expect(result.isMet).toBe(true);
  });

  it("applies partial coverage credit for matching mentored assignments", () => {
    const emp1 = makeEmployee({ id: "emp-1" });
    const emp2 = makeEmployee({ id: "emp-2" });
    const idsForKey = (empId: string) => (empId === "emp-1" ? [10] : [10]);
    const creditForKey = (empId: string) => (empId === "emp-1" ? 0.5 : 1);

    const result = computeCoverageStatus({
      employees: [emp1, emp2],
      date,
      assignmentIdsForKey: idsForKey,
      sectionCodeIds: new Set([10]),
      eligibleAssignmentDefinitionIds: [10],
      requirement: { minStaff: 2 },
      coverageCreditForKey: creditForKey,
    });

    expect(result.actual).toBe(1.5);
    expect(result.required).toBe(2);
    expect(result.isMet).toBe(false);
  });
});

// ── computeCoverageGaps ──────────────────────────────────────────────────────

describe("computeCoverageGaps", () => {
  const date = new Date(2024, 0, 15); // Monday (day 1)

  it("includes general assignments in each focus area's eligible set", () => {
    const icu = makeFocusArea({ id: 1, name: "ICU" });
    const er = makeFocusArea({ id: 2, name: "ER" });
    const generalCode = makeAssignmentDefinition({ id: 10, label: "Ofc", focusAreaId: null });
    const icuCode = makeAssignmentDefinition({ id: 11, label: "D", focusAreaId: 1 });
    const erCode = makeAssignmentDefinition({ id: 12, label: "N", focusAreaId: 2 });

    const result = buildAssignmentIdsByFocusArea([icu, er], [generalCode, icuCode, erCode]);

    expect(result.get(1)).toEqual(new Set([10, 11]));
    expect(result.get(2)).toEqual(new Set([10, 12]));
  });

  it("returns empty when all requirements met", () => {
    const fa = makeFocusArea({ id: 1, name: "ICU" });
    const cat = makeShiftCategory({ id: 1, name: "Day" });
    const code = makeAssignmentDefinition({ id: 10, label: "D", categoryId: 1, focusAreaId: 1 });
    const req = makeCoverageRequirement({
      focusAreaId: 1,
      assignmentId: 10,
      dayOfWeek: null,
      minStaff: 1,
    });
    const emp = makeEmployee({ id: "emp-1", focusAreaIds: [1] });

    const gaps = computeCoverageGaps({
      focusAreas: [fa],
      shiftCategories: [cat],
      assignments: [code],
      requirements: [req],
      dates: [date],
      employeesByFocusArea: new Map([[1, [emp]]]),
      assignmentIdsForKey: () => [10],
      assignmentIdsByFocusArea: new Map([[1, new Set([10])]]),
    });
    expect(gaps).toEqual([]);
  });

  it("returns gap when requirement is not met", () => {
    const fa = makeFocusArea({ id: 1, name: "ICU" });
    const cat = makeShiftCategory({ id: 1, name: "Day" });
    const code = makeAssignmentDefinition({ id: 10, label: "D", categoryId: 1, focusAreaId: 1 });
    const req = makeCoverageRequirement({
      focusAreaId: 1,
      assignmentId: 10,
      dayOfWeek: null,
      minStaff: 3,
    });

    const gaps = computeCoverageGaps({
      focusAreas: [fa],
      shiftCategories: [cat],
      assignments: [code],
      requirements: [req],
      dates: [date],
      employeesByFocusArea: new Map([[1, []]]),
      assignmentIdsForKey: () => [],
      assignmentIdsByFocusArea: new Map([[1, new Set([10])]]),
    });
    expect(gaps).toHaveLength(1);
    expect(gaps[0].focusAreaId).toBe(1);
    expect(gaps[0].assignmentId).toBe(10);
    expect(gaps[0].status.actual).toBe(0);
    expect(gaps[0].status.required).toBe(3);
    expect(gaps[0].shortageDetails).toEqual([
      {
        assignmentId: 10,
        assignmentLabel: "D",
        assignmentFullName: "D",
        required: 3,
        actual: 0,
        shortage: 3,
      },
    ]);
  });

  it("skips assignments not in section", () => {
    const fa = makeFocusArea({ id: 1, name: "ICU" });
    const cat = makeShiftCategory({ id: 1, name: "Day" });
    const code = makeAssignmentDefinition({ id: 10, label: "D", categoryId: 1, focusAreaId: 2 }); // different focus area
    const req = makeCoverageRequirement({
      focusAreaId: 1,
      assignmentId: 10,
      dayOfWeek: null,
      minStaff: 3,
    });

    const gaps = computeCoverageGaps({
      focusAreas: [fa],
      shiftCategories: [cat],
      assignments: [code],
      requirements: [req],
      dates: [date],
      employeesByFocusArea: new Map([[1, []]]),
      assignmentIdsForKey: () => [],
      assignmentIdsByFocusArea: new Map([[1, new Set()]]),
    });
    expect(gaps).toEqual([]);
  });

  it("returns empty when no requirements exist", () => {
    const fa = makeFocusArea({ id: 1 });
    const cat = makeShiftCategory({ id: 1 });
    const code = makeAssignmentDefinition({ id: 10, categoryId: 1 });

    const gaps = computeCoverageGaps({
      focusAreas: [fa],
      shiftCategories: [cat],
      assignments: [code],
      requirements: [],
      dates: [date],
      employeesByFocusArea: new Map([[1, []]]),
      assignmentIdsForKey: () => [],
      assignmentIdsByFocusArea: new Map([[1, new Set([10])]]),
    });
    expect(gaps).toEqual([]);
  });

  it("returns correct category name from shift category map", () => {
    const fa = makeFocusArea({ id: 1, name: "ER" });
    const cat = makeShiftCategory({ id: 2, name: "Evening" });
    const code = makeAssignmentDefinition({ id: 20, label: "E", categoryId: 2, focusAreaId: 1 });
    const req = makeCoverageRequirement({
      focusAreaId: 1,
      assignmentId: 20,
      dayOfWeek: null,
      minStaff: 2,
    });

    const gaps = computeCoverageGaps({
      focusAreas: [fa],
      shiftCategories: [cat],
      assignments: [code],
      requirements: [req],
      dates: [date],
      employeesByFocusArea: new Map([[1, []]]),
      assignmentIdsForKey: () => [],
      assignmentIdsByFocusArea: new Map([[1, new Set([20])]]),
    });
    expect(gaps).toHaveLength(1);
    expect(gaps[0].shiftCategoryName).toBe("Evening");
    expect(gaps[0].focusAreaName).toBe("ER");
  });

  it("counts overlapping eligible codes toward a flexible coverage rule", () => {
    const fa = makeFocusArea({ id: 1, name: "ICU" });
    const cat = makeShiftCategory({ id: 1, name: "Day" });
    const day = makeAssignmentDefinition({ id: 10, label: "D", categoryId: 1, focusAreaId: 1 });
    const supervisor = makeAssignmentDefinition({
      id: 11,
      label: "Ds",
      categoryId: 1,
      focusAreaId: 1,
    });
    const mentoring = makeAssignmentDefinition({
      id: 12,
      label: "(D)",
      categoryId: 1,
      focusAreaId: 1,
    });
    const req = makeCoverageRequirement({
      focusAreaId: 1,
      assignmentId: 10,
      dayOfWeek: null,
      minStaff: 3,
    });
    const emp1 = makeEmployee({ id: "emp-1", focusAreaIds: [1] });
    const emp2 = makeEmployee({ id: "emp-2", focusAreaIds: [1] });
    const emp3 = makeEmployee({ id: "emp-3", focusAreaIds: [1] });

    const gaps = computeCoverageGaps({
      focusAreas: [fa],
      shiftCategories: [cat],
      assignments: [day, supervisor, mentoring],
      requirements: [req],
      dates: [date],
      employeesByFocusArea: new Map([[1, [emp1, emp2, emp3]]]),
      assignmentIdsForKey: (empId: string) =>
        empId === "emp-1" ? [10] : empId === "emp-2" ? [11] : [12],
      assignmentIdsByFocusArea: new Map([[1, new Set([10, 11, 12])]]),
    });

    expect(gaps).toEqual([]);
  });

  it("stays green when category staffing is met even if an exact code is short", () => {
    const fa = makeFocusArea({ id: 1, name: "ICU" });
    const cat = makeShiftCategory({ id: 1, name: "Day" });
    const day = makeAssignmentDefinition({ id: 10, label: "D", categoryId: 1, focusAreaId: 1 });
    const supervisor = makeAssignmentDefinition({
      id: 11,
      label: "Ds",
      categoryId: 1,
      focusAreaId: 1,
    });
    const mentoring = makeAssignmentDefinition({
      id: 12,
      label: "(D)",
      categoryId: 1,
      focusAreaId: 1,
    });
    const dayReq = makeCoverageRequirement({
      focusAreaId: 1,
      assignmentId: 10,
      dayOfWeek: null,
      minStaff: 3,
    });
    const supReq = makeCoverageRequirement({
      focusAreaId: 1,
      assignmentId: 11,
      dayOfWeek: null,
      minStaff: 1,
    });
    const emp1 = makeEmployee({ id: "emp-1", focusAreaIds: [1] });
    const emp2 = makeEmployee({ id: "emp-2", focusAreaIds: [1] });
    const emp3 = makeEmployee({ id: "emp-3", focusAreaIds: [1] });
    const emp4 = makeEmployee({ id: "emp-4", focusAreaIds: [1] });
    const emp5 = makeEmployee({ id: "emp-5", focusAreaIds: [1] });

    const gaps = computeCoverageGaps({
      focusAreas: [fa],
      shiftCategories: [cat],
      assignments: [day, supervisor, mentoring],
      requirements: [dayReq, supReq],
      dates: [date],
      employeesByFocusArea: new Map([[1, [emp1, emp2, emp3, emp4, emp5]]]),
      assignmentIdsForKey: (empId: string) => {
        if (empId === "emp-1" || empId === "emp-2") return [10];
        if (empId === "emp-3") return [11];
        return [12];
      },
      assignmentIdsByFocusArea: new Map([[1, new Set([10, 11, 12])]]),
    });

    expect(gaps).toEqual([]);
  });

  it("goes red when the category total is short and lists exact-code shortages as detail", () => {
    const fa = makeFocusArea({ id: 1, name: "ICU" });
    const cat = makeShiftCategory({ id: 1, name: "Day" });
    const day = makeAssignmentDefinition({ id: 10, label: "D", categoryId: 1, focusAreaId: 1 });
    const supervisor = makeAssignmentDefinition({
      id: 11,
      label: "Ds",
      categoryId: 1,
      focusAreaId: 1,
    });
    const dayReq = makeCoverageRequirement({
      focusAreaId: 1,
      assignmentId: 10,
      dayOfWeek: null,
      minStaff: 3,
    });
    const supReq = makeCoverageRequirement({
      focusAreaId: 1,
      assignmentId: 11,
      dayOfWeek: null,
      minStaff: 1,
    });
    const emp1 = makeEmployee({ id: "emp-1", focusAreaIds: [1] });
    const emp2 = makeEmployee({ id: "emp-2", focusAreaIds: [1] });
    const emp3 = makeEmployee({ id: "emp-3", focusAreaIds: [1] });

    const gaps = computeCoverageGaps({
      focusAreas: [fa],
      shiftCategories: [cat],
      assignments: [day, supervisor],
      requirements: [dayReq, supReq],
      dates: [date],
      employeesByFocusArea: new Map([[1, [emp1, emp2, emp3]]]),
      assignmentIdsForKey: (empId: string) =>
        empId === "emp-1" ? [10] : empId === "emp-2" ? [11] : [10],
      assignmentIdsByFocusArea: new Map([[1, new Set([10, 11])]]),
    });

    expect(gaps).toHaveLength(1);
    expect(gaps[0].shiftCategoryName).toBe("Day");
    expect(gaps[0].status.actual).toBe(3);
    expect(gaps[0].status.required).toBe(4);
    expect(gaps[0].shortageDetails).toEqual([
      {
        assignmentId: 10,
        assignmentLabel: "D",
        assignmentFullName: "D",
        required: 3,
        actual: 2,
        shortage: 1,
      },
    ]);
  });

  it("only returns coverage gaps for visible dates that have been published", () => {
    const march1 = new Date(2026, 2, 1);
    const march2 = new Date(2026, 2, 2);
    const fa = makeFocusArea({ id: 1, name: "ICU" });
    const cat = makeShiftCategory({ id: 1, name: "Day" });
    const code = makeAssignmentDefinition({ id: 10, label: "D", categoryId: 1, focusAreaId: 1 });
    const reqDay1 = makeCoverageRequirement({
      focusAreaId: 1,
      assignmentId: 10,
      dayOfWeek: march1.getDay(),
      minStaff: 1,
    });
    const reqDay2 = makeCoverageRequirement({
      focusAreaId: 1,
      assignmentId: 10,
      dayOfWeek: march2.getDay(),
      minStaff: 1,
    });
    const publishedDateSet = buildPublishedDateSet([
      {
        startDate: formatDateKey(march2),
        endDate: formatDateKey(march2),
      },
    ]);
    const publishedDates = filterPublishedDates([march1, march2], publishedDateSet);

    const gaps = computeCoverageGaps({
      focusAreas: [fa],
      shiftCategories: [cat],
      assignments: [code],
      requirements: [reqDay1, reqDay2],
      dates: publishedDates,
      employeesByFocusArea: new Map([[1, []]]),
      assignmentIdsForKey: () => [],
      assignmentIdsByFocusArea: new Map([[1, new Set([10])]]),
    });

    expect(gaps).toHaveLength(1);
    expect(formatDateKey(gaps[0].date)).toBe(formatDateKey(march2));
  });
});

// ── buildPublishedDateSet ────────────────────────────────────────────────────

describe("buildPublishedDateSet", () => {
  it("returns empty set for empty input", () => {
    expect(buildPublishedDateSet([]).size).toBe(0);
  });

  it("expands a single range into individual date keys", () => {
    const set = buildPublishedDateSet([{ startDate: "2026-03-02", endDate: "2026-03-04" }]);
    expect(set).toEqual(new Set(["2026-03-02", "2026-03-03", "2026-03-04"]));
  });

  it("deduplicates overlapping ranges", () => {
    const set = buildPublishedDateSet([
      { startDate: "2026-03-01", endDate: "2026-03-03" },
      { startDate: "2026-03-02", endDate: "2026-03-04" },
    ]);
    expect(set).toEqual(new Set(["2026-03-01", "2026-03-02", "2026-03-03", "2026-03-04"]));
  });

  it("handles a single-day range", () => {
    const set = buildPublishedDateSet([{ startDate: "2026-06-15", endDate: "2026-06-15" }]);
    expect(set).toEqual(new Set(["2026-06-15"]));
  });
});

describe("filterPublishedDates", () => {
  it("returns only visible dates that have been published", () => {
    const dates = [
      new Date("2026-03-01T00:00:00"),
      new Date("2026-03-02T00:00:00"),
      new Date("2026-03-03T00:00:00"),
    ];
    const set = new Set(["2026-03-01", "2026-03-03"]);

    expect(filterPublishedDates(dates, set)).toEqual([
      new Date("2026-03-01T00:00:00"),
      new Date("2026-03-03T00:00:00"),
    ]);
  });
});

describe("getPublishedWindowState", () => {
  const dates = [
    new Date("2026-03-01T00:00:00"),
    new Date("2026-03-02T00:00:00"),
    new Date("2026-03-03T00:00:00"),
  ];

  it("returns unpublished when no visible dates are published", () => {
    expect(getPublishedWindowState(dates, new Set())).toBe("unpublished");
  });

  it("returns partial when only some visible dates are published", () => {
    expect(getPublishedWindowState(dates, new Set(["2026-03-02"]))).toBe("partial");
  });

  it("returns published when every visible date is published", () => {
    expect(
      getPublishedWindowState(dates, new Set(["2026-03-01", "2026-03-02", "2026-03-03"])),
    ).toBe("published");
  });
});

// ── Published coverage resolvers ─────────────────────────────────────────────

describe("published coverage resolvers", () => {
  const date = new Date(2026, 9, 27);
  const key = (empId: string) => `${empId}_${formatDateKey(date)}`;
  const segment = (shiftId: number, isMentored = false) => ({ shiftId, jobId: 1, isMentored });
  // Cast: only the fields the resolvers read are filled in.
  const shifts = {
    // A shift removed in the draft: nothing in effect, still published.
    [key("removed")]: {
      assignmentIds: [],
      segments: [],
      isDelete: true,
      publishedAssignmentDefinitionIds: [10],
      publishedSegments: [segment(1)],
    },
    // A shift moved in the draft from assignment 10 to 11.
    [key("moved")]: {
      assignmentIds: [11],
      segments: [segment(2)],
      publishedAssignmentDefinitionIds: [10],
      publishedSegments: [segment(1)],
    },
    // A mentored published segment, unmentored in the draft.
    [key("mentored")]: {
      assignmentIds: [10],
      segments: [segment(1)],
      publishedAssignmentDefinitionIds: [10],
      publishedSegments: [segment(1, true)],
    },
  } as unknown as ShiftMap;
  const config = { mentoredCoverageCreditPercent: 50 };
  const draftCredit = createCoverageCreditResolver(shifts, config);
  const publishedCredit = createPublishedCoverageCreditResolver(shifts, config);
  const publishedIds = createPublishedAssignmentIdsResolver(shifts);

  it("counts a shift removed in the draft as published", () => {
    expect(draftCredit("removed", date, 10)).toBe(0);
    expect(publishedCredit("removed", date, 10)).toBe(1);
    expect(publishedIds("removed", date)).toEqual([10]);
  });

  it("counts a moved shift where each side has it", () => {
    expect(draftCredit("moved", date, 11)).toBe(1);
    expect(draftCredit("moved", date, 10)).toBe(0);
    expect(publishedCredit("moved", date, 10)).toBe(1);
    expect(publishedCredit("moved", date, 11)).toBe(0);
  });

  it("gives a published mentored segment the mentored credit", () => {
    expect(draftCredit("mentored", date, 10)).toBe(1);
    expect(publishedCredit("mentored", date, 10)).toBe(0.5);
  });

  it("finds nothing for a person with no cell", () => {
    expect(publishedCredit("nobody", date, 10)).toBe(0);
    expect(publishedIds("nobody", date)).toEqual([]);
  });
});
