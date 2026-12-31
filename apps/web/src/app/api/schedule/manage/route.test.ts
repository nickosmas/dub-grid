import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_SERIES_OCCURRENCES } from "@/lib/constants";

const requireOrgPermissions = vi.fn();
const userRpc = vi.fn();
const serviceFrom = vi.fn();
const serviceRpc = vi.fn();
const resolveEffectiveOrgId = vi.fn();

/** Answers the cell-snapshot lookup that gates indicator writes. */
function stubCellSnapshot(stateKind: "worked" | "absence" | "deleted" | null) {
  serviceRpc.mockImplementation(async (fn: string, args: Record<string, unknown>) => {
    if (fn !== "get_schedule_cell_snapshot_payload") return { data: null, error: null };
    // Only the draft is answered, which is the snapshot the guard prefers.
    if (args.p_snapshot_kind !== "draft" || stateKind == null) return { data: [], error: null };
    return { data: [{ state_kind: stateKind, shift_ids: [1], job_ids: [1] }], error: null };
  });
}

/**
 * Records the writes clearScheduleNotesForCells makes, so a test can assert
 * which cells were cleared without standing up a real query builder.
 */
/** Serves a series' cells the way PostgREST does: windowed, and capped at max_rows. */
function stubSeriesCells(cells: Array<{ emp_id: string; date: string; snapshots?: unknown[] }>) {
  const MAX_ROWS = 1_000;
  const previousFrom = serviceFrom.getMockImplementation()!;
  serviceFrom.mockImplementation((table: string) => {
    if (table !== "schedule_cells") return previousFrom(table);
    let inRange = cells;
    const query = {
      select: () => query,
      eq: () => query,
      gte: (_column: string, date: string) => {
        inRange = inRange.filter((cell) => cell.date >= date);
        return query;
      },
      lte: (_column: string, date: string) => {
        inRange = inRange.filter((cell) => cell.date <= date);
        return query;
      },
      order: () => query,
      range: async (from: number, to: number) => ({
        data: inRange.slice(from, Math.min(to + 1, from + MAX_ROWS)),
        error: null,
      }),
    };
    return query;
  });
}

/**
 * Records the note writes a request makes, filters included, so a test can
 * assert which notes were touched without a real query builder.
 */
/** A stored note's status, as the route reads it before saving or deleting. */
function noteStatusRead(status: "published" | "draft" | "draft_deleted" | null) {
  const builder = {
    eq: () => builder,
    is: () => builder,
    maybeSingle: async () => ({ data: status ? { status } : null, error: null }),
  };
  return () => builder;
}

function captureNoteClearing(
  storedStatus: "published" | "draft" | "draft_deleted" | null = "published",
) {
  const deleted: Array<Record<string, unknown>> = [];
  const softDeleted: Array<Record<string, unknown>> = [];

  function chain(record: Record<string, unknown>, sink: Array<Record<string, unknown>>) {
    const builder = {
      eq(column: string, value: unknown) {
        record[column] = value;
        return builder;
      },
      is(column: string, value: null) {
        record[column] = value;
        return builder;
      },
      then(resolve: (value: { error: null }) => unknown) {
        sink.push(record);
        return Promise.resolve({ error: null } as const).then(resolve);
      },
    };
    return builder;
  }

  serviceFrom.mockImplementation((table: string) =>
    table === "schedule_notes"
      ? {
          select: noteStatusRead(storedStatus),
          delete: () => chain({}, deleted),
          update: (payload: Record<string, unknown>) => chain({ ...payload }, softDeleted),
        }
      : { insert: vi.fn(async () => ({ error: null })) },
  );

  return { deleted, softDeleted };
}

const fetchHiddenStaffIds = vi.fn(async (..._args: unknown[]) => new Set<string>());

vi.mock("@/app/api/shared/permissions", () => ({
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
  fetchHiddenStaffIds: (...args: unknown[]) => fetchHiddenStaffIds(...args),
  // The sandbox redirect resolves the effective org before permission checks;
  // defaults to a pass-through (see beforeEach) so most tests can use the
  // body orgId unchanged. Tests exercising the sandbox redirect itself
  // override this per-test.
  resolveEffectiveOrgId: (...args: unknown[]) => resolveEffectiveOrgId(...args),
}));

vi.mock("@/lib/csrf", () => ({
  validateCsrfOrigin: () => null,
}));

vi.mock("@/lib/api-auth", () => ({
  requireAuthenticatedUser: async () => ({ user: { id: "actor-user" } }),
}));

vi.mock("@/app/api/shared/schedule", () => ({
  fetchAssignmentIdByPairMap: vi.fn(),
  fetchAssignmentIdAndLabelMaps: vi.fn(async () => ({
    assignmentIdByPair: new Map(),
    assignmentLabelMap: new Map(),
    // Shift 1 is a day, shift 3 a night into the next morning.
    timeRangesOf: ({ segments }: { segments: { shiftId: number | null }[] }) =>
      segments.map(({ shiftId }) =>
        shiftId === 3 ? { start: "23:00", end: "07:30" } : { start: "07:00", end: "15:30" },
      ),
  })),
}));

// Before every date the recurring-fill tests use, unless a test moves it.
const fetchOrgToday = vi.fn(async (..._args: unknown[]) => "2026-08-01");
vi.mock("@/features/employees/server/org-today", () => ({
  fetchOrgClock: async (...args: unknown[]) => ({
    todayKey: await fetchOrgToday(...args),
    timeZone: "America/Los_Angeles",
  }),
}));

import { fetchAssignmentIdByPairMap } from "@/app/api/shared/schedule";
const dispatchNotificationEvent = vi.hoisted(() => vi.fn());
vi.mock("@/features/notifications/server/events", () => ({ dispatchNotificationEvent }));

import { POST } from "./route";

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/schedule/manage", {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/schedule/manage", () => {
  const seriesRequest = {
    action: "createShiftSeries",
    orgId: "11111111-1111-4111-8111-111111111111",
    employeeId: "22222222-2222-4222-8222-222222222222",
    input: { kind: "absence", segments: [], absenceTypeId: 7 },
    shiftLabel: "Vacation",
    frequency: "daily",
    daysOfWeek: null,
    startDate: "2026-09-23",
    endDate: null,
    maxOccurrences: null,
  };

  function seriesEndDate(days: number) {
    return new Date(Date.parse(seriesRequest.startDate) + days * 86_400_000)
      .toISOString()
      .slice(0, 10);
  }

  it.each([
    { maxOccurrences: MAX_SERIES_OCCURRENCES + 1 },
    { maxOccurrences: 100_000, endDate: "2099-12-31" },
    { endDate: seriesEndDate(MAX_SERIES_OCCURRENCES * 14 + 1) },
    { endDate: seriesEndDate(-1) },
    { maxOccurrences: 0 },
    { maxOccurrences: -1 },
  ])("rejects invalid series bounds before permissions or writes: %j", async (bounds) => {
    const response = await POST(makeRequest({ ...seriesRequest, ...bounds }));
    expect(response.status).toBe(400);
    expect(requireOrgPermissions).not.toHaveBeenCalled();
    expect(userRpc).not.toHaveBeenCalled();
  });

  it.each([
    { maxOccurrences: MAX_SERIES_OCCURRENCES },
    { maxOccurrences: 1 },
    { endDate: seriesEndDate(0) },
    { frequency: "biweekly", endDate: seriesEndDate(MAX_SERIES_OCCURRENCES * 14) },
    {},
  ])("accepts supported series bounds: %j", async (bounds) => {
    const request = { ...seriesRequest, ...bounds };
    const response = await POST(makeRequest(request));
    expect(response.status).toBe(200);
    expect(userRpc).toHaveBeenCalledWith(
      "create_shift_series",
      expect.objectContaining({
        p_start_date: request.startDate,
        p_end_date: request.endDate,
        p_max_occurrences: request.maxOccurrences,
      }),
    );
  });

  it("passes the keep-existing choice and the origin day to the series RPC", async () => {
    const response = await POST(
      makeRequest({ ...seriesRequest, keepExisting: true, originDate: "2026-09-23" }),
    );
    expect(response.status).toBe(200);
    expect(userRpc).toHaveBeenCalledWith(
      "create_shift_series",
      expect.objectContaining({ p_keep_existing: true, p_origin_date: "2026-09-23" }),
    );
  });

  it("overwrites by default when no keep-existing choice is sent", async () => {
    const response = await POST(makeRequest(seriesRequest));
    expect(response.status).toBe(200);
    expect(userRpc).toHaveBeenCalledWith(
      "create_shift_series",
      expect.objectContaining({ p_keep_existing: false, p_origin_date: null }),
    );
  });

  beforeEach(() => {
    vi.clearAllMocks();
    serviceRpc.mockResolvedValue({ data: null, error: null });
    userRpc.mockResolvedValue({ data: 0, error: null });
    resolveEffectiveOrgId.mockImplementation((_req, _userId, orgId) => Promise.resolve(orgId));
    requireOrgPermissions.mockImplementation(async (_req, orgId) => ({
      userClient: { rpc: userRpc, from: serviceFrom },
      serviceClient: { from: serviceFrom, rpc: serviceRpc },
      actor: { id: "actor-user" },
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
      orgId,
      permissions: { canEditShifts: true },
    }));
  });

  it("delegates importPreviousSchedule to the SQL RPC and returns per-row outcomes", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const firstEmployeeId = "22222222-2222-4222-8222-222222222222";
    const secondEmployeeId = "33333333-3333-4333-8333-333333333333";

    userRpc.mockResolvedValueOnce({
      data: [
        {
          emp_id: firstEmployeeId,
          source_date: "2026-06-14",
          target_date: "2026-06-28",
          outcome: "imported",
          reason: null,
        },
        {
          emp_id: secondEmployeeId,
          source_date: "2026-06-15",
          target_date: "2026-06-29",
          outcome: "skipped",
          reason: "employee_inactive",
        },
      ],
      error: null,
    });

    const response = await POST(
      makeRequest({
        action: "importPreviousSchedule",
        orgId,
        sourceStartDate: "2026-06-14",
        sourceEndDate: "2026-06-27",
        targetStartDate: "2026-06-28",
        targetEndDate: "2026-07-11",
        dryRun: false,
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      outcomes: [
        {
          employeeId: firstEmployeeId,
          sourceDate: "2026-06-14",
          targetDate: "2026-06-28",
          outcome: "imported",
          reason: null,
        },
        {
          employeeId: secondEmployeeId,
          sourceDate: "2026-06-15",
          targetDate: "2026-06-29",
          outcome: "skipped",
          reason: "employee_inactive",
        },
      ],
    });
    expect(requireOrgPermissions).toHaveBeenCalledTimes(1);
    expect(userRpc).toHaveBeenCalledTimes(1);
    expect(userRpc).toHaveBeenCalledWith("import_previous_schedule_outcomes", {
      p_org_id: orgId,
      p_source_start: "2026-06-14",
      p_source_end: "2026-06-27",
      p_target_start: "2026-06-28",
      p_target_end: "2026-07-11",
      p_dry_run: false,
    });
  });

  it.each([
    {
      name: "logs an import once, with what it added",
      dryRun: false,
      outcome: "imported",
      logs: 1,
    },
    { name: "logs nothing for a preview", dryRun: true, outcome: "imported", logs: 0 },
    { name: "logs nothing when nothing was imported", dryRun: false, outcome: "skipped", logs: 0 },
  ])("$name", async ({ dryRun, outcome, logs }) => {
    const auditInsert = vi.fn(() => Promise.resolve({ error: null }));
    const previousFrom = serviceFrom.getMockImplementation();
    serviceFrom.mockImplementation((table: string) =>
      table === "audit_log" ? { insert: auditInsert } : previousFrom?.(table),
    );
    userRpc.mockResolvedValueOnce({
      data: [
        {
          emp_id: "22222222-2222-4222-8222-222222222222",
          source_date: "2026-06-14",
          target_date: "2026-06-28",
          outcome,
          reason: null,
        },
      ],
      error: null,
    });

    const response = await POST(
      makeRequest({
        action: "importPreviousSchedule",
        orgId: "11111111-1111-4111-8111-111111111111",
        sourceStartDate: "2026-06-14",
        sourceEndDate: "2026-06-27",
        targetStartDate: "2026-06-28",
        targetEndDate: "2026-07-11",
        dryRun,
      }),
    );

    expect(response.status).toBe(200);
    expect(auditInsert).toHaveBeenCalledTimes(logs);
    if (logs > 0) {
      expect(auditInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "schedule.imported",
          details: expect.objectContaining({
            startDate: "2026-06-28",
            endDate: "2026-07-11",
            importedCount: 1,
          }),
        }),
      );
    }
  });

  it("passes the dryRun flag through to the RPC for the preview path", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";

    userRpc.mockResolvedValueOnce({ data: [], error: null });

    await POST(
      makeRequest({
        action: "importPreviousSchedule",
        orgId,
        sourceStartDate: "2026-06-14",
        sourceEndDate: "2026-06-27",
        targetStartDate: "2026-06-28",
        targetEndDate: "2026-07-11",
        dryRun: true,
      }),
    );

    expect(userRpc).toHaveBeenCalledWith(
      "import_previous_schedule_outcomes",
      expect.objectContaining({ p_dry_run: true }),
    );
  });

  it("upserts a shift against the effective (sandbox-redirected) org, not the raw body org id", async () => {
    const requestedOrgId = "11111111-1111-4111-8111-111111111111";
    const sandboxOrgId = "99999999-9999-4999-8999-999999999999";
    const employeeId = "22222222-2222-4222-8222-222222222222";

    // The top-level sandbox redirect (lines ~497-508 in route.ts) rewrites
    // data.orgId in place before any action-specific handler runs.
    resolveEffectiveOrgId.mockResolvedValue(sandboxOrgId);
    userRpc.mockResolvedValue({ error: null });

    const response = await POST(
      makeRequest({
        action: "upsertShift",
        orgId: requestedOrgId,
        employeeId,
        date: "2026-08-03",
        input: { kind: "absence", segments: [], absenceTypeId: 7 },
      }),
    );

    expect(response.status).toBe(200);
    expect(resolveEffectiveOrgId).toHaveBeenCalledWith(
      expect.anything(),
      "actor-user",
      requestedOrgId,
    );
    expect(requireOrgPermissions).toHaveBeenCalledWith(
      expect.anything(),
      sandboxOrgId,
      expect.any(Function),
      // The caller verified once at the top of the handler is handed down, so
      // requireOrgPermissions does not re-run getUser() over the network.
      expect.objectContaining({ actor: expect.objectContaining({ id: "actor-user" }) }),
    );
    expect(userRpc).toHaveBeenCalledWith(
      "write_schedule_cell_snapshot_with_keys",
      expect.objectContaining({ p_org_id: sandboxOrgId, p_emp_id: employeeId }),
    );
  });

  it("records the cell as it stood before an edit, for the activity log (46h)", async () => {
    userRpc.mockResolvedValue({ error: null });
    serviceRpc.mockImplementation(async (fn: string, args: Record<string, unknown>) => {
      if (fn !== "get_schedule_cell_snapshot_payload" || args.p_snapshot_kind !== "published") {
        return { data: [], error: null };
      }
      return {
        data: [
          {
            version: 4,
            focus_area_id: null,
            series_id: null,
            from_recurring: false,
            state_kind: "worked",
            absence_type_id: null,
            custom_start_time: "08:00",
            custom_end_time: null,
            shift_ids: [3],
            job_ids: [30],
            is_mentored_flags: [false],
          },
        ],
        error: null,
      };
    });
    const auditInsert = vi.fn(() => Promise.resolve({ error: null }));
    const previousFrom = serviceFrom.getMockImplementation();
    serviceFrom.mockImplementation((table: string) =>
      table === "audit_log" ? { insert: auditInsert } : previousFrom?.(table),
    );
    const input = { kind: "absence", segments: [], absenceTypeId: 7 };

    const response = await POST(
      makeRequest({
        action: "upsertShift",
        orgId: "11111111-1111-4111-8111-111111111111",
        employeeId: "22222222-2222-4222-8222-222222222222",
        date: "2026-08-03",
        expectedVersion: 4,
        input,
      }),
    );

    expect(response.status).toBe(200);
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "shift.updated",
        details: {
          input: expect.objectContaining({ kind: "absence", absenceTypeId: 7 }),
          before: {
            kind: "worked",
            segments: [{ shiftId: 3, jobId: 30, position: 0, isMentored: false }],
            focusAreaId: null,
            absenceTypeId: null,
            customStartTime: "08:00",
            customEndTime: null,
            seriesId: null,
            fromRecurring: false,
          },
        },
      }),
    );
  });

  it("keeps a rest-of-day absence when only the times change (item 45)", async () => {
    userRpc.mockResolvedValue({ error: null });
    serviceRpc.mockImplementation(async (fn: string, args: Record<string, unknown>) => {
      if (fn !== "get_schedule_cell_snapshot_payload" || args.p_snapshot_kind !== "draft") {
        return { data: [], error: null };
      }
      return {
        data: [
          {
            version: 2,
            focus_area_id: null,
            series_id: null,
            from_recurring: false,
            state_kind: "worked",
            absence_type_id: 7,
            shift_ids: [3],
            job_ids: [30],
            is_mentored_flags: [false],
          },
        ],
        error: null,
      };
    });

    const response = await POST(
      makeRequest({
        action: "upsertShiftTimes",
        orgId: "11111111-1111-4111-8111-111111111111",
        employeeId: "22222222-2222-4222-8222-222222222222",
        date: "2026-08-03",
        customStartTime: "07:00",
        customEndTime: "11:00",
      }),
    );

    expect(response.status).toBe(200);
    expect(userRpc).toHaveBeenCalledWith(
      "write_schedule_cell_snapshot",
      expect.objectContaining({ p_state_kind: "worked", p_absence_type_id: 7 }),
    );
  });

  it("saves a worked shift with an absence for the rest of the day (item 45)", async () => {
    userRpc.mockResolvedValue({ error: null });

    const response = await POST(
      makeRequest({
        action: "upsertShift",
        orgId: "11111111-1111-4111-8111-111111111111",
        employeeId: "22222222-2222-4222-8222-222222222222",
        date: "2026-08-03",
        input: {
          kind: "worked",
          segments: [{ shiftId: 3, jobId: 30, position: 0 }],
          absenceTypeId: 7,
          customStartTime: "07:00",
          customEndTime: "11:00",
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(userRpc).toHaveBeenCalledWith(
      "write_schedule_cell_snapshot_with_keys",
      expect.objectContaining({
        p_state_kind: "worked",
        p_shift_ids: [3],
        p_job_ids: [30],
        p_absence_type_id: 7,
        p_custom_start_time: "07:00",
        p_custom_end_time: "11:00",
      }),
    );
  });

  it("saves the time an absence beside a shift covers (item 50b)", async () => {
    userRpc.mockResolvedValue({ error: null });

    const response = await POST(
      makeRequest({
        action: "upsertShift",
        orgId: "11111111-1111-4111-8111-111111111111",
        employeeId: "22222222-2222-4222-8222-222222222222",
        date: "2026-08-03",
        input: {
          kind: "worked",
          segments: [{ shiftId: 3, jobId: 30, position: 0 }],
          absenceTypeId: 7,
          customStartTime: "11:00",
          customEndTime: "15:00",
          absenceStartTime: "07:00",
          absenceEndTime: "11:00",
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(userRpc).toHaveBeenCalledWith(
      "write_schedule_cell_snapshot_with_keys",
      expect.objectContaining({ p_absence_start_time: "07:00", p_absence_end_time: "11:00" }),
    );
  });

  it("leaves a times-only save's absence times for the server to refill (item 50b)", async () => {
    userRpc.mockResolvedValue({ error: null });
    serviceRpc.mockImplementation(async (fn: string, args: Record<string, unknown>) => {
      if (fn !== "get_schedule_cell_snapshot_payload" || args.p_snapshot_kind !== "draft") {
        return { data: [], error: null };
      }
      return {
        data: [
          {
            version: 2,
            focus_area_id: null,
            series_id: null,
            from_recurring: false,
            state_kind: "worked",
            absence_type_id: 7,
            shift_ids: [3],
            job_ids: [30],
            is_mentored_flags: [false],
            custom_start_time: "07:00",
            custom_end_time: "11:00",
            absence_start_time: "11:00",
            absence_end_time: "15:00",
          },
        ],
        error: null,
      };
    });

    const response = await POST(
      makeRequest({
        action: "upsertShiftTimes",
        orgId: "11111111-1111-4111-8111-111111111111",
        employeeId: "22222222-2222-4222-8222-222222222222",
        date: "2026-08-03",
        customStartTime: "07:00",
        customEndTime: "13:00",
      }),
    );

    expect(response.status).toBe(200);
    const [, args] = userRpc.mock.calls.find(([fn]) => fn === "write_schedule_cell_snapshot")!;
    expect(args).toMatchObject({ p_absence_type_id: 7, p_custom_end_time: "13:00" });
    expect(args).not.toHaveProperty("p_absence_start_time");
  });

  it("answers an absence that covers no time with 422 (item 50b)", async () => {
    userRpc.mockResolvedValue({
      error: {
        message: "The absence has to cover some of the shift's time, apart from the time worked",
        code: "23514",
      },
    });

    const response = await POST(
      makeRequest({
        action: "upsertShift",
        orgId: "11111111-1111-4111-8111-111111111111",
        employeeId: "22222222-2222-4222-8222-222222222222",
        date: "2026-08-03",
        input: {
          kind: "worked",
          segments: [{ shiftId: 3, jobId: 30, position: 0 }],
          absenceTypeId: 7,
        },
      }),
    );

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code: "ABSENCE_TIMES" });
  });

  it("answers a new shift without a job, while they're off, with 422 (129)", async () => {
    userRpc.mockResolvedValue({
      error: { message: "Shifts without a job are off for this organization", code: "P0001" },
    });

    const response = await POST(
      makeRequest({
        action: "upsertShift",
        orgId: "11111111-1111-4111-8111-111111111111",
        employeeId: "22222222-2222-4222-8222-222222222222",
        date: "2026-08-03",
        input: { kind: "worked", segments: [{ shiftId: 3, jobId: 43, position: 0 }] },
      }),
    );

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      code: "SHIFT_WITHOUT_JOB_OFF",
      error: expect.stringMatching(/allow them in Settings under Jobs/),
    });
  });

  it("answers an archived job on a cell that doesn't hold it with 422 (130)", async () => {
    userRpc.mockResolvedValue({
      error: {
        message:
          "An archived job stays on the shifts that already have it and can't be added to another",
        code: "P0001",
      },
    });

    const response = await POST(
      makeRequest({
        action: "upsertShift",
        orgId: "11111111-1111-4111-8111-111111111111",
        employeeId: "22222222-2222-4222-8222-222222222222",
        date: "2026-08-03",
        input: { kind: "worked", segments: [{ shiftId: 3, jobId: 44, position: 0 }] },
      }),
    );

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      code: "ARCHIVED_JOB",
      error: expect.stringMatching(/That job is archived/),
    });
  });

  it("drags an absence beside a shift with its times (item 50b)", async () => {
    userRpc.mockResolvedValue({ error: null });

    // The notes clean-up after the move needs more of the service client than
    // this suite mocks; the move itself has already been asked for by then.
    await POST(
      makeRequest({
        action: "moveShift",
        orgId: "11111111-1111-4111-8111-111111111111",
        sourceEmpId: "22222222-2222-4222-8222-222222222222",
        sourceDate: "2026-08-03",
        targetEmpId: "22222222-2222-4222-8222-222222222222",
        targetDate: "2026-08-04",
        input: {
          kind: "worked",
          segments: [{ shiftId: 3, jobId: 30, position: 0 }],
          absenceTypeId: 7,
          customStartTime: "11:00",
          customEndTime: "15:00",
          absenceStartTime: "07:00",
          absenceEndTime: "11:00",
        },
        dragMode: "move",
        targetWasEmpty: true,
      }),
    );

    expect(userRpc).toHaveBeenCalledWith(
      "move_shift",
      expect.objectContaining({ p_absence_start_time: "07:00", p_absence_end_time: "11:00" }),
    );
  });

  it.each(["createShiftSeries", "updateSeriesAllShifts"])(
    "refuses an absence on a repeating shift (%s) before writing",
    async (action) => {
      const response = await POST(
        makeRequest({
          ...seriesRequest,
          action,
          seriesId: "33333333-3333-4333-8333-333333333333",
          input: {
            kind: "worked",
            segments: [{ shiftId: 3, jobId: 30, position: 0 }],
            absenceTypeId: 7,
          },
        }),
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: expect.stringMatching(/absence beside it/),
      });
      expect(userRpc).not.toHaveBeenCalled();
    },
  );

  it("rejects a mismatched org id when the caller has no sandbox and requireOrgPermissions denies it", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const employeeId = "22222222-2222-4222-8222-222222222222";

    requireOrgPermissions.mockResolvedValue({
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    });

    const response = await POST(
      makeRequest({
        action: "upsertShift",
        orgId,
        employeeId,
        date: "2026-08-03",
        input: { kind: "absence", segments: [], absenceTypeId: 7 },
      }),
    );

    expect(response.status).toBe(403);
    expect(userRpc).not.toHaveBeenCalled();
  });

  it.each([
    { name: "says the day was empty", cell: { expectEmpty: true }, version: -1 },
    {
      name: "prefers a version to an empty day",
      cell: { expectEmpty: true, expectedVersion: 4 },
      version: 4,
    },
    { name: "checks nothing when neither is sent", cell: {}, version: null },
  ])("$name when saving a shift (F-318)", async ({ cell, version }) => {
    userRpc.mockResolvedValue({ data: null, error: null });

    await POST(
      makeRequest({
        action: "upsertShift",
        orgId: "11111111-1111-4111-8111-111111111111",
        employeeId: "22222222-2222-4222-8222-222222222222",
        date: "2026-05-10",
        input: { kind: "worked", segments: [{ shiftId: 1, jobId: 2, position: 0 }] },
        ...cell,
      }),
    );

    expect(userRpc).toHaveBeenCalledWith(
      "write_schedule_cell_snapshot_with_keys",
      expect.objectContaining({ p_expected_version: version }),
    );
  });

  it("bulk deletes selected shifts after one permission check", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const firstEmployeeId = "22222222-2222-4222-8222-222222222222";
    const secondEmployeeId = "33333333-3333-4333-8333-333333333333";

    // A bulk delete also clears each cell's notes, so the stub has to answer
    // schedule_notes as well as the audit insert.
    const { deleted } = captureNoteClearing();

    const response = await POST(
      makeRequest({
        action: "deleteShifts",
        orgId,
        shifts: [
          {
            employeeId: firstEmployeeId,
            date: "2026-05-10",
            expectedVersion: 5,
          },
          {
            employeeId: secondEmployeeId,
            date: "2026-05-11",
            expectedVersion: 6,
          },
        ],
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      count: 2,
    });
    expect(requireOrgPermissions).toHaveBeenCalledTimes(1);
    expect(deleted.map((row) => row.emp_id).sort()).toEqual(
      [firstEmployeeId, secondEmployeeId].sort(),
    );
    expect(userRpc).toHaveBeenCalledTimes(2);
    expect(userRpc).toHaveBeenNthCalledWith(
      1,
      "delete_schedule_cell_draft",
      expect.objectContaining({
        p_org_id: orgId,
        p_emp_id: firstEmployeeId,
        p_date: "2026-05-10",
        p_expected_version: 5,
      }),
    );
    expect(userRpc).toHaveBeenNthCalledWith(
      2,
      "delete_schedule_cell_draft",
      expect.objectContaining({
        p_org_id: orgId,
        p_emp_id: secondEmployeeId,
        p_date: "2026-05-11",
        p_expected_version: 6,
      }),
    );
  });

  // Spy-enabled chainable query mock: every filter/order/range call is a
  // vi.fn() returning the same object (so calls can be asserted), and the
  // object itself is thenable, matching the real Supabase query builder.
  function chainableQuery(result: { data: unknown; error: unknown }) {
    const query: Record<string, ReturnType<typeof vi.fn>> = {};
    for (const method of [
      "select",
      "eq",
      "gt",
      "gte",
      "lte",
      "is",
      "or",
      "in",
      "not",
      "order",
      "range",
    ]) {
      query[method] = vi.fn(() => query);
    }
    (query as unknown as { then: unknown }).then = (resolve: (v: unknown) => void) =>
      resolve(result);
    return query;
  }

  it("leaves a hidden staff member's call-off out of the open shifts", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const calloff = (id: string, empId: string) => ({
      id,
      org_id: orgId,
      type: "pickup",
      status: "open",
      requester_emp_id: empId,
      requester_shift_date: "2026-08-03",
      requester_state: {
        kind: "absence",
        segments: [],
        absenceTypeId: 1,
        customStartTime: null,
        customEndTime: null,
        seriesId: null,
        fromRecurring: false,
      },
      target_emp_id: null,
      parent_request_id: "parent-1",
      created_at: "2026-08-01T00:00:00.000Z",
      updated_at: "2026-08-01T00:00:00.000Z",
      expires_at: "2026-08-10T00:00:00.000Z",
      requester: { first_name: "A", last_name: "B", focus_area_ids: [4] },
    });
    serviceFrom.mockReturnValue(
      chainableQuery({ data: [calloff("r-1", "emp-1"), calloff("r-2", "emp-qa")], error: null }),
    );
    fetchHiddenStaffIds.mockResolvedValueOnce(new Set(["emp-qa"]));

    const response = await POST(
      makeRequest({
        action: "fetchCalloffOpenShifts",
        orgId,
        startDate: "2026-08-02",
        endDate: "2026-08-15",
        assignmentLabels: [],
      }),
    );

    expect(response.status).toBe(200);
    const { openShifts } = (await response.json()) as { openShifts: Array<{ id: string }> };
    expect(openShifts.map((shift) => shift.id)).toEqual(["r-1"]);
  });

  it("paginates fetchShifts through the service client and maps a short page into shifts", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const empId = "22222222-2222-4222-8222-222222222222";

    const query = chainableQuery({
      data: [
        {
          id: "cell-1",
          emp_id: empId,
          date: "2026-08-02",
          org_id: orgId,
          version: 0,
          series_id: null,
          from_recurring: false,
          created_by: null,
          updated_by: null,
          created_at: "2026-08-01T00:00:00.000Z",
          updated_at: "2026-08-01T00:00:00.000Z",
          snapshots: [
            {
              id: "snap-1",
              cell_id: "cell-1",
              org_id: orgId,
              snapshot_kind: "published",
              state_kind: "absence",
              absence_type_id: 5,
              custom_start_time: null,
              custom_end_time: null,
              segments: [],
            },
          ],
        },
      ],
      error: null,
    });
    serviceFrom.mockReturnValue(query);

    const response = await POST(
      makeRequest({
        action: "fetchShifts",
        orgId,
        isScheduler: true,
        assignmentLabels: [],
        absenceTypeLabels: [[5, "Vacation"]],
        startDate: "2026-08-02",
        endDate: "2026-08-15",
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(query.eq).toHaveBeenCalledWith("org_id", orgId);
    expect(query.gte).toHaveBeenCalledWith("date", "2026-08-02");
    expect(query.lte).toHaveBeenCalledWith("date", "2026-08-15");
    expect(query.order).toHaveBeenCalledWith("date", { ascending: true });
    expect(query.range).toHaveBeenCalledWith(0, 499);
    expect(body.shifts[`${empId}_2026-08-02`]).toBeDefined();
  });

  it("leaves a hidden staff member's cells out of fetchShifts", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const shown = "22222222-2222-4222-8222-222222222222";
    const hidden = "33333333-3333-4333-8333-333333333333";
    const cell = (empId: string) => ({
      id: `cell-${empId}`,
      emp_id: empId,
      date: "2026-08-02",
      org_id: orgId,
      version: 0,
      series_id: null,
      from_recurring: false,
      created_by: null,
      updated_by: null,
      created_at: "2026-08-01T00:00:00.000Z",
      updated_at: "2026-08-01T00:00:00.000Z",
      snapshots: [
        {
          id: `snap-${empId}`,
          cell_id: `cell-${empId}`,
          org_id: orgId,
          snapshot_kind: "published",
          state_kind: "absence",
          absence_type_id: 5,
          custom_start_time: null,
          custom_end_time: null,
          segments: [],
        },
      ],
    });
    serviceFrom.mockReturnValue(chainableQuery({ data: [cell(shown), cell(hidden)], error: null }));
    fetchHiddenStaffIds.mockResolvedValueOnce(new Set([hidden]));

    const response = await POST(
      makeRequest({
        action: "fetchShifts",
        orgId,
        isScheduler: true,
        assignmentLabels: [],
        absenceTypeLabels: [[5, "Vacation"]],
        startDate: "2026-08-02",
        endDate: "2026-08-15",
      }),
    );

    const body = await response.json();
    expect(Object.keys(body.shifts)).toEqual([`${shown}_2026-08-02`]);
  });

  function draftedCellQuery(orgId: string, empId: string) {
    return chainableQuery({
      data: [
        {
          id: "cell-1",
          emp_id: empId,
          date: "2026-08-02",
          org_id: orgId,
          version: 3,
          series_id: null,
          from_recurring: false,
          created_by: "author-user",
          updated_by: "author-user",
          created_at: "2026-08-01T00:00:00.000Z",
          updated_at: "2026-08-01T00:00:00.000Z",
          snapshots: [
            {
              id: "snap-published",
              cell_id: "cell-1",
              org_id: orgId,
              snapshot_kind: "published",
              state_kind: "absence",
              absence_type_id: 5,
              custom_start_time: null,
              custom_end_time: null,
              segments: [],
            },
            {
              id: "snap-draft",
              cell_id: "cell-1",
              org_id: orgId,
              snapshot_kind: "draft",
              state_kind: "absence",
              absence_type_id: 6,
              custom_start_time: null,
              custom_end_time: null,
              segments: [],
            },
          ],
        },
      ],
      error: null,
    });
  }

  const DRAFT_LABELS = [
    [5, "Vacation"],
    [6, "Bereavement"],
  ];

  it("withholds the draft from a viewer even when the body claims isScheduler", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const empId = "22222222-2222-4222-8222-222222222222";

    requireOrgPermissions.mockImplementation(async (_req, id) => ({
      userClient: { rpc: userRpc },
      serviceClient: { from: serviceFrom, rpc: serviceRpc },
      actor: { id: "actor-user" },
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
      orgId: id,
      permissions: { canEditShifts: false },
    }));
    const cellsQuery = draftedCellQuery(orgId, empId);
    serviceFrom.mockReturnValue(cellsQuery);

    const response = await POST(
      makeRequest({
        action: "fetchShifts",
        orgId,
        // The exact escalation this guards: a staff caller asking for drafts.
        isScheduler: true,
        assignmentLabels: [],
        absenceTypeLabels: DRAFT_LABELS,
      }),
    );

    expect(response.status).toBe(200);
    const entry = (await response.json()).shifts[`${empId}_2026-08-02`];
    expect(entry.draft).toBeNull();
    expect(entry.draftKind).toBeNull();
    expect(entry.isDraft).toBe(false);
    expect(entry.createdBy).toBeNull();
    expect(entry.updatedBy).toBeNull();
    // The published absence still resolves, so the viewer keeps their schedule.
    expect(entry.publishedAbsenceTypeId).toBe(5);
    expect(entry.absenceTypeId).toBe(5);
    expect(JSON.stringify(entry)).not.toContain("Bereavement");
    expect(cellsQuery.eq).toHaveBeenCalledWith("snapshots.snapshot_kind", "published");
  });

  it("still hands a scheduler both snapshots", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const empId = "22222222-2222-4222-8222-222222222222";

    const cellsQuery = draftedCellQuery(orgId, empId);
    serviceFrom.mockReturnValue(cellsQuery);

    const response = await POST(
      makeRequest({
        action: "fetchShifts",
        orgId,
        // Deliberately false: the session decides, not the body.
        isScheduler: false,
        assignmentLabels: [],
        absenceTypeLabels: DRAFT_LABELS,
      }),
    );

    expect(response.status).toBe(200);
    const entry = (await response.json()).shifts[`${empId}_2026-08-02`];
    expect(entry.draft).not.toBeNull();
    expect(entry.absenceTypeId).toBe(6);
    expect(entry.publishedAbsenceTypeId).toBe(5);
    expect(cellsQuery.eq).not.toHaveBeenCalledWith("snapshots.snapshot_kind", "published");
  });

  it("reads one person's notes when the staff page names them (F-139)", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const empId = "22222222-2222-4222-8222-222222222222";
    const query = chainableQuery({ data: [], error: null });
    serviceFrom.mockReturnValue(query);

    const response = await POST(
      makeRequest({
        action: "fetchScheduleNotes",
        orgId,
        startDate: "2026-08-01",
        endDate: "2026-08-31",
        empId,
      }),
    );

    expect(response.status).toBe(200);
    expect(query.eq).toHaveBeenCalledWith("emp_id", empId);
  });

  it("paginates fetchScheduleNotes through the service client", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const empId = "22222222-2222-4222-8222-222222222222";

    const query = chainableQuery({
      data: [
        {
          id: 1,
          org_id: orgId,
          emp_id: empId,
          date: "2026-08-02",
          indicator_type_id: 7,
          focus_area_id: 2,
          status: "published",
          created_by: "user-1",
          created_at: "2026-08-01T00:00:00.000Z",
          updated_at: "2026-08-01T00:00:00.000Z",
        },
      ],
      error: null,
    });
    serviceFrom.mockReturnValue(query);

    const response = await POST(
      makeRequest({
        action: "fetchScheduleNotes",
        orgId,
        startDate: "2026-08-02",
        endDate: "2026-08-15",
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(query.eq).toHaveBeenCalledWith("org_id", orgId);
    expect(query.gte).toHaveBeenCalledWith("date", "2026-08-02");
    expect(query.lte).toHaveBeenCalledWith("date", "2026-08-15");
    expect(query.order).toHaveBeenCalledWith("date", { ascending: true });
    expect(query.range).toHaveBeenCalledWith(0, 499);
    expect(body.notes).toEqual([
      {
        id: 1,
        orgId,
        empId,
        date: "2026-08-02",
        indicatorTypeId: 7,
        focusAreaId: 2,
        status: "published",
        createdBy: "user-1",
        createdAt: "2026-08-01T00:00:00.000Z",
        updatedAt: "2026-08-01T00:00:00.000Z",
      },
    ]);
  });

  it("hands a viewer only the published notes and hides a pending removal", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const empId = "22222222-2222-4222-8222-222222222222";
    const note = (id: number, status: string) => ({
      id,
      org_id: orgId,
      emp_id: empId,
      date: "2026-08-02",
      indicator_type_id: id,
      focus_area_id: 2,
      status,
      created_by: "user-1",
      created_at: "2026-08-01T00:00:00.000Z",
      updated_at: "2026-08-01T00:00:00.000Z",
    });
    const rows = [note(1, "published"), note(2, "draft"), note(3, "draft_deleted")];

    requireOrgPermissions.mockImplementation(async (_req, id) => ({
      userClient: { rpc: userRpc },
      serviceClient: { from: serviceFrom, rpc: serviceRpc },
      actor: { id: "actor-user" },
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
      orgId: id,
      permissions: { canEditShifts: false, canEditNotes: false },
    }));
    serviceFrom.mockReturnValue(chainableQuery({ data: rows, error: null }));

    const viewer = await (await POST(makeRequest({ action: "fetchScheduleNotes", orgId }))).json();
    expect(viewer.notes.map((n: { id: number; status: string }) => [n.id, n.status])).toEqual([
      [1, "published"],
      [3, "published"],
    ]);

    requireOrgPermissions.mockImplementation(async (_req, id) => ({
      userClient: { rpc: userRpc },
      serviceClient: { from: serviceFrom, rpc: serviceRpc },
      actor: { id: "actor-user" },
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
      orgId: id,
      permissions: { canEditShifts: false, canEditNotes: true },
    }));
    serviceFrom.mockReturnValue(chainableQuery({ data: rows, error: null }));

    const editor = await (await POST(makeRequest({ action: "fetchScheduleNotes", orgId }))).json();
    expect(editor.notes.map((n: { id: number; status: string }) => [n.id, n.status])).toEqual([
      [1, "published"],
      [2, "draft"],
      [3, "draft_deleted"],
    ]);
  });

  describe("applyRecurringSchedules", () => {
    // Before every day these fill, so no shift has begun unless a test moves the clock.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-08-01T12:00:00-07:00") });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const orgId = "11111111-1111-4111-8111-111111111111";
    const empId = "22222222-2222-4222-8222-222222222222";
    // 2026-08-03 is a Monday (day_of_week 1 per iterateDateRange's UTC getUTCDay()).
    const dateKey = "2026-08-03";

    function recurringShiftRow() {
      return {
        id: "rec-1",
        emp_id: empId,
        org_id: orgId,
        day_of_week: 1,
        state: { kind: "absence", absenceTypeId: 9 },
        effective_from: "2026-01-01",
        effective_until: null,
        employee: { status: "active", archived_at: null },
      };
    }

    function mockTables(
      existingCellSnapshots: unknown[],
      extraTemplates: unknown[] = [],
      options: { shiftsWithoutJob?: boolean } = {},
    ) {
      const organization = {
        data: { default_shift_enabled: options.shiftsWithoutJob ?? true },
        error: null,
      };
      const organizationQuery = Object.assign(chainableQuery(organization), {
        single: vi.fn(async () => organization),
      });
      const jobRows = {
        data: [
          { id: 43, system_key: "default_shift_job", archived_at: null },
          { id: 44, system_key: null, archived_at: "2026-11-01T00:00:00Z" },
        ],
        error: null,
      };
      const jobsQuery = chainableQuery(jobRows);
      const recurringQuery = chainableQuery({
        data: [recurringShiftRow(), ...extraTemplates],
        error: null,
      });
      const cellsQuery = chainableQuery({
        data: existingCellSnapshots.length
          ? [
              {
                id: "cell-1",
                emp_id: empId,
                date: dateKey,
                org_id: orgId,
                version: 2,
                series_id: null,
                from_recurring: false,
                created_by: null,
                updated_by: null,
                created_at: "2026-08-01T00:00:00.000Z",
                updated_at: "2026-08-01T00:00:00.000Z",
                snapshots: existingCellSnapshots,
              },
            ]
          : [],
        error: null,
      });
      const absenceQuery = chainableQuery({
        data: [{ id: 9, name: "Vacation" }],
        error: null,
      });
      serviceFrom.mockImplementation((table: string) => {
        if (table === "recurring_shifts") return recurringQuery;
        if (table === "schedule_cells") return cellsQuery;
        if (table === "absence_types") return absenceQuery;
        if (table === "organizations") return organizationQuery;
        if (table === "jobs") return jobsQuery;
        if (table === "audit_log") return { insert: vi.fn(async () => ({ error: null })) };
        throw new Error(`unexpected table ${table}`);
      });
      return { recurringQuery, cellsQuery, absenceQuery };
    }

    it("reads every template, not only the first 1,000 (F-308)", async () => {
      const { recurringQuery } = mockTables([]);
      const others = Array.from({ length: 1_200 }, (_, index) => ({
        ...recurringShiftRow(),
        id: `rec-other-${index}`,
        day_of_week: 2,
      }));
      const all = [...others, recurringShiftRow()];
      recurringQuery.range = vi.fn((from: number, to: number) =>
        Promise.resolve({ data: all.slice(from, Math.min(to + 1, from + 1_000)), error: null }),
      );

      const response = await POST(
        makeRequest({
          action: "applyRecurringSchedules",
          orgId,
          startDate: dateKey,
          endDate: dateKey,
        }),
      );

      expect(response.status).toBe(200);
      expect(userRpc).toHaveBeenCalledWith(
        "write_schedule_cell_snapshot_with_keys",
        expect.objectContaining({ p_emp_id: empId }),
      );
    });

    it("leaves a template with an archived job unfilled, and fills the rest (130)", async () => {
      const archivedJob = {
        ...recurringShiftRow(),
        id: "rec-archived-job",
        emp_id: "55555555-5555-4555-8555-555555555555",
        state: { kind: "worked", segments: [{ shiftId: 3, jobId: 44, position: 0 }] },
      };
      mockTables([], [archivedJob]);

      const response = await POST(
        makeRequest({
          action: "applyRecurringSchedules",
          orgId,
          startDate: dateKey,
          endDate: dateKey,
        }),
      );

      expect(response.status).toBe(200);
      expect(userRpc).toHaveBeenCalledTimes(1);
      expect(userRpc).toHaveBeenCalledWith(
        "write_schedule_cell_snapshot_with_keys",
        expect.objectContaining({ p_emp_id: empId }),
      );
    });

    it("leaves a shift without a job unfilled while they're off, and fills the rest", async () => {
      const shiftOnly = {
        ...recurringShiftRow(),
        id: "rec-shift-only",
        emp_id: "55555555-5555-4555-8555-555555555555",
        state: { kind: "worked", segments: [{ shiftId: 3, jobId: 43, position: 0 }] },
      };
      mockTables([], [shiftOnly], { shiftsWithoutJob: false });

      const response = await POST(
        makeRequest({
          action: "applyRecurringSchedules",
          orgId,
          startDate: dateKey,
          endDate: dateKey,
        }),
      );

      expect(response.status).toBe(200);
      expect(userRpc).toHaveBeenCalledTimes(1);
      expect(userRpc).toHaveBeenCalledWith(
        "write_schedule_cell_snapshot_with_keys",
        expect.objectContaining({ p_emp_id: empId }),
      );
    });

    it("keeps a shift someone added to an empty day while it ran, and fills the rest", async () => {
      const other = "55555555-5555-4555-8555-555555555555";
      const { cellsQuery } = mockTables(
        [],
        [{ ...recurringShiftRow(), id: "rec-other", emp_id: other }],
      );
      Object.assign(cellsQuery, {
        maybeSingle: async () => ({ data: { version: 1 }, error: null }),
      });
      userRpc.mockImplementation(async (_fn: string, args: { p_emp_id: string }) =>
        args.p_emp_id === other
          ? { data: null, error: { message: "Optimistic lock failed" } }
          : { data: null, error: null },
      );

      const response = await POST(
        makeRequest({
          action: "applyRecurringSchedules",
          orgId,
          startDate: dateKey,
          endDate: dateKey,
        }),
      );

      expect(userRpc).toHaveBeenCalledWith(
        "write_schedule_cell_snapshot_with_keys",
        expect.objectContaining({ p_emp_id: other }),
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        generated: [{ empId }],
        occupied: [{ empId: other, date: dateKey }],
      });
    });

    it("does not resurrect a cell whose draft was explicitly deleted, and paginates the existing-cells lookup", async () => {
      const { cellsQuery } = mockTables([
        {
          id: "snap-1",
          cell_id: "cell-1",
          org_id: orgId,
          snapshot_kind: "draft",
          state_kind: "deleted",
          absence_type_id: null,
          custom_start_time: null,
          custom_end_time: null,
          segments: [],
        },
      ]);

      const response = await POST(
        makeRequest({
          action: "applyRecurringSchedules",
          orgId,
          startDate: dateKey,
          endDate: dateKey,
        }),
      );

      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.generated).toEqual([]);
      expect(userRpc).not.toHaveBeenCalled();
      // Guards against the query silently truncating at PostgREST's max_rows
      // cap on a large org/date range.
      expect(cellsQuery.range).toHaveBeenCalledWith(0, 499);
      expect(cellsQuery.order).toHaveBeenCalledWith("date", { ascending: true });
    });

    it("skips templates of staff who have left and still fills everyone else's", async () => {
      mockTables(
        [],
        [
          {
            ...recurringShiftRow(),
            id: "rec-inactive",
            emp_id: "33333333-3333-4333-8333-333333333333",
            employee: { status: "inactive", archived_at: null },
          },
          {
            ...recurringShiftRow(),
            id: "rec-removed",
            emp_id: "44444444-4444-4444-8444-444444444444",
            employee: { status: "removed", archived_at: "2026-07-01T00:00:00.000Z" },
          },
        ],
      );

      const response = await POST(
        makeRequest({
          action: "applyRecurringSchedules",
          orgId,
          startDate: dateKey,
          endDate: dateKey,
        }),
      );

      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.generated).toEqual([
        { empId, date: dateKey, label: "Vacation", absenceTypeId: 9 },
      ]);
      expect(userRpc).toHaveBeenCalledTimes(1);
      expect(userRpc).toHaveBeenCalledWith(
        "write_schedule_cell_snapshot_with_keys",
        expect.objectContaining({ p_emp_id: empId }),
      );
    });

    it("fills someone Away until a date only from that date", async () => {
      const awayEmpId = "55555555-5555-4555-8555-555555555555";
      mockTables(
        [],
        [
          {
            ...recurringShiftRow(),
            id: "rec-away",
            emp_id: awayEmpId,
            employee: { status: "inactive", archived_at: null, away_until: "2026-08-05" },
          },
        ],
      );

      const response = await POST(
        makeRequest({
          action: "applyRecurringSchedules",
          orgId,
          startDate: dateKey,
          endDate: "2026-08-10",
        }),
      );

      expect(response.status).toBe(200);
      const body = await response.json();
      expect(
        body.generated.map((fill: { empId: string; date: string }) => [fill.empId, fill.date]),
      ).toEqual([
        [empId, dateKey],
        [empId, "2026-08-10"],
        [awayEmpId, "2026-08-10"],
      ]);
    });

    it("fills someone with an Away planned only before its start (51g1)", async () => {
      const plannedEmpId = "66666666-6666-4666-8666-666666666666";
      mockTables(
        [],
        [
          {
            ...recurringShiftRow(),
            id: "rec-planned",
            emp_id: plannedEmpId,
            employee: {
              status: "active",
              archived_at: null,
              away_until: null,
              planned_status: "away",
              planned_from: "2026-08-05",
              planned_until: null,
            },
          },
        ],
      );

      const response = await POST(
        makeRequest({
          action: "applyRecurringSchedules",
          orgId,
          startDate: dateKey,
          endDate: "2026-08-10",
        }),
      );

      expect(response.status).toBe(200);
      const body = await response.json();
      expect(
        body.generated.map((fill: { empId: string; date: string }) => [fill.empId, fill.date]),
      ).toEqual([
        [empId, dateKey],
        [plannedEmpId, dateKey],
        [empId, "2026-08-10"],
      ]);
    });

    it("fills a genuinely empty cell from the recurring template", async () => {
      mockTables([]);

      const response = await POST(
        makeRequest({
          action: "applyRecurringSchedules",
          orgId,
          startDate: dateKey,
          endDate: dateKey,
        }),
      );

      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.generated).toEqual([
        { empId, date: dateKey, label: "Vacation", absenceTypeId: 9 },
      ]);
      expect(userRpc).toHaveBeenCalledWith(
        "write_schedule_cell_snapshot_with_keys",
        expect.objectContaining({
          p_org_id: orgId,
          p_emp_id: empId,
          p_date: dateKey,
          p_state_kind: "absence",
          p_absence_type_id: 9,
          p_from_recurring: true,
        }),
      );
    });

    it("leaves out a shift that has begun or that an overnight one runs into", async () => {
      vi.setSystemTime(new Date("2026-08-03T16:58:00-07:00"));
      fetchOrgToday.mockResolvedValueOnce(dateKey);
      const row = (id: string, dayOfWeek: number, shiftId: number, person: string) => ({
        ...recurringShiftRow(),
        id,
        emp_id: person,
        day_of_week: dayOfWeek,
        state: { kind: "worked", segments: [{ shiftId, jobId: 50, position: 0 }] },
      });
      const dayWorker = "55555555-5555-4555-8555-555555555555";
      const nightWorker = "66666666-6666-4666-8666-666666666666";
      mockTables(
        [],
        [
          row("rec-day-mon", 1, 1, dayWorker),
          row("rec-day-tue", 2, 1, dayWorker),
          row("rec-night-mon", 1, 3, nightWorker),
          row("rec-day-after", 2, 1, nightWorker),
        ],
      );

      const response = await POST(
        makeRequest({
          action: "applyRecurringSchedules",
          orgId,
          startDate: dateKey,
          endDate: "2026-08-04",
        }),
      );

      expect(response.status).toBe(200);
      const body = await response.json();
      const days = (list: { empId: string; date: string }[]) =>
        list.map(({ empId: person, date }) => `${person} ${date}`);
      expect(days(body.started)).toEqual([`${dayWorker} ${dateKey}`]);
      expect(days(body.skipped)).toEqual([`${nightWorker} 2026-08-04`]);
      expect(days(body.generated).sort()).toEqual(
        [`${empId} ${dateKey}`, `${nightWorker} ${dateKey}`, `${dayWorker} 2026-08-04`].sort(),
      );
    });

    it("fills only from the organization's today, since past days are corrected", async () => {
      mockTables([]);
      fetchOrgToday.mockResolvedValueOnce("2026-08-05");

      const response = await POST(
        makeRequest({
          action: "applyRecurringSchedules",
          orgId,
          startDate: dateKey,
          endDate: "2026-08-10",
        }),
      );

      expect(response.status).toBe(200);
      expect(fetchOrgToday).toHaveBeenCalledWith(expect.anything(), orgId);
      const body = await response.json();
      expect(body.generated).toEqual([
        { empId, date: "2026-08-10", label: "Vacation", absenceTypeId: 9 },
      ]);
      expect(userRpc).toHaveBeenCalledTimes(1);
      expect(userRpc).toHaveBeenCalledWith(
        "write_schedule_cell_snapshot_with_keys",
        expect.objectContaining({ p_date: "2026-08-10" }),
      );
    });

    it("fills today itself", async () => {
      mockTables([]);
      fetchOrgToday.mockResolvedValueOnce(dateKey);

      const response = await POST(
        makeRequest({
          action: "applyRecurringSchedules",
          orgId,
          startDate: dateKey,
          endDate: dateKey,
        }),
      );

      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.generated).toEqual([
        { empId, date: dateKey, label: "Vacation", absenceTypeId: 9 },
      ]);
    });

    const doubleEmpId = "77777777-7777-4777-8777-777777777777";
    const doubleShift = {
      ...recurringShiftRow(),
      id: "rec-double",
      emp_id: doubleEmpId,
      state: {
        kind: "worked",
        segments: [
          { shiftId: 3, jobId: 43, position: 0 },
          { shiftId: 4, jobId: 43, position: 1 },
        ],
      },
    };
    const applyOneDay = () =>
      POST(
        makeRequest({
          action: "applyRecurringSchedules",
          orgId,
          startDate: dateKey,
          endDate: dateKey,
        }),
      );

    it("fills a double shift with both shifts", async () => {
      mockTables([], [doubleShift]);

      const response = await applyOneDay();

      expect(response.status).toBe(200);
      expect(userRpc).toHaveBeenCalledWith(
        "write_schedule_cell_snapshot_with_keys",
        expect.objectContaining({
          p_emp_id: doubleEmpId,
          p_state_kind: "worked",
          p_shift_ids: [3, 4],
          p_job_ids: [43, 43],
          p_from_recurring: true,
        }),
      );
    });

    it("leaves a day that already has a published shift alone", async () => {
      mockTables([
        {
          id: "snap-published",
          cell_id: "cell-1",
          org_id: orgId,
          snapshot_kind: "published",
          state_kind: "worked",
          absence_type_id: null,
          custom_start_time: null,
          custom_end_time: null,
          segments: [{ position: 0, shift_id: 3, job_id: 43, is_mentored: false }],
        },
      ]);

      const response = await applyOneDay();

      expect(response.status).toBe(200);
      expect((await response.json()).generated).toEqual([]);
      expect(userRpc).not.toHaveBeenCalled();
    });

    it("skips a day the database refuses as an overlap and fills the rest", async () => {
      mockTables([], [doubleShift]);
      userRpc.mockImplementation(async (_fn: string, args: { p_emp_id: string }) =>
        args.p_emp_id === doubleEmpId
          ? { error: { message: "Shifts on 2026-08-03 have overlapping time ranges" } }
          : { error: null },
      );

      const response = await applyOneDay();

      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.generated).toEqual([
        { empId, date: dateKey, label: "Vacation", absenceTypeId: 9 },
      ]);
      expect(body.skipped).toEqual([{ empId: doubleEmpId, date: dateKey }]);
    });
  });
});

describe("POST /api/schedule/manage permission gates", () => {
  const orgId = "11111111-1111-4111-8111-111111111111";
  const employeeId = "22222222-2222-4222-8222-222222222222";

  // Runs the route's own predicate against a fixed permission set, the way
  // the real helper would, so a 403 here means the gate itself refused.
  function grant(permissions: Record<string, boolean>) {
    requireOrgPermissions.mockImplementation(
      async (_req, requestedOrgId, isAllowed: (p: Record<string, boolean>) => boolean) =>
        isAllowed(permissions)
          ? {
              userClient: { rpc: userRpc },
              serviceClient: { from: serviceFrom, rpc: serviceRpc },
              actor: { id: "actor-user" },
              scheduleVisibility: {
                showChangeDetails: true,
                showPublisher: true,
                showAbsenceNames: true,
              },
              orgId: requestedOrgId,
              permissions,
            }
          : { response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) },
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    serviceRpc.mockResolvedValue({ data: null, error: null });
    resolveEffectiveOrgId.mockImplementation((_req, _userId, requestedOrgId) =>
      Promise.resolve(requestedOrgId),
    );
  });

  it("refuses a recurring apply without schedule edit, even with the recurring key", async () => {
    grant({ canApplyRecurringSchedule: true, canEditShifts: false });

    const response = await POST(
      makeRequest({
        action: "applyRecurringSchedules",
        orgId,
        startDate: "2026-08-03",
        endDate: "2026-08-09",
      }),
    );

    expect(response.status).toBe(403);
    expect(serviceFrom).not.toHaveBeenCalled();
  });

  it("refuses a series change without schedule edit, even with the series key", async () => {
    grant({ canManageShiftSeries: true, canEditShifts: false });

    const response = await POST(
      makeRequest({
        action: "deleteShiftSeries",
        orgId,
        seriesId: "33333333-3333-4333-8333-333333333333",
      }),
    );

    expect(response.status).toBe(403);
    expect(userRpc).not.toHaveBeenCalled();
  });

  it("refuses a schedule note without the notes permission, even with shifts", async () => {
    grant({ canEditShifts: true, canEditNotes: false });

    const response = await POST(
      makeRequest({
        action: "upsertScheduleNote",
        orgId,
        employeeId,
        date: "2026-08-03",
        indicatorTypeId: 1,
        focusAreaId: 1,
        shift: { shiftId: 34, jobId: 18 },
      }),
    );

    expect(response.status).toBe(403);
    expect(serviceFrom).not.toHaveBeenCalled();
  });

  it("refuses an indicator on a cell that carries no shift", async () => {
    grant({ canEditNotes: true });
    stubCellSnapshot(null);
    captureNoteClearing();

    const response = await POST(
      makeRequest({
        action: "upsertScheduleNote",
        orgId,
        employeeId,
        date: "2026-08-03",
        indicatorTypeId: 1,
        focusAreaId: 1,
        shift: { shiftId: 34, jobId: 18 },
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Add a shift to this day before adding a schedule note.",
    });
    expect(serviceFrom).not.toHaveBeenCalledWith("schedule_notes");
  });

  it("refuses an indicator on an absence, which is not a shift", async () => {
    grant({ canEditNotes: true });
    stubCellSnapshot("absence");
    captureNoteClearing();

    const response = await POST(
      makeRequest({
        action: "upsertScheduleNote",
        orgId,
        employeeId,
        date: "2026-08-03",
        indicatorTypeId: 1,
        focusAreaId: 1,
        shift: { shiftId: 34, jobId: 18 },
      }),
    );

    expect(response.status).toBe(400);
    expect(serviceFrom).not.toHaveBeenCalledWith("schedule_notes");
  });

  it("admits an indicator on a drafted shift, since schedulers tag as they build", async () => {
    grant({ canEditNotes: true });
    stubCellSnapshot("worked");
    const upsert = vi.fn(async () => ({ error: null }));
    serviceFrom.mockImplementation((table: string) =>
      table === "schedule_notes"
        ? { upsert, select: noteStatusRead(null) }
        : { insert: vi.fn(async () => ({ error: null })) },
    );

    const response = await POST(
      makeRequest({
        action: "upsertScheduleNote",
        orgId,
        employeeId,
        date: "2026-08-03",
        indicatorTypeId: 1,
        focusAreaId: 1,
        shift: { shiftId: 34, jobId: 18 },
      }),
    );

    expect(response.status).toBe(200);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ emp_id: employeeId, indicator_type_id: 1, status: "draft" }),
      expect.anything(),
    );
  });

  it("drops a cell's notes when its shift is deleted", async () => {
    grant({ canEditShifts: true });
    const { deleted, softDeleted } = captureNoteClearing();

    const response = await POST(
      makeRequest({
        action: "deleteShift",
        orgId,
        employeeId,
        date: "2026-08-03",
        expectedVersion: 3,
      }),
    );

    expect(response.status).toBe(200);
    // A draft note goes outright; a published one is marked for the next publish.
    expect(deleted).toEqual([
      { org_id: orgId, emp_id: employeeId, date: "2026-08-03", status: "draft" },
    ]);
    // The service client has no auth.uid(), so the actor is named as the author.
    expect(softDeleted).toEqual([
      {
        status: "published",
        updated_by: "actor-user",
        org_id: orgId,
        emp_id: employeeId,
        date: "2026-08-03",
      },
    ]);
  });

  it("drops notes from both cells on a move but only the target on a copy", async () => {
    const targetEmployeeId = "44444444-4444-4444-8444-444444444444";
    const moveBody = {
      action: "moveShift",
      orgId,
      sourceEmpId: employeeId,
      sourceDate: "2026-08-03",
      targetEmpId: targetEmployeeId,
      targetDate: "2026-08-04",
      input: { kind: "absence", segments: [], absenceTypeId: 7 },
    };

    grant({ canEditShifts: true });
    const moved = captureNoteClearing();
    expect((await POST(makeRequest({ ...moveBody, dragMode: "move" }))).status).toBe(200);
    expect(moved.deleted.map((row) => row.emp_id)).toEqual([employeeId, targetEmployeeId]);

    grant({ canEditShifts: true });
    const copied = captureNoteClearing();
    expect((await POST(makeRequest({ ...moveBody, dragMode: "copy" }))).status).toBe(200);
    // The copy leaves the source shift in place, so its notes stay with it.
    expect(copied.deleted.map((row) => row.emp_id)).toEqual([targetEmployeeId]);
  });

  it("drops the target's notes only when a write replaces the shift", async () => {
    const input = { kind: "absence", segments: [], absenceTypeId: 7 };

    grant({ canEditShifts: true });
    const edited = captureNoteClearing();
    expect(
      (
        await POST(
          makeRequest({ action: "upsertShift", orgId, employeeId, date: "2026-08-03", input }),
        )
      ).status,
    ).toBe(200);
    expect(edited.deleted).toEqual([]);

    grant({ canEditShifts: true });
    const pasted = captureNoteClearing();
    expect(
      (
        await POST(
          makeRequest({
            action: "upsertShift",
            orgId,
            employeeId,
            date: "2026-08-03",
            input,
            clearNotes: true,
          }),
        )
      ).status,
    ).toBe(200);
    expect(pasted.deleted.map((row) => row.emp_id)).toEqual([employeeId]);
  });

  it("writes a note against its own shift and keys the upsert on it", async () => {
    grant({ canEditNotes: true });
    stubCellSnapshot("worked");
    const upsert = vi.fn(async () => ({ error: null }));
    serviceFrom.mockImplementation((table: string) =>
      table === "schedule_notes"
        ? { upsert, select: noteStatusRead(null) }
        : { insert: vi.fn(async () => ({ error: null })) },
    );

    const response = await POST(
      makeRequest({
        action: "upsertScheduleNote",
        orgId,
        employeeId,
        date: "2026-08-03",
        indicatorTypeId: 1,
        focusAreaId: 1,
        shift: { shiftId: 35, jobId: 18 },
      }),
    );

    expect(response.status).toBe(200);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        shift_id: 35,
        job_id: 18,
        focus_area_id: 1,
        created_by: "actor-user",
        updated_by: "actor-user",
      }),
      { onConflict: "emp_id,date,indicator_type_id,focus_area_id,shift_id,job_id" },
    );
  });

  it("answers a note for a shift the cell has lost with a 400", async () => {
    grant({ canEditNotes: true });
    stubCellSnapshot("worked");
    serviceFrom.mockImplementation((table: string) =>
      table === "schedule_notes"
        ? {
            upsert: vi.fn(async () => ({ error: { code: "23514", message: "refused" } })),
            select: noteStatusRead(null),
          }
        : { insert: vi.fn(async () => ({ error: null })) },
    );

    const response = await POST(
      makeRequest({
        action: "upsertScheduleNote",
        orgId,
        employeeId,
        date: "2026-08-03",
        indicatorTypeId: 1,
        focusAreaId: 1,
        shift: { shiftId: 99, jobId: 18 },
      }),
    );

    expect(response.status).toBe(400);
  });

  it("names the actor on a published note it marks for removal", async () => {
    grant({ canEditNotes: true });
    const { softDeleted } = captureNoteClearing();

    const response = await POST(
      makeRequest({
        action: "deleteScheduleNote",
        orgId,
        employeeId,
        date: "2026-08-03",
        indicatorTypeId: 1,
        focusAreaId: 1,
        shift: { shiftId: 35, jobId: 18 },
        existingStatus: "published",
      }),
    );

    expect(response.status).toBe(200);
    expect(softDeleted).toEqual([
      expect.objectContaining({ status: "draft_deleted", updated_by: "actor-user", job_id: 18 }),
    ]);
    // Staff still see the note until the schedule publishes.
    expect(dispatchNotificationEvent).not.toHaveBeenCalled();
  });

  it("marks a published note for removal even when the client calls it a draft", async () => {
    grant({ canEditNotes: true });
    const { deleted, softDeleted } = captureNoteClearing("published");

    const response = await POST(
      makeRequest({
        action: "deleteScheduleNote",
        orgId,
        employeeId,
        date: "2026-08-03",
        indicatorTypeId: 1,
        focusAreaId: 1,
        shift: { shiftId: 35, jobId: 18 },
        existingStatus: "draft",
      }),
    );

    expect(response.status).toBe(200);
    expect(deleted).toEqual([]);
    expect(softDeleted).toEqual([expect.objectContaining({ status: "draft_deleted" })]);
  });

  it("writes nothing when the note is already gone", async () => {
    grant({ canEditNotes: true });
    const { deleted, softDeleted } = captureNoteClearing(null);

    const response = await POST(
      makeRequest({
        action: "deleteScheduleNote",
        orgId,
        employeeId,
        date: "2026-08-03",
        indicatorTypeId: 1,
        focusAreaId: 1,
        shift: { shiftId: 35, jobId: 18 },
      }),
    );

    expect(response.status).toBe(200);
    expect(deleted).toEqual([]);
    expect(softDeleted).toEqual([]);
  });

  it("saves a new note as a draft even when the client claims it was draft_deleted", async () => {
    grant({ canEditNotes: true });
    stubCellSnapshot("worked");
    const upsert = vi.fn(async () => ({ error: null }));
    serviceFrom.mockImplementation((table: string) =>
      table === "schedule_notes"
        ? { upsert, select: noteStatusRead(null) }
        : { insert: vi.fn(async () => ({ error: null })) },
    );

    const response = await POST(
      makeRequest({
        action: "upsertScheduleNote",
        orgId,
        employeeId,
        date: "2026-08-03",
        indicatorTypeId: 1,
        focusAreaId: 1,
        shift: { shiftId: 35, jobId: 18 },
        existingStatus: "draft_deleted",
      }),
    );

    expect(response.status).toBe(200);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ status: "draft" }), {
      onConflict: "emp_id,date,indicator_type_id,focus_area_id,shift_id,job_id",
    });
  });

  it("restores a note marked for removal as published", async () => {
    grant({ canEditNotes: true });
    stubCellSnapshot("worked");
    const upsert = vi.fn(async () => ({ error: null }));
    serviceFrom.mockImplementation((table: string) =>
      table === "schedule_notes"
        ? { upsert, select: noteStatusRead("draft_deleted") }
        : { insert: vi.fn(async () => ({ error: null })) },
    );

    const response = await POST(
      makeRequest({
        action: "upsertScheduleNote",
        orgId,
        employeeId,
        date: "2026-08-03",
        indicatorTypeId: 1,
        focusAreaId: 1,
        shift: { shiftId: 35, jobId: 18 },
      }),
    );

    expect(response.status).toBe(200);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ status: "published" }), {
      onConflict: "emp_id,date,indicator_type_id,focus_area_id,shift_id,job_id",
    });
    expect(dispatchNotificationEvent).not.toHaveBeenCalled();
  });

  it("removes only the named shift's note", async () => {
    const body = {
      action: "deleteScheduleNote",
      orgId,
      employeeId,
      date: "2026-08-03",
      indicatorTypeId: 1,
      focusAreaId: 1,
      existingStatus: "draft",
    };

    grant({ canEditNotes: true });
    const shiftless = captureNoteClearing("draft");
    expect((await POST(makeRequest({ ...body, shift: { shiftId: null, jobId: 16 } }))).status).toBe(
      200,
    );
    expect(shiftless.deleted).toEqual([
      expect.objectContaining({ indicator_type_id: 1, job_id: 16, shift_id: null }),
    ]);

    grant({ canEditNotes: true });
    const evening = captureNoteClearing("draft");
    expect((await POST(makeRequest({ ...body, shift: { shiftId: 35, jobId: 18 } }))).status).toBe(
      200,
    );
    expect(evening.deleted).toEqual([expect.objectContaining({ job_id: 18, shift_id: 35 })]);
  });

  it("refuses a note that names no shift", async () => {
    grant({ canEditNotes: true });
    stubCellSnapshot("worked");

    const response = await POST(
      makeRequest({
        action: "upsertScheduleNote",
        orgId,
        employeeId,
        date: "2026-08-03",
        indicatorTypeId: 1,
        focusAreaId: 1,
      }),
    );

    expect(response.status).toBe(400);
    expect(serviceFrom).not.toHaveBeenCalledWith("schedule_notes");
  });
  it("drops notes across every cell a deleted series covered", async () => {
    const secondEmployeeId = "55555555-5555-4555-8555-555555555555";
    grant({ canEditShifts: true, canManageShiftSeries: true });

    const notes = captureNoteClearing();
    // schedule_cells is read before the RPC, since the delete clears the link.
    stubSeriesCells([
      { emp_id: employeeId, date: "2026-08-03" },
      { emp_id: secondEmployeeId, date: "2026-08-10" },
    ]);

    const response = await POST(
      makeRequest({
        action: "deleteShiftSeries",
        orgId,
        seriesId: "33333333-3333-4333-8333-333333333333",
      }),
    );

    expect(response.status).toBe(200);
    expect(notes.deleted.map((row) => `${row.emp_id}_${row.date}`).sort()).toEqual([
      `${employeeId}_2026-08-03`,
      `${secondEmployeeId}_2026-08-10`,
    ]);
  });

  it("removes only the later part of a series and its notes", async () => {
    grant({ canEditShifts: true, canManageShiftSeries: true });
    const notes = captureNoteClearing();
    stubSeriesCells([
      { emp_id: employeeId, date: "2026-08-03" },
      { emp_id: employeeId, date: "2026-08-10" },
      { emp_id: employeeId, date: "2026-08-17" },
    ]);

    const response = await POST(
      makeRequest({
        action: "deleteShiftSeries",
        orgId,
        seriesId: "33333333-3333-4333-8333-333333333333",
        fromDate: "2026-08-10",
      }),
    );

    expect(response.status).toBe(200);
    expect(userRpc).toHaveBeenCalledWith("delete_shift_series", {
      p_series_id: "33333333-3333-4333-8333-333333333333",
      p_org_id: orgId,
      p_from_date: "2026-08-10",
      p_to_date: null,
    });
    expect(notes.deleted.map((row) => row.date).sort()).toEqual(["2026-08-10", "2026-08-17"]);
  });

  it("removes only the earlier part of a series and its notes", async () => {
    grant({ canEditShifts: true, canManageShiftSeries: true });
    const notes = captureNoteClearing();
    stubSeriesCells([
      { emp_id: employeeId, date: "2026-08-03" },
      { emp_id: employeeId, date: "2026-08-10" },
      { emp_id: employeeId, date: "2026-08-17" },
    ]);

    const response = await POST(
      makeRequest({
        action: "deleteShiftSeries",
        orgId,
        seriesId: "33333333-3333-4333-8333-333333333333",
        toDate: "2026-08-10",
      }),
    );

    expect(response.status).toBe(200);
    expect(userRpc).toHaveBeenCalledWith(
      "delete_shift_series",
      expect.objectContaining({ p_from_date: null, p_to_date: "2026-08-10" }),
    );
    expect(notes.deleted.map((row) => row.date).sort()).toEqual(["2026-08-03", "2026-08-10"]);
  });

  // PostgREST's max_rows (1,000) applies to the service role too, so an
  // unpaged read of a long series silently dropped every cell past it.
  it("clears notes on every cell of a series longer than one page", async () => {
    grant({ canEditShifts: true, canManageShiftSeries: true });
    const notes = captureNoteClearing();
    const cells = Array.from({ length: 1_203 }, (_, index) => ({
      emp_id: employeeId,
      date: new Date(Date.UTC(2026, 0, 1) + index * 86_400_000).toISOString().slice(0, 10),
    }));
    stubSeriesCells(cells);

    const response = await POST(
      makeRequest({
        action: "deleteShiftSeries",
        orgId,
        seriesId: "33333333-3333-4333-8333-333333333333",
      }),
    );

    expect(response.status).toBe(200);
    expect(notes.deleted).toHaveLength(1_203);
    expect(notes.deleted.at(-1)?.date).toBe(cells.at(-1)?.date);
  });

  it("still admits the schedule editor who holds both halves of each pair", async () => {
    grant({ canEditShifts: true, canApplyRecurringSchedule: true });
    serviceFrom.mockImplementation(() => {
      throw new Error("reached the handler");
    });

    const response = await POST(
      makeRequest({
        action: "applyRecurringSchedules",
        orgId,
        startDate: "2026-08-03",
        endDate: "2026-08-09",
      }),
    );

    expect(response.status).not.toBe(403);
    expect(serviceFrom).toHaveBeenCalled();
  });

  it("reschedules a series with the new pattern and clears notes on the dates it removed", async () => {
    grant({ canEditShifts: true, canManageShiftSeries: true });
    const notes = captureNoteClearing();
    serviceRpc.mockResolvedValue({ data: 3, error: null });
    userRpc.mockResolvedValue({
      data: [
        { removed_emp_id: employeeId, removed_date: "2026-08-03" },
        { removed_emp_id: employeeId, removed_date: "2026-08-31" },
      ],
      error: null,
    });

    const response = await POST(
      makeRequest({
        action: "rescheduleShiftSeries",
        orgId,
        seriesId: "33333333-3333-4333-8333-333333333333",
        frequency: "weekly",
        daysOfWeek: [1, 3],
        startDate: "2026-08-10",
        endDate: "2026-08-24",
        maxOccurrences: null,
        keepExisting: true,
        resetOccurrences: false,
      }),
    );

    expect(response.status).toBe(200);
    // Days left out because the person is away are counted once it's saved (F-319).
    expect(await response.json()).toEqual({ removedCount: 2, daysAway: 3 });
    expect(userRpc).toHaveBeenCalledWith("reschedule_shift_series", {
      p_series_id: "33333333-3333-4333-8333-333333333333",
      p_org_id: orgId,
      p_frequency: "weekly",
      p_days_of_week: [1, 3],
      p_start_date: "2026-08-10",
      p_end_date: "2026-08-24",
      p_max_occurrences: null,
      p_keep_existing: true,
      p_reset_occurrences: false,
    });
    expect(notes.deleted.map((row) => row.date).sort()).toEqual(["2026-08-03", "2026-08-31"]);
  });

  it("refuses a reschedule without the series permission or past the date limit", async () => {
    const body = {
      action: "rescheduleShiftSeries",
      orgId,
      seriesId: "33333333-3333-4333-8333-333333333333",
      frequency: "daily",
      daysOfWeek: null,
      startDate: "2026-08-10",
      endDate: "2026-08-24",
      maxOccurrences: null,
      keepExisting: false,
      resetOccurrences: false,
    };

    grant({ canEditShifts: true, canManageShiftSeries: false });
    expect((await POST(makeRequest(body))).status).toBe(403);

    grant({ canEditShifts: true, canManageShiftSeries: true });
    expect((await POST(makeRequest({ ...body, endDate: "2099-01-01" }))).status).toBe(400);
    expect(userRpc).not.toHaveBeenCalled();
  });

  it("reads a series' pattern and the dates it holds", async () => {
    grant({ canEditShifts: true, canManageShiftSeries: true });
    const row = {
      id: "33333333-3333-4333-8333-333333333333",
      frequency: "weekly",
      days_of_week: [1],
      start_date: "2026-08-03",
      end_date: null,
      max_occurrences: 4,
      state: {
        kind: "worked",
        absenceTypeId: null,
        segments: [{ shiftId: 1, jobId: 7, position: 0, isMentored: false }],
      },
    };
    const seriesShift = {
      state_kind: "worked",
      absence_type_id: null,
      custom_start_time: null,
      custom_end_time: null,
      segments: [{ position: 0, shift_id: 1, job_id: 7, is_mentored: false }],
    };
    serviceFrom.mockImplementation((table: string) => {
      if (table !== "shift_series") throw new Error(`unexpected ${table}`);
      const query = {
        select: () => query,
        eq: () => query,
        is: () => query,
        maybeSingle: async () => ({ data: row, error: null }),
      };
      return query;
    });
    stubSeriesCells([
      {
        emp_id: employeeId,
        date: "2026-08-03",
        snapshots: [{ snapshot_kind: "published", ...seriesShift }],
      },
      {
        emp_id: employeeId,
        date: "2026-08-10",
        snapshots: [
          { snapshot_kind: "published", ...seriesShift },
          { snapshot_kind: "draft", ...seriesShift, custom_end_time: "13:00:00" },
        ],
      },
    ]);

    const response = await POST(
      makeRequest({
        action: "getShiftSeries",
        orgId,
        seriesId: "33333333-3333-4333-8333-333333333333",
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      series: {
        id: row.id,
        frequency: "weekly",
        daysOfWeek: [1],
        startDate: "2026-08-03",
        endDate: null,
        maxOccurrences: 4,
        occurrenceDates: ["2026-08-03", "2026-08-10"],
        changedDates: ["2026-08-10"],
        state: row.state,
      },
    });
  });
});

describe("POST /api/schedule/manage upsertShifts", () => {
  const orgId = "11111111-1111-4111-8111-111111111111";
  const echo = { isScheduler: true, assignmentLabels: [], absenceTypeLabels: [[7, "Vacation"]] };
  const absence = { kind: "absence", segments: [], absenceTypeId: 7 };
  const employeeIds = [
    "22222222-2222-4222-8222-222222222222",
    "33333333-3333-4333-8333-333333333333",
    "44444444-4444-4444-8444-444444444444",
  ];

  function cellRow(employeeId: string, version: number) {
    return {
      id: `cell-${employeeId}`,
      emp_id: employeeId,
      date: "2026-11-02",
      org_id: orgId,
      version,
      series_id: null,
      from_recurring: false,
      created_by: null,
      updated_by: null,
      created_at: "2026-11-01T00:00:00.000Z",
      updated_at: "2026-11-01T00:00:00.000Z",
      snapshots: [
        {
          id: `snap-${employeeId}`,
          cell_id: `cell-${employeeId}`,
          org_id: orgId,
          snapshot_kind: "draft",
          state_kind: "absence",
          absence_type_id: 7,
          custom_start_time: null,
          custom_end_time: null,
          segments: [],
        },
      ],
    };
  }

  /** Serves the read-back of saved cells, the version read of a conflict, and audit rows. */
  function stubTables(rows: ReturnType<typeof cellRow>[], currentVersion = 9) {
    const auditInsert = vi.fn(async (_row: Record<string, unknown>) => ({ error: null }));
    serviceFrom.mockImplementation((table: string) => {
      if (table === "audit_log") return { insert: auditInsert };
      if (table !== "schedule_cells") throw new Error(`unexpected table ${table}`);
      const query = {
        select: () => query,
        eq: () => query,
        in: () => query,
        order: () => query,
        range: async () => ({ data: rows, error: null }),
        maybeSingle: async () => ({ data: { version: currentVersion }, error: null }),
        then: (resolve: (value: { data: unknown; error: null }) => unknown) =>
          Promise.resolve({ data: rows, error: null }).then(resolve),
      };
      return query;
    });
    return { auditInsert };
  }

  function batchRequest(shifts: unknown[]) {
    return makeRequest({ action: "upsertShifts", orgId, echo, shifts });
  }

  const everyCell = employeeIds.map((employeeId) => ({
    employeeId,
    date: "2026-11-02",
    input: absence,
    expectedVersion: 2,
  }));

  beforeEach(() => {
    vi.clearAllMocks();
    serviceRpc.mockResolvedValue({ data: null, error: null });
    resolveEffectiveOrgId.mockImplementation((_req, _userId, requestedOrgId) =>
      Promise.resolve(requestedOrgId),
    );
    requireOrgPermissions.mockImplementation(async (_req, requestedOrgId) => ({
      // The write reads a conflicted cell's version through the caller's own client.
      userClient: { rpc: userRpc, from: serviceFrom },
      serviceClient: { from: serviceFrom, rpc: serviceRpc },
      actor: { id: "actor-user" },
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
      orgId: requestedOrgId,
      permissions: { canEditShifts: true },
    }));
    serviceRpc.mockResolvedValue({ data: [], error: null });
    userRpc.mockResolvedValue({ data: null, error: null });
    vi.mocked(fetchAssignmentIdByPairMap).mockResolvedValue(new Map());
  });

  it("saves every cell after one permission check, with one audit row each", async () => {
    const { auditInsert } = stubTables(employeeIds.map((id) => cellRow(id, 3)));

    const response = await POST(batchRequest(everyCell));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(requireOrgPermissions).toHaveBeenCalledTimes(1);
    expect(userRpc).toHaveBeenCalledTimes(3);
    expect(userRpc).toHaveBeenCalledWith(
      "write_schedule_cell_snapshot_with_keys",
      expect.objectContaining({ p_emp_id: employeeIds[1], p_expected_version: 2 }),
    );
    expect(auditInsert).toHaveBeenCalledTimes(3);
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "shift.updated",
        resource_id: `${employeeIds[0]}:2026-11-02`,
      }),
    );
    expect(body.results).toHaveLength(3);
    body.results.forEach((result: unknown, index: number) => {
      expect(result).toMatchObject({
        employeeId: employeeIds[index],
        date: "2026-11-02",
        status: "saved",
        cell: expect.objectContaining({ version: 3 }),
      });
    });
  });

  it("reads every cell's Before state in one query, not twice per cell (F-148)", async () => {
    const { auditInsert } = stubTables(employeeIds.map((id) => cellRow(id, 3)));

    const response = await POST(batchRequest(everyCell));

    expect(response.status).toBe(200);
    expect(serviceRpc).not.toHaveBeenCalledWith(
      "get_schedule_cell_snapshot_payload",
      expect.anything(),
    );
    expect(auditInsert).toHaveBeenCalledTimes(3);
    for (const [row] of auditInsert.mock.calls) {
      expect(row).toMatchObject({
        details: { before: { kind: "absence", absenceTypeId: 7, segments: [] } },
      });
    }
  });

  it("reports a conflicted and a refused cell without failing the others", async () => {
    const { auditInsert } = stubTables(employeeIds.map((id) => cellRow(id, 9)));
    userRpc.mockImplementation(async (_fn: string, args: Record<string, unknown>) => {
      if (args.p_emp_id === employeeIds[1]) {
        return { data: null, error: { message: "Optimistic lock failed" } };
      }
      if (args.p_emp_id === employeeIds[2]) {
        return { data: null, error: { message: "Past days are corrected, not drafted" } };
      }
      return { data: null, error: null };
    });

    const response = await POST(batchRequest(everyCell));

    expect(response.status).toBe(200);
    const { results } = await response.json();
    expect(results[0]).toMatchObject({ status: "saved", cell: expect.any(Object) });
    expect(results[1]).toMatchObject({
      status: "conflict",
      actualVersion: 9,
      cell: expect.objectContaining({ version: 9 }),
    });
    expect(results[2]).toEqual({
      employeeId: employeeIds[2],
      date: "2026-11-02",
      status: "error",
      error: "This day has passed. Open it to correct it instead.",
      code: "PAST_DAY",
    });
    // Only the cell that saved is written to the activity log.
    expect(auditInsert).toHaveBeenCalledTimes(1);
  });

  it("refuses the whole batch when the caller can't edit shifts", async () => {
    requireOrgPermissions.mockResolvedValue({
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    });

    const response = await POST(batchRequest(everyCell));

    expect(response.status).toBe(403);
    expect(userRpc).not.toHaveBeenCalled();
  });

  it("refuses more than 50 cells, or none, before checking permissions", async () => {
    const tooMany = Array.from({ length: 51 }, (_unused, index) => ({
      employeeId: employeeIds[0],
      date: `2026-11-${String((index % 28) + 1).padStart(2, "0")}`,
      input: absence,
    }));

    for (const shifts of [tooMany, []]) {
      const response = await POST(batchRequest(shifts));
      expect(response.status).toBe(400);
    }
    expect(requireOrgPermissions).not.toHaveBeenCalled();
    expect(userRpc).not.toHaveBeenCalled();
  });
});
