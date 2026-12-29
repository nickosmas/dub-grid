import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PLATFORM_JOBS, describeJobCounts, jobDueBy } from "./platform-jobs";
import { PLATFORM_SWITCHES } from "./platform-switches";

const CRON = path.resolve(process.cwd(), "src/app/api/cron");

describe("background jobs", () => {
  it("lists every job there is, and each one records its runs", () => {
    const routes = readdirSync(CRON).filter((name) =>
      existsSync(path.join(CRON, name, "route.ts")),
    );
    expect(PLATFORM_JOBS.map(({ key }) => key).sort()).toEqual(routes.sort());
    for (const key of routes) {
      const source = readFileSync(path.join(CRON, key, "route.ts"), "utf8");
      expect(source).toContain(`export const GET = recordedJob("${key}", run);`);
    }
  });

  it("covers every switch that turns a job off", () => {
    const switches = PLATFORM_SWITCHES.filter(({ kind }) => kind === "job").map(({ key }) => key);
    const used = PLATFORM_JOBS.flatMap(({ switchKey }) => (switchKey ? [switchKey] : []));
    expect(used.sort()).toEqual(switches.sort());
  });

  it("gives an hourly job four hours and a daily one a day and four hours", () => {
    const last = "2026-12-28T10:00:00.000Z";
    const job = (every: "hour" | "day") => ({ key: "a", label: "A", every, switchKey: null });
    expect(jobDueBy(job("hour"), last).toISOString()).toBe("2026-12-28T14:00:00.000Z");
    expect(jobDueBy(job("day"), last).toISOString()).toBe("2026-12-29T14:00:00.000Z");
  });

  it("says what a run did, and only that", () => {
    expect(describeJobCounts({ shiftRequestsExpired: 1200, invitationsExpired: 0 })).toBe(
      "Shift requests expired: 1,200",
    );
    expect(describeJobCounts({ deleted: 0 })).toBe("Nothing to do");
  });
});
