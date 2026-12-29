// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const notifyPlatformTeam = vi.fn(async (..._args: unknown[]) => undefined);
vi.mock("./owner-alerts", () => ({
  notifyPlatformTeam: (...args: unknown[]) => notifyPlatformTeam(...args),
}));
vi.mock("@/lib/env.server", () => ({ serverEnv: { CRON_SECRET: "secret" } }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn(), warn: vi.fn() } }));

type Row = Record<string, unknown> & { id: number; job: string; started_at: string };
let rows: Row[];
let broken: boolean;

/** Just enough of the table: filters, order, and the missed-run unique index. */
function table() {
  if (broken) throw new Error("relation does not exist");
  const filters: ((row: Row) => boolean)[] = [];
  let act: () => unknown = () => rows.filter((row) => filters.every((test) => test(row)));
  let ascending = true;
  let one = false;
  let code: string | null = null;
  const query = {
    select: () => query,
    eq: (key: string, value: unknown) => (filters.push((row) => row[key] === value), query),
    neq: (key: string, value: unknown) => (filters.push((row) => row[key] !== value), query),
    lt: (key: string, value: string) => (filters.push((row) => String(row[key]) < value), query),
    order: (_key: string, options: { ascending: boolean }) => (
      (ascending = options.ascending),
      query
    ),
    limit: () => query,
    single: () => ((one = true), query),
    maybeSingle: () => ((one = true), query),
    insert: (value: Partial<Row>) => {
      act = () => {
        const row = {
          id: rows.length + 1,
          started_at: new Date().toISOString(),
          outcome: "running",
          counts: {},
          problem: null,
          finished_at: null,
          ...value,
        } as Row;
        const taken = rows.some(
          (other) =>
            row.outcome === "missed" &&
            other.outcome === "missed" &&
            other.job === row.job &&
            other.started_at === row.started_at,
        );
        if (taken) code = "23505";
        else rows.push(row);
        return [row];
      };
      return query;
    },
    update: (value: Partial<Row>) => {
      act = () =>
        rows
          .filter((row) => filters.every((test) => test(row)))
          .map((row) => Object.assign(row, value));
      return query;
    },
    delete: () => {
      act = () => {
        rows = rows.filter((row) => !filters.every((test) => test(row)));
        return [];
      };
      return query;
    },
    then: (resolve: (value: unknown) => void) => {
      const found = (act() as Row[]).toSorted(
        (a, b) => a.started_at.localeCompare(b.started_at) * (ascending ? 1 : -1),
      );
      resolve({ data: one ? (found[0] ?? null) : found, error: code ? { code } : null });
    },
  };
  return query;
}
const db = { from: () => table() };
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => db }));

import { checkJobs, noteJobProblem, recordedJob } from "./job-runs";

const call = (auth = "Bearer secret") =>
  new NextRequest("http://localhost/api/cron/push-receipts", { headers: { authorization: auth } });
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const run = (job: string, hours: number, outcome = "worked"): Row => ({
  id: rows.length + 1,
  job,
  started_at: ago(hours),
  outcome,
  counts: {},
  problem: null,
});
const told = () =>
  notifyPlatformTeam.mock.calls.map((args) => (args[2] as { message: string }).message);
const recorded = () => rows.filter((row) => row.job === "push-receipts");

beforeEach(() => {
  rows = [];
  broken = false;
  notifyPlatformTeam.mockClear();
});

describe("a recorded job", () => {
  it("keeps what the run did and answers as the job did", async () => {
    const job = recordedJob("push-receipts", async () =>
      NextResponse.json({ ok: true, read: 4, disabled: 1 }),
    );
    const response = await job(call());
    expect(await response.json()).toEqual({ ok: true, read: 4, disabled: 1 });
    expect(recorded()).toMatchObject([{ outcome: "worked", counts: { read: 4, disabled: 1 } }]);
    expect(told()).toEqual([]);
  });

  it("counts a run whose step failed as failed, though the job answered ok", async () => {
    const job = recordedJob("push-receipts", async () => {
      noteJobProblem("Couldn't read the tickets.");
      return NextResponse.json({ ok: true });
    });
    expect((await job(call())).status).toBe(200);
    expect(recorded()).toMatchObject([
      { outcome: "failed", problem: "Couldn't read the tickets." },
    ]);
  });

  it("tells the team when it starts failing, and not again until it has worked", async () => {
    let status = 500;
    const job = recordedJob("push-receipts", async () => NextResponse.json({}, { status }));
    vi.useFakeTimers({ now: Date.now() });
    for (const next of [500, 500, 200, 500]) {
      status = next;
      await job(call());
      vi.advanceTimersByTime(60_000);
    }
    vi.useRealTimers();
    expect(told()).toEqual([
      "Phone Alert Delivery Check failed. It answered with error 500.",
      "Phone Alert Delivery Check failed. It answered with error 500.",
    ]);
  });

  it("records a crash and still lets it surface", async () => {
    const job = recordedJob("push-receipts", async () => {
      throw new Error("boom");
    });
    await expect(job(call())).rejects.toThrow("boom");
    expect(recorded()).toMatchObject([{ outcome: "failed" }]);
  });

  it("does its work when the record can't be kept", async () => {
    broken = true;
    const job = recordedJob("push-receipts", async () => NextResponse.json({ ok: true }));
    expect((await job(call())).status).toBe(200);
  });

  it("doesn't record a call without the secret", async () => {
    const job = recordedJob("push-receipts", async () => NextResponse.json({}, { status: 401 }));
    expect((await job(call("Bearer nope"))).status).toBe(401);
    expect(rows).toEqual([]);
  });
});

describe("checking the other jobs", () => {
  const recent = (withNewJob = true) => {
    for (const job of [
      "trial-expiry",
      "expire-requests",
      "return-from-away",
      "purge-archived-organizations",
      ...(withNewJob ? ["delete-unused-accounts", "remove-old-details"] : []),
      "sandbox-cleanup",
      "prune-notifications",
    ])
      rows.push(run(job, 1));
  };

  it("says nothing when every job has run in time", async () => {
    recent();
    await checkJobs(db as never, "push-receipts");
    expect(told()).toEqual([]);
  });

  it("records a run that never came once, at the moment it was due", async () => {
    recent();
    rows = rows.filter((row) => row.job !== "trial-expiry");
    rows.push(run("trial-expiry", 30));
    await checkJobs(db as never, "push-receipts");
    await checkJobs(db as never, "push-receipts");
    const missed = rows.filter((row) => row.outcome === "missed");
    expect(missed).toHaveLength(1);
    expect(Date.now() - Date.parse(missed[0]!.started_at)).toBeCloseTo(2 * 3_600_000, -4);
    expect(told()).toEqual(["Trial Expiry Reminders was due and never started."]);
  });

  it("doesn't call a job added later missed before its first run", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-30T12:00:00Z") });
    rows = [];
    recent(false);
    rows.push(run("trial-expiry", 200));
    await checkJobs(db as never, "push-receipts");
    expect(rows.filter((row) => row.outcome === "missed")).toEqual([]);
    vi.setSystemTime(new Date("2027-01-02T00:00:00Z"));
    rows = [];
    recent(false);
    rows.push(run("trial-expiry", 200));
    await checkJobs(db as never, "push-receipts");
    vi.useRealTimers();
    expect(rows.filter((row) => row.outcome === "missed")).toMatchObject([
      { job: "delete-unused-accounts" },
      { job: "remove-old-details" },
    ]);
  });

  it("closes a run that stopped partway and says so", async () => {
    recent();
    rows.push(run("sandbox-cleanup", 0.5, "running"));
    await checkJobs(db as never, "push-receipts");
    expect(rows.at(-1)).toMatchObject({ outcome: "failed" });
    expect(told()).toEqual(["Practice Mode Cleanup stopped before it finished."]);
  });

  it("drops runs older than 90 days", async () => {
    recent();
    rows.push(run("push-receipts", 91 * 24));
    await checkJobs(db as never, "push-receipts");
    expect(recorded()).toEqual([]);
  });
});
