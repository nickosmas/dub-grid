/**
 * Runs a command while holding the local Supabase stack's test lock.
 *
 * Every worktree's integration tests share the one local database, and two
 * full runs at once deadlock and trip over each other's rows. The pre-push
 * hook runs its tests through this, so runs from different worktrees, and
 * from any tool that pushes, take turns. The lock is a Postgres advisory lock
 * held on this process's connection: it goes away with the connection, so a
 * crashed or killed run never leaves it held.
 *
 * Usage: node scripts/with-local-db-lock.mjs <command> [args...]
 * With the local database unreachable the command runs without the lock.
 */
import { execFileSync, spawn } from "node:child_process";
import { basename } from "node:path";
import pg from "pg";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
// Any fixed key; only this script takes it.
const LOCK_KEY = 650_165;
const POLL_MS = 5_000;
const REPORT_EVERY_MS = 60_000;
const MAX_WAIT_MINUTES = Number(process.env.DUBGRID_TEST_LOCK_WAIT_MINUTES ?? 60);

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error("Usage: node scripts/with-local-db-lock.mjs <command> [args...]");
  process.exit(2);
}

function describeRun() {
  let branch = "unknown branch";
  try {
    branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    // Not inside a checkout; the path alone names the run.
  }
  // application_name keeps 63 bytes; the worktree folder is enough to find it.
  return `${branch} (${basename(process.cwd())})`.slice(0, 63);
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

async function acquire() {
  const client = new pg.Client({
    connectionString: DB_URL,
    application_name: `dubgrid-test-lock ${describeRun()}`,
    connectionTimeoutMillis: 3_000,
  });
  try {
    await client.connect();
  } catch {
    console.log("test lock: local database unreachable, running without it");
    return null;
  }
  // A dropped connection only releases the lock; the command keeps running.
  client.on("error", () => undefined);

  const started = Date.now();
  let lastReport = 0;
  for (;;) {
    const { rows } = await client.query("SELECT pg_try_advisory_lock($1) AS held", [LOCK_KEY]);
    if (rows[0].held) {
      if (lastReport > 0) console.log("test lock: acquired");
      return client;
    }
    if (Date.now() - started > MAX_WAIT_MINUTES * 60_000) {
      const holder = await lockHolder(client).catch(() => "another run");
      await client.end().catch(() => undefined);
      console.error(`test lock: still held after ${MAX_WAIT_MINUTES} min by ${holder}.`);
      console.error("  Raise DUBGRID_TEST_LOCK_WAIT_MINUTES to wait longer.");
      process.exit(1);
    }
    if (Date.now() - lastReport >= REPORT_EVERY_MS) {
      console.log(`test lock: waiting for ${await lockHolder(client)}`);
      lastReport = Date.now();
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

const client = await acquire();
const child = spawn(command, args, { stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("exit", async (code, signal) => {
  await client?.end().catch(() => undefined);
  process.exit(code ?? (signal ? 1 : 0));
});
