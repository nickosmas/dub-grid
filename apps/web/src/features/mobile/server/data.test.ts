// Pin the runtime timezone to UTC (matching production servers) so the
// ISO date round-trips in resolveMobileDateRange/getMobileDatesBetween are
// stable regardless of the local machine timezone the suite runs on.
// Set in vi.hoisted, which runs before the imports: a plain assignment runs
// after them, and a module that builds a date formatter on load keeps the
// machine's timezone.
vi.hoisted(() => {
  process.env.TZ = "UTC";
});

import { describe, expect, it, vi } from "vitest";
import {
  fetchMobileCoverageSummary,
  fetchPublishedCoverageSnapshots,
  fetchMobileOpenShiftContext,
  fetchMobileOpenShifts,
  fetchMobilePeople,
  fetchMobileScheduleEntries,
  fetchMobileShiftRequests,
  findPublishedChangeForCell,
  indexPublishedChangesByCell,
} from "./data";

function createThenableQuery(result: { data: unknown; error: unknown }) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    in: vi.fn(() => query),
    gte: vi.fn(() => query),
    lte: vi.fn(() => query),
    is: vi.fn(() => query),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    single: vi.fn(() => Promise.resolve(result)),
    or: vi.fn(() => query),
    order: vi.fn(() => query),
    limit: vi.fn(() => query),
    range: vi.fn(() => query),
    then: (
      onFulfilled?: (value: typeof result) => unknown,
      onRejected?: (error: unknown) => unknown,
    ) => Promise.resolve(result).then(onFulfilled, onRejected),
  };

  return query;
}

function buildMockShiftCategoryRows(
  assignments: Array<{
    shiftId?: number | null;
    label: string;
    name: string;
    focusAreaId: number | null;
    defaultStartTime: string | null;
    defaultEndTime: string | null;
  }>,
) {
  const seen = new Set<number>();

  return assignments
    .filter((assignment) => assignment.shiftId != null)
    .filter((assignment) => {
      const shiftId = assignment.shiftId as number;
      if (seen.has(shiftId)) return false;
      seen.add(shiftId);
      return true;
    })
    .map((assignment, index) => ({
      id: assignment.shiftId as number,
      org_id: "org-1",
      name: assignment.name,
      abbr: assignment.label,
      color: "#eff6ff",
      start_time: assignment.defaultStartTime,
      end_time: assignment.defaultEndTime,
      sort_order: index,
      focus_area_id: assignment.focusAreaId,
      break_minutes: null,
      archived_at: null,
    }));
}

function buildMockJobRows(
  assignments: Array<{
    label: string;
    name: string;
    shiftId?: number | null;
    jobId?: number | null;
    defaultStartTime?: string | null;
    defaultEndTime?: string | null;
  }>,
  explicitJobs?: Array<{
    id: number;
    name: string;
    color?: string | null;
    borderColor?: string | null;
    defaultDurationHours?: number | null;
    defaultDurationMinutes?: number | null;
    eligibleRoleIds?: number[];
    requiredCertificationIds?: number[];
    sortOrder?: number;
    textColor?: string | null;
  }>,
) {
  const explicitJobMap = new Map((explicitJobs ?? []).map((job) => [job.id, job]));
  const uniqueJobIds = Array.from(
    new Set(
      assignments
        .map((assignment) => assignment.jobId ?? null)
        .filter((jobId): jobId is number => jobId != null),
    ),
  );

  return uniqueJobIds.map((jobId, index) => {
    const explicitJob = explicitJobMap.get(jobId);
    const matchingAssignments = assignments.filter((assignment) => assignment.jobId === jobId);
    const fallbackAssignment = matchingAssignments[0];
    const hasWorkedShift = matchingAssignments.some((assignment) => assignment.shiftId != null);

    return {
      id: jobId,
      org_id: "org-1",
      name: explicitJob?.name ?? fallbackAssignment?.name ?? `Job ${jobId}`,
      abbr:
        explicitJob?.name?.slice(0, 3).toUpperCase() ?? fallbackAssignment?.label ?? `J${jobId}`,
      show_on_grid: false,
      assignment_mode: hasWorkedShift ? "with_shift" : "shiftless",
      eligibility_mode: "and",
      focus_area_ids: [],
      department_ids: [],
      applicable_shift_ids: [],
      eligible_role_ids: explicitJob?.eligibleRoleIds ?? [],
      required_certification_ids: explicitJob?.requiredCertificationIds ?? [],
      color: explicitJob?.color ?? "#eff6ff",
      border_color: explicitJob?.borderColor ?? "#60a5fa",
      text_color: explicitJob?.textColor ?? "#1d4ed8",
      job_shift_overrides: [],
      default_start_time: hasWorkedShift ? null : (fallbackAssignment?.defaultStartTime ?? null),
      default_end_time: hasWorkedShift ? null : (fallbackAssignment?.defaultEndTime ?? null),
      default_duration_hours: explicitJob?.defaultDurationHours ?? null,
      default_duration_minutes: explicitJob?.defaultDurationMinutes ?? null,
      sort_order: explicitJob?.sortOrder ?? index,
      system_key: null,
      archived_at: null,
    };
  });
}

/** What `team_schedule_in_range` answers for the cells a test describes. */
function teamSchedule(scheduleCells: unknown[]) {
  const cells = scheduleCells as Array<{
    emp_id: string;
    date: string;
    focus_area_id: number | null;
    snapshots: Array<Record<string, unknown> & { segments: Array<Record<string, unknown>> }>;
    employees: { id: string };
  }>;
  return {
    shifts: cells.flatMap((cell) =>
      cell.snapshots.flatMap((snapshot) =>
        (snapshot.segments.length > 0 ? snapshot.segments : [{}]).map((segment) => [
          cell.emp_id,
          cell.date,
          cell.focus_area_id,
          snapshot.snapshot_kind,
          snapshot.state_kind,
          snapshot.absence_type_id ?? null,
          snapshot.custom_start_time ?? null,
          snapshot.custom_end_time ?? null,
          snapshot.absence_start_time ?? null,
          snapshot.absence_end_time ?? null,
          segment.position ?? null,
          segment.shift_id ?? null,
          segment.job_id ?? null,
          segment.is_mentored ?? null,
          segment.shift_key ?? null,
        ]),
      ),
    ),
    staff: cells.map((cell) => cell.employees),
  };
}

function createServiceClientForSchedule(
  employeeRelation: unknown,
  options?: {
    absenceTypeId?: number | null;
    /** A worked cell's absence for the rest of the day (item 45). */
    restOfDayAbsenceTypeId?: number | null;
    absenceStartTime?: string | null;
    absenceEndTime?: string | null;
    customEndTime?: string | null;
    customStartTime?: string | null;
    jobIds?: number[];
    mentoredFlags?: boolean[];
    jobs?: Array<{
      id: number;
      name: string;
      color?: string | null;
      borderColor?: string | null;
      defaultDurationHours?: number | null;
      defaultDurationMinutes?: number | null;
      eligibleRoleIds?: number[];
      requiredCertificationIds?: number[];
      sortOrder?: number;
      textColor?: string | null;
    }>;
    shiftIds?: Array<number | null>;
    assignmentIds?: number[];
    assignments?: Array<{
      id: number;
      label: string;
      name: string;
      categoryId?: number | null;
      shiftId?: number | null;
      jobId?: number | null;
      focusAreaId: number | null;
      defaultStartTime: string | null;
      defaultEndTime: string | null;
    }>;
    shiftFocusAreaId?: number | null;
    assignmentFocusAreaId?: number | null;
    employeeFocusAreaIds?: number[];
    organizationRoles?: Array<{
      id: number;
      name: string;
      sortOrder: number;
      isScheduleRole?: boolean;
    }>;
    certifications?: Array<{
      id: number;
      name: string;
      sortOrder: number;
    }>;
    publishHistory?: unknown[];
    scheduleCells?: unknown[];
  },
) {
  const assignments = options?.assignments ?? [
    {
      id: 44,
      label: "D",
      name: "Day Shift",
      categoryId: options?.shiftIds?.[0] ?? null,
      shiftId: options?.shiftIds?.[0] ?? null,
      jobId: options?.jobIds?.[0] ?? 91,
      focusAreaId: options?.assignmentFocusAreaId ?? null,
      defaultStartTime: "07:00:00",
      defaultEndTime: "15:00:00",
    },
  ];
  const absencesQuery = createThenableQuery({
    data: [
      {
        id: 56,
        label: "X",
        name: "Off",
        color: "#fef3c7",
        border_color: "#f59e0b",
        text_color: "#92400e",
      },
    ],
    error: null,
  });
  const focusAreasQuery = createThenableQuery({
    data: [
      {
        id: 12,
        org_id: "org-1",
        department_id: null,
        name: "Skilled Nursing",
        color: "#eff6ff",
        sort_order: 0,
        archived_at: null,
      },
      {
        id: 13,
        org_id: "org-1",
        department_id: null,
        name: "Memory Care",
        color: "#eff6ff",
        sort_order: 1,
        archived_at: null,
      },
    ],
    error: null,
  });
  const shiftCategoriesQuery = createThenableQuery({
    data: buildMockShiftCategoryRows(assignments),
    error: null,
  });
  const jobsQuery = createThenableQuery({
    data: buildMockJobRows(assignments, options?.jobs),
    error: null,
  });
  const organizationRolesQuery = createThenableQuery({
    data: (options?.organizationRoles ?? []).map((role) => ({
      id: role.id,
      org_id: "org-1",
      name: role.name,
      abbr: role.name.slice(0, 3).toUpperCase(),
      is_schedule_role: role.isScheduleRole ?? true,
      department_id: null,
      sort_order: role.sortOrder,
      archived_at: null,
    })),
    error: null,
  });
  const certificationsQuery = createThenableQuery({
    data: (options?.certifications ?? []).map((certification) => ({
      id: certification.id,
      org_id: "org-1",
      name: certification.name,
      abbr: certification.name.slice(0, 3).toUpperCase(),
      department_id: null,
      sort_order: certification.sortOrder,
      archived_at: null,
    })),
    error: null,
  });
  const publishHistoryQuery = createThenableQuery({
    data: options?.publishHistory ?? [
      {
        published_by: "user-1",
        start_date: "2026-04-16",
        end_date: "2026-04-22",
        published_at: "2026-04-15T18:30:00.000Z",
      },
    ],
    error: null,
  });
  const profilesQuery = createThenableQuery({
    data: [
      {
        id: "user-1",
        first_name: "Mina",
        last_name: "Diaz",
      },
    ],
    error: null,
  });
  const scheduleCells = options?.scheduleCells ?? [
    {
      id: "cell-1",
      emp_id: "196d610f-2283-486c-a9e0-197852969a31",
      date: "2026-04-18",
      org_id: "org-1",
      focus_area_id:
        options && "shiftFocusAreaId" in options ? (options.shiftFocusAreaId ?? null) : 12,
      version: 1,
      series_id: null,
      from_recurring: false,
      created_by: null,
      updated_by: null,
      created_at: null,
      updated_at: null,
      snapshots: [
        {
          id: "published-snapshot",
          cell_id: "cell-1",
          org_id: "org-1",
          snapshot_kind: "published",
          state_kind: options?.absenceTypeId != null ? "absence" : "worked",
          absence_type_id: options?.absenceTypeId ?? options?.restOfDayAbsenceTypeId ?? null,
          custom_start_time: options?.customStartTime ?? null,
          custom_end_time: options?.customEndTime ?? null,
          absence_start_time: options?.absenceStartTime ?? null,
          absence_end_time: options?.absenceEndTime ?? null,
          segments:
            options?.absenceTypeId != null
              ? []
              : (options?.assignmentIds ?? [44]).map((assignmentId, index) => ({
                  id: `segment-${index}`,
                  snapshot_id: "published-snapshot",
                  org_id: "org-1",
                  position: index,
                  shift_id: options?.shiftIds?.[index] ?? null,
                  job_id: options?.jobIds?.[index] ?? 91,
                  is_mentored: options?.mentoredFlags?.[index] ?? false,
                })),
        },
      ],
      employees: employeeRelation,
    },
  ];
  const employeesQuery = createThenableQuery({
    data:
      employeeRelation && typeof employeeRelation === "object" && !Array.isArray(employeeRelation)
        ? [
            {
              ...employeeRelation,
              seniority: null,
              focus_area_ids: options?.employeeFocusAreaIds ?? [12],
            },
          ]
        : [],
    error: null,
  });

  return {
    from: vi.fn((table: string) => {
      if (table === "employees") {
        return employeesQuery;
      }
      if (table === "absence_types") {
        return absencesQuery;
      }
      if (table === "focus_areas") {
        return focusAreasQuery;
      }
      if (table === "shift_categories") {
        return shiftCategoriesQuery;
      }
      if (table === "jobs") {
        return jobsQuery;
      }
      if (table === "organization_roles") {
        return organizationRolesQuery;
      }
      if (table === "certifications") {
        return certificationsQuery;
      }
      if (table === "publish_history") {
        return publishHistoryQuery;
      }
      if (table === "profiles") {
        return profilesQuery;
      }

      throw new Error(`Unexpected table ${table}`);
    }),
    rpc: vi.fn((fn: string) => {
      if (fn === "day_staffing_needs_in_range") {
        return createThenableQuery({ data: [], error: null });
      }
      if (fn === "team_schedule_in_range") {
        return createThenableQuery({ data: teamSchedule(scheduleCells), error: null });
      }
      throw new Error(`Unexpected rpc ${fn}`);
    }),
  };
}

function createServiceClientForShiftRequests() {
  const assignments = [
    {
      id: 44,
      label: "D",
      name: "Day Shift",
      shiftId: 101,
      jobId: 91,
      focusAreaId: 12,
      defaultStartTime: "07:00:00",
      defaultEndTime: "15:00:00",
    },
    {
      id: 45,
      label: "E",
      name: "Evening Shift",
      shiftId: 102,
      jobId: 92,
      focusAreaId: 12,
      defaultStartTime: "15:00:00",
      defaultEndTime: "23:00:00",
    },
  ];
  const focusAreasQuery = createThenableQuery({
    data: [
      {
        id: 12,
        org_id: "org-1",
        department_id: null,
        name: "Skilled Nursing",
        color: "#eff6ff",
        sort_order: 0,
        archived_at: null,
      },
    ],
    error: null,
  });
  const shiftCategoriesQuery = createThenableQuery({
    data: buildMockShiftCategoryRows(assignments),
    error: null,
  });
  const jobsQuery = createThenableQuery({
    data: buildMockJobRows(assignments, [
      { id: 91, name: "Nurse" },
      { id: 92, name: "Mentor" },
    ]),
    error: null,
  });
  const organizationRolesQuery = createThenableQuery({
    data: [],
    error: null,
  });
  const certificationsQuery = createThenableQuery({
    data: [],
    error: null,
  });
  const requestsQuery = createThenableQuery({
    data: [
      {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
        type: "pickup",
        status: "open",
        requester_emp_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        requester_shift_date: "2026-04-23",
        requester_state: {
          kind: "worked",
          segments: [{ shiftId: 101, jobId: 91, position: 0 }],
          absenceTypeId: null,
          customStartTime: "07:15:00",
          customEndTime: "15:45:00",
          seriesId: null,
          fromRecurring: false,
        },
        target_emp_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        target_shift_date: "2026-04-24",
        target_state: {
          kind: "worked",
          segments: [{ shiftId: 102, jobId: 92, position: 0, isMentored: true }],
          absenceTypeId: null,
          customStartTime: "15:30:00",
          customEndTime: "23:30:00",
          seriesId: null,
          fromRecurring: false,
        },
        absence_type_id: null,
        parent_request_id: null,
        admin_user_id: null,
        admin_note: null,
        expires_at: "2026-04-25T12:00:00.000Z",
        resolved_at: null,
        created_at: "2026-04-20T12:00:00.000Z",
        updated_at: "2026-04-20T12:00:00.000Z",
        requester: {
          first_name: "Sarah",
          last_name: "Jenkins",
          avatar_color: 4,
        },
        target: {
          first_name: "Nic",
          last_name: "Kosmas",
        },
      },
    ],
    error: null,
  });

  return {
    from: vi.fn((table: string) => {
      if (table === "focus_areas") {
        return focusAreasQuery;
      }
      if (table === "shift_categories") {
        return shiftCategoriesQuery;
      }
      if (table === "jobs") {
        return jobsQuery;
      }
      if (table === "organization_roles") {
        return organizationRolesQuery;
      }
      if (table === "certifications") {
        return certificationsQuery;
      }
      if (table === "shift_requests") {
        return requestsQuery;
      }

      throw new Error(`Unexpected table ${table}`);
    }),
    requestsQuery,
  };
}

function createServiceClientForOpenShifts(options?: {
  minStaff?: number;
  shiftRequests?: unknown[];
  scheduleCells?: unknown[];
  publishHistory?: unknown[];
  /** Makes the gap's job the default shift job, with shifts without a job turned off. */
  shiftsWithoutJobOff?: boolean;
  /** Archives the gap's job. */
  jobArchived?: boolean;
  /** Rows `day_staffing_needs_in_range` answers with (item 64b). */
  staffingNeeds?: unknown[];
  /** Gives the shift no area of its own, as work with no shift has none. */
  shiftNamesNoArea?: boolean;
  /** The areas the one person works in. */
  personAreaIds?: number[];
}) {
  const assignments = [
    {
      id: 44,
      label: "D",
      name: "Day Shift",
      shiftId: 101,
      jobId: 91,
      focusAreaId: options?.shiftNamesNoArea ? null : 12,
      defaultStartTime: "07:00:00",
      defaultEndTime: "15:00:00",
    },
  ];
  const focusAreasQuery = createThenableQuery({
    data: [
      {
        id: 12,
        org_id: "org-1",
        department_id: null,
        name: "Skilled Nursing",
        color: "#eff6ff",
        sort_order: 0,
        archived_at: null,
      },
    ],
    error: null,
  });
  const shiftCategoriesQuery = createThenableQuery({
    data: buildMockShiftCategoryRows(assignments),
    error: null,
  });
  const jobsQuery = createThenableQuery({
    data: buildMockJobRows(assignments, [
      {
        id: 91,
        name: "Charge Nurse",
        eligibleRoleIds: [777],
      },
    ]).map((job) =>
      options?.shiftsWithoutJobOff && job.id === 91
        ? { ...job, system_key: "default_shift_job" }
        : options?.jobArchived && job.id === 91
          ? { ...job, archived_at: "2026-04-01T00:00:00.000Z" }
          : job,
    ),
    error: null,
  });
  const namedItemsQuery = createThenableQuery({
    data: [],
    error: null,
  });
  const publishHistoryQuery = createThenableQuery({
    data: options?.publishHistory ?? [
      {
        published_by: "user-1",
        start_date: "2026-04-16",
        end_date: "2026-04-16",
        published_at: "2026-04-15T18:30:00.000Z",
      },
    ],
    error: null,
  });
  const profilesQuery = createThenableQuery({
    data: [
      {
        id: "user-1",
        first_name: "Mina",
        last_name: "Diaz",
      },
    ],
    error: null,
  });
  const coverageRequirementsQuery = createThenableQuery({
    data: [
      {
        id: 1,
        org_id: "org-1",
        focus_area_id: 12,
        job_id: 91,
        preferred_shift_id: 101,
        day_of_week: null,
        min_staff: options?.minStaff ?? 1,
      },
    ],
    error: null,
  });
  const organizationQuery = createThenableQuery({
    data: {
      coverage_rule_config: { mentoredCoverageCreditPercent: 100 },
      default_shift_enabled: !options?.shiftsWithoutJobOff,
    },
    error: null,
  });
  const employeesQuery = createThenableQuery({
    data: [
      {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        org_id: "org-1",
        first_name: "Nic",
        last_name: "Kosmas",
        status: "active",
        status_changed_at: null,
        status_note: null,
        certification_id: null,
        role_ids: [],
        seniority: 1,
        focus_area_ids: options?.personAreaIds ?? [12],
        phone: null,
        email: "nic@example.com",
        contact_notes: null,
        archived_at: null,
        user_id: "user-1",
        department_ids: [],
        dept_admin_ids: [],
        version: 1,
      },
    ],
    error: null,
  });
  const scheduleCells = options?.scheduleCells ?? [];
  const shiftRequestsQuery = createThenableQuery({
    data: options?.shiftRequests ?? [],
    error: null,
  });

  return {
    from: vi.fn((table: string) => {
      if (table === "focus_areas") {
        return focusAreasQuery;
      }
      if (table === "shift_categories") {
        return shiftCategoriesQuery;
      }
      if (table === "jobs") {
        return jobsQuery;
      }
      if (table === "organization_roles" || table === "certifications") {
        return namedItemsQuery;
      }
      if (table === "publish_history") {
        return publishHistoryQuery;
      }
      if (table === "profiles") {
        return profilesQuery;
      }
      if (table === "organizations") {
        return organizationQuery;
      }
      if (table === "coverage_requirements") {
        return coverageRequirementsQuery;
      }
      if (table === "employees") {
        return employeesQuery;
      }
      if (table === "shift_requests") {
        return shiftRequestsQuery;
      }

      throw new Error(`Unexpected table ${table}`);
    }),
    rpc: vi.fn((fn: string) => {
      if (fn === "day_staffing_needs_in_range") {
        return createThenableQuery({ data: options?.staffingNeeds ?? [], error: null });
      }
      if (fn === "team_schedule_in_range") {
        return createThenableQuery({ data: teamSchedule(scheduleCells), error: null });
      }
      throw new Error(`Unexpected rpc ${fn}`);
    }),
  };
}

function createPendingOpenShiftVolunteerRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "request-1",
    org_id: "org-1",
    type: "pickup",
    status: "pending_approval",
    requester_emp_id: "196d610f-2283-486c-a9e0-197852969a31",
    requester_shift_date: "2026-04-16",
    requester_state: {
      kind: "worked",
      focusAreaId: 12,
      segments: [
        {
          shiftId: 101,
          jobId: 91,
          position: 0,
          isMentored: false,
        },
      ],
      absenceTypeId: null,
      customStartTime: null,
      customEndTime: null,
      seriesId: null,
      fromRecurring: false,
    },
    target_emp_id: null,
    target_shift_date: null,
    target_state: null,
    absence_type_id: null,
    parent_request_id: null,
    admin_user_id: null,
    admin_note: null,
    expires_at: "2026-04-17T00:00:00.000Z",
    resolved_at: null,
    created_at: "2026-04-15T18:00:00.000Z",
    updated_at: "2026-04-15T18:00:00.000Z",
    requester: { first_name: "Nic", last_name: "Kosmas" },
    target: null,
    ...overrides,
  };
}

describe("fetchMobilePeople", () => {
  it("maps management departments from memberships instead of scheduled employee departments", async () => {
    const employeesQuery = createThenableQuery({
      data: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          first_name: "Mina",
          last_name: "Diaz",
          employment_type: "full_time",
          status: "active",
          status_changed_at: null,
          status_note: null,
          certification_id: null,
          role_ids: [],
          seniority: 1,
          focus_area_ids: [2],
          department_ids: [4],
          dept_admin_ids: [],
          phone: "",
          email: "mina@example.com",
          contact_notes: "",
          user_id: "10000000-0000-4000-8000-000000000001",
          version: 3,
        },
      ],
      error: null,
    });
    const invitationsQuery = createThenableQuery({ data: [], error: null });
    const membershipsQuery = createThenableQuery({
      data: [
        {
          user_id: "10000000-0000-4000-8000-000000000001",
          department_ids: [10],
          dept_admin_ids: [10],
        },
      ],
      error: null,
    });
    const serviceClient = {
      from: vi.fn((table: string) => {
        if (table === "employees") return employeesQuery;
        if (table === "invitations") return invitationsQuery;
        if (table === "organization_memberships") return membershipsQuery;
        throw new Error(`Unexpected table ${table}`);
      }),
    };

    const people = await fetchMobilePeople(serviceClient as never, "org-1");

    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({
      departmentIds: [4],
      managementDepartmentIds: [10],
      managementDeptAdminIds: [10],
    });
  });
});

describe("fetchMobileScheduleEntries", () => {
  it("names a worked cell's absence for the rest of the day without making it a segment", async () => {
    const employee = {
      id: "196d610f-2283-486c-a9e0-197852969a31",
      first_name: "Nic",
      last_name: "Kosmas",
      org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
    };
    const fetch = (restOfDayAbsenceTypeId: number | null) =>
      fetchMobileScheduleEntries(
        createServiceClientForSchedule(employee, {
          shiftIds: [101],
          restOfDayAbsenceTypeId,
        }) as never,
        {
          orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
          startDate: "2026-04-18",
          endDate: "2026-04-24",
          employeeId: employee.id,
        },
      );

    const [mixed] = await fetch(56);
    const [plain] = await fetch(null);

    expect(mixed.state).toMatchObject({ kind: "worked", absenceTypeId: 56 });
    expect(mixed.presentation.restOfDayAbsence).toEqual({
      absenceTypeId: 56,
      label: "X",
      name: "Off",
      color: "#fef3c7",
      borderColor: "#f59e0b",
      textColor: "#92400e",
      startTime: null,
      endTime: null,
      arrivedLate: false,
    });
    expect(mixed.presentation.segments).toEqual(plain.presentation.segments);
    expect(mixed.presentation).toMatchObject({
      label: "D",
      startTime: plain.presentation.startTime,
      endTime: plain.presentation.endTime,
    });
    expect(plain.presentation.restOfDayAbsence).toBeNull();
  });

  it("sends the time a worked cell's absence covers and whether they arrived late (item 50)", async () => {
    const employee = {
      id: "196d610f-2283-486c-a9e0-197852969a31",
      first_name: "Nic",
      last_name: "Kosmas",
      org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
    };
    const fetch = (times: { start: string; end: string; customStart: string; customEnd: string }) =>
      fetchMobileScheduleEntries(
        createServiceClientForSchedule(employee, {
          shiftIds: [101],
          restOfDayAbsenceTypeId: 56,
          absenceStartTime: times.start,
          absenceEndTime: times.end,
          customStartTime: times.customStart,
          customEndTime: times.customEnd,
        }) as never,
        {
          orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
          startDate: "2026-04-18",
          endDate: "2026-04-24",
          employeeId: employee.id,
        },
      );

    const [leftEarly] = await fetch({
      start: "11:00",
      end: "15:00",
      customStart: "07:00",
      customEnd: "11:00",
    });
    const [arrivedLate] = await fetch({
      start: "07:00",
      end: "11:00",
      customStart: "11:00",
      customEnd: "15:00",
    });

    expect(leftEarly.presentation.restOfDayAbsence).toMatchObject({
      startTime: "11:00",
      endTime: "15:00",
      arrivedLate: false,
    });
    expect(arrivedLate.presentation.restOfDayAbsence).toMatchObject({
      startTime: "07:00",
      endTime: "11:00",
      arrivedLate: true,
    });
  });

  it.each([
    {
      name: "object relations returned by many-to-one embeds",
      employeeRelation: {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        first_name: "Nic",
        last_name: "Kosmas",
        org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      },
    },
    {
      name: "a removed employee relation",
      employeeRelation: {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        first_name: "Nic",
        last_name: "Kosmas",
        org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
        status: "removed",
      },
    },
  ])(
    "keeps published schedule entries when employees comes back as $name",
    async ({ employeeRelation }) => {
      const serviceClient = createServiceClientForSchedule(employeeRelation, { shiftIds: [101] });

      const entries = await fetchMobileScheduleEntries(serviceClient as never, {
        orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
        startDate: "2026-04-18",
        endDate: "2026-04-24",
        employeeId: "196d610f-2283-486c-a9e0-197852969a31",
      });

      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        employeeId: "196d610f-2283-486c-a9e0-197852969a31",
        employeeName: "Nic Kosmas",
        date: "2026-04-18",
        state: {
          kind: "worked",
          segments: [
            {
              shiftId: 101,
              jobId: 91,
              position: 0,
            },
          ],
          absenceTypeId: null,
          customStartTime: null,
          customEndTime: null,
          seriesId: null,
          fromRecurring: false,
        },
        presentation: {
          label: "D",
          shiftName: "Day Shift",
          focusAreaId: 12,
          focusAreaName: "Skilled Nursing",
          displayFocusAreaName: "Skilled Nursing",
          startTime: "07:00",
          endTime: "15:00",
          segments: [
            {
              shiftId: 101,
              jobId: 91,
              label: "D",
              shiftName: "Day Shift",
              startTime: "07:00",
              endTime: "15:00",
              displayFocusAreaName: "Skilled Nursing",
            },
          ],
          shiftColor: "#EFF6FF",
          shiftBorderColor: "rgba(0,45,102,0.35)",
          shiftTextColor: "#002D66",
        },
        publishedAt: "2026-04-15T18:30:00.000Z",
        publishedByName: "Mina Diaz",
      });
    },
  );

  it("says by you to the viewer who published", async () => {
    const serviceClient = createServiceClientForSchedule(
      {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        first_name: "Nic",
        last_name: "Kosmas",
        org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      },
      { shiftIds: [101] },
    );

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      startDate: "2026-04-18",
      endDate: "2026-04-24",
      employeeId: "196d610f-2283-486c-a9e0-197852969a31",
      viewerUserId: "user-1",
    });

    expect(entries[0]?.publishedByName).toBe("you");
  });

  it("uses the assigned shift focus area instead of a conflicting legacy cell focus area", async () => {
    const serviceClient = createServiceClientForSchedule(
      {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        first_name: "Nic",
        last_name: "Kosmas",
        org_id: "org-1",
      },
      {
        assignmentFocusAreaId: 12,
        employeeFocusAreaIds: [12, 99],
        shiftFocusAreaId: 99,
        shiftIds: [101],
      },
    );

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "org-1",
      startDate: "2026-04-18",
      endDate: "2026-04-24",
    });

    expect(entries[0]?.presentation).toMatchObject({
      focusAreaId: 12,
      focusAreaName: "Skilled Nursing",
      displayFocusAreaName: "Skilled Nursing",
      segments: [
        {
          focusAreaId: 12,
          displayFocusAreaName: "Skilled Nursing",
        },
      ],
    });
  });

  it("returns published change kinds with the previous published presentation", async () => {
    const employee = {
      id: "196d610f-2283-486c-a9e0-197852969a31",
      first_name: "Nic",
      last_name: "Kosmas",
      org_id: "org-1",
    };
    const snapshot = (
      id: string,
      snapshotKind: "draft" | "published",
      stateKind: "worked" | "deleted",
      shiftId = 101,
    ) => ({
      id,
      cell_id: `cell-${id}`,
      org_id: "org-1",
      snapshot_kind: snapshotKind,
      state_kind: stateKind,
      absence_type_id: null,
      custom_start_time: null,
      custom_end_time: null,
      segments:
        stateKind === "deleted"
          ? []
          : [
              {
                id: `segment-${id}`,
                snapshot_id: id,
                org_id: "org-1",
                position: 0,
                shift_id: shiftId,
                job_id: 91,
                is_mentored: false,
              },
            ],
    });
    const scheduleCell = (id: string, date: string, snapshots: unknown[]) => ({
      id,
      emp_id: employee.id,
      date,
      org_id: "org-1",
      focus_area_id: 12,
      version: 1,
      series_id: null,
      from_recurring: false,
      created_by: null,
      updated_by: null,
      created_at: null,
      updated_at: null,
      snapshots,
      employees: employee,
    });
    const serviceClient = createServiceClientForSchedule(employee, {
      assignments: [
        {
          id: 44,
          label: "D",
          name: "Day Shift",
          shiftId: 101,
          jobId: 91,
          focusAreaId: 12,
          defaultStartTime: "07:00:00",
          defaultEndTime: "15:00:00",
        },
        {
          id: 45,
          label: "E",
          name: "Evening Shift",
          shiftId: 102,
          jobId: 91,
          focusAreaId: 12,
          defaultStartTime: "15:00:00",
          defaultEndTime: "23:00:00",
        },
      ],
      scheduleCells: [
        scheduleCell("unchanged", "2026-04-18", [
          snapshot("unchanged-published", "published", "worked"),
          snapshot("unchanged-draft", "draft", "worked", 102),
        ]),
        scheduleCell("new", "2026-04-19", [snapshot("new-published", "published", "worked", 102)]),
        scheduleCell("modified", "2026-04-20", [
          snapshot("modified-published", "published", "worked", 102),
          snapshot("modified-draft", "draft", "worked"),
        ]),
        scheduleCell("deleted", "2026-04-21", [
          snapshot("deleted-published", "published", "deleted"),
        ]),
      ],
      publishHistory: [
        {
          published_by: "user-1",
          start_date: "2026-04-18",
          end_date: "2026-04-21",
          published_at: "2026-04-18T18:30:00.000Z",
          change_count: 3,
          schedule_publish_changes: [
            {
              emp_id: employee.id,
              date: "2026-04-19",
              kind: "new",
              from_state: null,
              to_state: {
                kind: "worked",
                segments: [{ shiftId: 102, jobId: 91, position: 0 }],
                absenceTypeId: null,
                customStartTime: null,
                customEndTime: null,
                seriesId: null,
                fromRecurring: false,
              },
            },
            {
              emp_id: employee.id,
              date: "2026-04-20",
              kind: "modified",
              from_state: {
                kind: "worked",
                segments: [{ shiftId: 101, jobId: 91, position: 0 }],
                absenceTypeId: null,
                customStartTime: null,
                customEndTime: null,
                seriesId: null,
                fromRecurring: false,
              },
              to_state: {
                kind: "worked",
                segments: [{ shiftId: 102, jobId: 91, position: 0 }],
                absenceTypeId: null,
                customStartTime: null,
                customEndTime: null,
                seriesId: null,
                fromRecurring: false,
              },
            },
            {
              emp_id: employee.id,
              date: "2026-04-21",
              kind: "deleted",
              from_state: {
                kind: "worked",
                segments: [{ shiftId: 101, jobId: 91, position: 0 }],
                absenceTypeId: null,
                customStartTime: null,
                customEndTime: null,
                seriesId: null,
                fromRecurring: false,
              },
              to_state: null,
            },
          ],
        },
      ],
    });

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "org-1",
      startDate: "2026-04-18",
      endDate: "2026-04-21",
    });
    const byDate = new Map(entries.map((entry) => [entry.date, entry]));

    expect(byDate.get("2026-04-18")?.change).toBeNull();
    expect(byDate.get("2026-04-19")).toMatchObject({
      state: { segments: [{ shiftId: 102 }] },
      change: { kind: "new", previousPresentation: null },
    });
    expect(byDate.get("2026-04-20")).toMatchObject({
      presentation: { shiftName: "Evening Shift" },
      change: {
        kind: "modified",
        previousPresentation: { shiftName: "Day Shift", startTime: "07:00" },
      },
    });
    expect(byDate.get("2026-04-21")).toMatchObject({
      state: { segments: [{ shiftId: 101 }] },
      change: {
        kind: "deleted",
        previousPresentation: { shiftName: "Day Shift", startTime: "07:00" },
      },
    });

    // 46d: the whole day Before and After, nothing for a first publication.
    const sideText = (date: string, side: "before" | "after") =>
      byDate.get(date)?.change?.shiftChange?.[side].items.map((item) => item.plain);
    expect(byDate.get("2026-04-19")?.change?.shiftChange).toBeNull();
    expect(byDate.get("2026-04-20")?.change?.shiftChange?.kind).toBe("single");
    expect(sideText("2026-04-20", "before")).toEqual([expect.stringMatching(/^Day Shift/)]);
    expect(sideText("2026-04-20", "after")).toEqual([expect.stringMatching(/^Evening Shift/)]);
    expect(sideText("2026-04-21", "after")).toEqual([]);
  });

  it("compares a change with what the period's first publish put on the day", async () => {
    const employee = {
      id: "196d610f-2283-486c-a9e0-197852969a31",
      first_name: "Nic",
      last_name: "Kosmas",
      org_id: "org-1",
    };
    const worked = (shiftId: number) => ({
      kind: "worked",
      segments: [{ shiftId, jobId: 91, position: 0 }],
      absenceTypeId: null,
      customStartTime: null,
      customEndTime: null,
      seriesId: null,
      fromRecurring: false,
    });
    const serviceClient = createServiceClientForSchedule(employee, {
      assignments: [
        {
          id: 44,
          label: "D",
          name: "Day Shift",
          shiftId: 101,
          jobId: 91,
          focusAreaId: 12,
          defaultStartTime: "07:00:00",
          defaultEndTime: "15:00:00",
        },
        {
          id: 45,
          label: "E",
          name: "Evening Shift",
          shiftId: 102,
          jobId: 91,
          focusAreaId: 12,
          defaultStartTime: "15:00:00",
          defaultEndTime: "23:00:00",
        },
      ],
      scheduleCells: [
        {
          id: "changed",
          emp_id: employee.id,
          date: "2026-04-20",
          org_id: "org-1",
          focus_area_id: 12,
          version: 2,
          series_id: null,
          from_recurring: false,
          created_by: null,
          updated_by: null,
          created_at: null,
          updated_at: null,
          snapshots: [
            {
              id: "changed-published",
              cell_id: "cell-changed",
              org_id: "org-1",
              snapshot_kind: "published",
              state_kind: "worked",
              absence_type_id: null,
              custom_start_time: null,
              custom_end_time: null,
              segments: [
                {
                  id: "segment-changed",
                  snapshot_id: "changed-published",
                  org_id: "org-1",
                  position: 0,
                  shift_id: 102,
                  job_id: 91,
                  is_mentored: false,
                },
              ],
            },
          ],
          employees: employee,
        },
      ],
      publishHistory: [
        {
          published_by: "user-1",
          start_date: "2026-04-18",
          end_date: "2026-04-21",
          published_at: "2026-04-19T18:30:00.000Z",
          change_count: 1,
          schedule_publish_changes: [
            {
              emp_id: employee.id,
              date: "2026-04-20",
              kind: "modified",
              from_state: worked(101),
              to_state: worked(102),
            },
          ],
        },
        {
          published_by: "user-1",
          start_date: "2026-04-18",
          end_date: "2026-04-21",
          published_at: "2026-04-18T18:30:00.000Z",
          change_count: 1,
          schedule_publish_changes: [
            {
              emp_id: employee.id,
              date: "2026-04-20",
              kind: "new",
              from_state: null,
              to_state: worked(101),
            },
          ],
        },
      ],
    });

    const [entry] = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "org-1",
      startDate: "2026-04-18",
      endDate: "2026-04-21",
    });

    expect(entry?.change).toMatchObject({ kind: "modified" });
    expect(entry?.change?.shiftChange?.kind).toBe("single");
    expect(entry?.change?.shiftChange?.before.items.map((item) => item.plain)).toEqual([
      expect.stringMatching(/^Day Shift/),
    ]);
    // Item 62: when and what each field was, for the summary and Shift detail.
    expect(entry?.change?.publishedAt).toBe("2026-04-19T18:30:00.000Z");
    expect(entry?.change?.fields).toEqual({
      fields: [
        { key: "shift", now: "Evening Shift", was: "Day Shift" },
        { key: "time", now: "3:00 PM - 11:00 PM", was: "7:00 AM - 3:00 PM" },
      ],
      wasSummary: null,
    });
  });

  it("returns deleted regular and absence entries when their schedule cells no longer exist", async () => {
    const employee = {
      id: "196d610f-2283-486c-a9e0-197852969a31",
      first_name: "Nic",
      last_name: "Kosmas",
      org_id: "org-1",
    };
    const serviceClient = createServiceClientForSchedule(employee, {
      assignmentFocusAreaId: 12,
      scheduleCells: [],
      shiftIds: [101],
      publishHistory: [
        {
          published_by: "user-1",
          start_date: "2026-04-21",
          end_date: "2026-04-22",
          published_at: "2026-04-21T18:30:00.000Z",
          change_count: 1,
          schedule_publish_changes: [
            {
              emp_id: employee.id,
              date: "2026-04-21",
              kind: "deleted",
              from_state: {
                kind: "absence",
                segments: [],
                absenceTypeId: 56,
                customStartTime: null,
                customEndTime: null,
                seriesId: null,
                fromRecurring: false,
              },
              to_state: null,
            },
            {
              emp_id: employee.id,
              date: "2026-04-22",
              kind: "deleted",
              from_state: {
                kind: "worked",
                segments: [{ shiftId: 101, jobId: 91, position: 0 }],
                absenceTypeId: null,
                customStartTime: null,
                customEndTime: null,
                seriesId: null,
                fromRecurring: false,
              },
              to_state: null,
            },
          ],
        },
      ],
    });

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "org-1",
      startDate: "2026-04-21",
      endDate: "2026-04-22",
      employeeId: employee.id,
    });

    expect(entries).toMatchObject([
      {
        employeeId: employee.id,
        date: "2026-04-21",
        state: { kind: "absence", absenceTypeId: 56 },
        presentation: { shiftName: "Off" },
        change: {
          kind: "deleted",
          previousPresentation: { shiftName: "Off" },
        },
      },
      {
        employeeId: employee.id,
        date: "2026-04-22",
        state: { kind: "worked", segments: [{ shiftId: 101, jobId: 91 }] },
        presentation: {
          shiftName: "Day Shift",
          displayFocusAreaName: "Skilled Nursing",
        },
        change: {
          kind: "deleted",
          previousPresentation: {
            shiftName: "Day Shift",
            displayFocusAreaName: "Skilled Nursing",
          },
        },
      },
    ]);
    expect(serviceClient.from).toHaveBeenCalledWith("employees");
  });

  it("does not rebuild a deleted shift for a person the viewer must not see", async () => {
    const employee = {
      id: "196d610f-2283-486c-a9e0-197852969a31",
      first_name: "QA",
      last_name: "Admin",
      org_id: "org-1",
      user_id: "qa-person",
    };
    const serviceClient = createServiceClientForSchedule(employee, {
      assignmentFocusAreaId: 12,
      scheduleCells: [],
      shiftIds: [101],
      publishHistory: [
        {
          published_by: "user-1",
          start_date: "2026-04-22",
          end_date: "2026-04-22",
          published_at: "2026-04-21T18:30:00.000Z",
          change_count: 1,
          schedule_publish_changes: [
            {
              emp_id: employee.id,
              date: "2026-04-22",
              kind: "deleted",
              from_state: {
                kind: "worked",
                segments: [{ shiftId: 101, jobId: 91, position: 0 }],
                absenceTypeId: null,
                customStartTime: null,
                customEndTime: null,
                seriesId: null,
                fromRecurring: false,
              },
              to_state: null,
            },
          ],
        },
      ],
    });
    const range = { orgId: "org-1", startDate: "2026-04-22", endDate: "2026-04-22" };

    expect(await fetchMobileScheduleEntries(serviceClient as never, range)).toHaveLength(1);
    expect(
      await fetchMobileScheduleEntries(serviceClient as never, {
        ...range,
        hiddenUserIds: ["qa-person"],
      }),
    ).toEqual([]);
  });

  it("keeps focus areas off absences and general segments while retaining them on regular segments", async () => {
    const employee = {
      id: "196d610f-2283-486c-a9e0-197852969a31",
      first_name: "Nic",
      last_name: "Kosmas",
      org_id: "org-1",
    };
    const workedSnapshot = (
      id: string,
      segments: Array<{ shiftId: number | null; jobId: number }>,
    ) => ({
      id,
      cell_id: `cell-${id}`,
      org_id: "org-1",
      snapshot_kind: "published" as const,
      state_kind: "worked" as const,
      absence_type_id: null,
      custom_start_time: null,
      custom_end_time: null,
      segments: segments.map((segment, index) => ({
        id: `segment-${id}-${index}`,
        snapshot_id: id,
        org_id: "org-1",
        position: index,
        shift_id: segment.shiftId,
        job_id: segment.jobId,
        is_mentored: false,
      })),
    });
    const scheduleCell = (id: string, date: string, snapshots: unknown[]) => ({
      id,
      emp_id: employee.id,
      date,
      org_id: "org-1",
      focus_area_id: 12,
      version: 1,
      series_id: null,
      from_recurring: false,
      created_by: null,
      updated_by: null,
      created_at: null,
      updated_at: null,
      snapshots,
      employees: employee,
    });
    const absenceSnapshot = {
      id: "absence-published",
      cell_id: "cell-absence",
      org_id: "org-1",
      snapshot_kind: "published" as const,
      state_kind: "absence" as const,
      absence_type_id: 56,
      custom_start_time: null,
      custom_end_time: null,
      segments: [],
    };
    const serviceClient = createServiceClientForSchedule(employee, {
      assignments: [
        {
          id: 44,
          label: "D",
          name: "Day Shift",
          shiftId: 101,
          jobId: 91,
          focusAreaId: 12,
          defaultStartTime: "07:00:00",
          defaultEndTime: "15:00:00",
        },
        {
          id: 45,
          label: "ADM",
          name: "Admin",
          shiftId: null,
          jobId: 30,
          focusAreaId: null,
          defaultStartTime: "09:00:00",
          defaultEndTime: "17:00:00",
        },
      ],
      scheduleCells: [
        scheduleCell("regular", "2026-04-18", [
          workedSnapshot("regular-published", [{ shiftId: 101, jobId: 91 }]),
        ]),
        scheduleCell("general", "2026-04-19", [
          workedSnapshot("general-published", [{ shiftId: null, jobId: 30 }]),
        ]),
        scheduleCell("mixed", "2026-04-20", [
          workedSnapshot("mixed-published", [
            { shiftId: null, jobId: 30 },
            { shiftId: 101, jobId: 91 },
          ]),
        ]),
        scheduleCell("absence", "2026-04-21", [absenceSnapshot]),
      ],
    });

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "org-1",
      startDate: "2026-04-18",
      endDate: "2026-04-21",
    });
    const byDate = new Map(entries.map((entry) => [entry.date, entry]));

    expect(byDate.get("2026-04-18")?.presentation).toMatchObject({
      displayFocusAreaName: "Skilled Nursing",
      segments: [{ displayFocusAreaName: "Skilled Nursing" }],
    });
    expect(byDate.get("2026-04-19")?.presentation).toMatchObject({
      focusAreaId: null,
      focusAreaName: null,
      displayFocusAreaName: null,
      segments: [{ focusAreaId: null, displayFocusAreaName: null }],
    });
    expect(byDate.get("2026-04-20")?.presentation.segments).toMatchObject([
      { focusAreaId: null, displayFocusAreaName: null },
      { focusAreaId: 12, displayFocusAreaName: "Skilled Nursing" },
    ]);
    expect(byDate.get("2026-04-21")?.presentation).toMatchObject({
      focusAreaId: null,
      focusAreaName: null,
      displayFocusAreaName: null,
      segments: [{ displayFocusAreaName: null }],
    });
  });

  it("does not infer a focus area for general mobile entries when the row focus area is null", async () => {
    const serviceClient = createServiceClientForSchedule(
      {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        first_name: "Nic",
        last_name: "Kosmas",
        org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      },
      {
        shiftFocusAreaId: null,
        assignmentFocusAreaId: 12,
      },
    );

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      startDate: "2026-04-18",
      endDate: "2026-04-24",
    });

    expect(entries[0]?.presentation.focusAreaId).toBeNull();
    expect(entries[0]?.presentation.focusAreaName).toBeNull();
    expect(entries[0]?.presentation.displayFocusAreaName).toBeNull();
  });

  it("keeps general shifts unassigned when both shift and shift code focus areas are null", async () => {
    const serviceClient = createServiceClientForSchedule(
      {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        first_name: "Nic",
        last_name: "Kosmas",
        org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      },
      {
        shiftFocusAreaId: null,
        assignmentFocusAreaId: null,
        employeeFocusAreaIds: [12],
      },
    );

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      startDate: "2026-04-18",
      endDate: "2026-04-24",
    });

    expect(entries[0]?.presentation.focusAreaId).toBeNull();
    expect(entries[0]?.presentation.focusAreaName).toBeNull();
    expect(entries[0]?.presentation.displayFocusAreaName).toBeNull();
  });

  it("does not use queried employee home focus areas for general shifts", async () => {
    const serviceClient = createServiceClientForSchedule(
      {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        first_name: "Nic",
        last_name: "Kosmas",
        org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      },
      {
        shiftFocusAreaId: null,
        assignmentFocusAreaId: null,
        employeeFocusAreaIds: [12],
      },
    );

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      startDate: "2026-04-18",
      endDate: "2026-04-24",
    });

    expect(entries[0]?.presentation.focusAreaId).toBeNull();
    expect(entries[0]?.presentation.focusAreaName).toBeNull();
    expect(entries[0]?.presentation.displayFocusAreaName).toBeNull();
  });

  it("omits display focus areas for absence entries", async () => {
    const serviceClient = createServiceClientForSchedule(
      {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        first_name: "Nic",
        last_name: "Kosmas",
        org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      },
      {
        absenceTypeId: 56,
        assignmentIds: [],
      },
    );

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      startDate: "2026-04-18",
      endDate: "2026-04-24",
    });

    expect(entries[0]?.presentation.shiftName).toBe("Off");
    expect(entries[0]?.presentation.displayFocusAreaName).toBeNull();
    expect(entries[0]?.presentation.segments).toEqual([
      {
        label: "Off",
        shiftName: "Off",
        startTime: null,
        endTime: null,
        displayFocusAreaName: null,
      },
    ]);
  });

  it("builds separate schedule segments for multi-shift entries", async () => {
    const serviceClient = createServiceClientForSchedule(
      {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        first_name: "Nic",
        last_name: "Kosmas",
        org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      },
      {
        shiftFocusAreaId: null,
        assignmentIds: [44, 45],
        shiftIds: [101, 102],
        mentoredFlags: [false, true],
        assignments: [
          {
            id: 44,
            label: "D",
            name: "Day Shift",
            shiftId: 101,
            jobId: 91,
            focusAreaId: 12,
            defaultStartTime: "07:00:00",
            defaultEndTime: "15:00:00",
          },
          {
            id: 45,
            label: "E",
            name: "Evening Shift",
            shiftId: 102,
            jobId: 91,
            focusAreaId: null,
            defaultStartTime: "15:00:00",
            defaultEndTime: "23:00:00",
          },
        ],
        customStartTime: "07:30:00|15:30:00",
        customEndTime: "15:30:00|23:30:00",
      },
    );

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      startDate: "2026-04-18",
      endDate: "2026-04-24",
    });

    expect(entries[0]?.presentation.shiftName).toBe("Day Shift / Evening Shift");
    expect(entries[0]?.presentation.segments).toEqual([
      expect.objectContaining({
        shiftId: 101,
        jobId: 91,
        jobName: "Day Shift",
        jobColor: "#EFF6FF",
        label: "D",
        shiftName: "Day Shift",
        startTime: "07:30:00",
        endTime: "15:30:00",
        displayFocusAreaName: "Skilled Nursing",
      }),
      expect.objectContaining({
        shiftId: 102,
        jobId: 91,
        jobName: "Day Shift",
        jobColor: "#EFF6FF",
        label: "E",
        shiftName: "Evening Shift",
        startTime: "15:30:00",
        endTime: "23:30:00",
        displayFocusAreaName: null,
        isMentored: true,
      }),
    ]);
  });

  it("names each focus area when a day's two shifts share a name", async () => {
    const shift = (id: number, shiftId: number, focusAreaId: number) => ({
      id,
      label: "D",
      name: "Day Shift",
      shiftId,
      jobId: 91,
      focusAreaId,
      defaultStartTime: id === 44 ? "07:00:00" : "15:00:00",
      defaultEndTime: id === 44 ? "11:00:00" : "19:00:00",
    });
    const serviceClient = createServiceClientForSchedule(
      {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        first_name: "Nic",
        last_name: "Kosmas",
        org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      },
      {
        shiftFocusAreaId: null,
        assignmentIds: [44, 45],
        shiftIds: [101, 102],
        assignments: [shift(44, 101, 12), shift(45, 102, 13)],
      },
    );

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      startDate: "2026-04-18",
      endDate: "2026-04-24",
    });

    expect(entries[0]?.presentation.shiftName).toBe(
      "Day Shift · Skilled Nursing / Day Shift · Memory Care",
    );
  });

  it("normalizes stale split custom times after a published shift is reduced to one segment", async () => {
    const serviceClient = createServiceClientForSchedule(
      {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        first_name: "Nic",
        last_name: "Kosmas",
        org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      },
      {
        shiftIds: [101],
        jobIds: [91],
        assignments: [
          {
            id: 44,
            label: "D",
            name: "Day Shift",
            shiftId: 101,
            jobId: 91,
            focusAreaId: 12,
            defaultStartTime: "07:00:00",
            defaultEndTime: "15:00:00",
          },
        ],
        customStartTime: "07:00:00|16:00:00",
        customEndTime: "16:30:00|00:00:00",
      },
    );

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      startDate: "2026-04-18",
      endDate: "2026-04-24",
    });

    expect(entries[0]?.presentation.startTime).toBe("07:00:00");
    expect(entries[0]?.presentation.endTime).toBe("16:30:00");
    expect(entries[0]?.presentation.segments).toEqual([
      expect.objectContaining({
        shiftId: 101,
        jobId: 91,
        startTime: "07:00:00",
        endTime: "16:30:00",
      }),
    ]);
  });

  it("adds job names to schedule segments when published job ids are present", async () => {
    const serviceClient = createServiceClientForSchedule(
      {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        first_name: "Nic",
        last_name: "Kosmas",
        org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      },
      {
        jobIds: [91],
        jobs: [{ id: 91, name: "Mentor", color: "#fef3c7" }],
      },
    );

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      startDate: "2026-04-18",
      endDate: "2026-04-24",
    });

    expect(entries[0]?.state.segments.map((segment) => segment.jobId)).toEqual([91]);
    expect(entries[0]?.presentation.segments[0]).toMatchObject({
      jobId: 91,
      jobName: "Mentor",
      jobColor: "#fef3c7",
    });
  });

  it("includes duration metadata for shiftless mobile schedule jobs", async () => {
    const serviceClient = createServiceClientForSchedule(
      {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        first_name: "Nic",
        last_name: "Kosmas",
        org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      },
      {
        shiftIds: [null],
        jobIds: [91],
        assignments: [
          {
            id: 44,
            label: "ADM",
            name: "Admin",
            shiftId: null,
            jobId: 91,
            focusAreaId: null,
            defaultStartTime: null,
            defaultEndTime: null,
          },
        ],
        jobs: [
          {
            id: 91,
            name: "Admin",
            defaultDurationHours: 2,
            defaultDurationMinutes: 30,
          },
        ],
      },
    );

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      startDate: "2026-04-18",
      endDate: "2026-04-24",
    });

    expect(entries[0]?.presentation.segments[0]).toMatchObject({
      shiftId: null,
      jobId: 91,
      startTime: null,
      endTime: null,
      defaultDurationHours: 2,
      defaultDurationMinutes: 30,
    });
  });

  it("normalizes mobile job seniority by role and certification order", async () => {
    const serviceClient = createServiceClientForSchedule(
      {
        id: "196d610f-2283-486c-a9e0-197852969a31",
        first_name: "Nic",
        last_name: "Kosmas",
        org_id: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
        seniority: 4,
        avatar_color: 19,
      },
      {
        assignmentIds: [44, 45],
        shiftIds: [101, 101],
        jobIds: [91, 92],
        assignments: [
          {
            id: 44,
            label: "D",
            name: "Day Shift",
            shiftId: 101,
            jobId: 91,
            focusAreaId: 12,
            defaultStartTime: "07:00:00",
            defaultEndTime: "15:00:00",
          },
          {
            id: 45,
            label: "D",
            name: "Day Shift",
            shiftId: 101,
            jobId: 92,
            focusAreaId: 12,
            defaultStartTime: "07:00:00",
            defaultEndTime: "15:00:00",
          },
        ],
        jobs: [
          {
            id: 91,
            name: "Nurse",
            sortOrder: 20,
            eligibleRoleIds: [7],
          },
          {
            id: 92,
            name: "Supervisor",
            sortOrder: 1,
            requiredCertificationIds: [3],
          },
        ],
        organizationRoles: [{ id: 7, name: "Nurse", sortOrder: 3 }],
        certifications: [{ id: 3, name: "Supervisor", sortOrder: 0 }],
      },
    );

    const entries = await fetchMobileScheduleEntries(serviceClient as never, {
      orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      startDate: "2026-04-18",
      endDate: "2026-04-24",
    });

    expect(entries[0]?.employeeSeniority).toBe(4);
    expect(entries[0]?.employeeAvatarColor).toBe(19);
    expect(entries[0]?.presentation.segments).toEqual([
      expect.objectContaining({
        jobId: 91,
        jobName: "Nurse",
        jobSortOrder: 0,
      }),
      expect.objectContaining({
        jobId: 92,
        jobName: "Supervisor",
        jobSortOrder: 1,
      }),
    ]);
  });
});

describe("fetchMobileShiftRequests", () => {
  it("leaves out a request whose target the viewer must not see", async () => {
    const base = createServiceClientForShiftRequests();
    // The hidden person's staff record is the request's target.
    const staffLookup = createThenableQuery({
      data: [{ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }],
      error: null,
    });
    const serviceClient = {
      from: vi.fn((table: string) => (table === "employees" ? staffLookup : base.from(table))),
    };
    const input = { orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90" };

    expect(await fetchMobileShiftRequests(serviceClient as never, input)).toHaveLength(1);
    expect(
      await fetchMobileShiftRequests(serviceClient as never, {
        ...input,
        hiddenUserIds: ["qa-person"],
      }),
    ).toEqual([]);
    expect(staffLookup.in).toHaveBeenCalledWith("user_id", ["qa-person"]);
  });

  it("returns mobile request segments with job names and focus area labels", async () => {
    const serviceClient = createServiceClientForShiftRequests();

    const requests = await fetchMobileShiftRequests(serviceClient as never, {
      orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
    });

    expect(requests).toEqual([
      expect.objectContaining({
        id: "196d610f-2283-486c-a9e0-197852969a31",
        requesterName: "Sarah Jenkins",
        requesterAvatarColor: 4,
        targetName: "Nic Kosmas",
        targetAvatarColor: null,
        requesterPresentation: expect.objectContaining({
          segments: [
            expect.objectContaining({
              shiftId: 101,
              jobId: 91,
              label: "D",
              shiftName: "Day Shift",
              jobName: "Nurse",
              jobColor: "#EFF6FF",
              startTime: "07:15:00",
              endTime: "15:45:00",
              displayFocusAreaName: "Skilled Nursing",
            }),
          ],
        }),
        targetPresentation: expect.objectContaining({
          segments: [
            expect.objectContaining({
              shiftId: 102,
              jobId: 92,
              label: "E",
              shiftName: "Evening Shift",
              jobName: "Mentor",
              jobColor: "#EFF6FF",
              startTime: "15:30:00",
              endTime: "23:30:00",
              displayFocusAreaName: "Skilled Nursing",
              isMentored: true,
            }),
          ],
        }),
      }),
    ]);
  });

  it("includes open pickup requests when filtering for a linked employee", async () => {
    const serviceClient = createServiceClientForShiftRequests();

    await fetchMobileShiftRequests(serviceClient as never, {
      orgId: "b7c335a0-6218-4f4e-9a82-1d5f7c8e2b90",
      employeeId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      includeOpenPickupRequests: true,
    });

    expect(serviceClient.requestsQuery.or).toHaveBeenCalledWith(
      "requester_emp_id.eq.bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb,target_emp_id.eq.bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb,and(status.eq.open,type.eq.pickup)",
    );
  });
});

describe("fetchMobileOpenShifts", () => {
  it("hides published coverage gaps that the linked employee is not qualified to cover", async () => {
    const serviceClient = createServiceClientForOpenShifts();

    const openShifts = await fetchMobileOpenShifts(serviceClient as never, {
      orgId: "org-1",
      employee: {
        certificationId: null,
        focusAreaIds: [12],
        roleIds: [],
      } as never,
      startDate: "2026-04-16",
      endDate: "2026-04-16",
      timeZone: "America/Los_Angeles",
    });

    expect(openShifts).toEqual([]);
  });

  it("keeps manager-visible coverage gaps but marks them unavailable for the linked employee", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T18:00:00.000Z"));

    try {
      const serviceClient = createServiceClientForOpenShifts();

      const openShifts = await fetchMobileOpenShifts(serviceClient as never, {
        orgId: "org-1",
        employee: {
          id: "196d610f-2283-486c-a9e0-197852969a31",
          certificationId: null,
          focusAreaIds: [12],
          roleIds: [],
        } as never,
        showAll: true,
        startDate: "2026-04-16",
        endDate: "2026-04-16",
        timeZone: "America/Los_Angeles",
      });

      expect(openShifts).toHaveLength(1);
      expect(openShifts[0]).toMatchObject({
        id: expect.stringMatching(/^coverage_gap_12_.+_2026-04-16$/),
        canVolunteer: false,
        volunteerBlockReason: "You do not meet the eligibility requirements for this shift.",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens a published added open shift where no weekly requirement asks for staff", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T18:00:00.000Z"));
    const need = {
      focus_area_id: 12,
      shift_id: 101,
      job_id: 91,
      date: "2026-04-16",
      needed: 1,
      draft_needed: null,
    };
    const ask = (staffingNeeds: unknown[], includeDrafts?: boolean) =>
      fetchMobileOpenShifts(
        createServiceClientForOpenShifts({ minStaff: 0, staffingNeeds }) as never,
        {
          orgId: "org-1",
          showAll: true,
          includeDrafts,
          startDate: "2026-04-16",
          endDate: "2026-04-16",
          timeZone: "America/Los_Angeles",
        },
      );

    try {
      expect(await ask([])).toEqual([]);
      expect(await ask([need])).toMatchObject([
        { id: expect.stringMatching(/^coverage_gap_12_.+_2026-04-16$/) },
      ]);
      // A need nobody has published yet waits for the draft's viewers.
      const drafted = { ...need, needed: null, draft_needed: 2 };
      expect(await ask([drafted], false)).toEqual([]);
      expect(await ask([drafted], true)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers no gap only a shift without a job could fill while they're off", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T18:00:00.000Z"));

    try {
      const serviceClient = createServiceClientForOpenShifts({ shiftsWithoutJobOff: true });

      const openShifts = await fetchMobileOpenShifts(serviceClient as never, {
        orgId: "org-1",
        employee: {
          id: "196d610f-2283-486c-a9e0-197852969a31",
          certificationId: null,
          focusAreaIds: [12],
          roleIds: [],
        } as never,
        showAll: true,
        startDate: "2026-04-16",
        endDate: "2026-04-16",
        timeZone: "America/Los_Angeles",
      });

      expect(openShifts).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers no gap for an archived job", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T18:00:00.000Z"));

    try {
      const serviceClient = createServiceClientForOpenShifts({ jobArchived: true });

      const openShifts = await fetchMobileOpenShifts(serviceClient as never, {
        orgId: "org-1",
        employee: {
          id: "196d610f-2283-486c-a9e0-197852969a31",
          certificationId: null,
          focusAreaIds: [12],
          roleIds: [],
        } as never,
        showAll: true,
        startDate: "2026-04-16",
        endDate: "2026-04-16",
        timeZone: "America/Los_Angeles",
      });

      expect(openShifts).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps an archived job's shifts resolvable for staff hours, but plans no new work on it", async () => {
    const context = await fetchMobileOpenShiftContext(
      createServiceClientForOpenShifts({ jobArchived: true }) as never,
      "org-1",
    );

    expect(context.jobs).toEqual([]);
    expect(context.assignments).toEqual([]);
    const assignmentId = context.assignmentIdByPair.get("101:91");
    expect(assignmentId).toBeDefined();
    expect(
      context.hoursAssignments.find((assignment) => assignment.id === assignmentId),
    ).toMatchObject({
      shiftId: 101,
      jobId: 91,
    });
  });

  it("keeps coverage gaps visible to other employees until pending volunteers fill every needed slot", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T18:00:00.000Z"));

    try {
      const serviceClient = createServiceClientForOpenShifts({
        minStaff: 2,
        shiftRequests: [createPendingOpenShiftVolunteerRow()],
      });

      const openShifts = await fetchMobileOpenShifts(serviceClient as never, {
        orgId: "org-1",
        employee: {
          id: "another-employee",
          certificationId: null,
          focusAreaIds: [12],
          roleIds: [777],
        } as never,
        startDate: "2026-04-16",
        endDate: "2026-04-16",
        timeZone: "America/Los_Angeles",
      });

      expect(openShifts).toHaveLength(1);
      expect(openShifts[0]).toMatchObject({
        id: expect.stringMatching(/^coverage_gap_12_.+_2026-04-16$/),
        needed: 1,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    { status: "open", target_emp_id: null },
    { status: "pending_approval", target_emp_id: "teammate" },
  ])("doesn't offer a called-off shift's place a second time while it's $status", async (row) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T18:00:00.000Z"));

    try {
      const needed = async (minStaff: number) =>
        (
          await fetchMobileOpenShifts(
            createServiceClientForOpenShifts({
              minStaff,
              shiftRequests: [
                createPendingOpenShiftVolunteerRow({ parent_request_id: "calloff-1", ...row }),
              ],
            }) as never,
            {
              orgId: "org-1",
              employee: {
                id: "another-employee",
                certificationId: null,
                focusAreaIds: [12],
                roleIds: [777],
              } as never,
              startDate: "2026-04-16",
              endDate: "2026-04-16",
              timeZone: "America/Los_Angeles",
            },
          )
        )
          .filter((shift) => shift.id.startsWith("coverage_gap_"))
          .map((shift) => shift.needed);

      expect(await needed(1)).toEqual([]);
      expect(await needed(2)).toEqual([1]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("doesn't offer a called-off job with no area again in the person's other areas", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T18:00:00.000Z"));

    try {
      const offered = async (personAreaIds: number[]) => {
        const calledOff = createPendingOpenShiftVolunteerRow({
          parent_request_id: "calloff-1",
          status: "open",
        });
        const shifts = await fetchMobileOpenShifts(
          createServiceClientForOpenShifts({
            shiftNamesNoArea: true,
            personAreaIds,
            shiftRequests: [
              {
                ...calledOff,
                requester_state: { ...calledOff.requester_state, focusAreaId: null },
              },
            ],
          }) as never,
          {
            orgId: "org-1",
            employee: {
              id: "another-employee",
              certificationId: null,
              focusAreaIds: [12],
              roleIds: [777],
            } as never,
            startDate: "2026-04-16",
            endDate: "2026-04-16",
            timeZone: "America/Los_Angeles",
          },
        );
        return shifts.filter((shift) => shift.id.startsWith("coverage_gap_")).length;
      };

      expect(await offered([99])).toBe(1);
      expect(await offered([99, 12])).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("marks an open shift unavailable to someone absent for the rest of that day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T18:00:00.000Z"));

    try {
      const employeeId = "196d610f-2283-486c-a9e0-197852969a31";
      const serviceClient = createServiceClientForOpenShifts({
        minStaff: 2,
        scheduleCells: [
          {
            id: "cell-1",
            emp_id: employeeId,
            date: "2026-04-16",
            org_id: "org-1",
            focus_area_id: 12,
            version: 1,
            series_id: null,
            from_recurring: false,
            created_by: null,
            updated_by: null,
            created_at: null,
            updated_at: null,
            snapshots: [
              {
                id: "published-snapshot",
                cell_id: "cell-1",
                org_id: "org-1",
                snapshot_kind: "published",
                state_kind: "worked",
                absence_type_id: 5,
                custom_start_time: null,
                custom_end_time: null,
                segments: [
                  {
                    id: "segment-0",
                    snapshot_id: "published-snapshot",
                    org_id: "org-1",
                    position: 0,
                    shift_id: 101,
                    job_id: 91,
                    is_mentored: false,
                  },
                ],
              },
            ],
            employees: { id: employeeId, first_name: "Nic", last_name: "Kosmas", org_id: "org-1" },
          },
        ],
      });

      const openShifts = await fetchMobileOpenShifts(serviceClient as never, {
        orgId: "org-1",
        employee: {
          id: employeeId,
          certificationId: null,
          focusAreaIds: [12],
          roleIds: [777],
        } as never,
        showAll: true,
        startDate: "2026-04-16",
        endDate: "2026-04-16",
        timeZone: "America/Los_Angeles",
      });

      expect(openShifts).toHaveLength(1);
      expect(openShifts[0]).toMatchObject({
        canVolunteer: false,
        volunteerBlockReason: "You are absent for the rest of this day.",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not count pending volunteers from another focus area against a mobile open shift", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T18:00:00.000Z"));

    try {
      const serviceClient = createServiceClientForOpenShifts({
        minStaff: 2,
        shiftRequests: [
          createPendingOpenShiftVolunteerRow({
            requester_state: {
              kind: "worked",
              focusAreaId: 99,
              segments: [
                {
                  shiftId: 101,
                  jobId: 91,
                  position: 0,
                  isMentored: false,
                },
              ],
              absenceTypeId: null,
              customStartTime: null,
              customEndTime: null,
              seriesId: null,
              fromRecurring: false,
            },
          }),
        ],
      });

      const openShifts = await fetchMobileOpenShifts(serviceClient as never, {
        orgId: "org-1",
        employee: {
          id: "another-employee",
          certificationId: null,
          focusAreaIds: [12],
          roleIds: [777],
        } as never,
        startDate: "2026-04-16",
        endDate: "2026-04-16",
        timeZone: "America/Los_Angeles",
      });

      expect(openShifts).toHaveLength(1);
      expect(openShifts[0]).toMatchObject({
        id: expect.stringMatching(/^coverage_gap_12_.+_2026-04-16$/),
        needed: 2,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("hides coverage gaps from other employees once pending volunteers fill the remaining slots", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T18:00:00.000Z"));

    try {
      const serviceClient = createServiceClientForOpenShifts({
        shiftRequests: [createPendingOpenShiftVolunteerRow()],
      });

      const openShifts = await fetchMobileOpenShifts(serviceClient as never, {
        orgId: "org-1",
        employee: {
          id: "another-employee",
          certificationId: null,
          focusAreaIds: [12],
          roleIds: [777],
        } as never,
        startDate: "2026-04-16",
        endDate: "2026-04-16",
        timeZone: "America/Los_Angeles",
      });

      expect(openShifts).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("hides coverage gaps from the employee with their own pending volunteer request", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T18:00:00.000Z"));

    try {
      const serviceClient = createServiceClientForOpenShifts({
        minStaff: 2,
        shiftRequests: [createPendingOpenShiftVolunteerRow()],
      });

      const openShifts = await fetchMobileOpenShifts(serviceClient as never, {
        orgId: "org-1",
        employee: {
          id: "196d610f-2283-486c-a9e0-197852969a31",
          certificationId: null,
          focusAreaIds: [12],
          roleIds: [777],
        } as never,
        startDate: "2026-04-16",
        endDate: "2026-04-16",
        timeZone: "America/Los_Angeles",
      });

      expect(openShifts).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("hides published coverage gaps once their resolved start time has passed", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-16T15:00:00.000Z"));

    try {
      const serviceClient = createServiceClientForOpenShifts();

      const openShifts = await fetchMobileOpenShifts(serviceClient as never, {
        orgId: "org-1",
        employee: {
          certificationId: null,
          focusAreaIds: [12],
          roleIds: [777],
        } as never,
        startDate: "2026-04-16",
        endDate: "2026-04-16",
        timeZone: "America/Los_Angeles",
      });

      expect(openShifts).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("fetchPublishedCoverageSnapshots", () => {
  const publishedCell = {
    id: "cell-1",
    emp_id: "196d610f-2283-486c-a9e0-197852969a31",
    date: "2026-04-16",
    org_id: "org-1",
    focus_area_id: 12,
    version: 1,
    series_id: null,
    from_recurring: false,
    created_by: null,
    updated_by: null,
    created_at: null,
    updated_at: null,
    snapshots: [
      {
        id: "published-snapshot",
        cell_id: "cell-1",
        org_id: "org-1",
        snapshot_kind: "published",
        state_kind: "worked",
        absence_type_id: null,
        custom_start_time: null,
        custom_end_time: null,
        segments: [
          {
            id: "segment-0",
            snapshot_id: "published-snapshot",
            org_id: "org-1",
            position: 0,
            shift_id: 101,
            job_id: 91,
            is_mentored: false,
          },
        ],
      },
    ],
    employees: {
      id: "196d610f-2283-486c-a9e0-197852969a31",
      first_name: "Nic",
      last_name: "Kosmas",
      org_id: "org-1",
    },
  };

  it("reads a 90-day range once, and no shift requests", async () => {
    const client = createServiceClientForOpenShifts({ scheduleCells: [publishedCell] });

    const snapshots = await fetchPublishedCoverageSnapshots(client as never, {
      orgId: "org-1",
      startDate: "2026-04-01",
      endDate: "2026-06-29",
    });

    const tablesRead = client.from.mock.calls.map(([table]) => table);
    for (const table of ["coverage_requirements", "publish_history"]) {
      expect(tablesRead.filter((read) => read === table)).toHaveLength(1);
    }
    expect(tablesRead).not.toContain("shift_requests");
    expect(client.rpc.mock.calls.map(([fn]) => fn).sort()).toEqual([
      "day_staffing_needs_in_range",
      "team_schedule_in_range",
    ]);
    expect(snapshots.map((snapshot) => snapshot.date.getDate())).toEqual([16]);
    expect(snapshots[0].status).toMatchObject({ required: 1, actual: 1, isMet: true });
  });

  it("pages the added open shifts past the response cap", async () => {
    const client = createServiceClientForOpenShifts({ scheduleCells: [publishedCell] });
    const needs = Array.from({ length: 1200 }, () => ({
      focus_area_id: 12,
      shift_id: 101,
      job_id: 91,
      date: "2026-05-01",
      needed: 1,
      draft_needed: null,
    }));
    const ranges: Array<[number, number]> = [];
    client.rpc.mockImplementation((fn: string) => {
      if (fn === "team_schedule_in_range") {
        return createThenableQuery({ data: { shifts: [], staff: [] }, error: null }) as never;
      }
      const chain = createThenableQuery({ data: [], error: null });
      chain.range.mockImplementation(((from: number, to: number) => {
        ranges.push([from, to]);
        return Promise.resolve({
          data: needs.slice(from, Math.min(to + 1, from + 1000)),
          error: null,
        });
      }) as never);
      return chain;
    });

    await fetchPublishedCoverageSnapshots(client as never, {
      orgId: "org-1",
      startDate: "2026-04-01",
      endDate: "2026-06-29",
    });

    expect(ranges).toEqual([
      [0, 499],
      [500, 999],
      [1000, 1499],
    ]);
  });
});

describe("fetchMobileCoverageSummary", () => {
  // Regression test for the web-vs-mobile dashboard divergence: web's
  // dashboard counts an admin's unpublished DRAFT edits toward coverage
  // (apps/web/src/lib/schedule-cells.ts's `isScheduler ? (draft ?? published)
  // : published`), but mobile's coverage engine used to be strictly
  // published-only, so a gap filled only by a draft edit still showed as
  // open on mobile while web showed it filled. buildMobileCoverageEngineInputs
  // now fetches via fetchMobileEffectiveScheduleRows (draft-preferred),
  // matching web.
  it("counts a draft-only schedule cell (no published snapshot) toward coverage totals", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T18:00:00.000Z"));

    try {
      const draftOnlyScheduleCell = {
        id: "cell-1",
        emp_id: "196d610f-2283-486c-a9e0-197852969a31",
        date: "2026-04-16",
        org_id: "org-1",
        focus_area_id: 12,
        version: 1,
        series_id: null,
        from_recurring: false,
        created_by: null,
        updated_by: null,
        created_at: null,
        updated_at: null,
        snapshots: [
          {
            id: "draft-snapshot",
            cell_id: "cell-1",
            org_id: "org-1",
            snapshot_kind: "draft",
            state_kind: "worked",
            absence_type_id: null,
            custom_start_time: null,
            custom_end_time: null,
            segments: [
              {
                id: "segment-0",
                snapshot_id: "draft-snapshot",
                org_id: "org-1",
                position: 0,
                shift_id: 101,
                job_id: 91,
                is_mentored: false,
              },
            ],
          },
        ],
        employees: {
          id: "196d610f-2283-486c-a9e0-197852969a31",
          first_name: "Nic",
          last_name: "Kosmas",
          org_id: "org-1",
        },
      };
      const serviceClient = createServiceClientForOpenShifts({
        scheduleCells: [draftOnlyScheduleCell],
      });

      const summary = await fetchMobileCoverageSummary(serviceClient as never, {
        orgId: "org-1",
        showAll: true,
        startDate: "2026-04-16",
        endDate: "2026-04-16",
        timeZone: "America/Los_Angeles",
      });

      expect(summary.totals).toEqual({ totalRequired: 1, totalFilled: 1, pct: 100, openSlots: 0 });
      expect(summary.openShifts).toEqual([]);
      // The per-day grid rides on the same snapshots as the totals.
      expect(summary.dailyByFocusArea.get(summary.byFocusArea[0].focusAreaId)).toEqual([
        { dateKey: "2026-04-16", filledCount: 1, requiredCount: 1, status: "green" },
      ]);

      // Someone who can't edit shifts reads published cells only, as on web.
      const published = await fetchMobileCoverageSummary(serviceClient as never, {
        orgId: "org-1",
        showAll: true,
        startDate: "2026-04-16",
        endDate: "2026-04-16",
        timeZone: "America/Los_Angeles",
        includeDrafts: false,
      });
      expect(published.totals).toEqual({ totalRequired: 1, totalFilled: 0, pct: 0, openSlots: 1 });
      expect(published.scheduleRows).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports the same slot as an open gap when there is no draft or published snapshot at all", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T18:00:00.000Z"));

    try {
      const serviceClient = createServiceClientForOpenShifts();

      const summary = await fetchMobileCoverageSummary(serviceClient as never, {
        orgId: "org-1",
        showAll: true,
        startDate: "2026-04-16",
        endDate: "2026-04-16",
        timeZone: "America/Los_Angeles",
      });

      expect(summary.totals).toEqual({ totalRequired: 1, totalFilled: 0, pct: 0, openSlots: 1 });
      expect(summary.openShifts).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says how much of the period is published", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T18:00:00.000Z"));

    try {
      const summarize = (startDate: string, endDate: string, publishHistory?: unknown[]) =>
        fetchMobileCoverageSummary(createServiceClientForOpenShifts({ publishHistory }) as never, {
          orgId: "org-1",
          showAll: true,
          startDate,
          endDate,
          timeZone: "America/Los_Angeles",
        });

      expect((await summarize("2026-04-16", "2026-04-16")).publishedWindow).toBe("published");
      expect((await summarize("2026-04-16", "2026-04-17")).publishedWindow).toBe("partial");

      // Nothing published: the engine measures no dates and its totals read
      // 100%, which is why the window has to travel with them.
      const unpublished = await summarize("2026-04-16", "2026-04-16", []);
      expect(unpublished.publishedWindow).toBe("unpublished");
      expect(unpublished.totals.pct).toBe(100);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("findPublishedChangeForCell", () => {
  type History = Parameters<typeof indexPublishedChangesByCell>[0];
  type Change = History[number]["changes"][number];

  function change(empId: string, date: string, kind: Change["kind"]): Change {
    return { empId, date, kind, fromState: null, toState: null };
  }

  // The scan the index replaced, kept as the reference the index must match.
  function scanForCell(history: History, empId: string, date: string) {
    for (let entryIndex = 0; entryIndex < history.length; entryIndex += 1) {
      const entry = history[entryIndex]!;
      const found = entry.changes.find((c) => c.empId === empId && c.date === date);
      if (found) {
        const isNewAddition =
          found.kind === "new" &&
          history
            .slice(entryIndex + 1)
            .some((older) => older.startDate <= date && older.endDate >= date);
        return {
          ...found,
          isNewAddition,
          publishedAt: entry.publishedAt,
          publishedByName: entry.publishedByName,
        };
      }
    }
    return null;
  }

  const history: History = [
    {
      startDate: "2026-04-20",
      endDate: "2026-04-26",
      publishedAt: "2026-04-19T18:00:00.000Z",
      publishedByName: null,
      changes: [
        change("a", "2026-04-20", "modified"),
        change("b", "2026-04-21", "new"),
        change("a", "2026-04-20", "deleted"),
      ],
    },
    {
      startDate: "2026-04-13",
      endDate: "2026-04-26",
      publishedAt: "2026-04-12T18:00:00.000Z",
      publishedByName: null,
      changes: [
        change("a", "2026-04-20", "new"),
        change("b", "2026-04-14", "new"),
        change("c", "2026-04-22", "deleted"),
      ],
    },
    {
      startDate: "2026-04-06",
      endDate: "2026-04-12",
      publishedAt: "2026-04-05T18:00:00.000Z",
      publishedByName: null,
      changes: [change("b", "2026-04-14", "modified")],
    },
  ];

  it("returns the same change as scanning every publish, for every cell", () => {
    const index = indexPublishedChangesByCell(history);
    const cells = [
      ["a", "2026-04-20"],
      ["b", "2026-04-21"],
      ["b", "2026-04-14"],
      ["c", "2026-04-22"],
      ["d", "2026-04-20"],
    ] as const;

    for (const [empId, date] of cells) {
      expect(findPublishedChangeForCell(history, index, empId, date)).toEqual(
        scanForCell(history, empId, date),
      );
    }
    expect(findPublishedChangeForCell(history, index, "b", "2026-04-21")?.isNewAddition).toBe(true);
    expect(findPublishedChangeForCell(history, index, "a", "2026-04-20")?.kind).toBe("modified");
  });
});
