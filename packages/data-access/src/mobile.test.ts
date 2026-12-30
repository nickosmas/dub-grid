import { describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  fetchMobileAbsenceTypeRows,
  fetchMobileAcceptedInvitationRows,
  fetchMobileEmployeeRowsByIds,
  fetchMobileFocusAreaRowsInDepartmentOrder,
  fetchMobileManagementRosterRows,
  fetchMobileOpenShiftContextRows,
  fetchMobileNotificationsPage,
  fetchMobilePeopleRows,
  fetchMobileRoleRows,
  fetchTeamScheduleRows,
  fetchPublishedMobileScheduleRows,
  fetchMobileScheduleNoteRows,
  fetchMobileIndicatorTypeRows,
  fetchMobilePublishHistoryRows,
  countMobileShiftRequestHistory,
  fetchMobileShiftRequestHistoryRows,
  withLapsedRequestsExpired,
  insertMobileAuditLogEntry,
  type MobilePeopleQueryRow,
  type MobileShiftRequestQueryRow,
  type TeamSchedule,
} from "./mobile";

function makeRow(n: number): MobilePeopleQueryRow {
  return {
    id: `emp-${n}`,
    employee_number: n,
    first_name: `First${n}`,
    last_name: "Last",
    employment_type: null,
    status: "active",
    status_changed_at: null,
    status_note: null,
    away_until: null,
    away_absence_type_id: null,
    suspended_at: null,
    suspended_until: null,
    planned_status: null,
    planned_from: null,
    planned_until: null,
    planned_absence_type_id: null,
    first_day: null,
    certification_id: null,
    role_ids: null,
    seniority: null,
    focus_area_ids: null,
    department_ids: null,
    dept_admin_ids: null,
    phone: null,
    email: null,
    contact_notes: null,
    user_id: null,
    version: null,
  };
}

/** Fakes the `.from().select().eq().order().range()` chain, returning one page per call. */
function makeServiceClient(pages: Array<{ data: MobilePeopleQueryRow[] | null; error: unknown }>) {
  const range = vi.fn(async () => pages.shift() ?? { data: [], error: null });
  const chain = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    neq: vi.fn(() => chain),
    order: vi.fn(() => chain),
    range,
  };
  const from = vi.fn(() => chain);
  return { client: { from } as unknown as SupabaseClient, range, neq: chain.neq };
}

describe("fetchMobilePeopleRows", () => {
  it("returns all rows after one page when the result is shorter than pageSize", async () => {
    const rows = [makeRow(1), makeRow(2)];
    const { client, range } = makeServiceClient([{ data: rows, error: null }]);

    const result = await fetchMobilePeopleRows(client, "org-1", 5);

    expect(result).toEqual(rows);
    expect(range).toHaveBeenCalledTimes(1);
    expect(range).toHaveBeenCalledWith(0, 4);
  });

  it("pages past PostgREST's row cap instead of silently truncating", async () => {
    const page1 = [makeRow(1), makeRow(2)];
    const page2 = [makeRow(3), makeRow(4)];
    const page3: MobilePeopleQueryRow[] = [];
    const { client, range } = makeServiceClient([
      { data: page1, error: null },
      { data: page2, error: null },
      { data: page3, error: null },
    ]);

    const result = await fetchMobilePeopleRows(client, "org-1", 2);

    expect(result).toEqual([...page1, ...page2]);
    expect(range).toHaveBeenCalledTimes(3);
    expect(range).toHaveBeenNthCalledWith(1, 0, 1);
    expect(range).toHaveBeenNthCalledWith(2, 2, 3);
    expect(range).toHaveBeenNthCalledWith(3, 4, 5);
  });

  it("leaves the Offboarded out only when asked to", async () => {
    const managers = makeServiceClient([{ data: [makeRow(1)], error: null }]);
    await fetchMobilePeopleRows(managers.client, "org-1", 5);
    expect(managers.neq).not.toHaveBeenCalled();

    const colleagues = makeServiceClient([{ data: [makeRow(1)], error: null }]);
    await fetchMobilePeopleRows(colleagues.client, "org-1", 5, { includeOffboarded: false });
    expect(colleagues.neq).toHaveBeenCalledWith("status", "removed");
  });

  it("propagates an error without swallowing it", async () => {
    const { client } = makeServiceClient([{ data: null, error: { message: "boom" } }]);

    await expect(fetchMobilePeopleRows(client, "org-1", 5)).rejects.toEqual({
      message: "boom",
    });
  });
});

function makeShiftRequestRow(id: string, createdAt: string): MobileShiftRequestQueryRow {
  return {
    id,
    org_id: "org-1",
    type: "calloff",
    status: "approved",
    requester_emp_id: "emp-1",
    requester_shift_date: "2025-12-01",
    requester_state: {
      kind: "deleted",
      segments: [],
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
    expires_at: "2026-04-30T00:00:00.000Z",
    resolved_at: createdAt,
    created_at: createdAt,
    updated_at: createdAt,
    requester: { first_name: "Alex", last_name: "River" },
    target: null,
  };
}

function makeShiftRequestHistoryClient(rows: MobileShiftRequestQueryRow[]) {
  const result = { data: rows, error: null };
  const chain = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    neq: vi.fn(() => chain),
    in: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    or: vi.fn(() => chain),
    then: (resolve: (value: typeof result) => unknown) => Promise.resolve(resolve(result)),
  };
  const from = vi.fn(() => chain);
  return { client: { from } as unknown as SupabaseClient, chain, from };
}

describe("fetchMobileShiftRequestHistoryRows", () => {
  it("keeps terminal history tenant-scoped without filtering old shift dates", async () => {
    const oldRequest = makeShiftRequestRow(
      "00000000-0000-4000-8000-000000000001",
      "2026-04-01T10:00:00.000Z",
    );
    const { client, chain } = makeShiftRequestHistoryClient([oldRequest]);

    await expect(
      fetchMobileShiftRequestHistoryRows(client, {
        orgId: "org-1",
        employeeId: "emp-1",
        limit: 25,
      }),
    ).resolves.toEqual({ rows: [oldRequest], nextCursor: null });

    expect(chain.eq).toHaveBeenCalledWith("org_id", "org-1");
    expect(chain.or).toHaveBeenCalledWith(
      expect.stringMatching(
        /^status\.in\.\(approved,rejected,cancelled,expired\),and\(status\.in\.\(open,pending_approval\),expires_at\.lte\.\d{4}-\d\d-\d\dT[\d:.]+Z\)$/,
      ),
    );
    expect(chain.or).toHaveBeenCalledWith("requester_emp_id.eq.emp-1,target_emp_id.eq.emp-1");
    expect(chain.limit).toHaveBeenCalledWith(26);
  });

  it("finds one request whatever its status, still only among the viewer's own", async () => {
    const { client, chain } = makeShiftRequestHistoryClient([]);

    await fetchMobileShiftRequestHistoryRows(client, {
      orgId: "org-1",
      employeeId: "emp-1",
      limit: 1,
      requestId: "req-1",
    });

    expect(chain.eq).toHaveBeenCalledWith("org_id", "org-1");
    expect(chain.eq).toHaveBeenCalledWith("id", "req-1");
    expect(chain.or).toHaveBeenCalledTimes(1);
    expect(chain.or).toHaveBeenCalledWith("requester_emp_id.eq.emp-1,target_emp_id.eq.emp-1");
  });

  it("adds a search's joins and filters inside the viewer's own requests", async () => {
    const { client, chain } = makeShiftRequestHistoryClient([]);

    await fetchMobileShiftRequestHistoryRows(client, {
      orgId: "org-1",
      employeeId: "emp-1",
      limit: 25,
      search: {
        select: ",requester_match_0:employees(id)",
        filters: [{ or: "type.in.(swap)" }],
      },
    });

    expect(chain.select).toHaveBeenCalledWith(
      expect.stringContaining(",requester_match_0:employees(id)"),
    );
    expect(chain.eq).toHaveBeenCalledWith("org_id", "org-1");
    expect(chain.or).toHaveBeenCalledWith("requester_emp_id.eq.emp-1,target_emp_id.eq.emp-1");
    expect(chain.or).toHaveBeenCalledWith("type.in.(swap)");
  });

  it("narrows to approved requests, or to those that weren't", async () => {
    const approved = makeShiftRequestHistoryClient([]);
    await fetchMobileShiftRequestHistoryRows(approved.client, {
      orgId: "org-1",
      limit: 25,
      outcome: "approved",
    });
    expect(approved.chain.eq).toHaveBeenCalledWith("status", "approved");
    expect(approved.chain.neq).not.toHaveBeenCalled();

    const others = makeShiftRequestHistoryClient([]);
    await fetchMobileShiftRequestHistoryRows(others.client, {
      orgId: "org-1",
      limit: 25,
      outcome: "not_approved",
    });
    expect(others.chain.neq).toHaveBeenCalledWith("status", "approved");
    expect(others.chain.eq).not.toHaveBeenCalledWith("status", "approved");
  });

  it("uses both sort keys for deterministic pages and returns the last visible cursor", async () => {
    const first = makeShiftRequestRow(
      "00000000-0000-4000-8000-000000000003",
      "2026-04-03T10:00:00.000Z",
    );
    const second = makeShiftRequestRow(
      "00000000-0000-4000-8000-000000000002",
      "2026-04-02T10:00:00.000Z",
    );
    const overflow = makeShiftRequestRow(
      "00000000-0000-4000-8000-000000000001",
      "2026-04-01T10:00:00.000Z",
    );
    const { client, chain } = makeShiftRequestHistoryClient([first, second, overflow]);

    const result = await fetchMobileShiftRequestHistoryRows(client, {
      orgId: "org-1",
      limit: 2,
      cursor: {
        createdAt: "2026-04-04T10:00:00.000Z",
        id: "00000000-0000-4000-8000-000000000004",
      },
    });

    expect(result).toEqual({
      rows: [first, second],
      nextCursor: { createdAt: second.resolved_at, id: second.id },
    });
    expect(chain.order).toHaveBeenNthCalledWith(1, "resolved_at", {
      ascending: false,
      nullsFirst: true,
    });
    expect(chain.order).toHaveBeenNthCalledWith(2, "id", { ascending: false });
    expect(chain.or).toHaveBeenCalledWith(
      "resolved_at.lt.2026-04-04T10:00:00.000Z,and(resolved_at.eq.2026-04-04T10:00:00.000Z,id.lt.00000000-0000-4000-8000-000000000004)",
    );
  });

  it("pages on from a lapsed request the sweeper hasn't dated", async () => {
    const lapsed = {
      ...makeShiftRequestRow("00000000-0000-4000-8000-000000000002", "2026-04-02T10:00:00.000Z"),
      status: "open" as const,
      expires_at: "2026-04-05T15:00:00.000Z",
      resolved_at: null,
    };
    const next = makeShiftRequestRow(
      "00000000-0000-4000-8000-000000000001",
      "2026-04-01T10:00:00.000Z",
    );
    const { client, chain } = makeShiftRequestHistoryClient([lapsed, next]);

    const page = await fetchMobileShiftRequestHistoryRows(client, { orgId: "org-1", limit: 1 });
    // It was over when it expired, which is the day it sits under.
    expect(page.rows).toEqual([
      { ...lapsed, status: "expired", resolved_at: "2026-04-05T15:00:00.000Z" },
    ]);

    await fetchMobileShiftRequestHistoryRows(client, {
      orgId: "org-1",
      limit: 1,
      cursor: page.nextCursor,
    });
    expect(chain.or).toHaveBeenLastCalledWith(
      `resolved_at.not.is.null,and(resolved_at.is.null,id.lt.${lapsed.id})`,
    );
  });
});

describe("countMobileShiftRequestHistory", () => {
  it("counts the viewer's matching past requests in all and approved", async () => {
    const counts = { all: 7, approved: 3 };
    const queries: Array<{ eq: ReturnType<typeof vi.fn>; or: ReturnType<typeof vi.fn> }> = [];
    const from = vi.fn(() => {
      let approvedOnly = false;
      const chain = {
        select: vi.fn(() => chain),
        eq: vi.fn((column: string) => {
          if (column === "status") approvedOnly = true;
          return chain;
        }),
        or: vi.fn(() => chain),
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve(
            resolve({ count: approvedOnly ? counts.approved : counts.all, error: null }),
          ),
      };
      queries.push(chain);
      return chain;
    });

    await expect(
      countMobileShiftRequestHistory({ from } as unknown as SupabaseClient, {
        orgId: "org-1",
        employeeId: "emp-1",
        search: { select: "", filters: [{ or: "type.in.(swap)" }] },
      }),
    ).resolves.toEqual(counts);
    for (const query of queries) {
      expect(query.eq).toHaveBeenCalledWith("org_id", "org-1");
      expect(query.or).toHaveBeenCalledWith("requester_emp_id.eq.emp-1,target_emp_id.eq.emp-1");
      expect(query.or).toHaveBeenCalledWith("type.in.(swap)");
    }
  });
});

describe("withLapsedRequestsExpired", () => {
  it("reads a waiting request past its expiry as expired and leaves the rest", () => {
    const now = Date.parse("2026-12-06T22:30:00.000Z");
    const rows = [
      { id: "lapsed", status: "open", expires_at: "2026-12-06T22:30:00.000Z" },
      { id: "approving", status: "pending_approval", expires_at: "2026-12-06T22:00:00.000Z" },
      { id: "waiting", status: "open", expires_at: "2026-12-07T15:00:00.000Z" },
      { id: "done", status: "approved", expires_at: "2026-12-06T20:00:00.000Z" },
    ];
    expect(withLapsedRequestsExpired(rows, now).map((row) => [row.id, row.status])).toEqual([
      ["lapsed", "expired"],
      ["approving", "expired"],
      ["waiting", "open"],
      ["done", "approved"],
    ]);
  });
});

describe("reads that outgrow one query", () => {
  it("asks for staff by id in chunks", async () => {
    const sizes: number[] = [];
    const chain = {
      select: () => chain,
      eq: () => chain,
      in: async (_column: string, ids: string[]) => {
        sizes.push(ids.length);
        return { data: ids.map((id) => ({ id })), error: null };
      },
    };
    const client = { from: () => chain } as unknown as SupabaseClient;
    const ids = Array.from({ length: 400 }, (_, i) => `emp-${i}`);

    await expect(fetchMobileEmployeeRowsByIds(client, "org-1", ids)).resolves.toHaveLength(400);
    expect(sizes).toEqual([150, 150, 100]);
  });

  it("pages accepted invitations", async () => {
    const all = Array.from({ length: 1300 }, (_, i) => ({ email: `${i}@x.org` }));
    const chain: Record<string, unknown> = {
      range: async (from: number, to: number) => ({
        data: all.slice(from, to + 1).slice(0, 1000),
        error: null,
      }),
    };
    for (const method of ["select", "eq", "not", "gte", "lte", "order"])
      chain[method] = () => chain;
    const client = { from: () => chain } as unknown as SupabaseClient;

    await expect(
      fetchMobileAcceptedInvitationRows(client, "org-1", {
        startDate: "2026-12-01",
        endDate: "2026-12-31",
      }),
    ).resolves.toHaveLength(1300);
  });
});

describe("fetchMobileRoleRows", () => {
  it("selects role certification requirements for the mobile bootstrap", async () => {
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      is: vi.fn(() => chain),
      order: vi.fn(() =>
        Promise.resolve({
          data: [{ id: 4, name: "Nurse", abbr: "RN", required_certification_ids: [9] }],
          error: null,
        }),
      ),
    };
    const client = { from: vi.fn(() => chain) } as unknown as SupabaseClient;

    await expect(fetchMobileRoleRows(client, "org-1")).resolves.toEqual([
      { id: 4, name: "Nurse", abbr: "RN", required_certification_ids: [9] },
    ]);
    expect(chain.select).toHaveBeenCalledWith("id, name, abbr, required_certification_ids");
  });
});

describe("insertMobileAuditLogEntry", () => {
  it("does not fail an already-committed mutation when activity logging fails", async () => {
    const error = { message: "audit_log unavailable" };
    const insert = vi.fn(async () => ({ error }));
    const from = vi.fn(() => ({ insert }));
    const serviceClient = { from } as unknown as SupabaseClient;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      insertMobileAuditLogEntry(serviceClient, {
        org_id: "org-1",
        actor_id: "actor-1",
        actor_email: "actor@example.com",
        action: "employee.updated",
        resource_type: "employee",
        resource_id: "employee-1",
        details: {},
        ip_address: null,
        user_agent: null,
      }),
    ).resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalledWith(
      "Mobile activity-log write failed",
      expect.objectContaining({ action: "employee.updated", orgId: "org-1" }),
    );
    errorSpy.mockRestore();
  });
});

describe("fetchMobilePublishHistoryRows", () => {
  function makeHistoryClient(changes: unknown[]) {
    const order = vi.fn(async () => ({
      data: [
        {
          published_by: "user-1",
          start_date: "2026-05-04",
          end_date: "2026-05-10",
          published_at: "2026-05-06T17:00:00.000Z",
          change_count: changes.length,
          schedule_publish_changes: changes,
        },
      ],
      error: null,
    }));
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      order,
    };
    return { from: vi.fn(() => chain) } as unknown as SupabaseClient;
  }

  it("asks for no changes when only the published dates are wanted", async () => {
    const client = makeHistoryClient([]);
    const rows = await fetchMobilePublishHistoryRows(client, "org-1", { datesOnly: true });
    const select = (
      client.from("publish_history") as unknown as { select: ReturnType<typeof vi.fn> }
    ).select;
    expect(select.mock.calls[0][0]).not.toContain("schedule_publish_changes");
    expect(rows[0]).toMatchObject({ start_date: "2026-05-04", changes: [] });
  });

  // Notes share schedule_publish_changes with cells, and mobile has no note
  // surface. Left in, a note row reaches the app as a "New" with no state.
  it("drops published note changes", async () => {
    const rows = await fetchMobilePublishHistoryRows(
      makeHistoryClient([
        {
          emp_id: "emp-1",
          date: "2026-05-04",
          kind: "new",
          from_state: null,
          to_state: {
            type: "note",
            indicatorTypeId: 7,
            focusAreaId: 3,
            indicatorName: "Float",
            indicatorColor: "#ff0000",
          },
        },
        {
          emp_id: "emp-2",
          date: "2026-05-05",
          kind: "modified",
          from_state: null,
          to_state: {
            kind: "worked",
            segments: [{ shiftId: 1, jobId: 2, position: 0 }],
            absenceTypeId: null,
            customStartTime: null,
            customEndTime: null,
            seriesId: null,
            fromRecurring: false,
          },
        },
      ]),
      "org-1",
    );

    expect(rows[0].changes).toHaveLength(1);
    expect(rows[0].changes[0].empId).toBe("emp-2");
  });

  function makeFilterRecordingClient() {
    const calls: Array<[string, string, unknown]> = [];
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn((column: string, value: unknown) => {
        calls.push(["eq", column, value]);
        return chain;
      }),
      gte: vi.fn((column: string, value: unknown) => {
        calls.push(["gte", column, value]);
        return chain;
      }),
      lte: vi.fn((column: string, value: unknown) => {
        calls.push(["lte", column, value]);
        return chain;
      }),
      order: vi.fn(() => chain),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve),
    };
    return { client: { from: vi.fn(() => chain) } as unknown as SupabaseClient, calls };
  }

  it("narrows the embedded changes to the range and person when asked", async () => {
    const { client, calls } = makeFilterRecordingClient();

    await fetchMobilePublishHistoryRows(client, "org-1", {
      startDate: "2026-05-04",
      endDate: "2026-05-10",
      changesInRange: { employeeId: "emp-1" },
    });

    expect(calls).toEqual(
      expect.arrayContaining([
        ["gte", "schedule_publish_changes.date", "2026-05-04"],
        ["lte", "schedule_publish_changes.date", "2026-05-10"],
        ["eq", "schedule_publish_changes.emp_id", "emp-1"],
      ]),
    );
  });

  it("keeps every change of a publish otherwise, for whole-publish counts", async () => {
    const { client, calls } = makeFilterRecordingClient();

    await fetchMobilePublishHistoryRows(client, "org-1", {
      startDate: "2026-05-04",
      endDate: "2026-05-10",
    });

    expect(calls.filter(([, column]) => column.startsWith("schedule_publish_changes"))).toEqual([]);
  });
});

describe("fetchTeamScheduleRows", () => {
  const input = { orgId: "org-1", startDate: "2026-09-01", endDate: "2026-09-30" };
  const ana = { id: "emp-1", first_name: "Ana", last_name: "Ruiz", org_id: "org-1" };
  const none = [null, null, null, null] as const;

  function makeClient(result: { data: TeamSchedule | null; error: unknown }) {
    const rpc = vi.fn(async (_name: string, _args: unknown, _options: unknown) => result);
    return { client: { rpc } as unknown as SupabaseClient, rpc };
  }

  it("puts a day's shifts, drafts and absences back together under their person", async () => {
    const { client } = makeClient({
      data: {
        shifts: [
          [
            "emp-1",
            "2026-09-01",
            12,
            "draft",
            "deleted",
            null,
            ...none,
            null,
            null,
            null,
            null,
            null,
          ],
          [
            "emp-1",
            "2026-09-01",
            12,
            "published",
            "worked",
            7,
            null,
            null,
            "11:00",
            "15:00",
            0,
            101,
            91,
            false,
            "key-a",
          ],
          [
            "emp-1",
            "2026-09-01",
            12,
            "published",
            "worked",
            7,
            null,
            null,
            "11:00",
            "15:00",
            1,
            null,
            92,
            true,
            "key-b",
          ],
          [
            "emp-1",
            "2026-09-02",
            null,
            "published",
            "absence",
            8,
            ...none,
            null,
            null,
            null,
            null,
            null,
          ],
        ],
        staff: [ana],
      },
      error: null,
    });

    const rows = await fetchTeamScheduleRows(client, input);

    expect(rows.map((row) => [row.emp_id, row.date, row.focus_area_id, row.employees])).toEqual([
      ["emp-1", "2026-09-01", 12, ana],
      ["emp-1", "2026-09-02", null, ana],
    ]);
    expect(rows[0].snapshots).toEqual([
      expect.objectContaining({ snapshot_kind: "draft", state_kind: "deleted", segments: [] }),
      expect.objectContaining({
        snapshot_kind: "published",
        state_kind: "worked",
        absence_type_id: 7,
        absence_start_time: "11:00",
        absence_end_time: "15:00",
        segments: [
          { position: 0, shift_id: 101, job_id: 91, is_mentored: false, shift_key: "key-a" },
          { position: 1, shift_id: null, job_id: 92, is_mentored: true, shift_key: "key-b" },
        ],
      }),
    ]);
    expect(rows[1].snapshots).toEqual([
      expect.objectContaining({ state_kind: "absence", absence_type_id: 8, segments: [] }),
    ]);
  });

  it("asks for one organization, one person and nobody hidden", async () => {
    const { client, rpc } = makeClient({ data: { shifts: [], staff: [] }, error: null });

    const rows = await fetchTeamScheduleRows(client, {
      ...input,
      employeeId: "emp-7",
      hiddenUserIds: ["qa-1", "qa-2"],
    });

    expect(rows).toEqual([]);
    expect(rpc).toHaveBeenCalledExactlyOnceWith(
      "team_schedule_in_range",
      {
        p_org_id: "org-1",
        p_start_date: "2026-09-01",
        p_end_date: "2026-09-30",
        p_emp_id: "emp-7",
        p_hidden_user_ids: ["qa-1", "qa-2"],
      },
      { get: true },
    );
  });

  it("reads with a GET, so a dropped connection is retried, and never sends null as text", async () => {
    const requests: Array<{ method?: string; url: URL }> = [];
    const client = createClient("http://localhost:1", "key", {
      auth: { persistSession: false },
      global: {
        fetch: async (url, init) => {
          requests.push({ method: init?.method, url: new URL(String(url)) });
          return Response.json({ shifts: [], staff: [] });
        },
      },
    });

    await fetchTeamScheduleRows(client, input);

    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe("GET");
    expect(Object.fromEntries(requests[0].url.searchParams)).toEqual({
      p_org_id: "org-1",
      p_start_date: "2026-09-01",
      p_end_date: "2026-09-30",
      p_hidden_user_ids: "{}",
    });
  });

  it("surfaces an error instead of returning an empty schedule", async () => {
    const { client } = makeClient({ data: null, error: { message: "boom" } });

    await expect(fetchTeamScheduleRows(client, input)).rejects.toEqual({ message: "boom" });
  });
});

// 42b: the notes the schedule loaders filter per viewer.
describe("fetchMobileScheduleNoteRows", () => {
  const input = { orgId: "org-1", startDate: "2026-09-01", endDate: "2026-09-30" };

  function makeNoteClient(pages: Array<{ data: unknown[] | null; error: unknown }>) {
    const range = vi.fn(async () => pages.shift() ?? { data: [], error: null });
    const chain = {
      select: vi.fn((_columns: string) => chain),
      eq: vi.fn(() => chain),
      gte: vi.fn(() => chain),
      lte: vi.fn(() => chain),
      order: vi.fn((_column: string) => chain),
      range,
    };
    const from = vi.fn(() => chain);
    return { client: { from } as unknown as SupabaseClient, chain, from, range };
  }

  it("reads every page of the organization's notes with their indicator types", async () => {
    const note = (n: number) => ({ emp_id: `emp-${n}`, date: "2026-09-01", status: "published" });
    const { client, chain, from, range } = makeNoteClient([
      { data: [note(1), note(2)], error: null },
      { data: [note(3)], error: null },
    ]);

    const result = await fetchMobileScheduleNoteRows(client, input, 2);

    expect(result).toHaveLength(3);
    expect(from).toHaveBeenCalledWith("schedule_notes");
    expect(chain.select.mock.calls[0]![0]).toContain("indicator_types(name, color)");
    expect(chain.eq).toHaveBeenCalledWith("org_id", "org-1");
    expect(chain.gte).toHaveBeenCalledWith("date", "2026-09-01");
    expect(chain.lte).toHaveBeenCalledWith("date", "2026-09-30");
    expect(range).toHaveBeenNthCalledWith(2, 2, 3);
    expect(chain.eq).not.toHaveBeenCalledWith("emp_id", expect.anything());
  });

  it("scopes to one employee and surfaces an error", async () => {
    const { client, chain } = makeNoteClient([{ data: [], error: null }]);
    await fetchMobileScheduleNoteRows(client, { ...input, employeeId: "emp-7" }, 2);
    expect(chain.eq).toHaveBeenCalledWith("emp_id", "emp-7");

    const failing = makeNoteClient([{ data: null, error: { message: "boom" } }]);
    await expect(fetchMobileScheduleNoteRows(failing.client, input, 2)).rejects.toEqual({
      message: "boom",
    });
  });
});

describe("fetchMobileIndicatorTypeRows", () => {
  it("reads the organization's active types in their configured order", async () => {
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      is: vi.fn(() => chain),
      order: vi.fn((_column: string) => chain),
      then: (resolve: (value: unknown) => void) =>
        resolve({ data: [{ id: 7, name: "Float", color: "#ff0000", sort_order: 1 }], error: null }),
    };
    const from = vi.fn(() => chain);

    const rows = await fetchMobileIndicatorTypeRows({ from } as unknown as SupabaseClient, "org-1");

    expect(rows).toHaveLength(1);
    expect(from).toHaveBeenCalledWith("indicator_types");
    expect(chain.eq).toHaveBeenCalledWith("org_id", "org-1");
    expect(chain.is).toHaveBeenCalledWith("archived_at", null);
    expect(chain.order.mock.calls.map(([column]) => column)).toEqual(["sort_order", "id"]);
  });
});

describe("fetchMobileNotificationsPage", () => {
  function makeNotificationsClient(rows: unknown[]) {
    const chain: Record<string, ReturnType<typeof vi.fn>> = {};
    for (const method of ["select", "eq", "order", "limit", "is", "not", "or"]) {
      chain[method] = vi.fn(() => chain);
    }
    // The builder is awaited, so it must also be thenable.
    (chain as unknown as { then: unknown }).then = (resolve: (value: unknown) => unknown) =>
      resolve({ data: rows, error: null });
    const rpc = vi.fn(async () => ({ data: 0, error: null }));
    return {
      client: { from: vi.fn(() => chain), rpc } as unknown as SupabaseClient,
      chain,
    };
  }

  it("asks for one alert by id, so a deep link is not limited to the first page", async () => {
    const { client, chain } = makeNotificationsClient([
      { id: "alert-1", type: "x", channel: "in_app", created_at: "2026-01-01T00:00:00.000Z" },
    ]);

    const page = await fetchMobileNotificationsPage(client, { id: "alert-1", limit: 1 });

    expect(chain.eq).toHaveBeenCalledWith("id", "alert-1");
    expect(page.notifications).toHaveLength(1);
  });

  it("does not let the inbox filters hide the alert a link names", async () => {
    const { client, chain } = makeNotificationsClient([
      {
        id: "alert-1",
        type: "x",
        channel: "in_app",
        created_at: "2026-01-01T00:00:00.000Z",
        archived_at: "2026-01-02T00:00:00.000Z",
      },
    ]);

    // No archived argument, and the alert is archived: a filtered page would
    // miss it, a lookup must not.
    const page = await fetchMobileNotificationsPage(client, { id: "alert-1", limit: 1 });

    expect(page.notifications).toHaveLength(1);
    expect(chain.is).not.toHaveBeenCalled();
    expect(chain.not).not.toHaveBeenCalled();
    expect(chain.or).not.toHaveBeenCalled();
  });

  it("leaves the id filter off an ordinary page", async () => {
    const { client, chain } = makeNotificationsClient([]);

    await fetchMobileNotificationsPage(client, { limit: 25 });

    expect(chain.eq).not.toHaveBeenCalledWith("id", expect.anything());
  });
});

describe("fetchMobileManagementRosterRows", () => {
  /** Each call builds its own chain, as the real single-use builder does. */
  function rosterClient(memberships: unknown[], invitations: unknown[]) {
    const ranges: Record<string, Array<[number, number]>> = {};
    const rowsByTable: Record<string, unknown[]> = {
      organization_memberships: memberships,
      invitations,
    };
    const client = {
      from(table: string) {
        const chain: Record<string, unknown> = {};
        for (const method of ["select", "eq", "is", "in", "order"]) {
          chain[method] = vi.fn(() => chain);
        }
        chain.range = vi.fn(async (from: number, to: number) => {
          (ranges[table] ??= []).push([from, to]);
          return { data: (rowsByTable[table] ?? []).slice(from, to + 1), error: null };
        });
        return chain;
      },
      auth: {
        admin: {
          getUserById: vi.fn(async (id: string) => ({
            data: { user: { id, email: `${id}@dubgrid.test` } },
            error: null,
          })),
        },
      },
    } as unknown as SupabaseClient;
    return { client, ranges };
  }

  it("pages both lists, so a large organization's roster is not cut at the API row cap", async () => {
    const pageSize = 500;
    const memberships = Array.from({ length: pageSize + 2 }, (_, index) => ({
      user_id: `user-${index}`,
      org_role: "admin",
      department_ids: [1],
      dept_admin_ids: [],
      updated_at: null,
      phone: null,
    }));

    const { client, ranges } = rosterClient(memberships, []);
    const rows = await fetchMobileManagementRosterRows(client, "org-1");

    expect(rows.memberships).toHaveLength(pageSize + 2);
    expect(ranges.organization_memberships).toEqual([
      [0, pageSize - 1],
      [pageSize, pageSize * 2 - 1],
    ]);
  });
});

describe("fetchPublishedMobileScheduleRows", () => {
  it("keeps a worked cell's rest-of-day absence in its state (item 45)", async () => {
    const data: TeamSchedule = {
      shifts: [
        [
          "emp-1",
          "2026-04-14",
          null,
          "published",
          "worked",
          9,
          "07:00",
          "11:00",
          "11:00",
          "15:00",
          0,
          1,
          10,
          null,
          null,
        ],
      ],
      staff: [{ id: "emp-1", first_name: "Ada", last_name: "Lane", org_id: "org-1" }],
    };
    const client = {
      rpc: vi.fn(async () => ({ data, error: null })),
    } as unknown as SupabaseClient;

    const [published] = await fetchPublishedMobileScheduleRows(client, {
      orgId: "org-1",
      startDate: "2026-04-14",
      endDate: "2026-04-14",
    });

    expect(published?.state).toMatchObject({
      kind: "worked",
      absenceTypeId: 9,
      customStartTime: "07:00",
      absenceStartTime: "11:00",
      absenceEndTime: "15:00",
      segments: [{ shiftId: 1, jobId: 10, position: 0 }],
    });
  });
});

describe("fetchMobileFocusAreaRowsInDepartmentOrder", () => {
  it("lists focus areas in their departments' order, as Settings does", async () => {
    // Nursing's wings and Visiting Nursing's own area each start at 0, so
    // ordering by the focus area's sort order alone put Visiting Nursing first.
    const tables: Record<string, unknown[]> = {
      focus_areas: [
        { id: 4, name: "Visiting Nursing", department_id: 20, sort_order: 0 },
        { id: 1, name: "Skilled Nursing", department_id: 10, sort_order: 0 },
        { id: 3, name: "Sheltered Care", department_id: 10, sort_order: 2 },
        { id: 2, name: "Night Nursing", department_id: 10, sort_order: 1 },
      ],
      departments: [
        { id: 20, type: "scheduled", sort_order: 1 },
        { id: 10, type: "scheduled", sort_order: 0 },
      ],
    };
    const client = {
      from: (table: string) => {
        const result = { data: tables[table], error: null };
        const chain = {
          select: () => chain,
          eq: () => chain,
          is: () => Promise.resolve(result),
        };
        return chain;
      },
    } as unknown as SupabaseClient;

    const rows = await fetchMobileFocusAreaRowsInDepartmentOrder(client, "org-1");

    expect(rows.map((row) => row.name)).toEqual([
      "Skilled Nursing",
      "Night Nursing",
      "Sheltered Care",
      "Visiting Nursing",
    ]);
    expect(rows[0]).toEqual({ id: 1, name: "Skilled Nursing", department_id: 10 });
  });
});

describe("fetchMobileAbsenceTypeRows", () => {
  function absenceTypesClient() {
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      is: vi.fn(() => query),
      order: vi.fn(async () => ({ data: [], error: null })),
    };
    return { query, client: { from: () => query } as unknown as SupabaseClient };
  }

  it("leaves archived types out of what can be chosen", async () => {
    const { query, client } = absenceTypesClient();
    await fetchMobileAbsenceTypeRows(client, "org-1");
    expect(query.is).toHaveBeenCalledWith("archived_at", null);
  });

  it("keeps them for naming a day already given one", async () => {
    const { query, client } = absenceTypesClient();
    await fetchMobileAbsenceTypeRows(client, "org-1", { includeArchived: true });
    expect(query.is).not.toHaveBeenCalled();
  });
});

describe("fetchMobileOpenShiftContextRows", () => {
  /** Every table answers windowed, capped at 1,000 rows as PostgREST does. */
  function cappedClient(rowsByTable: Record<string, unknown[]>) {
    const from = vi.fn((table: string) => {
      const rows = rowsByTable[table] ?? [];
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq", "is", "in", "or", "neq", "order"]) {
        chain[method] = vi.fn(() => chain);
      }
      chain.maybeSingle = vi.fn(async () => ({ data: rows[0] ?? null, error: null }));
      chain.range = vi.fn(async (start: number, end: number) => ({
        data: rows.slice(start, Math.min(end + 1, start + 1000)),
        error: null,
      }));
      (chain as { then: unknown }).then = (resolve: (value: unknown) => unknown) =>
        resolve({ data: rows.slice(0, 1000), error: null });
      return chain;
    });
    return { from } as unknown as SupabaseClient;
  }

  it("keeps every coverage requirement and active person past the response cap", async () => {
    const requirements = Array.from({ length: 1200 }, (_, id) => ({ id }));
    const employees = Array.from({ length: 1100 }, (_, id) => ({ id: `emp-${id}` }));
    const client = cappedClient({
      coverage_requirements: requirements,
      employees,
      organizations: [{ coverage_rule_config: null, default_shift_enabled: true }],
    });

    const rows = await fetchMobileOpenShiftContextRows(client, "org-1");

    expect(rows.coverageRequirementRows).toHaveLength(1200);
    expect(rows.employeeRows).toHaveLength(1100);
  });
});
