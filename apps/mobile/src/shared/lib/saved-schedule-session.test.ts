import { beforeEach, describe, expect, it, vi } from "vitest";

const loadStoredSession = vi.fn();
vi.mock("./stored-session", () => ({ loadStoredSession: () => loadStoredSession() }));
vi.mock("./api", () => ({ getBootstrap: vi.fn() }));

import { buildBootstrapQueryKey } from "../../features/auth/hooks/useBootstrap";
import { queryClient } from "./query-client";
import { PERSISTED_CACHE_MAX_AGE_MS } from "./query-persistence";
import { loadSessionWithSavedSchedule } from "./saved-schedule-session";

const tokenFor = (sub: string, orgId: string) =>
  `h.${btoa(JSON.stringify({ sub, org_id: orgId }))}.s`;
const session = { access_token: tokenFor("user-1", "org-1") };

function saveSchedule(token: string, age: number) {
  queryClient.setQueryData(buildBootstrapQueryKey(token), {}, { updatedAt: Date.now() - age });
}

describe("loadSessionWithSavedSchedule", () => {
  beforeEach(() => {
    queryClient.clear();
    loadStoredSession.mockResolvedValue(session);
  });

  it("opens on the same person's recent data", async () => {
    saveSchedule(session.access_token, 2 * 60 * 60_000);
    await expect(loadSessionWithSavedSchedule()).resolves.toBe(session);
  });

  it("opens nothing from another person or organization", async () => {
    saveSchedule(tokenFor("user-2", "org-1"), 0);
    saveSchedule(tokenFor("user-1", "org-2"), 0);
    await expect(loadSessionWithSavedSchedule()).resolves.toBeNull();
  });

  it("opens nothing past the cache's age limit", async () => {
    saveSchedule(session.access_token, PERSISTED_CACHE_MAX_AGE_MS + 1);
    await expect(loadSessionWithSavedSchedule()).resolves.toBeNull();
  });

  it("opens nothing with no session stored", async () => {
    saveSchedule(session.access_token, 0);
    loadStoredSession.mockResolvedValue(null);
    await expect(loadSessionWithSavedSchedule()).resolves.toBeNull();
  });
});
