import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));

const keychain = new Map<string, string>();
const appStorage = new Map<string, string>();
const getStoredValue = vi.fn(async (key: string) => keychain.get(key) ?? null);
vi.mock("./local-storage", () => ({
  getStoredValue: (key: string) => getStoredValue(key),
  setStoredValue: async (key: string, value: string) => void keychain.set(key, value),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => appStorage.get(key) ?? null,
    setItem: async (key: string, value: string) => void appStorage.set(key, value),
  },
}));

const clears = vi.hoisted(() => ({
  session: vi.fn(async () => undefined),
  password: vi.fn(async () => undefined),
  device: vi.fn(async () => undefined),
  registration: vi.fn(async () => undefined),
  pending: vi.fn(async () => undefined),
}));
vi.mock("./stored-session", () => ({ removeStoredSession: clears.session }));
vi.mock("./biometric-step-up", () => ({ clearSavedStepUpPassword: clears.password }));
vi.mock("./session", () => ({
  saveStoredPushDevice: clears.device,
  saveStoredPushRegistration: clears.registration,
}));
vi.mock("./pending-sign-out-store", () => ({ clearPendingSignOut: clears.pending }));

async function launch() {
  vi.resetModules();
  await (await import("./install-marker")).clearSignInFromEarlierInstall();
}

describe("clearSignInFromEarlierInstall", () => {
  beforeEach(() => {
    keychain.clear();
    appStorage.clear();
    vi.clearAllMocks();
  });

  it("signs nobody out on an update from a version without markers, or after", async () => {
    await launch();
    await launch();
    expect(clears.session).not.toHaveBeenCalled();
    expect(keychain.size).toBe(1);
    expect(appStorage.size).toBe(1);
  });

  it("clears the sign-in once when the app was deleted and installed again", async () => {
    await launch();
    appStorage.clear();
    await launch();
    await launch();
    for (const clear of Object.values(clears)) expect(clear).toHaveBeenCalledTimes(1);
  });

  it("clears nothing while the Keychain can't be read", async () => {
    getStoredValue.mockRejectedValueOnce(new Error("locked"));
    await launch();
    expect(clears.session).not.toHaveBeenCalled();
    expect(appStorage.size).toBe(0);
  });
});
