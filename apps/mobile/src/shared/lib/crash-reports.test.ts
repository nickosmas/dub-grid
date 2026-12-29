import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => new Map<string, string>());
const sentry = vi.hoisted(() => ({
  init: vi.fn(),
  captureException: vi.fn(),
  setUser: vi.fn(),
  setTag: vi.fn(),
}));
vi.mock("@sentry/react-native", () => sentry);
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-secure-store", () => ({
  getItem: (key: string) => store.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void store.set(key, value),
  deleteItemAsync: async (key: string) => void store.delete(key),
}));

const DSN = "https://key@example.ingest.sentry.io/1";

async function load(dsn: string = DSN, dev = false) {
  vi.resetModules();
  vi.stubEnv("EXPO_PUBLIC_SENTRY_DSN", dsn);
  vi.stubGlobal("__DEV__", dev);
  const reports = await import("./crash-reports");
  reports.startCrashReports();
  return reports;
}

const sendReport = () => sentry.init.mock.calls[0]![0].beforeSend({ message: "boom" }, {});

describe("crash reports", () => {
  beforeEach(() => {
    store.clear();
    vi.clearAllMocks();
  });

  it("starts once in a release build that has an address", async () => {
    const { startCrashReports } = await load();
    startCrashReports();
    expect(sentry.init).toHaveBeenCalledTimes(1);
    expect(sentry.init.mock.calls[0]![0]).toMatchObject({ dsn: DSN, sendDefaultPii: false });
  });

  it.each([
    ["without an address", "", false],
    ["in development", DSN, true],
  ])("sends nothing %s", async (_name, dsn, dev) => {
    const { reportCrash, setCrashReportUser } = await load(dsn, dev);
    reportCrash(new Error("boom"));
    setCrashReportUser("user-1", "org-1");
    expect(sentry.init).not.toHaveBeenCalled();
    expect(sentry.captureException).not.toHaveBeenCalled();
    expect(sentry.setUser).not.toHaveBeenCalled();
  });

  it("names the account by id, and nobody after sign-out", async () => {
    const { setCrashReportUser } = await load();
    setCrashReportUser("user-1", "org-1");
    expect(sentry.setUser).toHaveBeenLastCalledWith({ id: "user-1" });
    expect(sentry.setTag).toHaveBeenLastCalledWith("org_id", "org-1");
    setCrashReportUser(null, null);
    expect(sentry.setUser).toHaveBeenLastCalledWith(null);
    expect(sentry.setTag).toHaveBeenLastCalledWith("org_id", "none");
  });

  it("stops at once when switched off, and stays off at the next launch", async () => {
    const { setCrashReportsAllowed } = await load();
    expect(sendReport()).toEqual({ message: "boom" });
    await setCrashReportsAllowed(false);
    expect(sendReport()).toBeNull();

    sentry.init.mockClear();
    const next = await load();
    expect(sentry.init).not.toHaveBeenCalled();

    await next.setCrashReportsAllowed(true);
    await load();
    expect(sentry.init).toHaveBeenCalledTimes(1);
  });

  it("never stops the app from opening", async () => {
    sentry.init.mockImplementationOnce(() => {
      throw new Error("native module missing");
    });
    const { reportCrash } = await load();
    expect(() => reportCrash(new Error("boom"))).not.toThrow();
    expect(sentry.captureException).not.toHaveBeenCalled();
  });
});
