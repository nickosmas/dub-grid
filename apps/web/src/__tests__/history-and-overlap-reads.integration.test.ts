// @vitest-environment node

/**
 * What Settings asks before it deletes a shift, job, absence or area, and whom a
 * refused publish names, read through the real API. Skipped when the local
 * stack is unreachable.
 */

import { createClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { findOverlappingDrafts } from "@/lib/server/schedule-draft-safety";
import { isNamedInHistory, type HistoryItem } from "@/lib/server/history-references";
import { SUPABASE_URL } from "./helpers/local-supabase-auth";

const LOCAL_DEMO_SERVICE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const service = createClient(
  SUPABASE_URL,
  process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY ?? LOCAL_DEMO_SERVICE_KEY,
  { auth: { persistSession: false } },
);
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => service }));

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const DAY = "2031-03-04";

async function connect(): Promise<Client | null> {
  const client = new Client({ connectionString: DB_URL });
  try {
    await client.connect();
    return client;
  } catch {
    return null;
  }
}

const db = await connect();
let orgId = "";

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db!.query(sql, params);
  return Object.values(rows[0] as Record<string, T>)[0]!;
}

describe.skipIf(!db)("reads behind a refused delete or publish", () => {
  let employeeId = "";

  beforeAll(async () => {
    orgId = await one(
      `INSERT INTO organizations (name, slug, enforce_conflict_prevention)
       VALUES ('History reads', 'history-reads-' || substr(gen_random_uuid()::text, 1, 8), true)
       RETURNING id`,
    );
    employeeId = await one(
      `INSERT INTO employees (org_id, first_name, last_name, status, employee_number, seniority, avatar_color)
       VALUES ($1, 'Ana', 'Ruiz', 'active', 1, 1, 1) RETURNING id`,
      [orgId],
    );
  });

  afterAll(async () => {
    if (orgId) await db!.query("DELETE FROM organizations WHERE id = $1", [orgId]);
    await db!.end();
  });

  it("finds an item in either shape its records are kept in, for its own organization", async () => {
    await db!.query(
      `INSERT INTO schedule_cell_corrections (org_id, emp_id, date, before, after)
       VALUES ($1, $2, $3, NULL, $4)`,
      [
        orgId,
        employeeId,
        DAY,
        JSON.stringify({ shift_ids: [901], job_ids: [902], absence_type_id: 903 }),
      ],
    );
    const publishId = await one<string>(
      `INSERT INTO publish_history (org_id, published_by, start_date, end_date)
       SELECT $1, id, $2, $2 FROM auth.users ORDER BY id LIMIT 1 RETURNING id`,
      [orgId, DAY],
    );
    await db!.query(
      `INSERT INTO schedule_publish_changes
         (publish_history_id, org_id, emp_id, date, kind, to_state)
       VALUES ($1, $2, $3, $4, 'new', $5)`,
      [
        publishId,
        orgId,
        employeeId,
        DAY,
        JSON.stringify({ segments: [{ shiftId: 911, jobId: 912 }], focusAreaId: 914 }),
      ],
    );

    const named = (item: HistoryItem, id: number) => isNamedInHistory(orgId, item, id);
    expect(await Promise.all([named("shift", 901), named("shift", 911)])).toEqual([true, true]);
    expect(await Promise.all([named("job", 902), named("job", 912)])).toEqual([true, true]);
    expect(await Promise.all([named("absence", 903), named("area", 914)])).toEqual([true, true]);
    expect(await Promise.all([named("shift", 902), named("job", 90)])).toEqual([false, false]);
    expect(await isNamedInHistory(crypto.randomUUID(), "shift", 901)).toBe(false);
  });

  it("names the drafts whose two shifts overlap, and no other", async () => {
    const shift = (name: string, start: string, end: string) =>
      one<string>(
        `INSERT INTO shift_categories (org_id, name, start_time, end_time)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [orgId, name, start, end],
      );
    const morning = await shift("Morning", "07:00", "15:00");
    const midday = await shift("Midday", "11:00", "19:00");
    const evening = await shift("Evening", "15:00", "23:00");
    const job = await one<string>(
      "INSERT INTO jobs (org_id, name, abbr) VALUES ($1, 'Nurse', 'N') RETURNING id",
      [orgId],
    );
    const draft = async (date: string, shifts: string[]) => {
      const cell = await one<string>(
        "INSERT INTO schedule_cells (org_id, emp_id, date) VALUES ($1, $2, $3) RETURNING id",
        [orgId, employeeId, date],
      );
      const snapshot = await one<string>(
        `INSERT INTO schedule_cell_snapshots (cell_id, org_id, snapshot_kind, state_kind)
         VALUES ($1, $2, 'draft', 'worked') RETURNING id`,
        [cell, orgId],
      );
      for (const [position, shiftId] of shifts.entries()) {
        await db!.query(
          `INSERT INTO schedule_cell_segments (snapshot_id, org_id, position, shift_id, job_id)
           VALUES ($1, $2, $3, $4, $5)`,
          [snapshot, orgId, position, shiftId, job],
        );
      }
    };
    await draft("2031-03-05", [morning, midday]);
    await draft("2031-03-06", [morning, evening]);
    await draft("2031-03-07", [morning]);

    expect(
      await findOverlappingDrafts({
        orgId,
        startDate: "2031-03-01",
        endDate: "2031-03-31",
        client: service,
      }),
    ).toEqual([{ name: "Ana Ruiz", date: "2031-03-05" }]);
  });
});
