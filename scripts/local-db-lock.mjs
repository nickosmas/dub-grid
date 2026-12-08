/**
 * The local Supabase stack's test lock.
 *
 * Every worktree's integration tests share the one local database, and two
 * runs at once deadlock and trip over each other's rows. The web Vitest
 * config takes this lock for any run that includes an integration test
 * (`apps/web/vitest.db-lock.mjs`), so every run takes its turn however it was
 * started: the pre-push hook, `npm test`, or `npx vitest run <file>`. It is a
 * Postgres advisory lock held on its own connection, so it goes away with
 * that connection and a crashed or killed run never leaves it held.
 */
import { execFileSync } from "node:child_process";
import { basename } from "node:path";
import pg from "pg";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
// Any fixed key; only this module takes it.
const LOCK_KEY = 650_165;
const POLL_MS = 5_000;
const REPORT_EVERY_MS = 60_000;
const MAX_WAIT_MINUTES = Number(process.env.DUBGRID_TEST_LOCK_WAIT_MINUTES ?? 60);

function git(args) {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

function describeRun() {
  const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]) ?? "unknown branch";
  const tree = basename(git(["rev-parse", "--show-toplevel"]) ?? process.cwd());
  // application_name keeps 63 bytes, 18 of them the prefix: trim the branch, never the folder.
  return `${branch.slice(0, Math.max(10, 42 - tree.length))} (${tree})`.slice(0, 45);
}

async function lockHolder(client) {
  const { rows } = await client.query(
    `SELECT a.application_name AS name,
            round(EXTRACT(EPOCH FROM now() - a.backend_start) / 60) AS minutes
       FROM pg_locks l
       JOIN pg_stat_activity a ON a.pid = l.pid
      WHERE l.locktype = 'advisory' AND l.granted
        AND l.classid = 0 AND l.objid = $1 AND l.objsubid = 1`,
    [LOCK_KEY],
  );
  const holder = rows[0];
  if (!holder) return "another run";
  return `${holder.name.replace(/^dubgrid-test-lock /, "")}, ${holder.minutes} min so far`;
}

/**
 * Waits for the lock and returns a release function. With the local database
 * unreachable it returns a no-op and the run goes ahead unlocked.
 */
export async function acquireLocalDbLock() {
  const client = new pg.Client({
    connectionString: DB_URL,
    application_name: `dubgrid-test-lock ${describeRun()}`,
    connectionTimeoutMillis: 3_000,
  });
  try {
    await client.connect();
  } catch {
    console.log("test lock: local database unreachable, running without it");
    return async () => undefined;
  }
  // A dropped connection only releases the lock; the run keeps going.
  client.on("error", () => undefined);
  const release = () => client.end().catch(() => undefined);

  const started = Date.now();
  let lastReport = 0;
  for (;;) {
    const { rows } = await client.query("SELECT pg_try_advisory_lock($1) AS held", [LOCK_KEY]);
    if (rows[0].held) {
      if (lastReport > 0) console.log("test lock: acquired");
      return release;
    }
    if (Date.now() - started > MAX_WAIT_MINUTES * 60_000) {
      const holder = await lockHolder(client).catch(() => "another run");
      await release();
      throw new Error(
        `test lock: still held after ${MAX_WAIT_MINUTES} min by ${holder}. ` +
          "Raise DUBGRID_TEST_LOCK_WAIT_MINUTES to wait longer.",
      );
    }
    if (Date.now() - lastReport >= REPORT_EVERY_MS) {
      console.log(`test lock: waiting for ${await lockHolder(client)}`);
      lastReport = Date.now();
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
