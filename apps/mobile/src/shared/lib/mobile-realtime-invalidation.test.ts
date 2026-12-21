import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryObserver, focusManager } from "@tanstack/react-query";
import {
  getMobileRealtimeInvalidationKeys,
  invalidateMobileRealtimeQueriesForTables,
} from "./mobile-realtime-invalidation";

const DASHBOARD_KEY = ["mobile", "dashboard"];

function tokenFor(userId: string, orgId: string, version: string) {
  const payload = btoa(JSON.stringify({ sub: userId, org_id: orgId }));
  return `header.${payload}.${version}`;
}

const TABLES_THAT_SHOULD_REFRESH_THE_DASHBOARD = [
  "organizations",
  "focus_areas",
  "coverage_requirements",
  "employees",
  "shift_requests",
  "schedule_cells",
  "schedule_cell_snapshots",
  "schedule_cell_segments",
  "recurring_shifts",
  "publish_history",
  "invitations",
] as const;

const TABLES_THAT_SHOULD_NOT_REFRESH_THE_DASHBOARD = [
  "schedule_notes",
  "profile_change_requests",
  "notifications",
  "audit_log",
  "impersonation_sessions",
  "organization_memberships",
  "subscriptions",
] as const;

describe("getMobileRealtimeInvalidationKeys", () => {
  it("keeps identity-scoped realtime targets stable across rotation and disjoint across organizations", () => {
    const first = tokenFor("user-1", "org-1", "v1");
    const rotated = tokenFor("user-1", "org-1", "v2");
    const otherOrg = tokenFor("user-1", "org-2", "v1");
    const firstKeys = getMobileRealtimeInvalidationKeys(first, "employees");

    expect(firstKeys).toEqual(getMobileRealtimeInvalidationKeys(rotated, "employees"));
    expect(firstKeys).not.toEqual(getMobileRealtimeInvalidationKeys(otherOrg, "employees"));
    expect(JSON.stringify(firstKeys)).not.toContain(first);
    expect(JSON.stringify(firstKeys)).not.toContain(rotated);
  });

  it.each(TABLES_THAT_SHOULD_REFRESH_THE_DASHBOARD)(
    "includes the dashboard key prefix for %s changes",
    (table) => {
      const keys = getMobileRealtimeInvalidationKeys("token-1", table);

      expect(keys).toContainEqual(DASHBOARD_KEY);
    },
  );

  it.each(TABLES_THAT_SHOULD_NOT_REFRESH_THE_DASHBOARD)(
    "does not include the dashboard key prefix for %s changes",
    (table) => {
      const keys = getMobileRealtimeInvalidationKeys("token-1", table);

      expect(keys).not.toContainEqual(DASHBOARD_KEY);
    },
  );

  // 42b: an indicator change refreshes every own-schedule read, the Home card's
  // included (it shares the schedule key), and none of the dashboard's figures.
  it("refreshes the schedule family, not the dashboard, for schedule_notes", () => {
    const keys = getMobileRealtimeInvalidationKeys("token-1", "schedule_notes");

    expect(keys).toEqual([["mobile", "schedule"]]);
  });
});

describe("invalidateMobileRealtimeQueriesForTables", () => {
  afterEach(() => focusManager.setFocused(undefined));

  async function watchRequests() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    });
    // QueryClientProvider mounts the client, which is what hears focus.
    queryClient.mount();
    const queryFn = vi.fn(async () => ({ requests: [] }));
    const observer = new QueryObserver(queryClient, {
      queryKey: ["mobile", "requests", "identity", "2026-12-13", "2026-12-19"],
      queryFn,
    });
    const unsubscribe = observer.subscribe(() => {});
    await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(1));
    return {
      queryClient,
      queryFn,
      unsubscribe: () => {
        unsubscribe();
        queryClient.unmount();
      },
    };
  }

  it("refetches what is on show while the app is in front", async () => {
    const { queryClient, queryFn, unsubscribe } = await watchRequests();

    invalidateMobileRealtimeQueriesForTables(queryClient, tokenFor("u", "o", "1"), [
      "shift_requests",
    ]);

    await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));
    unsubscribe();
  });

  it("only marks it stale while the app is away, and fetches once on return", async () => {
    const { queryClient, queryFn, unsubscribe } = await watchRequests();

    focusManager.setFocused(false);
    for (let event = 0; event < 3; event += 1) {
      invalidateMobileRealtimeQueriesForTables(queryClient, tokenFor("u", "o", "1"), [
        "shift_requests",
      ]);
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(
      queryClient.getQueryState(["mobile", "requests", "identity", "2026-12-13", "2026-12-19"])
        ?.isInvalidated,
    ).toBe(true);

    focusManager.setFocused(true);
    await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(queryFn).toHaveBeenCalledTimes(2);
    unsubscribe();
  });
});
