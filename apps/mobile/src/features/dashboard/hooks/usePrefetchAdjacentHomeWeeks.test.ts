import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { prefetchQuery, getDashboard, getMySchedule, getOrgSchedule, getShiftRequests } = vi.hoisted(
  () => ({
    prefetchQuery: vi.fn(),
    getDashboard: vi.fn(),
    getMySchedule: vi.fn(),
    getOrgSchedule: vi.fn(),
    getShiftRequests: vi.fn(),
  }),
);

vi.mock("../../../shared/lib/query-client", () => ({ queryClient: { prefetchQuery } }));
vi.mock("../../../shared/lib/api", () => ({
  getDashboard,
  getMySchedule,
  getOrgSchedule,
  getShiftRequests,
}));

import {
  ADJACENT_WEEKS_PREFETCH_DELAY_MS,
  usePrefetchAdjacentHomeWeeks,
} from "./usePrefetchAdjacentHomeWeeks";

function tokenFor(issuedAt: string): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return [
    encode({ alg: "HS256", typ: "JWT" }),
    encode({ sub: "user-1", org_id: "org-1", iat: issuedAt }),
    "signature",
  ].join(".");
}

const token = tokenFor("now");

function keysOf(calls: unknown[][]): unknown[][] {
  return calls.map((call) => (call[0] as { queryKey: unknown[] }).queryKey);
}

const WEEK = { startDate: "2026-10-25", endDate: "2026-10-31" };

function rangeOf(key: unknown[]) {
  const [startDate, endDate] = key.slice(-2) as [string, string];
  return { startDate, endDate };
}

describe("usePrefetchAdjacentHomeWeeks", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    prefetchQuery.mockReset();
    prefetchQuery.mockResolvedValue(undefined);
    getDashboard.mockReset();
    getMySchedule.mockReset();
    getOrgSchedule.mockReset();
    getShiftRequests.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const settle = () => vi.advanceTimersByTime(ADJACENT_WEEKS_PREFETCH_DELAY_MS);

  it("does nothing until bootstrap has landed", () => {
    renderHook(() =>
      usePrefetchAdjacentHomeWeeks({
        accessToken: token,
        range: WEEK,
        reads: { dashboard: true, mySchedule: true },
        ready: false,
        currentLoaded: true,
      }),
    );
    settle();

    expect(prefetchQuery).not.toHaveBeenCalled();
  });

  it("waits for the shown week before warming its neighbours", () => {
    const { rerender } = renderHook(
      ({ loaded }: { loaded: boolean }) =>
        usePrefetchAdjacentHomeWeeks({
          accessToken: token,
          range: WEEK,
          reads: { dashboard: true },
          ready: true,
          currentLoaded: loaded,
        }),
      { initialProps: { loaded: false } },
    );
    settle();
    expect(prefetchQuery).not.toHaveBeenCalled();

    rerender({ loaded: true });
    vi.advanceTimersByTime(ADJACENT_WEEKS_PREFETCH_DELAY_MS - 1);
    expect(prefetchQuery).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(prefetchQuery).toHaveBeenCalledTimes(2);
  });

  it("warms the dashboard and schedule for the week before and after", () => {
    renderHook(() =>
      usePrefetchAdjacentHomeWeeks({
        accessToken: token,
        range: WEEK,
        reads: { dashboard: true, mySchedule: true },
        ready: true,
        currentLoaded: true,
      }),
    );
    settle();

    const keys = keysOf(prefetchQuery.mock.calls);
    expect(keys).toHaveLength(4);
    expect(keys.map(rangeOf)).toEqual([
      { startDate: "2026-10-18", endDate: "2026-10-24" },
      { startDate: "2026-10-18", endDate: "2026-10-24" },
      { startDate: "2026-11-01", endDate: "2026-11-07" },
      { startDate: "2026-11-01", endDate: "2026-11-07" },
    ]);
    expect(keys[0]).toEqual(expect.arrayContaining(["mobile", "dashboard"]));
    expect(keys[1]).toEqual(expect.arrayContaining(["mobile", "schedule", "mine"]));

    // Each prefetch requests exactly its own range.
    const signal = new AbortController().signal;
    (prefetchQuery.mock.calls[2]![0] as { queryFn: (c: unknown) => void }).queryFn({ signal });
    expect(getDashboard).toHaveBeenCalledWith(
      token,
      { startDate: "2026-11-01", endDate: "2026-11-07" },
      signal,
    );
  });

  it("warms only the reads asked for", () => {
    renderHook(() =>
      usePrefetchAdjacentHomeWeeks({
        accessToken: token,
        range: WEEK,
        reads: { dashboard: true },
        ready: true,
        currentLoaded: true,
      }),
    );
    settle();

    expect(keysOf(prefetchQuery.mock.calls)).toHaveLength(2);
  });

  it("warms once per week shown, not on every refresh", () => {
    const { rerender } = renderHook(
      ({ range }: { range: typeof WEEK }) =>
        usePrefetchAdjacentHomeWeeks({
          accessToken: token,
          range,
          reads: { dashboard: true },
          ready: true,
          currentLoaded: true,
        }),
      { initialProps: { range: WEEK } },
    );
    settle();
    expect(prefetchQuery).toHaveBeenCalledTimes(2);

    rerender({ range: { ...WEEK } });
    settle();
    expect(prefetchQuery).toHaveBeenCalledTimes(2);

    rerender({ range: { startDate: "2026-11-01", endDate: "2026-11-07" } });
    settle();
    expect(prefetchQuery).toHaveBeenCalledTimes(4);
  });

  it("warms the staff Home's own week, the team's and the requests", () => {
    renderHook(() =>
      usePrefetchAdjacentHomeWeeks({
        accessToken: token,
        range: WEEK,
        reads: { mySchedule: true, teamSchedule: true, requests: true },
        ready: true,
        currentLoaded: true,
      }),
    );
    settle();

    const keys = keysOf(prefetchQuery.mock.calls);
    expect(keys).toHaveLength(6);
    expect(keys[0]).toEqual(expect.arrayContaining(["mobile", "schedule", "mine"]));
    expect(keys[1]).toEqual(expect.arrayContaining(["mobile", "schedule", "team"]));
    expect(keys[2]).toEqual(expect.arrayContaining(["mobile", "requests"]));
    expect(keys.some((key) => key.includes("dashboard"))).toBe(false);
  });

  it("waits only before the first week, then warms each next week as it lands", () => {
    const { rerender } = renderHook(
      ({ range }: { range: typeof WEEK }) =>
        usePrefetchAdjacentHomeWeeks({
          accessToken: token,
          range,
          reads: { mySchedule: true },
          ready: true,
          currentLoaded: true,
        }),
      { initialProps: { range: WEEK } },
    );
    settle();
    expect(prefetchQuery).toHaveBeenCalledTimes(2);

    rerender({ range: { startDate: "2026-11-01", endDate: "2026-11-07" } });
    vi.advanceTimersByTime(0);
    expect(prefetchQuery).toHaveBeenCalledTimes(4);
  });
});
