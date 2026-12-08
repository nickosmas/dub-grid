// @vitest-environment node

/**
 * Migration 162: billing off for the whole platform. Turning it off is refused
 * while an organization still pays through a live Stripe subscription, and
 * turning it back on gives every trial that was still counting the time it
 * was off. Runs inside a transaction that is rolled back; `now()` is the
 * transaction's start, so "billing went off 5 days ago" is set directly.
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
const MIGRATION = readFileSync(migrationPath("162_platform_billing_off.sql"), "utf8");

async function probeDb(): Promise<boolean> {
  const probe = new Client(DB_CONFIG);
  try {
    await probe.connect();
    await probe.query("SELECT 1 FROM public.platform_billing_settings LIMIT 1");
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

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM public.organizations WHERE slug = 'mountain-view'`,
  );
  if (!rows[0]) throw new Error("Need the seeded Mountain View");
  orgId = rows[0].id;
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

type SwitchResult = Record<string, unknown>;

async function setSwitch(off: boolean): Promise<SwitchResult> {
  const { rows } = await db.query<{ result: SwitchResult }>(
    `SELECT public.set_platform_billing_off($1, NULL) AS result`,
    [off],
  );
  return rows[0]!.result;
}

async function trialEndsAt(): Promise<Date> {
  const { rows } = await db.query<{ trial_ends_at: Date }>(
    `SELECT trial_ends_at FROM public.organizations WHERE id = $1`,
    [orgId],
  );
  return rows[0]!.trial_ends_at;
}

async function setTrial(startedDaysAgo: number, endsInDays: number) {
  await db.query(
    `UPDATE public.organizations
        SET subscription_status = 'trialing',
            trial_started_at = now() - make_interval(days => $2),
            trial_ends_at = now() + make_interval(days => $3),
            trial_grace_days_override = NULL,
            billing_paused_at = NULL, billing_paused_reason = NULL,
            suspended_at = NULL
      WHERE id = $1`,
    [orgId, startedDaysAgo, endsInDays],
  );
}

async function offFor(days: number) {
  await db.query(
    `UPDATE public.platform_billing_settings
        SET billing_off_since = now() - make_interval(days => $1) WHERE id`,
    [days],
  );
}

const DAY_MS = 86_400_000;

describe.runIf(reachable)("billing off for the platform (162, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(MIGRATION);
    await db.query(`UPDATE public.platform_billing_settings SET billing_off_since = NULL WHERE id`);
    await db.query(`UPDATE public.subscriptions SET stripe_subscription_id = NULL`);
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("turns billing off and records when", async () => {
    const result = await setSwitch(true);

    expect(result.status).toBe("off");
    const { rows } = await db.query<{ off: boolean }>(
      `SELECT billing_off_since = now() AS off FROM public.platform_billing_settings WHERE id`,
    );
    expect(rows[0]!.off).toBe(true);
    expect((await setSwitch(true)).status).toBe("unchanged");
  });

  it("refuses to turn off while an organization pays through a live subscription", async () => {
    await db.query(
      `INSERT INTO public.subscriptions (org_id, stripe_subscription_id, status)
       VALUES ($1, 'sub_live_162', 'active')
       ON CONFLICT (org_id) DO UPDATE
         SET stripe_subscription_id = EXCLUDED.stripe_subscription_id, status = 'active'`,
      [orgId],
    );
    await db.query(
      `UPDATE public.organizations SET billing_paused_at = NULL, billing_paused_reason = NULL
        WHERE id = $1`,
      [orgId],
    );

    const result = await setSwitch(true);

    expect(result.status).toBe("blocked");
    expect(result.organizations).toEqual([expect.objectContaining({ org_id: orgId })]);
    const { rows } = await db.query<{ billing_off_since: Date | null }>(
      `SELECT billing_off_since FROM public.platform_billing_settings WHERE id`,
    );
    expect(rows[0]!.billing_off_since).toBeNull();
  });

  it("lets billing go off once that organization's billing is paused", async () => {
    await db.query(
      `INSERT INTO public.subscriptions (org_id, stripe_subscription_id, status)
       VALUES ($1, 'sub_live_162', 'active')
       ON CONFLICT (org_id) DO UPDATE
         SET stripe_subscription_id = EXCLUDED.stripe_subscription_id, status = 'active'`,
      [orgId],
    );
    await db.query(
      `UPDATE public.organizations
          SET billing_paused_at = now(), billing_paused_reason = 'Held for the test'
        WHERE id = $1`,
      [orgId],
    );

    expect((await setSwitch(true)).status).toBe("off");
  });

  it("gives a running trial back the days billing was off", async () => {
    await setTrial(10, 4);
    const before = await trialEndsAt();
    await offFor(5);

    const result = await setSwitch(false);

    expect(result.status).toBe("on");
    expect(result.shifted_org_ids).toContain(orgId);
    expect((await trialEndsAt()).getTime() - before.getTime()).toBe(5 * DAY_MS);
    const { rows } = await db.query<{ billing_off_since: Date | null }>(
      `SELECT billing_off_since FROM public.platform_billing_settings WHERE id`,
    );
    expect(rows[0]!.billing_off_since).toBeNull();
  });

  it("gives a trial that started while billing was off only the time since it started", async () => {
    await setTrial(2, 12);
    const before = await trialEndsAt();
    await offFor(5);

    await setSwitch(false);

    expect((await trialEndsAt()).getTime() - before.getTime()).toBe(2 * DAY_MS);
  });

  it("gives a trial in its grace when billing went off the days back too", async () => {
    // Ended 1 day before billing went off, inside the 3-day grace.
    await setTrial(20, -6);
    const before = await trialEndsAt();
    await offFor(5);

    await setSwitch(false);

    expect((await trialEndsAt()).getTime() - before.getTime()).toBe(5 * DAY_MS);
  });

  it("leaves a trial that had already expired before billing went off locked", async () => {
    await setTrial(60, -30);
    const before = await trialEndsAt();
    await offFor(5);

    const result = await setSwitch(false);

    expect(result.shifted_org_ids).not.toContain(orgId);
    expect((await trialEndsAt()).getTime()).toBe(before.getTime());
  });

  it("leaves an organization paused on its own to its own pause", async () => {
    await setTrial(10, 4);
    await db.query(
      `UPDATE public.organizations
          SET billing_paused_at = now() - interval '8 days', billing_paused_reason = 'Own hold'
        WHERE id = $1`,
      [orgId],
    );
    const before = await trialEndsAt();
    await offFor(5);

    const result = await setSwitch(false);

    expect(result.shifted_org_ids).not.toContain(orgId);
    expect((await trialEndsAt()).getTime()).toBe(before.getTime());
  });

  it("can be called by the service role only", async () => {
    const { rows } = await db.query<{ grantee: string }>(
      `SELECT grantee FROM information_schema.routine_privileges
        WHERE routine_schema = 'public' AND routine_name = 'set_platform_billing_off'
          AND privilege_type = 'EXECUTE' ORDER BY grantee`,
    );
    expect(rows.map((row) => row.grantee).filter((grantee) => grantee !== "postgres")).toEqual([
      "service_role",
    ]);
  });
});
