import { act, fireEvent, render, screen } from "@testing-library/react";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real Supabase client, so its own retries, stored session and events
// decide what the provider hears. Only the network and the device are stubbed.
const harness = vi.hoisted(() => ({
  client: null as unknown,
  store: new Map<string, string>(),
  fetch: vi.fn(),
}));

vi.mock("../lib/supabase", () => ({ getSupabaseClient: () => harness.client }));
vi.mock("../lib/api", () => ({
  registerMobileSessionPresence: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("../lib/local-storage", () => ({
  getStoredValue: async () => null,
  setStoredValue: async () => undefined,
}));
vi.mock("../lib/query-client", () => ({
  queryClient: { cancelQueries: vi.fn().mockResolvedValue(undefined), clear: vi.fn() },
}));

const loadSessionWithSavedSchedule = vi.fn();
vi.mock("../lib/saved-schedule-session", () => ({
  loadSessionWithSavedSchedule: () => loadSessionWithSavedSchedule(),
}));

import {
  AuthSessionProvider,
  SESSION_RESTORE_TIMEOUT_MS,
  useSessionState,
} from "./AuthSessionProvider";

const STORAGE_KEY = "restore-test";
/** Longer than supabase-js keeps retrying one refresh. */
const REFRESH_GIVES_UP_MS = 40_000;
/** supabase-js repeats a failed refresh's answer for a minute, then asks again. */
const NEXT_REFRESH_MS = 100_000;

function storedSession(version: string, expiresInSeconds: number) {
  const payload = btoa(JSON.stringify({ sub: "user-1", org_id: "org-1" }));
  return {
    access_token: `header.${payload}.${version}`,
    refresh_token: `refresh-${version}`,
    token_type: "bearer",
    expires_in: expiresInSeconds,
    expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
    user: { id: "user-1" },
  };
}

function Probe() {
  const { accessToken, isLoading, restoreError, retryRestore } = useSessionState();
  const screenShown = isLoading
    ? "splash"
    : restoreError
      ? "retry"
      : accessToken
        ? "app"
        : "sign-in";
  return (
    <div>
      <span data-testid="screen">{screenShown}</span>
      <button onClick={() => void retryRestore()}>Retry</button>
    </div>
  );
}

const shown = () => screen.getByTestId("screen").textContent;
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const storedToken = () => harness.store.get(STORAGE_KEY);

function launch() {
  harness.client = createClient("https://project.supabase.co", "publishable", {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: false,
      persistSession: true,
      storageKey: STORAGE_KEY,
      storage: {
        getItem: (key) => harness.store.get(key) ?? null,
        setItem: (key, value) => void harness.store.set(key, value),
        removeItem: (key) => void harness.store.delete(key),
      },
    },
    global: { fetch: harness.fetch as unknown as typeof fetch },
  });
  render(
    <AuthSessionProvider>
      <Probe />
    </AuthSessionProvider>,
  );
}

describe("opening the app with an expired token", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    harness.fetch.mockReset();
    loadSessionWithSavedSchedule.mockReset().mockResolvedValue(null);
    harness.store.clear();
    harness.store.set(STORAGE_KEY, JSON.stringify(storedSession("old", -60)));
  });

  afterEach(async () => {
    await (harness.client as ReturnType<typeof createClient>).auth.stopAutoRefresh();
    vi.useRealTimers();
  });

  it.each([
    ["is unreachable", async () => Promise.reject(new TypeError("Network request failed"))],
    ["times out", async () => Response.json({ msg: "timed out" }, { status: 504 })],
  ])("keeps the session and offers a retry when Supabase %s", async (_case, answer) => {
    harness.fetch.mockImplementation(answer);

    launch();
    await pass(SESSION_RESTORE_TIMEOUT_MS);
    expect(shown()).toBe("retry");

    // The refresh gives up and supabase-js announces no session.
    await pass(REFRESH_GIVES_UP_MS);
    expect(shown()).toBe("retry");

    fireEvent.click(screen.getByText("Retry"));
    await pass(0);
    expect(shown()).toBe("retry");
    expect(storedToken()).toContain("refresh-old");
  });

  it("opens the app by itself once Supabase answers again", async () => {
    harness.fetch.mockRejectedValue(new TypeError("Network request failed"));
    launch();
    await pass(REFRESH_GIVES_UP_MS);

    harness.fetch.mockImplementation(async () => Response.json(storedSession("new", 3_600)));
    await pass(NEXT_REFRESH_MS);

    expect(shown()).toBe("app");
  });

  it("opens on the saved schedule while Supabase is unreachable (F-335)", async () => {
    loadSessionWithSavedSchedule.mockResolvedValue(storedSession("old", -60));
    harness.fetch.mockRejectedValue(new TypeError("Network request failed"));
    launch();
    await pass(SESSION_RESTORE_TIMEOUT_MS);
    expect(shown()).toBe("app");
    await pass(REFRESH_GIVES_UP_MS);
    expect(shown()).toBe("app");

    harness.fetch.mockImplementation(async () =>
      Response.json({ error_code: "refresh_token_not_found", msg: "gone" }, { status: 400 }),
    );
    await pass(NEXT_REFRESH_MS);
    expect(shown()).toBe("sign-in");
  });

  it("never opens the saved schedule when Supabase refuses the session", async () => {
    loadSessionWithSavedSchedule.mockResolvedValue(storedSession("old", -60));
    harness.fetch.mockImplementation(async () =>
      Response.json({ error_code: "refresh_token_not_found", msg: "gone" }, { status: 400 }),
    );
    launch();
    await pass(1_000);

    expect(shown()).toBe("sign-in");
    expect(loadSessionWithSavedSchedule).not.toHaveBeenCalled();
  });

  it("goes to sign-in when Supabase refuses the session", async () => {
    harness.fetch.mockImplementation(async () =>
      Response.json({ error_code: "refresh_token_not_found", msg: "gone" }, { status: 400 }),
    );

    launch();
    await pass(1_000);

    expect(shown()).toBe("sign-in");
    expect(storedToken()).toBeUndefined();
  });

  it("goes to sign-in when a refusal arrives after the retry screen", async () => {
    harness.fetch.mockRejectedValue(new TypeError("Network request failed"));
    launch();
    await pass(SESSION_RESTORE_TIMEOUT_MS);
    expect(shown()).toBe("retry");

    harness.fetch.mockImplementation(async () =>
      Response.json({ error_code: "refresh_token_not_found", msg: "gone" }, { status: 400 }),
    );
    await pass(REFRESH_GIVES_UP_MS);

    expect(shown()).toBe("sign-in");
  });

  it("opens sign-in at once when no session is stored", async () => {
    harness.store.clear();
    launch();
    await pass(0);

    expect(shown()).toBe("sign-in");
    expect(harness.fetch).not.toHaveBeenCalled();
  });

  it("opens the app offline while the token is still good", async () => {
    harness.store.set(STORAGE_KEY, JSON.stringify(storedSession("good", 3_600)));
    harness.fetch.mockRejectedValue(new TypeError("Network request failed"));
    launch();
    await pass(REFRESH_GIVES_UP_MS);

    expect(shown()).toBe("app");
  });
});
