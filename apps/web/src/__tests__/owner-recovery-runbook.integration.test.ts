// @vitest-environment node

/**
 * Runs the SQL in internal/operations/owner-recovery.md as written, so the
 * steps for a locked-out Owner still work the day they are needed. Everything
 * is rolled back. Skipped without a local Postgres.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { applyMissingMigrations } from "./helpers/missing-migrations";
import { makePlatformLeads } from "./helpers/platform-leads";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const RUNBOOK = path.resolve(__dirname, "../../../../internal/operations/owner-recovery.md");
const OWNER = "qa-gridmaster@dubgrid.test";
const ADMINISTRATOR = "qa-super-admin@dubgrid.test";

const db = new Client({ connectionString: DB_URL });
const ready = await db
  .connect()
  .then(() => true)
  .catch(() => false);

const [restoreOwner, makeOwner] = [
  ...readFileSync(RUNBOOK, "utf8").matchAll(/```sql\n([\s\S]*?)```/g),
].map((match) => match[1]!) as [string, string];

const profile = async (email: string) =>
  (
    await db.query(
      `SELECT p.id, (SELECT l.role = 'owner' FROM public.platform_leads l WHERE l.user_id = p.id) AS owner, p.deactivated_at,
              (SELECT count(*)::int FROM auth.mfa_factors f WHERE f.user_id = p.id) AS factors
         FROM public.profiles p JOIN auth.users u ON u.id = p.id WHERE u.email = $1`,
      [email],
    )
  ).rows[0];

afterAll(async () => {
  await db.end().catch(() => undefined);
});

describe.runIf(ready)("the Owner recovery runbook", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "191");
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("lets an Owner back in without their two-factor", async () => {
    const { id } = await profile(OWNER);
    await db.query(
      `INSERT INTO auth.mfa_factors (id, user_id, friendly_name, factor_type, status, secret, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, 'runbook', 'totp', 'verified', 'x', now(), now())`,
      [id],
    );
    await db.query(`UPDATE public.profiles SET deactivated_at = now() WHERE id = $1`, [id]);
    await db.query(restoreOwner.replace("owner@example.com", OWNER));
    expect(await profile(OWNER)).toMatchObject({ owner: true, deactivated_at: null, factors: 0 });
    const { rows } = await db.query(
      `SELECT details ->> 'reason' AS reason FROM public.audit_log
        WHERE action = 'user.mfa_reset' AND resource_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [id],
    );
    expect(rows[0].reason).toContain("Lost phone");
  });

  it("makes an Administrator an Owner, and nobody else", async () => {
    const { id } = await profile(ADMINISTRATOR);
    const sql = makeOwner.replace("administrator@example.com", ADMINISTRATOR);
    await db.query("SAVEPOINT attempt");
    await expect(db.query(sql)).rejects.toThrow("query returned no rows");
    await db.query("ROLLBACK TO SAVEPOINT attempt");

    await db.query(
      `UPDATE public.organization_memberships SET archived_at = now() WHERE user_id = $1`,
      [id],
    );
    await makePlatformLeads(db, [id]);
    await db.query(sql);
    expect(await profile(ADMINISTRATOR)).toMatchObject({ owner: true });
  });
});
