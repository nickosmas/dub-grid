import { describe, expect, it } from "vitest";
import {
  buildGridCalloffOpenShiftsFromRequests,
  canClaimPickup,
  countCalledOffShiftsForCoverageGap,
  countPendingVolunteerRequestsForCoverageGap,
  hasPendingVolunteerRequestForCoverageGap,
  isEmployeeEligibleForOpenShift,
  openShiftSourceText,
  selectVisibleCoverageGaps,
  withoutPlacesSpokenFor,
} from "./open-shifts";
import type {
  AssignmentDefinition,
  CoverageGap,
  Employee,
  ShiftCategory,
  ShiftRequest,
} from "@/types";

function buildEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: "emp-1",
    firstName: "Alex",
    lastName: "Taylor",
    employmentType: "full_time",
    status: "active",
    statusChangedAt: null,
    statusNote: "",
    certificationId: null,
    roleIds: [],
    seniority: 1,
    focusAreaIds: [11],
    phone: "",
    email: "",
    contactNotes: "",
    deptAdminIds: [],
    userId: null,
    departmentIds: [],
    version: 0,
    employeeNumber: 1001,
    createdAt: null,
    ...overrides,
  };
}

function buildShiftRequest(overrides: Partial<ShiftRequest> = {}): ShiftRequest {
  return {
    id: "request-1",
    orgId: "org-1",
    type: "pickup",
    status: "open",
    requesterEmpId: "emp-1",
    requesterName: "Alex Taylor",
    requesterShiftDate: "2026-04-21",
    requesterState: {
      kind: "worked",
      segments: [{ shiftId: 5, jobId: 8, position: 0 }],
      absenceTypeId: null,
      customStartTime: "07:00:00",
      customEndTime: "15:00:00",
      seriesId: null,
      fromRecurring: false,
    },
    requesterPresentation: null,
    requesterShiftIds: [5],
    requesterJobIds: [8],
    requesterSegments: [
      {
        shiftId: 5,
        jobId: 8,
        label: "D",
        shiftName: "Day Shift",
        jobName: "Nurse",
        startTime: "07:00:00",
        endTime: "15:00:00",
      },
    ],
    requesterAssignmentDefinitionIds: [21],
    requesterShiftLabel: "Day Shift",
    requesterFocusAreaId: 11,
    requesterCustomStartTime: "07:00:00",
    requesterCustomEndTime: "15:00:00",
    targetEmpId: null,
    targetName: null,
    targetShiftDate: null,
    targetState: null,
    targetPresentation: null,
    targetShiftIds: null,
    targetJobIds: null,
    targetSegments: null,
    targetAssignmentDefinitionIds: null,
    targetShiftLabel: null,
    targetFocusAreaId: null,
    targetCustomStartTime: null,
    targetCustomEndTime: null,
    absenceTypeId: null,
    parentRequestId: "calloff-1",
    adminUserId: null,
    adminNote: null,
    expiresAt: "2026-04-21T23:59:59.000Z",
    resolvedAt: null,
    createdAt: "2026-04-20T12:00:00.000Z",
    updatedAt: "2026-04-20T12:00:00.000Z",
    ...overrides,
  };
}

function buildShiftCategory(overrides: Partial<ShiftCategory> = {}): ShiftCategory {
  return {
    id: 5,
    orgId: "org-1",
    name: "Days",
    sortOrder: 0,
    focusAreaId: 11,
    ...overrides,
  };
}

function buildAssignmentDefinition(
  overrides: Partial<AssignmentDefinition> = {},
): AssignmentDefinition {
  return {
    id: 21,
    orgId: "org-1",
    label: "D",
    name: "Day Shift",
    color: "#fff",
    border: "#000",
    text: "#000",
    categoryId: 5,
    shiftId: 5,
    jobId: 8,
    focusAreaId: 11,
    sortOrder: 0,
    requiredCertificationIds: [],
    ...overrides,
  };
}

function buildCoverageGap(overrides: Partial<CoverageGap> = {}): CoverageGap {
  return {
    focusAreaId: 11,
    focusAreaName: "ICU",
    requirementAssignmentDefinitionId: 21,
    assignmentId: 21,
    ruleLabel: "Day Shift",
    assignmentLabel: "Day Shift",
    assignmentFullName: "Day Shift",
    eligibleAssignmentDefinitionIds: [21],
    preferredOpenAssignmentDefinitionId: 21,
    shiftCategoryId: 5,
    shiftCategoryName: "Days",
    date: new Date("2026-04-21T00:00:00"),
    status: {
      actual: 0,
      required: 1,
      isMet: false,
      hasRequirement: true,
    },
    shortageDetails: [],
    ...overrides,
  };
}

describe("buildGridCalloffOpenShiftsFromRequests", () => {
  it("keeps a claimed call-off open shift while the claim waits, naming who claimed it", () => {
    const [claimed] = buildGridCalloffOpenShiftsFromRequests({
      requests: [
        buildShiftRequest({
          status: "pending_approval",
          targetEmpId: "emp-2",
          targetName: "Thomas Crawford",
          targetShiftDate: "2026-04-21",
        }),
      ],
      employees: [buildEmployee()],
      startDate: "2026-04-20",
      endDate: "2026-04-27",
    });
    expect(claimed).toMatchObject({ id: "request-1", claimedBy: "Thomas Crawford" });

    const [yours] = buildGridCalloffOpenShiftsFromRequests({
      requests: [
        buildShiftRequest({
          status: "pending_approval",
          targetEmpId: "emp-2",
          targetName: "Thomas Crawford",
          targetShiftDate: "2026-04-21",
        }),
      ],
      employees: [buildEmployee()],
      startDate: "2026-04-20",
      endDate: "2026-04-27",
      viewerEmpId: "emp-2",
    });
    expect(yours).toMatchObject({ claimedBy: "you" });

    const settled = buildGridCalloffOpenShiftsFromRequests({
      requests: [
        buildShiftRequest({ status: "approved", targetEmpId: "emp-2" }),
        buildShiftRequest({ id: "unclaimed-pending", status: "pending_approval" }),
      ],
      employees: [buildEmployee()],
      startDate: "2026-04-20",
      endDate: "2026-04-27",
    });
    expect(settled).toEqual([]);
  });

  it("maps open pickup requests spawned from calloffs into grid open shifts", () => {
    const openShiftRequests = [
      buildShiftRequest(),
      buildShiftRequest({
        id: "request-swap",
        type: "swap",
      }),
      buildShiftRequest({
        id: "request-no-parent",
        parentRequestId: null,
      }),
      buildShiftRequest({
        id: "request-outside-range",
        requesterShiftDate: "2026-05-01",
      }),
    ];

    const result = buildGridCalloffOpenShiftsFromRequests({
      requests: openShiftRequests,
      employees: [buildEmployee()],
      startDate: "2026-04-20",
      endDate: "2026-04-27",
    });

    expect(result).toEqual([
      {
        id: "request-1",
        source: "calloff",
        date: "2026-04-21",
        focusAreaId: 11,
        shiftIds: [5],
        jobIds: [8],
        segments: [
          {
            shiftId: 5,
            jobId: 8,
            label: "D",
            shiftName: "Day Shift",
            jobName: "Nurse",
            startTime: "07:00:00",
            endTime: "15:00:00",
          },
        ],
        assignmentIds: [21],
        assignmentLabel: "Day Shift",
        customStartTime: "07:00:00",
        customEndTime: "15:00:00",
        calledOffBy: "Alex Taylor",
        parentRequestId: "calloff-1",
        requestId: "request-1",
        needed: 1,
      },
    ]);
  });

  it("falls back to the requester's home focus area and skips requests with no focus area", () => {
    const result = buildGridCalloffOpenShiftsFromRequests({
      requests: [
        buildShiftRequest({
          id: "request-fallback",
          requesterFocusAreaId: null,
        }),
        buildShiftRequest({
          id: "request-missing-focus-area",
          requesterEmpId: "emp-2",
          requesterFocusAreaId: null,
        }),
      ],
      employees: [buildEmployee()],
      startDate: "2026-04-20",
      endDate: "2026-04-27",
    });

    expect(result.map((item) => ({ id: item.id, focusAreaId: item.focusAreaId }))).toEqual([
      { id: "request-fallback", focusAreaId: 11 },
    ]);
  });

  it("shows all current coverage gaps to schedule editors, even before publication", () => {
    const unpublishedGap = buildCoverageGap({
      date: new Date("2026-04-22T00:00:00.000Z"),
    });
    const publishedGap = buildCoverageGap();

    expect(
      selectVisibleCoverageGaps({
        allCoverageGaps: [publishedGap, unpublishedGap],
        publishedCoverageGaps: [publishedGap],
        canEditShifts: true,
      }),
    ).toEqual([publishedGap, unpublishedGap]);

    expect(
      selectVisibleCoverageGaps({
        allCoverageGaps: [publishedGap, unpublishedGap],
        publishedCoverageGaps: [publishedGap],
        canEditShifts: false,
      }),
    ).toEqual([publishedGap]);
  });

  it("counts pending volunteer requests as individual coverage-gap slots", () => {
    const gap = buildCoverageGap({
      status: {
        actual: 0,
        required: 3,
        isMet: false,
        hasRequirement: true,
      },
    });
    const pendingVolunteer = buildShiftRequest({
      id: "pending-volunteer",
      status: "pending_approval",
      parentRequestId: null,
    });

    const count = countPendingVolunteerRequestsForCoverageGap({
      gap,
      requests: [
        pendingVolunteer,
        buildShiftRequest({
          id: "duplicate-segment-request",
          status: "pending_approval",
          parentRequestId: null,
          requesterAssignmentDefinitionIds: [21, 21],
        }),
        buildShiftRequest({
          id: "different-focus-area",
          status: "pending_approval",
          parentRequestId: null,
          requesterFocusAreaId: 99,
        }),
        buildShiftRequest({
          id: "calloff-open-request",
          status: "open",
          parentRequestId: "calloff-1",
        }),
      ],
    });

    expect(gap.status.required - gap.status.actual - count).toBe(1);
  });

  it("counts a called-off shift in the same place once, and no other", () => {
    const gap = buildCoverageGap();
    const [calledOff] = buildGridCalloffOpenShiftsFromRequests({
      requests: [buildShiftRequest({ status: "open", parentRequestId: "calloff-1" })],
      employees: [buildEmployee()],
      startDate: "2026-01-01",
      endDate: "2026-12-31",
    });
    const here = {
      ...calledOff,
      date: "2026-04-21",
      focusAreaId: gap.focusAreaId,
      assignmentIds: gap.eligibleAssignmentDefinitionIds.slice(0, 1),
    };
    const gapThatDay = { ...gap, date: new Date("2026-04-21T00:00:00") };
    expect(
      countCalledOffShiftsForCoverageGap({
        gap: gapThatDay,
        calloffOpenShifts: [
          here,
          { ...here, date: "2026-04-22" },
          { ...here, focusAreaId: gap.focusAreaId + 1 },
          { ...here, assignmentIds: [987654] },
        ],
        mentoredCredit: 0.5,
      }),
    ).toBe(1);
    const mentored = { shiftId: 1, jobId: 1, position: 0, label: "Day", isMentored: true };
    expect(
      countCalledOffShiftsForCoverageGap({
        gap: gapThatDay,
        calloffOpenShifts: [{ ...here, segments: [mentored] }],
        mentoredCredit: 0.5,
      }),
    ).toBe(0.5);
  });

  it("counts a called-off job with no shift in every area the person works in", () => {
    const [calledOff] = buildGridCalloffOpenShiftsFromRequests({
      requests: [
        buildShiftRequest({
          status: "open",
          parentRequestId: "calloff-1",
          requesterFocusAreaId: null,
        }),
      ],
      employees: [buildEmployee({ focusAreaIds: [11, 12] })],
      startDate: "2026-01-01",
      endDate: "2026-12-31",
    });
    const countedIn = (focusAreaId: number) =>
      countCalledOffShiftsForCoverageGap({
        gap: buildCoverageGap({ focusAreaId }),
        calloffOpenShifts: [calledOff!],
        mentoredCredit: 1,
      });

    expect(calledOff!.focusAreaId).toBe(11);
    expect([11, 12, 13].map(countedIn)).toEqual([1, 1, 0]);
  });

  it("leaves only the places no volunteer or called-off shift already has", () => {
    const place = { ...buildCoverageGap(), needed: 2 };
    const calledOff = buildShiftRequest({ status: "open", parentRequestId: "calloff-1" });
    const volunteer = buildShiftRequest({
      id: "request-2",
      status: "pending_approval",
      parentRequestId: null,
    });
    const left = (requests: ShiftRequest[]) =>
      withoutPlacesSpokenFor([place], {
        requests,
        employees: [buildEmployee()],
        mentoredCredit: 0.5,
      }).map((shift) => shift.needed);

    expect(left([])).toEqual([2]);
    expect(left([calledOff])).toEqual([1]);
    expect(left([calledOff, volunteer])).toEqual([]);
    expect(left([{ ...calledOff, status: "cancelled" }])).toEqual([2]);
  });

  it("ignores pending volunteer requests that do not match the coverage focus area", () => {
    const gap = buildCoverageGap({
      status: {
        actual: 0,
        required: 2,
        isMet: false,
        hasRequirement: true,
      },
    });

    expect(
      countPendingVolunteerRequestsForCoverageGap({
        gap,
        requests: [
          buildShiftRequest({
            id: "missing-focus",
            status: "pending_approval",
            parentRequestId: null,
            requesterFocusAreaId: null,
          }),
          buildShiftRequest({
            id: "different-focus",
            status: "pending_approval",
            parentRequestId: null,
            requesterFocusAreaId: 99,
          }),
        ],
      }),
    ).toBe(0);
  });

  it("detects when the current employee already volunteered for a coverage gap", () => {
    const gap = buildCoverageGap({
      status: {
        actual: 0,
        required: 2,
        isMet: false,
        hasRequirement: true,
      },
    });
    const requests = [
      buildShiftRequest({
        id: "pending-volunteer",
        status: "pending_approval",
        parentRequestId: null,
        requesterEmpId: "emp-1",
      }),
    ];

    expect(
      hasPendingVolunteerRequestForCoverageGap({
        employeeId: "emp-1",
        gap,
        requests,
      }),
    ).toBe(true);
    expect(
      hasPendingVolunteerRequestForCoverageGap({
        employeeId: "emp-2",
        gap,
        requests,
      }),
    ).toBe(false);
  });

  it("does not treat a pending volunteer request without a focus area as the employee's focused gap", () => {
    const gap = buildCoverageGap();

    expect(
      hasPendingVolunteerRequestForCoverageGap({
        employeeId: "emp-1",
        gap,
        requests: [
          buildShiftRequest({
            id: "missing-focus",
            status: "pending_approval",
            parentRequestId: null,
            requesterEmpId: "emp-1",
            requesterFocusAreaId: null,
          }),
        ],
      }),
    ).toBe(false);
  });
});

describe("canClaimPickup", () => {
  const assignment = buildAssignmentDefinition();
  const context = {
    assignmentById: new Map([[assignment.id, assignment]]),
    shiftCategories: [buildShiftCategory()],
    jobs: [],
    hasConflict: () => false,
  };
  const claimer = buildEmployee({ id: "emp-9", focusAreaIds: [11] });

  it("offers a shift to someone qualified who is free", () => {
    expect(canClaimPickup(buildShiftRequest(), claimer, context)).toBe(true);
  });

  it("offers nothing that would be refused", () => {
    const refused = [
      canClaimPickup(buildShiftRequest(), null, context),
      canClaimPickup(buildShiftRequest(), { ...claimer, focusAreaIds: [99] }, context),
      canClaimPickup(buildShiftRequest(), claimer, { ...context, hasConflict: () => true }),
      // Their own, or the open shift their call-off left.
      canClaimPickup(buildShiftRequest({ requesterEmpId: "emp-9" }), claimer, context),
      canClaimPickup(buildShiftRequest({ targetEmpId: "emp-9" }), claimer, context),
    ];
    expect(refused).toEqual([false, false, false, false, false]);
  });
});

describe("isEmployeeEligibleForOpenShift", () => {
  const assignment = buildAssignmentDefinition();
  const assignmentById = new Map([[assignment.id, assignment]]);
  const shiftCategories = [buildShiftCategory()];

  it("returns false when there is no employee to check against", () => {
    expect(
      isEmployeeEligibleForOpenShift([21], null, {
        assignmentById,
        shiftCategories,
        jobs: [],
      }),
    ).toBe(false);
  });

  it("returns true when the employee's focus area matches and the shift has no other requirements", () => {
    expect(
      isEmployeeEligibleForOpenShift([21], buildEmployee({ focusAreaIds: [11] }), {
        assignmentById,
        shiftCategories,
        jobs: [],
      }),
    ).toBe(true);
  });

  it("returns false when the employee is not assigned to the shift's focus area", () => {
    expect(
      isEmployeeEligibleForOpenShift([21], buildEmployee({ focusAreaIds: [99] }), {
        assignmentById,
        shiftCategories,
        jobs: [],
      }),
    ).toBe(false);
  });

  it("returns false when the employee lacks a required certification", () => {
    const certifiedAssignment = buildAssignmentDefinition({ requiredCertificationIds: [3] });
    const byId = new Map([[certifiedAssignment.id, certifiedAssignment]]);

    expect(
      isEmployeeEligibleForOpenShift(
        [21],
        buildEmployee({ focusAreaIds: [11], certificationId: null }),
        {
          assignmentById: byId,
          shiftCategories,
          jobs: [],
        },
      ),
    ).toBe(false);

    expect(
      isEmployeeEligibleForOpenShift(
        [21],
        buildEmployee({ focusAreaIds: [11], certificationId: 3 }),
        {
          assignmentById: byId,
          shiftCategories,
          jobs: [],
        },
      ),
    ).toBe(true);
  });

  it("returns true if the employee qualifies for at least one candidate assignment", () => {
    const otherAssignment = buildAssignmentDefinition({ id: 22, focusAreaId: 99 });
    const byId = new Map([
      [assignment.id, assignment],
      [otherAssignment.id, otherAssignment],
    ]);

    expect(
      isEmployeeEligibleForOpenShift([22, 21], buildEmployee({ focusAreaIds: [11] }), {
        assignmentById: byId,
        shiftCategories: [buildShiftCategory(), buildShiftCategory({ id: 6, focusAreaId: 99 })],
        jobs: [],
      }),
    ).toBe(true);
  });

  it("returns false when a candidate assignment id isn't in the lookup map", () => {
    expect(
      isEmployeeEligibleForOpenShift([999], buildEmployee({ focusAreaIds: [11] }), {
        assignmentById,
        shiftCategories,
        jobs: [],
      }),
    ).toBe(false);
  });
});

describe("openShiftSourceText", () => {
  const gap = { source: "coverage_gap" as const, needed: 3 };

  it("tells an added open shift from one the coverage requirements ask for", () => {
    expect(openShiftSourceText(gap, 0)).toBe("From coverage requirements");
    expect(openShiftSourceText(gap, 1)).toBe(
      "1 added by a scheduler, 2 from coverage requirements",
    );
    expect(openShiftSourceText(gap, 3)).toBe("Added by a scheduler");
    expect(openShiftSourceText({ source: "coverage_gap" }, 1)).toBe("Added by a scheduler");
  });

  it("names who called off", () => {
    expect(openShiftSourceText({ source: "calloff", calledOffBy: "Nadia Cruz" }, 0)).toBe(
      "Called off by Nadia Cruz",
    );
    expect(openShiftSourceText({ source: "calloff" }, 0)).toBe("From a call-off");
  });
});
