import { expect, test, type APIResponse, type Page } from "@playwright/test";
import { Client } from "pg";

import { loginAsQaSuperAdmin, QA_CALM_HAVEN_ORIGIN } from "./helpers/auth";

// F-202: signed in to Calm Haven, a request that names Calm Haven but carries
// another organization's ids must neither return nor change that
// organization's rows, and naming the other organization outright is refused.
// The QA super admin belongs to every seeded organization, so these hold even
// for someone who could open Harbor Health in its own session.
//
// No other spec touches Harbor Health, so its rows are fingerprinted whole: any
// write the requests reach shows up as a changed digest.

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const OWN_SLUG = "calmhaven";
const FOREIGN_SLUG = "harbor-health";

type Fixture = {
  ownOrgId: string;
  foreignOrgId: string;
  employee: { id: string; lastName: string; seniority: number; version: number };
  cell: { employeeId: string; date: string };
  focusAreaId: number;
  request: { id: string; employeeId: string } | null;
};

async function withDatabase<T>(operation: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: DB_URL });
  await db.connect();
  try {
    return await operation(db);
  } finally {
    await db.end();
  }
}

async function loadFixture(): Promise<Fixture> {
  return withDatabase(async (db) => {
    const orgs = await db.query<{ slug: string; id: string }>(
      "SELECT slug, id FROM public.organizations WHERE slug = ANY($1)",
      [[OWN_SLUG, FOREIGN_SLUG]],
    );
    const ownOrgId = orgs.rows.find((row) => row.slug === OWN_SLUG)?.id;
    const foreignOrgId = orgs.rows.find((row) => row.slug === FOREIGN_SLUG)?.id;
    if (!ownOrgId || !foreignOrgId) throw new Error("Seeded organizations are missing");

    const employee = await db.query<{
      id: string;
      last_name: string;
      seniority: number;
      version: number;
    }>(
      `SELECT id, last_name, seniority, version FROM public.employees
        WHERE org_id = $1 AND status = 'active'
        ORDER BY seniority LIMIT 1`,
      [foreignOrgId],
    );
    const cell = await db.query<{ emp_id: string; date: string }>(
      `SELECT emp_id, to_char(date, 'YYYY-MM-DD') AS date FROM public.schedule_cells
        WHERE org_id = $1
        ORDER BY date DESC, emp_id LIMIT 1`,
      [foreignOrgId],
    );
    const focusArea = await db.query<{ id: number }>(
      "SELECT id FROM public.focus_areas WHERE org_id = $1 ORDER BY id LIMIT 1",
      [foreignOrgId],
    );
    const request = await db.query<{ id: string; requester_emp_id: string }>(
      `SELECT id, requester_emp_id FROM public.shift_requests
        WHERE org_id = $1 ORDER BY created_at LIMIT 1`,
      [foreignOrgId],
    );
    const foreignEmployee = employee.rows[0];
    const foreignCell = cell.rows[0];
    const foreignFocusArea = focusArea.rows[0];
    if (!foreignEmployee || !foreignCell || !foreignFocusArea) {
      throw new Error("Harbor Health needs an active employee, a shift and a focus area");
    }
    return {
      ownOrgId,
      foreignOrgId,
      employee: {
        id: foreignEmployee.id,
        lastName: foreignEmployee.last_name,
        seniority: foreignEmployee.seniority,
        version: foreignEmployee.version,
      },
      cell: { employeeId: foreignCell.emp_id, date: foreignCell.date },
      focusAreaId: foreignFocusArea.id,
      request: request.rows[0]
        ? { id: request.rows[0].id, employeeId: request.rows[0].requester_emp_id }
        : null,
    };
  });
}

/** One digest per table of every row the organization owns. */
async function fingerprintOrganization(orgId: string): Promise<Record<string, string>> {
  return withDatabase(async (db) => {
    const tables = await db.query<{ table_name: string }>(
      `SELECT c.table_name FROM information_schema.columns c
         JOIN information_schema.tables t
           ON t.table_schema = c.table_schema AND t.table_name = c.table_name
        WHERE c.table_schema = 'public' AND c.column_name = 'org_id'
          AND t.table_type = 'BASE TABLE'
        ORDER BY c.table_name`,
    );
    const digests: Record<string, string> = {};
    for (const { table_name: table } of tables.rows) {
      const result = await db.query<{ digest: string | null }>(
        `SELECT md5(string_agg(row_to_json(t)::text, '|' ORDER BY row_to_json(t)::text)) AS digest
           FROM public.${JSON.stringify(table)} t WHERE t.org_id = $1`,
        [orgId],
      );
      digests[table] = result.rows[0]?.digest ?? "empty";
    }
    return digests;
  });
}

async function post(page: Page, path: string, data: Record<string, unknown>): Promise<APIResponse> {
  return page.request.post(`${QA_CALM_HAVEN_ORIGIN}${path}`, {
    headers: { Origin: QA_CALM_HAVEN_ORIGIN },
    data,
  });
}

test.describe("another organization's ids", () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(
      testInfo.project.name !== "chromium",
      "The routes are the same for every browser; one run covers them.",
    );
  });

  test("reach none of its rows from a session in this organization", async ({ page }) => {
    const fixture = await loadFixture();
    await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);
    const before = await fingerprintOrganization(fixture.foreignOrgId);
    const { ownOrgId, employee } = fixture;

    const reads = await Promise.all(
      [
        "fetchEmployeeById",
        "fetchEmployeeHasStarted",
        "fetchEmployeeInvitations",
        "fetchEmployeeActivity",
      ].map((action) =>
        post(page, "/api/employees/manage", { action, orgId: ownOrgId, employeeId: employee.id }),
      ),
    );
    reads.push(
      await post(page, "/api/employees/manage", {
        action: "fetchEmployeeShifts",
        orgId: ownOrgId,
        employeeId: employee.id,
        assignmentLabels: {},
      }),
    );
    for (const response of reads) {
      const body = await response.text();
      expect(response.status()).toBeLessThan(500);
      expect(body).not.toContain(employee.lastName);
    }

    const writes: Array<[string, Record<string, unknown>]> = [
      [
        "/api/employees/manage",
        {
          action: "reorderSeniority",
          orgId: ownOrgId,
          order: [
            { id: employee.id, seniority: employee.seniority + 1000, version: employee.version },
          ],
        },
      ],
      [
        "/api/employees/status",
        {
          orgId: ownOrgId,
          empId: employee.id,
          action: "suspend",
          expectedVersion: employee.version,
        },
      ],
      [
        "/api/schedule/manage",
        {
          action: "deleteShift",
          orgId: ownOrgId,
          employeeId: fixture.cell.employeeId,
          date: fixture.cell.date,
        },
      ],
      [
        "/api/settings/config",
        { action: "deleteFocusArea", orgId: ownOrgId, itemId: fixture.focusAreaId, hard: true },
      ],
    ];
    if (fixture.request) {
      writes.push([
        "/api/schedule/requests",
        {
          action: "cancelShiftRequest",
          orgId: ownOrgId,
          requestId: fixture.request.id,
          empId: fixture.request.employeeId,
        },
      ]);
    }
    for (const [path, data] of writes) {
      const response = await post(page, path, data);
      expect(response.status(), `${path} ${String(data.action)}`).toBeLessThan(500);
    }

    expect(await fingerprintOrganization(fixture.foreignOrgId)).toEqual(before);
  });

  test("are refused when the request names the other organization", async ({ page }) => {
    const fixture = await loadFixture();
    await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);
    const before = await fingerprintOrganization(fixture.foreignOrgId);

    const list = await post(page, "/api/employees/manage", {
      action: "fetchEmployees",
      orgId: fixture.foreignOrgId,
    });
    expect(list.status()).toBe(403);
    expect(await list.text()).not.toContain(fixture.employee.lastName);

    const reorder = await post(page, "/api/employees/manage", {
      action: "reorderSeniority",
      orgId: fixture.foreignOrgId,
      order: [
        {
          id: fixture.employee.id,
          seniority: fixture.employee.seniority + 1000,
          version: fixture.employee.version,
        },
      ],
    });
    expect(reorder.status()).toBe(403);

    expect(await fingerprintOrganization(fixture.foreignOrgId)).toEqual(before);
  });
});
