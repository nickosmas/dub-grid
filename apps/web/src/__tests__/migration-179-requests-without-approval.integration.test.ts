// @vitest-environment node

/**
 * Migration 179: where an organization doesn't require approval, a claimed
 * pickup or an accepted swap goes on the schedule with nobody approving it.
 * Runs inside BEGIN/ROLLBACK against the seeded local database, applying 179
 * from its file when the database doesn't have it yet.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { migrationPath } from "./helpers/sql-inventory";
import {
  asSuperuser,
  asUser,
  createRequest,
  loadRequestFixture,
  publishedKind,
  requestStatus,
  respond,
  writeWorked,
  type RequestFixture,
} from "./helpers/request-fixture";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";

const DB_CONFIG = {
  connectionString: DB_URL,
  ssl: DB_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
} as const;

async function probeDb(): Promise<boolean> {
  const probe = new Client(DB_CONFIG);
  try {
    await probe.connect();
    await probe.query("SELECT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const MIGRATION = readFileSync(migrationPath("179_requests_without_approval.sql"), "utf8");
const NOTE = "Auto-approved: pickups and swaps need no approval";

let db: Client;

async function inTransaction(
  body: (fx: RequestFixture) => Promise<void>,
  { needsApproval = false } = {},
): Promise<void> {
  await db.query("BEGIN");
  try {
    const { rows } = await db.query<{ exists: boolean }>(
      `SELECT to_regprocedure('public.shift_request_skips_approval(uuid)') IS NOT NULL AS exists`,
    );
    if (!rows[0].exists) await db.query(MIGRATION);
    const fx = await loadRequestFixture(db);
    await db.query(`UPDATE public.organizations SET requests_need_approval = $2 WHERE id = $1`, [
      fx.orgId,
      needsApproval,
    ]);
    await body(fx);
  } finally {
    await db.query("ROLLBACK");
  }
}

/** The peer's shift, taken by the outsider. */
async function acceptedCover(fx: RequestFixture): Promise<string> {
  await writeWorked(db, fx, "published", fx.peer.empId, fx.date);
  // A cover asks someone who is off that day.
  await db.query(
    `SELECT public.write_schedule_cell_snapshot_internal(
       $1, $2, $3::date, 'published', 'absence', '{}'::bigint[], '{}'::bigint[],
       $4::bigint, NULL, NULL, NULL, FALSE, $5::bigint, NULL, $6, '{}'::boolean[])`,
    [fx.orgId, fx.outsider.empId, fx.date, fx.absenceTypeId, fx.focusAreaId, fx.superAdmin.userId],
  );
  const id = await createRequest(db, fx, fx.peer, {
    type: "pickup",
    targetEmpId: fx.outsider.empId,
  });
  await respond(db, fx, fx.outsider, id);
  return id;
}

async function finalize(orgId: string, requestId: string): Promise<string> {
  await db.query("SET LOCAL ROLE service_role");
  try {
    const { rows } = await db.query<{ outcome: string }>(
      `SELECT public.finalize_shift_request_without_approval($1, $2, $3) AS outcome`,
      [orgId, requestId, NOTE],
    );
    return rows[0].outcome;
  } finally {
    await asSuperuser(db);
  }
}

async function attempt(sql: string, params: unknown[]): Promise<string | null> {
  await db.query("SAVEPOINT attempt");
  try {
    await db.query(sql, params);
    return null;
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
    return (error as Error).message;
  }
}

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});

afterAll(async () => {
  await db?.end();
});

describe.skipIf(!reachable)("179 requests without approval", () => {
  it("requires approval unless the organization turned it off", async () => {
    await inTransaction(
      async (fx) => {
        const { rows } = await db.query<{ column_default: string }>(
          `SELECT column_default FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'organizations'
              AND column_name = 'requests_need_approval'`,
        );
        expect(rows[0].column_default).toBe("true");
        const id = await acceptedCover(fx);
        expect(await finalize(fx.orgId, id)).toBe("needs_approval");
        expect(await requestStatus(db, id)).toBe("pending_approval");
      },
      { needsApproval: true },
    );
  });

  it("moves a picked up shift, recording that nobody approved it", async () => {
    await inTransaction(async (fx) => {
      const id = await acceptedCover(fx);
      expect(await finalize(fx.orgId, id)).toBe("finalized");
      expect(await requestStatus(db, id)).toBe("approved");
      expect(await publishedKind(db, fx, fx.outsider.empId, fx.date)).toBe("worked");
      expect(await publishedKind(db, fx, fx.peer.empId, fx.date)).not.toBe("worked");

      const { rows: requests } = await db.query(
        `SELECT admin_user_id, admin_note FROM public.shift_requests WHERE id = $1`,
        [id],
      );
      expect(requests[0]).toEqual({ admin_user_id: null, admin_note: NOTE });
      const { rows: events } = await db.query(
        `SELECT * FROM public.shift_request_events WHERE shift_request_id = $1 AND kind = 'approved'`,
        [id],
      );
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ actor_role: null, actor_user_id: null });
      const { rows: changes } = await db.query<{ approved_by: string | null }>(
        `SELECT approved_by FROM public.shift_request_changes WHERE shift_request_id = $1`,
        [id],
      );
      expect(changes).toHaveLength(2);
      expect(changes.every((change) => change.approved_by === null)).toBe(true);
      // Settled once: a second try finds nothing waiting.
      expect(await finalize(fx.orgId, id)).toBe("needs_approval");
    });
  });

  it("trades both shifts of an accepted swap", async () => {
    await inTransaction(async (fx) => {
      await writeWorked(db, fx, "published", fx.peer.empId, fx.date);
      await writeWorked(db, fx, "published", fx.outsider.empId, fx.otherDate);
      const id = await createRequest(db, fx, fx.peer, {
        type: "swap",
        targetEmpId: fx.outsider.empId,
      });
      expect(await finalize(fx.orgId, id)).toBe("needs_approval");
      await respond(db, fx, fx.outsider, id);
      expect(await finalize(fx.orgId, id)).toBe("finalized");
      expect(await publishedKind(db, fx, fx.outsider.empId, fx.date)).toBe("worked");
      expect(await publishedKind(db, fx, fx.peer.empId, fx.otherDate)).toBe("worked");
    });
  });

  it("puts a volunteer on an open shift", async () => {
    await inTransaction(async (fx) => {
      await db.query(
        `INSERT INTO public.coverage_requirements
           (org_id, focus_area_id, job_id, preferred_shift_id, day_of_week, min_staff)
         VALUES ($1, $2, $3, $4, NULL, 50)`,
        [fx.orgId, fx.focusAreaId, fx.jobId, fx.shiftId],
      );
      await asUser(db, fx.outsider, fx.orgId);
      const { rows } = await db.query<{ id: string }>(
        `SELECT public.volunteer_for_open_shift($1, $2, $3::date, ARRAY[$4::bigint], ARRAY[$5::bigint], $6::bigint) AS id`,
        [fx.orgId, fx.outsider.empId, fx.date, fx.shiftId, fx.jobId, fx.focusAreaId],
      );
      await asSuperuser(db);
      expect(await finalize(fx.orgId, rows[0].id)).toBe("finalized");
      expect(await publishedKind(db, fx, fx.outsider.empId, fx.date)).toBe("worked");
    });
  });

  it("keeps call-offs, and days with unpublished changes, for a manager", async () => {
    await inTransaction(async (fx) => {
      await writeWorked(db, fx, "published", fx.peer.empId, fx.date);
      const callOff = await createRequest(db, fx, fx.peer, { type: "calloff" });
      expect(await finalize(fx.orgId, callOff)).toBe("needs_approval");
      expect(await requestStatus(db, callOff)).toBe("pending_approval");
    });
    await inTransaction(async (fx) => {
      const id = await acceptedCover(fx);
      await writeWorked(db, fx, "draft", fx.outsider.empId, fx.date);
      expect(await finalize(fx.orgId, id)).toBe("unpublished_changes");
      expect(await requestStatus(db, id)).toBe("pending_approval");
      expect(await publishedKind(db, fx, fx.outsider.empId, fx.date)).toBe("absence");
    });
  });

  it("touches only the named organization's request", async () => {
    await inTransaction(async (fx) => {
      const id = await acceptedCover(fx);
      expect(await finalize("00000000-0000-4000-8000-000000000000", id)).toBe("needs_approval");
      expect(await requestStatus(db, id)).toBe("pending_approval");
    });
  });

  it("answers no signed-in person, a manager included", async () => {
    await inTransaction(async (fx) => {
      const id = await acceptedCover(fx);
      for (const member of [fx.outsider, fx.superAdmin]) {
        for (const [sql, params] of [
          [
            `SELECT public.finalize_shift_request_without_approval($1, $2, $3)`,
            [fx.orgId, id, NOTE],
          ],
          [`SELECT public.resolve_shift_request_checked($1, TRUE, NULL, NULL)`, [id]],
          [`SELECT public.shift_request_skips_approval($1)`, [id]],
          [`SELECT * FROM public.shift_request_draft_changes($1)`, [id]],
        ] as const) {
          await asUser(db, member, fx.orgId);
          expect(await attempt(sql, [...params])).toMatch(/permission denied/);
          await asSuperuser(db);
        }
      }
      // Staff still can't approve it the ordinary way.
      await asUser(db, fx.outsider, fx.orgId);
      expect(
        await attempt(`SELECT public.resolve_shift_request($1, TRUE, NULL)`, [id]),
      ).not.toBeNull();
      await asSuperuser(db);
      expect(await requestStatus(db, id)).toBe("pending_approval");
    });
  });

  it("still lets a manager approve one that waits", async () => {
    await inTransaction(async (fx) => {
      const id = await acceptedCover(fx);
      await asUser(db, fx.superAdmin, fx.orgId);
      await db.query(`SELECT public.resolve_shift_request($1, TRUE, NULL)`, [id]);
      await asSuperuser(db);
      expect(await requestStatus(db, id)).toBe("approved");
    });
  });
});
