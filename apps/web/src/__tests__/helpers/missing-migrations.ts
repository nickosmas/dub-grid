import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Client } from "pg";

const MIGRATIONS = path.resolve(__dirname, "../../../../../supabase/migrations");

/**
 * Brings the database up to one migration, inside the caller's transaction, so
 * its test runs before the shared local stack has it. Does nothing once the
 * stack is up to date, as it always is in CI.
 */
export async function applyMissingMigrations(db: Client, upTo: string): Promise<void> {
  const { rows } = await db.query<{ latest: string }>(
    `SELECT max(version) AS latest FROM supabase_migrations.schema_migrations`,
  );
  const missing = readdirSync(MIGRATIONS)
    .filter((file) => file.endsWith(".sql"))
    .filter((file) => file.slice(0, 3) > rows[0]!.latest && file.slice(0, 3) <= upTo)
    .sort();
  for (const file of missing) {
    await db.query(readFileSync(path.join(MIGRATIONS, file), "utf8"));
  }
}
