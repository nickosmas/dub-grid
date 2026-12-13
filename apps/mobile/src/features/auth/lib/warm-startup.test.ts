import { beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
const getBootstrap = vi.fn();
const getStoredValue = vi.fn();

vi.mock("../../../shared/lib/supabase", () => ({
  getSupabaseClient: () => ({ auth: { getSession } }),
}));
const clearQueryCache = vi.fn();
const startQueryPersistence = vi.fn(() => Promise.resolve());

vi.mock("../../../shared/lib/api", () => ({ getBootstrap }));
vi.mock("../../../shared/lib/query-persistence", () => ({
  clearQueryCache: () => clearQueryCache(),
  startQueryPersistence: () => startQueryPersistence(),
}));
const primeInvitedFirstName = vi.fn(() => Promise.resolve());
vi.mock("../../onboarding/lib/invited-first-name", () => ({
  primeInvitedFirstName: () => primeInvitedFirstName(),
}));
vi.mock("../../../shared/lib/local-storage", () => ({
  getStoredValue: (key: string) => getStoredValue(key),
  setStoredValue: vi.fn(),
}));

const { queryClient } = await import("../../../shared/lib/query-client");
const { buildBootstrapQueryKey } = await import("../hooks/useBootstrap");
const { loadThemePreference } = await import("../../../shared/lib/theme-preference");
const { getStartupBeganAt, warmStartup } = await import("./warm-startup");

function tokenFor(sub: string, orgId: string): string {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, "");
  return `${encode({ alg: "none" })}.${encode({ sub, org_id: orgId })}.sig`;
}

describe("warmStartup", () => {
  beforeEach(async () => {
    queryClient.clear();
    getSession.mockReset();
    getBootstrap.mockReset();
    clearQueryCache.mockReset();
    startQueryPersistence.mockReset().mockResolvedValue(undefined);
    getStoredValue.mockReset().mockResolvedValue(null);
    // Takes any read an earlier case started, so each case starts with none.
    await loadThemePreference();
    getStoredValue.mockClear();
  });

  it("starts the bootstrap for the stored session under the key the splash reads", async () => {
    const accessToken = tokenFor("user-1", "org-1");
    getSession.mockResolvedValue({ data: { session: { access_token: accessToken } } });
    getBootstrap.mockResolvedValue({ currentOrg: { id: "org-1" } });
    getStoredValue.mockResolvedValue(null);

    warmStartup();

    await vi.waitFor(() =>
      expect(getBootstrap).toHaveBeenCalledWith(accessToken, expect.anything()),
    );
    await vi.waitFor(() =>
      expect(queryClient.getQueryData(buildBootstrapQueryKey(accessToken))).toEqual({
        currentOrg: { id: "org-1" },
      }),
    );
    expect(getStartupBeganAt()).not.toBeNull();
    expect(clearQueryCache).not.toHaveBeenCalled();
  });

  it("clears the stored cache once restored when the session ended while the app was closed", async () => {
    let finishRestore: () => void = () => undefined;
    startQueryPersistence.mockReturnValue(
      new Promise<void>((resolve) => {
        finishRestore = resolve;
      }),
    );
    getSession.mockResolvedValue({ data: { session: null }, error: null });

    warmStartup();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(clearQueryCache).not.toHaveBeenCalled();

    finishRestore();
    await vi.waitFor(() => expect(clearQueryCache).toHaveBeenCalledTimes(1));
  });

  it("keeps the stored cache when the session lookup failed", async () => {
    getSession.mockResolvedValue({
      data: { session: null },
      error: { name: "AuthRetryableFetchError" },
    });

    warmStartup();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(clearQueryCache).not.toHaveBeenCalled();
  });

  it("asks for nothing when no one is signed in", async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    getStoredValue.mockResolvedValue(null);

    warmStartup();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(getBootstrap).not.toHaveBeenCalled();
  });

  it("hands the theme read it started to the first load, once", async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    getStoredValue.mockResolvedValue("dark");

    warmStartup();

    await expect(loadThemePreference()).resolves.toBe("dark");
    expect(getStoredValue).toHaveBeenCalledTimes(1);
    await loadThemePreference();
    expect(getStoredValue).toHaveBeenCalledTimes(2);
  });

  it("reads an invite's first name for the tour before the first render", () => {
    getSession.mockResolvedValue({ data: { session: null } });
    primeInvitedFirstName.mockClear();

    warmStartup();

    expect(primeInvitedFirstName).toHaveBeenCalledTimes(1);
  });
});
