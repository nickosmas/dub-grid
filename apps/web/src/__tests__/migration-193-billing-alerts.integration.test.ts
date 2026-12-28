// @vitest-environment node

/**
 * Migration 193: billing alerts written by the organizations trigger say what
 * happened, once. Runs inside a transaction that is rolled back.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { migrationPath } from "./helpers/sql-inventory";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const DB_CONFIG = {
  connectionString: DB_URL,
  ssl: DB_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
} as const;
const MIGRATION = readFileSync(migrationPath("193_billing_alerts_say_what_happened.sql"), "utf8");

async function probeDb(): Promise<boolean> {
  const probe = new Client(DB_CONFIG);
  try {
    await probe.connect();
    await probe.query("SELECT 1 FROM public.platform_leads LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();
let db: Client;
let orgId: string;

/** Alerts one update writes: the DubGrid team's (no organization) and the Super Admins'. */
async function alertsFrom(set: string): Promise<{ team: string[]; superAdmins: string[] }> {
  await db.query(`DELETE FROM public.notifications WHERE org_id = $1 OR metadata->>'orgId' = $2`, [
    orgId,
    orgId,
  ]);
  await db.query(`UPDATE public.organizations SET ${set} WHERE id = $1`, [orgId]);
  const { rows } = await db.query<{ team: boolean; message: string }>(
    `SELECT DISTINCT org_id IS NULL AS team, message FROM public.notifications
      WHERE org_id = $1 OR (org_id IS NULL AND metadata->>'orgId' = $2)`,
    [orgId, orgId],
  );
  return {
    team: rows.filter((row) => row.team).map((row) => row.message),
    superAdmins: rows.filter((row) => !row.team).map((row) => row.message),
  };
}

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
  const { rows } = await db.query<{ id: string }>(
    `SELECT o.id FROM public.organizations AS o
      WHERE o.slug = 'mountain-view' AND EXISTS (
        SELECT 1 FROM public.organization_memberships AS m
         WHERE m.org_id = o.id AND m.org_role = 'super_admin' AND m.archived_at IS NULL
      )`,
  );
  if (!rows[0]) throw new Error("Need the seeded Mountain View with a Super Admin");
  orgId = rows[0].id;
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("billing alerts (193, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(MIGRATION);
    await db.query(
      `UPDATE public.organizations
          SET name = 'Acme', archived_at = NULL, suspended_at = NULL,
              subscription_status = 'active', trial_started_at = NULL, trial_ends_at = NULL
        WHERE id = $1`,
      [orgId],
    );
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("leaves a failed payment's Super Admin alert to the Stripe webhook", async () => {
    expect(await alertsFrom("subscription_status = 'past_due'")).toEqual({
      team: ["A payment for Acme failed."],
      superAdmins: [],
    });
  });

  it("says a canceled subscription has ended, and not who canceled it", async () => {
    expect(await alertsFrom("subscription_status = 'canceled'")).toEqual({
      team: ["Acme's subscription was canceled."],
      superAdmins: [
        "Your subscription was canceled and has ended. Resubscribe to keep using DubGrid.",
      ],
    });
  });

  it("names no length when a trial starts", async () => {
    expect(
      await alertsFrom("trial_started_at = now(), trial_ends_at = now() + interval '30 days'"),
    ).toEqual({
      team: ["Acme started its trial."],
      superAdmins: [
        "Your free trial is now active. Start a subscription before it ends to keep your team running.",
      ],
    });
  });

  it("says nothing started when a trial that never began is ended", async () => {
    expect(await alertsFrom("trial_started_at = now(), trial_ends_at = now()")).toEqual({
      team: [],
      superAdmins: [],
    });
  });
});
