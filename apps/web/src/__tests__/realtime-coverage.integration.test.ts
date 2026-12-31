// @vitest-environment node

/**
 * Every table whose changes the database announces is either followed by each
 * app or named here with the reason it isn't, so a new one can't go unheard.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { SERVICE_READ_CACHED_TABLES } from "@/lib/service-read-cache";
import { SETTINGS_TABLES } from "@dubgrid/realtime-core";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const client = new Client({ connectionString: DB_URL });
const reachable = await client.connect().then(
  () => true,
  () => false,
);

const source = (file: string) => readFileSync(path.resolve(__dirname, "../../../..", file), "utf8");

const APPS = {
  web: {
    files: [
      "apps/web/src/hooks/useOrgRealtimeInvalidation.ts",
      "apps/web/src/hooks/useAccountRealtimeInvalidation.ts",
      "apps/web/src/hooks/useNotificationsRealtime.ts",
      "apps/web/src/hooks/useGridmasterRealtimeInvalidation.ts",
    ],
    unused: [] as string[],
  },
  mobile: {
    files: [
      "apps/mobile/src/shared/hooks/useMobileRealtimeInvalidation.ts",
      "apps/mobile/src/shared/hooks/useMobileAccountRealtimeInvalidation.ts",
    ],
    // Only the web shows the activity log and a person's preferences.
    unused: ["audit_log", "employee_shift_preferences", "employee_job_preferences"],
  },
};

describe.runIf(reachable)("realtime coverage (live DB)", () => {
  let announced: string[] = [];
  beforeAll(async () => {
    const { rows } = await client.query<{ name: string }>(
      `SELECT DISTINCT c.relname AS name
         FROM pg_trigger t
         JOIN pg_class c ON c.oid = t.tgrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND t.tgname LIKE 'broadcast\\_%' ORDER BY 1`,
    );
    announced = rows.map(({ name }) => name);
  });
  afterAll(() => client.end());

  it.each(Object.entries(APPS))("%s follows every announced table", (_app, { files, unused }) => {
    const code = files.map(source).join("\n");
    const unheard = announced.filter(
      (table) => !code.includes(`"${table}"`) && !unused.includes(table),
    );
    expect(announced.length).toBeGreaterThan(20);
    expect(unheard).toEqual([]);
  });
});

it("reads every settings table the server caches a second time", () => {
  expect([...SERVICE_READ_CACHED_TABLES].filter((table) => !SETTINGS_TABLES.has(table))).toEqual(
    [],
  );
});
