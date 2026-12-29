// @vitest-environment node

/**
 * Migration 200 against the seeded local database: requests that ran out,
 * canceling for someone else, and what a hand-made data API call may read or
 * change. Each case rolls back. Skipped when the local Postgres is unreachable.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { actAsAuthenticated } from "./helpers/simulated-jwt";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const probe = new Client({ connectionString: DB_URL, connectionTimeoutMillis: 2000 });
const reachable = await probe.connect().then(
  () => true,
  () => false,
);
await probe.end().catch(() => undefined);

const db = new Client({ connectionString: DB_URL });
let orgId: string;
let today: string;
let editor: { userId: string; empId: string };
let staff: { userId: string; empId: string };
let admin: { userId: string; empId: string };
let shiftId: number;
let jobId: number;

const one = async <T extends object>(sql: string, params: unknown[] = []): Promise<T> => {
  const { rows } = await db.query<T>(sql, params);
  if (!rows[0]) throw new Error(`No row for: ${sql}`);
  return rows[0];
};

const member = (email: string) =>
  one<{ userId: string; empId: string }>(
    `SELECT u.id AS "userId", e.id AS "empId" FROM auth.users u
       JOIN public.employees e ON e.user_id = u.id AND e.org_id = $1 WHERE u.email = $2`,
    [orgId, email],
  );

const day = (offset: number) =>
  one<{ day: string }>(`SELECT ($1::date + $2::integer)::text AS day`, [today, offset]).then(
    (row) => row.day,
  );

async function asUser(user: { userId: string }, role: string) {
  await actAsAuthenticated(db, {
    sub: user.userId,
    role: "authenticated",
    org_id: orgId,
    org_role: role,
    platform_role: "none",
  });
}

async function asOwner() {
  await db.query("RESET ROLE");
  await db.query("RESET request.jwt.claims");
}

async function write(
  empId: string,
  date: string,
  kind: "draft" | "published",
  start: string,
  end: string,
  seriesId: string | null = null,
) {
  await db.query(
    `SELECT public.write_schedule_cell_snapshot_internal(
       $1, $2, $3::date, $4, 'worked', ARRAY[$5::bigint], ARRAY[$6::bigint], NULL, $7, $8, $9)`,
    [orgId, empId, date, kind, shiftId, jobId, start, end, seriesId],
  );
}

const state = (start?: string, end?: string) =>
  JSON.stringify({
    kind: "worked",
    segments: [{ shiftId, jobId }],
    ...(start ? { customStartTime: start, customEndTime: end } : {}),
  });

beforeAll(async () => {
  if (!reachable) return;
  await db.connect();
  orgId = (await one<{ id: string }>(`SELECT id FROM organizations WHERE slug = 'calmhaven'`)).id;
  today = (await one<{ day: string }>(`SELECT public.org_today($1)::text AS day`, [orgId])).day;
  editor = await member("qa-super-admin@dubgrid.test");
  staff = await member("qa-regular@dubgrid.test");
  admin = await member("qa-admin@dubgrid.test");
  const pair = await one<{ shift_id: string; job_id: string }>(
    `SELECT s.id AS shift_id, j.id AS job_id FROM public.shift_categories s
       JOIN public.jobs j ON j.org_id = s.org_id AND j.archived_at IS NULL
        AND j.assignment_mode = 'with_shift'
      WHERE s.org_id = $1 AND s.archived_at IS NULL ORDER BY s.id, j.id LIMIT 1`,
    [orgId],
  );
  shiftId = Number(pair.shift_id);
  jobId = Number(pair.job_id);
});

afterAll(async () => {
  await db.end().catch(() => undefined);
});

let accessSaved = false;

/**
 * The Admin holds exactly these permissions. A second call takes back the first
 * and what followed it, since one transaction logs one change to a person.
 */
async function asAdminWith(...permissions: string[]) {
  await db.query(accessSaved ? "ROLLBACK TO SAVEPOINT access" : "SAVEPOINT access");
  accessSaved = true;
  await db.query(
    `UPDATE public.organization_memberships
        SET admin_permissions = (
          SELECT jsonb_object_agg(key, key = ANY ($3::text[]))
            FROM jsonb_object_keys(admin_permissions) AS key)
      WHERE org_id = $1 AND user_id = $2`,
    [orgId, admin.userId, permissions],
  );
  await asUser(admin, "admin");
}

const count = (sql: string, params: unknown[] = []) =>
  one<{ n: number }>(`SELECT count(*)::integer AS n FROM ${sql}`, params).then((row) => row.n);

const waiting = (empId: string, date: string, expires: string) =>
  one<{ id: string }>(
    `INSERT INTO public.shift_requests
       (org_id, type, status, requester_emp_id, requester_shift_date, requester_state, expires_at)
     VALUES ($1, 'pickup', 'open', $2, $3, $4::jsonb, now() + $5::interval) RETURNING id`,
    [orgId, empId, date, state(), expires],
  ).then((row) => row.id);

/** Runs one statement and returns what the database said, keeping the transaction usable. */
async function refusal(sql: string, params: unknown[] = []): Promise<string | null> {
  await db.query("SAVEPOINT attempt");
  try {
    await db.query(sql, params);
    await db.query("RELEASE SAVEPOINT attempt");
    return null;
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
    return (error as Error).message;
  }
}

describe.runIf(reachable)("migration 200 (live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    const people = [[editor.empId, staff.empId]];
    await db.query(`DELETE FROM public.schedule_cells WHERE emp_id = ANY ($1::uuid[])`, people);
    await db.query(
      `DELETE FROM public.shift_requests WHERE requester_emp_id = ANY ($1::uuid[])
          OR target_emp_id = ANY ($1::uuid[])`,
      people,
    );
  });
  afterEach(async () => {
    accessSaved = false;
    await db.query("ROLLBACK");
  });

  it("a request that ran out doesn't block the next one (F-313)", async () => {
    const date = await day(5);
    await write(staff.empId, date, "published", "07:00", "15:00");
    const ask = `SELECT public.create_shift_request($1, 'pickup', $2, $3::date)`;
    const params = [orgId, staff.empId, date];

    const current = await waiting(staff.empId, date, "1 day");
    await asUser(staff, "user");
    expect(await refusal(ask, params)).toMatch(/active request already exists/);

    await asOwner();
    await db.query(
      `UPDATE public.shift_requests
          SET created_at = now() - interval '2 days', expires_at = now() - interval '1 hour'
        WHERE id = $1`,
      [current],
    );
    await asUser(staff, "user");
    expect(await refusal(ask, params)).toBeNull();
  });

  it("only an Admin who handles requests, shifts or staff cancels for someone else (F-361)", async () => {
    const id = await waiting(staff.empId, await day(5), "1 day");
    const cancel = `SELECT public.cancel_shift_request($1, $2)`;

    await asAdminWith("canViewReports");
    expect(await refusal(cancel, [id, staff.empId])).toBe("Unauthorized");
    await asAdminWith("canApproveShiftRequests");
    expect(await refusal(cancel, [id, staff.empId])).toBeNull();
  });

  it("the person who asked still cancels their own", async () => {
    const id = await waiting(staff.empId, await day(5), "1 day");
    await asUser(staff, "user");
    expect(
      await refusal(`SELECT public.cancel_shift_request($1, $2)`, [id, staff.empId]),
    ).toBeNull();
  });

  it("invitations and other members need a staff permission (F-362)", async () => {
    await db.query(
      `INSERT INTO public.invitations (org_id, email, role_to_assign, token, expires_at)
       VALUES ($1, 'f362@dubgrid.test', 'user', gen_random_uuid(), now() + interval '1 day')`,
      [orgId],
    );
    const reads = async () => ({
      invitations: await count(`public.invitations WHERE email = 'f362@dubgrid.test'`),
      others: Math.min(
        1,
        await count(`public.organization_memberships WHERE org_id = $1 AND user_id <> $2`, [
          orgId,
          admin.userId,
        ]),
      ),
      own: await count(`public.organization_memberships WHERE org_id = $1 AND user_id = $2`, [
        orgId,
        admin.userId,
      ]),
    });
    await asAdminWith("canEditShifts");
    expect(await reads()).toEqual({ invitations: 0, others: 0, own: 1 });
    await asAdminWith("canViewEmployeeDetails");
    expect(await reads()).toEqual({ invitations: 1, others: 1, own: 1 });
    expect(await refusal(`SELECT * FROM public.get_org_directory($1)`, [orgId])).toMatch(
      /permission denied/,
    );
  });

  it("nobody lifts their own forced sign-out or writes a profile request (F-362, F-366)", async () => {
    await asUser(staff, "user");
    expect(
      await refusal(`DELETE FROM public.jwt_refresh_locks WHERE user_id = $1`, [staff.userId]),
    ).toMatch(/permission denied/);
    expect(await refusal(`UPDATE public.profile_change_requests SET status = 'cancelled'`)).toMatch(
      /permission denied/,
    );
    expect(await refusal(`INSERT INTO public.profile_change_requests DEFAULT VALUES`)).toMatch(
      /permission denied/,
    );
  });

  it("staff read published days, and editors drafts too (F-362)", async () => {
    const [drafted, published] = await Promise.all([day(4), day(5)]);
    await write(staff.empId, drafted, "draft", "07:00", "15:00");
    await write(staff.empId, published, "published", "07:00", "15:00");
    const days = async () => {
      const { rows } = await db.query<{ day: string }>(
        `SELECT date::text AS day FROM public.schedule_cells WHERE emp_id = $1 ORDER BY date`,
        [staff.empId],
      );
      return rows.map((row) => row.day);
    };
    await asUser(staff, "user");
    expect(await days()).toEqual([published]);
    await asOwner();
    await asAdminWith("canEditShifts");
    expect(await days()).toEqual([drafted, published]);
  });

  it("internal accounts stay hidden without listing who they are (F-362)", async () => {
    await db.query(`UPDATE public.profiles SET is_internal = (id = $1) WHERE id = ANY ($2)`, [
      editor.userId,
      [editor.userId, staff.userId],
    ]);
    await asUser(staff, "user");
    expect(await count(`public.employees WHERE user_id = $1`, [editor.userId])).toBe(0);
    expect(await count(`public.employees WHERE user_id = $1`, [staff.userId])).toBe(1);
    expect(await refusal(`SELECT public.hidden_internal_user_ids()`)).toMatch(/permission denied/);
    expect(await refusal(`SELECT private.hidden_internal_user_ids()`)).toMatch(/permission denied/);
  });
});
