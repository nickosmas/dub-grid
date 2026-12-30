import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const requireOrgPermissions = vi.fn();
const validateCsrfOrigin = vi.fn();
const getServiceClient = vi.fn();

vi.mock("@/app/api/shared/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/api/shared/permissions")>()),
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
}));
vi.mock("@/lib/csrf", () => ({
  validateCsrfOrigin: (req: NextRequest) => validateCsrfOrigin(req),
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => getServiceClient(),
}));

const REAL_ORG = "11111111-1111-1111-1111-111111111111";
const SANDBOX_ORG = "22222222-2222-2222-2222-222222222222";

/** Captures the org id passed to `.eq("org_id", <id>)` on the certifications read. */
function buildServiceClient() {
  const captured: { orgId: string | null } = { orgId: null };
  const chain: Record<string, unknown> = {};
  const passthrough = () => chain;
  chain.select = passthrough;
  chain.order = passthrough;
  chain.is = passthrough;
  chain.eq = (col: string, val: string) => {
    if (col === "org_id") captured.orgId = val;
    return chain;
  };
  // The query is awaited at the end of the chain.
  chain.then = (resolve: (v: { data: unknown[]; error: null }) => unknown) =>
    resolve({ data: [], error: null });
  const client = { from: () => chain };
  return { client, captured };
}

function makeRequest(orgId: string): NextRequest {
  return new NextRequest(
    `https://app.test/api/settings/config?action=fetchCertifications&orgId=${orgId}`,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  validateCsrfOrigin.mockReturnValue(null);
});

describe("GET /api/settings/config", () => {
  it("reads from the effective (sandbox-redirected) org, not the raw query orgId", async () => {
    const { client, captured } = buildServiceClient();
    getServiceClient.mockReturnValue(client);
    // requireOrgPermissions redirects a sandbox caller to their sandbox org.
    requireOrgPermissions.mockResolvedValue({
      actor: { id: "actor-1" },
      serviceClient: client,
      orgId: SANDBOX_ORG,
    });

    const { GET } = await import("./route");
    const res = await GET(makeRequest(REAL_ORG));

    expect(res?.status).toBe(200);
    // The query param was the real org, but the read must hit the sandbox org.
    expect(captured.orgId).toBe(SANDBOX_ORG);
    expect(captured.orgId).not.toBe(REAL_ORG);
  });
});

describe("department authorization", () => {
  function forbid() {
    requireOrgPermissions.mockResolvedValue({
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    });
  }

  it("lets label viewers read departments but only focus-area managers change them", async () => {
    const { client } = buildServiceClient();
    getServiceClient.mockReturnValue(client);
    forbid();
    const { GET, POST } = await import("./route");

    await GET(
      new NextRequest(
        `https://app.test/api/settings/config?action=fetchDepartments&orgId=${REAL_ORG}`,
      ),
    );
    const canRead = requireOrgPermissions.mock.calls[0][2];
    expect(canRead({ canViewOrgLabels: true })).toBe(true);
    expect(canRead({ canViewFocusAreas: true })).toBe(true);
    expect(canRead({})).toBeFalsy();

    await POST(
      new NextRequest("https://app.test/api/settings/config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "saveDepartments",
          orgId: REAL_ORG,
          items: [],
          existing: [],
        }),
      }),
    );
    const canManage = requireOrgPermissions.mock.calls[1][2];
    expect(canManage({ canManageFocusAreas: true })).toBe(true);
    expect(canManage({ isSuperAdmin: true })).toBe(true);
    expect(canManage({ canManageOrgLabels: true })).toBeFalsy();
  });
});

describe("delete dependency checks", () => {
  it("counts schedule usage with one RPC instead of reading every cell", async () => {
    const tables: string[] = [];
    const chain: Record<string, unknown> = {};
    const passthrough = () => chain;
    chain.select = passthrough;
    chain.is = passthrough;
    chain.eq = passthrough;
    chain.contains = passthrough;
    chain.order = passthrough;
    chain.or = passthrough;
    chain.limit = passthrough;
    chain.range = passthrough;
    chain.maybeSingle = async () => ({ data: null, error: null });
    chain.then = (resolve: (v: { data: unknown[]; count: number; error: null }) => unknown) =>
      resolve({ data: [], count: 0, error: null });
    const rpc = vi.fn(async () => ({ data: 3, error: null }));
    const client = {
      from: (table: string) => {
        tables.push(table);
        return chain;
      },
      rpc,
    };
    getServiceClient.mockReturnValue(client);
    requireOrgPermissions.mockResolvedValue({
      actor: { id: "actor-1" },
      serviceClient: client,
      orgId: REAL_ORG,
    });

    const { GET } = await import("./route");
    const res = await GET(
      new NextRequest(
        `https://app.test/api/settings/config?action=checkJobDependencies&orgId=${REAL_ORG}&itemId=42`,
      ),
    );

    expect(res?.status).toBe(200);
    expect(await res?.json()).toMatchObject({ hasDependencies: true, summary: "Used by 3 shifts" });
    expect(rpc).toHaveBeenCalledWith("count_schedule_cell_usage", {
      p_org_id: REAL_ORG,
      p_shift_id: null,
      p_job_id: 42,
      p_absence_type_id: null,
    });
    expect(tables).not.toContain("schedule_cells");
  });

  it("leaves internal accounts out of a client's count but still blocks the delete", async () => {
    // Two staff hold the role; one is an internal account.
    const client = {
      from: (table: string) => {
        let count = table === "employees" ? 2 : 0;
        const chain: Record<string, unknown> = {};
        const passthrough = () => chain;
        chain.select = passthrough;
        chain.is = passthrough;
        chain.eq = passthrough;
        chain.contains = passthrough;
        chain.or = () => {
          count = 1;
          return chain;
        };
        chain.then = (resolve: (v: unknown) => unknown) =>
          resolve(
            table === "profiles"
              ? { data: [{ id: "qa-person" }], error: null }
              : { data: [], count, error: null },
          );
        return chain;
      },
    };
    getServiceClient.mockReturnValue(client);
    const { GET } = await import("./route");

    async function roleCheckFor(isGridmaster: boolean) {
      requireOrgPermissions.mockResolvedValue({
        actor: { id: "actor-1" },
        permissions: { isGridmaster },
        serviceClient: client,
        orgId: REAL_ORG,
      });
      const res = await GET(
        new NextRequest(
          `https://app.test/api/settings/config?action=checkRoleDependencies&orgId=${REAL_ORG}&itemId=7`,
        ),
      );
      return res?.json();
    }

    expect(await roleCheckFor(false)).toMatchObject({
      summary: "Used by 1 employee",
      hasAnyReferences: true,
    });
    expect(await roleCheckFor(true)).toMatchObject({
      summary: "Used by 2 employees",
      hasAnyReferences: true,
    });
  });
});

describe("deleting only what nothing uses", () => {
  /** Every reference check finds nothing, except rows in `usedTables`. */
  /** A table whose count failed, which must never read as unused. */
  let failingTable: string | null = null;
  afterEach(() => {
    failingTable = null;
  });

  function referenceClient(usedTables: string[], dayOffAbsenceTypeId: number | null = null) {
    const writes: Array<{ table: string; op: string }> = [];
    const contains: Array<{ table: string; column: string; values: unknown }> = [];
    const client = {
      from: (table: string) => {
        const chain: Record<string, unknown> = {};
        const passthrough = () => chain;
        for (const method of ["select", "eq", "is", "in", "or", "order", "limit", "not", "range"]) {
          chain[method] = passthrough;
        }
        chain.contains = (column: string, values: unknown) => {
          contains.push({ table, column, values });
          return chain;
        };
        chain.delete = () => {
          writes.push({ table, op: "delete" });
          return chain;
        };
        chain.update = () => {
          writes.push({ table, op: "update" });
          return chain;
        };
        chain.insert = passthrough;
        chain.maybeSingle = async () => ({
          data:
            table === "organizations"
              ? {
                  coverage_rule_config: { mentoredCoverageCreditPercent: 100, dayOffAbsenceTypeId },
                }
              : null,
          error: null,
        });
        chain.then = (resolve: (v: unknown) => unknown) =>
          resolve(
            table === failingTable
              ? { data: null, count: null, error: { message: "statement timeout" } }
              : usedTables.includes(table)
                ? { data: [{ id: 1 }], count: 1, error: null }
                : { data: [], count: 0, error: null },
          );
        return chain;
      },
      rpc: async () => ({ data: 0, error: null }),
    };
    getServiceClient.mockReturnValue(client);
    requireOrgPermissions.mockResolvedValue({
      actor: { id: "actor-1", email: "a@example.com" },
      serviceClient: client,
      orgId: REAL_ORG,
    });
    return { writes, contains };
  }

  async function remove(action: string, itemId: number) {
    const { POST } = await import("./route");
    const res = await POST(
      new NextRequest("https://app.test/api/settings/config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, orgId: REAL_ORG, itemId, hard: true }),
      }),
    );
    expect(res?.status).toBe(200);
  }

  it.each([
    ["deleteShiftCategory", "shift_categories", "day_staffing_needs"],
    ["deleteJobDefinition", "jobs", "day_staffing_needs"],
    ["deleteFocusArea", "focus_areas", "day_staffing_needs"],
    ["deleteShiftCategory", "shift_categories", "schedule_publish_changes"],
    ["deleteJobDefinition", "jobs", "shift_request_changes"],
    ["deleteAbsenceType", "absence_types", "schedule_cell_corrections"],
    ["deleteAbsenceType", "absence_types", "shift_requests"],
  ])("%s never deletes a row of %s that %s names", async (action, table, usedBy) => {
    const { writes } = referenceClient([usedBy]);
    await remove(action, 5);
    expect(writes).not.toContainEqual({ table, op: "delete" });
  });

  it.each([
    ["deleteShiftCategory", "shift_categories", "employee_shift_preferences", "shift_ids"],
    ["deleteJobDefinition", "jobs", "employee_job_preferences", "job_ids"],
  ])(
    "%s archives an item someone's shift preferences name",
    async (action, table, preferences, column) => {
      const { writes, contains } = referenceClient([preferences]);

      await remove(action, 5);

      expect(contains).toContainEqual({ table: preferences, column, values: [5] });
      expect(writes).toEqual([{ table, op: "update" }]);
    },
  );

  it("archives a shift only a recurring schedule past the first 1,000 names (F-308)", async () => {
    const { writes } = referenceClient([]);
    const client = getServiceClient() as { from: (table: string) => Record<string, unknown> };
    const from = client.from;
    const rows = Array.from({ length: 1_100 }, (_, index) => ({
      id: `rec-${index}`,
      state: { kind: "worked", segments: [{ shiftId: index === 1_099 ? 5 : 6, jobId: 7 }] },
    }));
    client.from = (table) => {
      const chain = from(table);
      if (table === "recurring_shifts") {
        chain.range = async (start: number, end: number) => ({
          data: rows.slice(start, Math.min(end + 1, start + 1_000)),
          error: null,
        });
      }
      return chain;
    };

    await remove("deleteShiftCategory", 5);

    expect(writes).toEqual([{ table: "shift_categories", op: "update" }]);
  });

  it("changes nothing when it can't tell whether a job is in use (F-349)", async () => {
    const { writes } = referenceClient([]);
    failingTable = "employee_job_preferences";
    const { POST } = await import("./route");

    const response = await POST(
      new NextRequest("https://app.test/api/settings/config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "deleteJobDefinition",
          orgId: REAL_ORG,
          itemId: 5,
          hard: true,
        }),
      }),
    ).catch((error: unknown) => error);

    expect(response instanceof Response ? response.status : 500).toBeGreaterThanOrEqual(500);
    expect(writes).toEqual([]);
  });

  it("archives the absence Schedule Rules saved as the day off absence", async () => {
    const { writes } = referenceClient([], 9);

    await remove("deleteAbsenceType", 9);

    expect(writes).toEqual([{ table: "absence_types", op: "update" }]);
  });

  it.each([
    ["deleteShiftCategory", "shift_categories"],
    ["deleteJobDefinition", "jobs"],
    ["deleteAbsenceType", "absence_types"],
  ])("%s still deletes an item nothing uses", async (action, table) => {
    const { writes } = referenceClient([], 3);

    await remove(action, 5);

    expect(writes).toEqual([{ table, op: "delete" }]);
  });

  it("reports the day off absence as in use, so the dialog offers Archive", async () => {
    referenceClient([], 9);
    const { GET } = await import("./route");

    const res = await GET(
      new NextRequest(
        `https://app.test/api/settings/config?action=checkAbsenceTypeDependencies&orgId=${REAL_ORG}&itemId=9`,
      ),
    );

    expect(await res?.json()).toMatchObject({ hasAnyReferences: true });
  });
});

describe("saving coverage requirements", () => {
  function recordingClient() {
    const inserts: { table: string; rows: unknown }[] = [];
    const client = {
      from: (table: string) => {
        const chain: Record<string, unknown> = {};
        const passthrough = () => chain;
        chain.delete = passthrough;
        chain.select = passthrough;
        chain.order = passthrough;
        chain.eq = passthrough;
        chain.is = passthrough;
        chain.in = passthrough;
        chain.maybeSingle = async () => ({ data: null, error: null });
        chain.range = async () => ({ data: [], error: null });
        chain.insert = (rows: unknown) => {
          inserts.push({ table, rows });
          return chain;
        };
        chain.then = (resolve: (v: { data: unknown[]; error: null }) => unknown) =>
          resolve({ data: [], error: null });
        return chain;
      },
      rpc: async (fn: string, args: Record<string, unknown>) => {
        inserts.push({ table: fn, rows: args });
        return { data: 1, error: null };
      },
    };
    return { client, inserts };
  }

  async function save(requirements: unknown[]) {
    const { client, inserts } = recordingClient();
    getServiceClient.mockReturnValue(client);
    requireOrgPermissions.mockResolvedValue({
      actor: { id: "actor-1" },
      serviceClient: client,
      orgId: REAL_ORG,
    });
    const { POST } = await import("./route");
    const res = await POST(
      new NextRequest("https://app.test/api/settings/config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "saveCoverageRequirements",
          orgId: REAL_ORG,
          focusAreaId: 1,
          jobId: 2,
          preferredShiftId: 3,
          requirements,
        }),
      }),
    );
    return {
      status: res?.status,
      calls: inserts.filter((insert) => insert.table === "replace_coverage_requirements"),
    };
  }

  it("replaces the option's requirements in one call, with the maximum on each row", async () => {
    const { status, calls } = await save([{ dayOfWeek: null, minStaff: 1, maxStaff: 1 }]);
    expect(status).toBe(200);
    expect(calls).toEqual([
      {
        table: "replace_coverage_requirements",
        rows: {
          p_org_id: REAL_ORG,
          p_focus_area_id: 1,
          p_job_id: 2,
          p_preferred_shift_id: 3,
          p_requirements: [{ day_of_week: null, min_staff: 1, max_staff: 1 }],
        },
      },
    ]);
  });

  it("refuses a maximum below the minimum, and saves no limit when none is sent", async () => {
    expect((await save([{ dayOfWeek: 1, minStaff: 3, maxStaff: 2 }])).status).toBe(400);
    const { calls } = await save([{ dayOfWeek: 1, minStaff: 3 }]);
    expect((calls[0].rows as { p_requirements: unknown }).p_requirements).toEqual([
      { day_of_week: 1, min_staff: 3, max_staff: null },
    ]);
  });
});

describe("batch saves", () => {
  type Failures = { name?: string; rpcFocusAreaId?: number; coverageJobId?: number };

  /** Records writes; a row named `failures.name` (or a matching rpc or coverage job) is refused. */
  function batchClient(
    failures: Failures = {},
    focusAreaRows: Array<{ id: number; name: string }> = [],
  ) {
    const audits: Array<Record<string, unknown>> = [];
    const writes: Array<{ table: string; op: string; payload: unknown }> = [];
    let nextId = 100;
    let savedJob: Record<string, unknown> | null = null;
    const client = {
      from: (table: string) => {
        let payload: unknown = null;
        const chain: Record<string, unknown> = {};
        const passthrough = () => chain;
        for (const method of ["select", "eq", "is", "in", "order", "limit", "not", "contains"]) {
          chain[method] = passthrough;
        }
        chain.delete = () => {
          writes.push({ table, op: "delete", payload: null });
          return chain;
        };
        chain.insert = (rows: unknown) => {
          payload = rows;
          if (table === "audit_log") audits.push(...([rows].flat() as Record<string, unknown>[]));
          else writes.push({ table, op: "insert", payload: rows });
          return chain;
        };
        chain.update = (row: unknown) => {
          payload = row;
          writes.push({ table, op: "update", payload: row });
          return chain;
        };
        chain.single = async () => {
          if (table === "jobs" && payload === null) return { data: savedJob, error: null };
          const row = payload as Record<string, unknown>;
          if (failures.name && row.name === failures.name) {
            return {
              data: null,
              error: {
                code: "23505",
                message:
                  'duplicate key value violates unique constraint "shift_categories_global_name_unique"',
              },
            };
          }
          return { data: { id: nextId++, ...row }, error: null };
        };
        chain.maybeSingle = async () => ({ data: null, error: null });
        chain.range = () => chain;
        chain.then = (resolve: (v: unknown) => unknown) => {
          const rows = [payload].flat() as Array<Record<string, unknown> | null>;
          const refused =
            table === "coverage_requirements" &&
            failures.coverageJobId != null &&
            rows.some((row) => row?.job_id === failures.coverageJobId);
          return resolve(
            refused
              ? { data: null, error: { message: "boom" } }
              : { data: table === "focus_areas" ? focusAreaRows : [], count: 0, error: null },
          );
        };
        return chain;
      },
      rpc: async (fn: string, args: Record<string, unknown>) => {
        writes.push({ table: fn, op: "rpc", payload: args });
        const refused =
          (fn === "archive_focus_area" && args.p_focus_area_id === failures.rpcFocusAreaId) ||
          (fn === "replace_coverage_requirements" && args.p_job_id === failures.coverageJobId) ||
          (fn === "save_job_definition" &&
            failures.name != null &&
            (args.p_job as { name?: string }).name === failures.name);
        if (refused) return { data: null, error: { message: "boom" } };
        if (fn === "save_job_definition") {
          savedJob = { id: nextId++, ...(args.p_job as Record<string, unknown>) };
          return { data: savedJob.id, error: null };
        }
        return { data: null, error: null };
      },
    };
    return { client, audits, writes };
  }

  async function send(body: Record<string, unknown>) {
    const { POST } = await import("./route");
    const res = await POST(
      new NextRequest("https://app.test/api/settings/config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId: REAL_ORG, ...body }),
      }),
    );
    if (!res) throw new Error("The route returned no response.");
    return res;
  }

  async function post(
    body: Record<string, unknown>,
    failures: Failures = {},
    focusAreaRows: Array<{ id: number; name: string }> = [],
  ) {
    const recorded = batchClient(failures, focusAreaRows);
    getServiceClient.mockReturnValue(recorded.client);
    requireOrgPermissions.mockResolvedValue({
      actor: { id: "actor-1", email: "a@example.com" },
      serviceClient: recorded.client,
      orgId: SANDBOX_ORG,
    });
    return { res: await send(body), ...recorded };
  }

  async function refusedByAuth(body: Record<string, unknown>) {
    const recorded = batchClient();
    getServiceClient.mockReturnValue(recorded.client);
    requireOrgPermissions.mockResolvedValue({
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    });
    const res = await send(body);
    return { res, predicate: requireOrgPermissions.mock.calls[0][2], ...recorded };
  }

  const focusArea = (name: string, sortOrder: number, id?: number) => ({
    ...(id ? { id } : {}),
    orgId: REAL_ORG,
    departmentId: 1,
    name,
    color: null,
    sortOrder,
  });

  describe("saveFocusAreas", () => {
    it("removes and saves every focus area in one request, in the effective org", async () => {
      const { res, audits, writes } = await post({
        action: "saveFocusAreas",
        upserts: [focusArea("North", 0, 7), focusArea("South", 1)],
        deletes: [{ itemId: 9, hard: false }],
      });

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.upserts).toEqual([
        { ok: true, item: expect.objectContaining({ name: "North", orgId: SANDBOX_ORG }) },
        { ok: true, item: expect.objectContaining({ name: "South", sortOrder: 1 }) },
      ]);
      expect(body.deletes).toEqual([{ itemId: 9, ok: true }]);
      const focusAreaRows = writes.filter(
        (write) => write.table === "focus_areas" && write.op !== "delete",
      );
      expect(focusAreaRows.map((write) => (write.payload as { org_id?: string }).org_id)).toEqual([
        SANDBOX_ORG,
        SANDBOX_ORG,
      ]);
      expect(writes.filter((write) => write.table === "archive_focus_area")).toEqual([
        {
          table: "archive_focus_area",
          op: "rpc",
          payload: { p_org_id: SANDBOX_ORG, p_focus_area_id: 9 },
        },
      ]);
      expect(audits.map((audit) => [audit.action, audit.org_id])).toEqual([
        ["focus_area.archived", SANDBOX_ORG],
        ["focus_area.upserted", SANDBOX_ORG],
        ["focus_area.upserted", SANDBOX_ORG],
      ]);
    });

    it("saves the rest when one item fails, and audits only what saved", async () => {
      const { res, audits } = await post(
        {
          action: "saveFocusAreas",
          upserts: [focusArea("North", 0), focusArea("Broken", 1)],
          deletes: [
            { itemId: 9, hard: false },
            { itemId: 10, hard: false },
          ],
        },
        { name: "Broken", rpcFocusAreaId: 10 },
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.upserts[0]).toMatchObject({ ok: true });
      expect(body.upserts[1]).toMatchObject({ ok: false, error: expect.any(String) });
      expect(body.deletes).toEqual([
        { itemId: 9, ok: true },
        { itemId: 10, ok: false },
      ]);
      expect(audits.map((audit) => audit.action)).toEqual([
        "focus_area.archived",
        "focus_area.upserted",
      ]);
    });

    it("refuses an invalid item before writing anything", async () => {
      const { res, writes, audits } = await post({
        action: "saveFocusAreas",
        upserts: [focusArea("North", 0), focusArea("x".repeat(81), 1)],
        deletes: [{ itemId: 9 }],
      });
      expect(res.status).toBe(400);
      expect(writes).toEqual([]);
      expect(audits).toEqual([]);
    });

    it("refuses a caller who can't manage focus areas", async () => {
      const { res, predicate, writes } = await refusedByAuth({
        action: "saveFocusAreas",
        upserts: [focusArea("North", 0)],
        deletes: [],
      });
      expect(res.status).toBe(403);
      expect(writes).toEqual([]);
      expect(predicate({ canManageFocusAreas: true })).toBe(true);
      expect(predicate({ canViewFocusAreas: true })).toBeFalsy();
    });
  });

  const shift = (name: string) => ({
    orgId: REAL_ORG,
    name,
    abbr: name.slice(0, 3).toUpperCase(),
    startTime: "07:00",
    endTime: "15:00",
    color: "#E2E8F0",
    sortOrder: 0,
    focusAreaId: 1,
    breakMinutes: null,
  });

  describe("saveShiftCategories", () => {
    it("saves every shift and audits each one", async () => {
      const { res, audits } = await post({
        action: "saveShiftCategories",
        items: [shift("Day"), shift("Night")],
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.results.map((result: { ok: boolean }) => result.ok)).toEqual([true, true]);
      expect(audits.map((audit) => [audit.action, audit.details])).toEqual([
        ["shift_category.upserted", { name: "Day" }],
        ["shift_category.upserted", { name: "Night" }],
      ]);
    });

    it("records each shift's focus area, since two areas can share a shift's name", async () => {
      const { audits } = await post({ action: "saveShiftCategories", items: [shift("Day")] }, {}, [
        { id: 1, name: "East Wing" },
      ]);
      expect(audits.map((audit) => audit.details)).toEqual([
        { name: "Day", focusAreaName: "East Wing" },
      ]);
    });

    it("names the conflict for the shift that failed, and a whole failure is a 409", async () => {
      const partial = await post(
        { action: "saveShiftCategories", items: [shift("Day"), shift("Night")] },
        { name: "Night" },
      );
      expect(partial.res.status).toBe(200);
      expect((await partial.res.json()).results[1]).toEqual({
        ok: false,
        error: "Another shift already uses that name.",
      });
      expect(partial.audits).toHaveLength(1);

      const whole = await post(
        { action: "saveShiftCategories", items: [shift("Night")] },
        { name: "Night" },
      );
      expect(whole.res.status).toBe(409);
      expect(whole.audits).toEqual([]);
    });

    it("refuses a caller who can't manage schedule definitions", async () => {
      const { res, predicate } = await refusedByAuth({
        action: "saveShiftCategories",
        items: [shift("Day")],
      });
      expect(res.status).toBe(403);
      expect(predicate({ canManageScheduleDefinitions: true })).toBe(true);
      expect(predicate({ canViewScheduleDefinitions: true })).toBeFalsy();
    });
  });

  const job = (name: string) => ({
    orgId: REAL_ORG,
    name,
    abbr: name.slice(0, 3).toUpperCase(),
    showOnGrid: true,
    assignmentMode: "with_shift",
    eligibilityMode: "and",
    focusAreaIds: [1],
    departmentIds: [1],
    applicableShiftIds: [2],
    eligibleRoleIds: [],
    requiredCertificationIds: [],
    color: "",
    border: "",
    text: "",
    shiftTimeOverrides: {},
    shiftColorOverrides: {},
    sortOrder: 0,
    defaultStartTime: null,
    defaultEndTime: null,
    defaultDurationHours: null,
    defaultDurationMinutes: null,
  });

  describe("saveJobDefinitions", () => {
    it("saves the jobs that can be saved and reports the one that can't", async () => {
      const { res, audits } = await post(
        { action: "saveJobDefinitions", items: [job("Nurse"), job("Broken")] },
        { name: "Broken" },
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.results[0]).toMatchObject({ ok: true, item: { name: "Nurse" } });
      expect(body.results[1]).toMatchObject({ ok: false });
      expect(audits.map((audit) => audit.action)).toEqual(["job.upserted"]);
    });

    it("refuses an invalid job before writing, and a caller without access", async () => {
      const invalid = await post({
        action: "saveJobDefinitions",
        items: [job("Nurse"), { ...job("Aide"), abbr: "" }],
      });
      expect(invalid.res.status).toBe(400);
      expect(invalid.writes).toEqual([]);

      const refused = await refusedByAuth({ action: "saveJobDefinitions", items: [job("Nurse")] });
      expect(refused.res.status).toBe(403);
      expect(refused.predicate({ canManageScheduleDefinitions: true })).toBe(true);
    });
  });

  const entry = (jobId: number) => ({
    focusAreaId: 1,
    jobId,
    preferredShiftId: null,
    requirements: [{ dayOfWeek: null, minStaff: 2, maxStaff: null }],
  });

  describe("saveCoverageRequirementsBatch", () => {
    it("replaces each option's requirements and audits each", async () => {
      const { res, audits, writes } = await post({
        action: "saveCoverageRequirementsBatch",
        entries: [entry(5), entry(6)],
      });
      expect(res.status).toBe(200);
      expect((await res.json()).results).toEqual([{ ok: true }, { ok: true }]);
      expect(
        writes
          .filter((write) => write.table === "replace_coverage_requirements")
          .map((write) => (write.payload as { p_org_id: string; p_job_id: number }).p_job_id),
      ).toEqual([5, 6]);
      expect(audits.map((audit) => audit.resource_id)).toEqual(["1_5_null", "1_6_null"]);
    });

    it("reports the option that failed and keeps the others", async () => {
      const { res, audits } = await post(
        { action: "saveCoverageRequirementsBatch", entries: [entry(5), entry(6)] },
        { coverageJobId: 6 },
      );
      expect(res.status).toBe(200);
      expect((await res.json()).results).toEqual([{ ok: true }, { ok: false }]);
      expect(audits.map((audit) => audit.resource_id)).toEqual(["1_5_null"]);
    });

    it("refuses a maximum below the minimum and a caller without access", async () => {
      const bad = { ...entry(5), requirements: [{ dayOfWeek: null, minStaff: 3, maxStaff: 2 }] };
      const invalid = await post({
        action: "saveCoverageRequirementsBatch",
        entries: [entry(6), bad],
      });
      expect(invalid.res.status).toBe(400);
      expect(invalid.writes).toEqual([]);

      const refused = await refusedByAuth({
        action: "saveCoverageRequirementsBatch",
        entries: [entry(5)],
      });
      expect(refused.res.status).toBe(403);
      expect(refused.predicate({ canManageCoverageRequirements: true })).toBe(true);
      expect(refused.predicate({ canViewCoverageRequirements: true })).toBeFalsy();
    });
  });
});

describe("saving absence and schedule note types", () => {
  const FOREIGN_ID = 9001;

  /** Finds a row only when the update was filtered to the organization that owns it. */
  function ownedRowClient(ownerOrg: string) {
    const updates: Array<{ table: string; filters: Record<string, unknown> }> = [];
    const client = {
      from: (table: string) => {
        const filters: Record<string, unknown> = {};
        let payload: Record<string, unknown> = {};
        const chain: Record<string, unknown> = {};
        chain.select = () => chain;
        chain.eq = (column: string, value: unknown) => {
          filters[column] = value;
          return chain;
        };
        chain.update = (row: Record<string, unknown>) => {
          payload = row;
          updates.push({ table, filters });
          return chain;
        };
        chain.insert = () => chain;
        chain.maybeSingle = async () => ({
          data:
            filters.org_id === ownerOrg ? { id: filters.id, ...payload, org_id: ownerOrg } : null,
          error: null,
        });
        chain.then = (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null });
        return chain;
      },
    };
    return { client, updates };
  }

  async function save(body: Record<string, unknown>, ownerOrg: string) {
    const recorded = ownedRowClient(ownerOrg);
    getServiceClient.mockReturnValue(recorded.client);
    requireOrgPermissions.mockResolvedValue({
      actor: { id: "actor-1", email: "a@example.com" },
      serviceClient: recorded.client,
      orgId: REAL_ORG,
    });
    const { POST } = await import("./route");
    const res = await POST(
      new NextRequest("https://app.test/api/settings/config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId: REAL_ORG, ...body }),
      }),
    );
    if (!res) throw new Error("The route returned no response.");
    return { res, ...recorded };
  }

  const absenceType = {
    id: FOREIGN_ID,
    orgId: REAL_ORG,
    label: "SICK",
    name: "Sick",
    color: "#111111",
    border: "#222222",
    text: "#333333",
    sortOrder: 1,
  };
  const indicatorType = {
    id: FOREIGN_ID,
    orgId: REAL_ORG,
    name: "Note",
    color: "#111111",
    sortOrder: 1,
  };

  it.each([
    ["upsertAbsenceType", "absence_types", { absenceType }],
    ["upsertIndicatorType", "indicator_types", { indicatorType }],
  ])("%s refuses another organization's id", async (action, table, fields) => {
    const { res, updates } = await save({ action, ...fields }, SANDBOX_ORG);

    expect(res.status).toBe(404);
    expect(updates).toEqual([{ table, filters: { org_id: REAL_ORG, id: FOREIGN_ID } }]);
  });

  it.each([
    ["upsertAbsenceType", { absenceType }],
    ["upsertIndicatorType", { indicatorType }],
  ])("%s still saves the organization's own row", async (action, fields) => {
    const { res } = await save({ action, ...fields }, REAL_ORG);

    expect(res.status).toBe(200);
  });
});
