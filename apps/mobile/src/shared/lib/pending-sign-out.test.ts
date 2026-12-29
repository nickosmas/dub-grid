import { ApiResponseError } from "@dubgrid/api-client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
vi.mock("./local-storage", () => ({
  getStoredValue: async (key: string) => store.get(key) ?? null,
  setStoredValue: async (key: string, value: string) => void store.set(key, value),
  removeStoredValue: async (key: string) => void store.delete(key),
}));

const disablePushToken = vi.fn();
const signOutMobileSessions = vi.fn();
vi.mock("./api", () => ({
  disablePushToken: (...args: unknown[]) => disablePushToken(...args),
  signOutMobileSessions: (...args: unknown[]) => signOutMobileSessions(...args),
}));

const loadStoredSession = vi.fn();
vi.mock("./stored-session", () => ({ loadStoredSession: () => loadStoredSession() }));

const getSession = vi.fn();
const signOut = vi.fn();
const createSeededSupabaseClient = vi.fn((_session: unknown) => ({
  auth: { getSession, signOut },
}));
vi.mock("./supabase", () => ({
  createSeededSupabaseClient: (session: unknown) => createSeededSupabaseClient(session),
}));

import { finishPendingSignOut } from "./pending-sign-out";
import { loadPendingSignOut, savePendingSignOut } from "./pending-sign-out-store";

const DEVICE = { expoPushToken: "ExponentPushToken[abc]", platform: "ios" as const };
const session = (version: string) =>
  ({
    access_token: `access-${version}`,
    refresh_token: `refresh-${version}`,
    expires_at: 1,
    expires_in: 3600,
    token_type: "bearer",
    user: { id: "user-1", email: "someone@example.com" },
  }) as never;

describe("finishPendingSignOut", () => {
  beforeEach(async () => {
    store.clear();
    vi.clearAllMocks();
    disablePushToken.mockResolvedValue(undefined);
    signOutMobileSessions.mockResolvedValue(undefined);
    signOut.mockResolvedValue({ error: null });
    loadStoredSession.mockResolvedValue(null);
    getSession.mockResolvedValue({ data: { session: session("old") }, error: null });
    await savePendingSignOut(session("old"), DEVICE);
  });

  it("asks nothing when no sign-out is waiting", async () => {
    store.clear();
    await finishPendingSignOut();
    expect(createSeededSupabaseClient).not.toHaveBeenCalled();
  });

  it("turns push off, ends the session and forgets it", async () => {
    await finishPendingSignOut();
    expect(disablePushToken).toHaveBeenCalledWith("access-old", DEVICE);
    expect(signOutMobileSessions).toHaveBeenCalledWith("access-old", { scope: "local" });
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(await loadPendingSignOut()).toBeNull();
  });

  it("waits while still offline", async () => {
    getSession.mockResolvedValue({
      data: { session: null },
      error: { name: "AuthRetryableFetchError" },
    });
    await finishPendingSignOut();
    expect(await loadPendingSignOut()).not.toBeNull();
  });

  it("keeps the renewed tokens when the server fails after a renewal", async () => {
    getSession.mockResolvedValue({ data: { session: session("new") }, error: null });
    disablePushToken.mockRejectedValue(new ApiResponseError("busy", 503, null));
    await finishPendingSignOut();
    expect((await loadPendingSignOut())?.session.refresh_token).toBe("refresh-new");
  });

  it("forgets a session the server already ended", async () => {
    getSession.mockResolvedValue({ data: { session: null }, error: { name: "AuthApiError" } });
    await finishPendingSignOut();
    expect(disablePushToken).not.toHaveBeenCalled();
    expect(await loadPendingSignOut()).toBeNull();
  });

  it("leaves push alone once someone is signed in on this phone again", async () => {
    loadStoredSession.mockResolvedValue(session("next"));
    await finishPendingSignOut();
    expect(disablePushToken).not.toHaveBeenCalled();
    expect(signOutMobileSessions).toHaveBeenCalled();
  });
});
