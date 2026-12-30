// @vitest-environment node

/**
 * Migration 208: an answer to a request is yes or no, never neither. Runs
 * inside BEGIN/ROLLBACK against the seeded local database, applying 208 from
 * its file when it isn't there yet.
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
  requestStatus,
  respond,
  writeWorked,
  type Member,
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
const MIGRATION = readFileSync(migrationPath("208_request_answers_are_yes_or_no.sql"), "utf8");

let db: Client;

async function inTransaction(body: (fx: RequestFixture) => Promise<void>): Promise<void> {
  await db.query("BEGIN");
  try {
    const { rows } = await db.query<{ exists: boolean }>(
      `SELECT pg_get_functiondef('public.resolve_shift_request(uuid,boolean,text)'::regprocedure)
         LIKE '%yes or no%' AS exists`,
    );
    if (!rows[0].exists) await db.query(MIGRATION);
    const fx = await loadRequestFixture(db);
    await db.query(`UPDATE public.organizations SET requests_need_approval = TRUE WHERE id = $1`, [
      fx.orgId,
    ]);
    await body(fx);
  } finally {
    await db.query("ROLLBACK");
  }
}

/** Runs as the member; the refusal's message, or null when it went through. */
async function attempt(
  fx: RequestFixture,
  member: Member,
  sql: string,
  params: unknown[],
): Promise<string | null> {
  await db.query("SAVEPOINT attempt");
  await asUser(db, member, fx.orgId);
  try {
    await db.query(sql, params);
    await asSuperuser(db);
    return null;
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
    await asSuperuser(db);
    return (error as Error).message;
  }
}

const RESOLVE = `SELECT public.resolve_shift_request($1, $2, NULL)`;
const RESPOND = `SELECT public.respond_to_shift_request($1, $2, $3)`;
const REFUSED = "Answer the request with yes or no.";

async function swapBetween(fx: RequestFixture, requester: Member, target: Member): Promise<string> {
  await writeWorked(db, fx, "published", requester.empId, fx.date);
  await writeWorked(db, fx, "published", target.empId, fx.otherDate);
  return createRequest(db, fx, requester, { type: "swap", targetEmpId: target.empId });
}

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});

afterAll(async () => {
  await db?.end();
});

describe.skipIf(!reachable)("208 request answers are yes or no", () => {
  it("refuses a manager's empty answer, and still takes a yes", async () => {
    await inTransaction(async (fx) => {
      const id = await swapBetween(fx, fx.outsider, fx.peer);
      await respond(db, fx, fx.peer, id);
      expect(await attempt(fx, fx.superAdmin, RESOLVE, [id, null])).toBe(REFUSED);
      expect(await requestStatus(db, id)).toBe("pending_approval");
      expect(await attempt(fx, fx.superAdmin, RESOLVE, [id, true])).toBeNull();
      expect(await requestStatus(db, id)).toBe("approved");
    });
  });

  it("refuses a teammate's empty answer, and still takes a no", async () => {
    await inTransaction(async (fx) => {
      const id = await swapBetween(fx, fx.outsider, fx.peer);
      expect(await attempt(fx, fx.peer, RESPOND, [id, fx.peer.empId, null])).toBe(REFUSED);
      expect(await requestStatus(db, id)).toBe("open");
      expect(await attempt(fx, fx.peer, RESPOND, [id, fx.peer.empId, false])).toBeNull();
      expect(await requestStatus(db, id)).toBe("rejected");
    });
  });

  it("can be applied again", async () => {
    await inTransaction(async () => {
      await expect(db.query(MIGRATION)).resolves.toBeDefined();
    });
  });
});
