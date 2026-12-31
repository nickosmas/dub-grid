import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const broadcastInvalidation = vi.fn();
vi.mock("@/lib/cache-broadcast", () => ({
  broadcastInvalidation: (...args: unknown[]) => broadcastInvalidation(...args),
}));

import {
  changesPublishedSchedule,
  getOrgRealtimeFlushKeys,
  getOrgRealtimeInvalidationKeys,
  invalidateOrgRealtimeQueries,
} from "@/hooks/useOrgRealtimeInvalidation";
import { queryKeys } from "@/lib/query-keys";

describe("getOrgRealtimeInvalidationKeys", () => {
  it("invalidates bootstrap and organization detail for org changes", () => {
    expect(getOrgRealtimeInvalidationKeys("org-1", "organizations")).toEqual([
      queryKeys.org.bootstrap(),
      queryKeys.org.detail("org-1"),
      queryKeys.org.billing("org-1"),
    ]);
  });

  it("invalidates billing and org shell caches for subscription changes", () => {
    expect(getOrgRealtimeInvalidationKeys("org-1", "subscriptions")).toEqual([
      queryKeys.org.billing("org-1"),
      queryKeys.org.bootstrap(),
      queryKeys.org.detail("org-1"),
    ]);
  });

  it("invalidates settings and derived assignment data for job changes", () => {
    expect(getOrgRealtimeInvalidationKeys("org-1", "jobs")).toEqual([
      queryKeys.org.bootstrap(),
      queryKeys.reports.operationsAll("org-1"),
      queryKeys.org.jobs("org-1"),
      queryKeys.org.assignments("org-1"),
      queryKeys.org.coverageRequirements("org-1"),
    ]);
  });

  it("invalidates staff, directory, count, and operations-report caches for employee changes", () => {
    expect(getOrgRealtimeInvalidationKeys("org-1", "employees")).toEqual([
      queryKeys.employees.all("org-1"),
      queryKeys.org.employeeCount("org-1"),
      queryKeys.org.directory("org-1"),
      queryKeys.shiftRequests.all("org-1"),
      queryKeys.reports.operationsAll("org-1"),
    ]);
  });

  it("invalidates request and schedule caches for request changes", () => {
    expect(getOrgRealtimeInvalidationKeys("org-1", "shift_requests")).toEqual([
      queryKeys.shiftRequests.all("org-1"),
      queryKeys.shifts.all("org-1"),
    ]);
  });

  it("leaves the published-only operations report alone for schedule cell changes", () => {
    for (const table of [
      "schedule_cells",
      "schedule_cell_snapshots",
      "schedule_cell_segments",
    ] as const) {
      expect(getOrgRealtimeInvalidationKeys("org-1", table)).toEqual([
        queryKeys.shifts.all("org-1"),
        queryKeys.shiftRequests.all("org-1"),
      ]);
    }
  });
});

describe("changesPublishedSchedule", () => {
  it("counts a snapshot change on the organization's topic, which is a published one", () => {
    for (const eventType of ["INSERT", "UPDATE", "DELETE"] as const) {
      expect(changesPublishedSchedule("schedule_cell_snapshots", { eventType, scope: "org" })).toBe(
        true,
      );
    }
  });

  it("ignores a draft snapshot and every other table", () => {
    expect(
      changesPublishedSchedule("schedule_cell_snapshots", { eventType: "UPDATE", scope: "drafts" }),
    ).toBe(false);
    expect(changesPublishedSchedule("schedule_cells", { eventType: "UPDATE", scope: "org" })).toBe(
      false,
    );
  });
});

describe("getOrgRealtimeFlushKeys", () => {
  it("lists each key once across the tables one cell save touches", () => {
    expect(
      getOrgRealtimeFlushKeys(
        "org-1",
        ["schedule_cells", "schedule_cell_snapshots", "schedule_cell_segments"],
        false,
      ),
    ).toEqual([queryKeys.shifts.all("org-1"), queryKeys.shiftRequests.all("org-1")]);
  });

  it("adds the operations report when a published snapshot changed", () => {
    expect(getOrgRealtimeFlushKeys("org-1", ["schedule_cell_snapshots"], true)).toEqual([
      queryKeys.shifts.all("org-1"),
      queryKeys.shiftRequests.all("org-1"),
      queryKeys.reports.operationsAll("org-1"),
    ]);
  });
});

describe("My profile's Schedule tab", () => {
  it.each(["publish_history", "schedule_cell_snapshots"] as const)(
    "refetches when %s changes, as a publish does",
    async (table) => {
      const queryClient = new QueryClient();
      const key = queryKeys.shifts.self("org-1", "user-1", "2026-11-01", "2026-11-30");
      queryClient.setQueryData(key, []);

      for (const queryKey of getOrgRealtimeFlushKeys("org-1", [table], true)) {
        await queryClient.invalidateQueries({ queryKey });
      }

      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    },
  );
});

describe("invalidateOrgRealtimeQueries", () => {
  it("invalidates each key once here and tells no other tab, which hears the change itself (F-163)", () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    invalidateOrgRealtimeQueries(queryClient, "org-1", [
      "schedule_cells",
      "schedule_cell_snapshots",
      "schedule_cell_segments",
    ]);

    const keys = invalidate.mock.calls.map(([filters]) => JSON.stringify(filters?.queryKey));
    expect(keys.length).toBeGreaterThan(0);
    expect(new Set(keys).size).toBe(keys.length);
    expect(broadcastInvalidation).not.toHaveBeenCalled();
  });

  it("reads a change that arrives while the last one is still being fetched", async () => {
    const queryClient = new QueryClient();
    const queryKey = queryKeys.shiftRequests.all("org-1");
    let saved = "first";
    const answers: Array<() => void> = [];
    const queryFn = vi.fn(async () => {
      const read = saved;
      await new Promise<void>((resolve) => answers.push(resolve));
      return read;
    });
    const observer = new QueryObserver(queryClient, { queryKey, queryFn });
    const stop = observer.subscribe(() => {});
    await vi.waitFor(() => expect(answers).toHaveLength(1));

    saved = "second";
    invalidateOrgRealtimeQueries(queryClient, "org-1", ["shift_requests"]);
    invalidateOrgRealtimeQueries(queryClient, "org-1", ["shift_requests"]);
    answers[0]();
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1]();

    await vi.waitFor(() => expect(queryClient.getQueryData(queryKey)).toBe("second"));
    expect(queryFn).toHaveBeenCalledTimes(2);
    stop();
  });
});
