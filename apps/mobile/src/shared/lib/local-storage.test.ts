import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));

const store = new Map<string, string>();
const getItemAsync = vi.fn(async (key: string) => store.get(key) ?? null);
const setItemAsync = vi.fn(async (key: string, value: string, _options?: object) => {
  store.set(key, value);
});
const deleteItemAsync = vi.fn(async (key: string) => {
  store.delete(key);
});

vi.mock("expo-secure-store", () => ({
  getItemAsync: (key: string) => getItemAsync(key),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
  setItemAsync: (key: string, value: string, options?: object) => setItemAsync(key, value, options),
  deleteItemAsync: (key: string) => deleteItemAsync(key),
}));

async function loadStorage() {
  vi.resetModules();
  return import("./local-storage");
}

describe("local storage on a phone", () => {
  beforeEach(() => {
    store.clear();
    vi.clearAllMocks();
  });

  it("reads SecureStore once and answers later reads from memory", async () => {
    store.set("session", "token-1");
    const { getStoredValue } = await loadStorage();

    await expect(getStoredValue("session")).resolves.toBe("token-1");
    await expect(getStoredValue("session")).resolves.toBe("token-1");

    expect(getItemAsync).toHaveBeenCalledTimes(1);
  });

  it("shares one read between callers that ask at the same time", async () => {
    store.set("session", "token-1");
    const { getStoredValue } = await loadStorage();

    const values = await Promise.all([getStoredValue("session"), getStoredValue("session")]);

    expect(values).toEqual(["token-1", "token-1"]);
    expect(getItemAsync).toHaveBeenCalledTimes(1);
  });

  it("writes through, so a read after a set needs no SecureStore read", async () => {
    const { getStoredValue, setStoredValue } = await loadStorage();

    await setStoredValue("session", "token-2");
    getItemAsync.mockClear();

    await expect(getStoredValue("session")).resolves.toBe("token-2");
    expect(store.get("session")).toBe("token-2");
    expect(getItemAsync).not.toHaveBeenCalled();
  });

  // iOS keeps an item's accessibility on update, so the old one has to go first.
  it("replaces a value kept for this device only", async () => {
    store.set("push", "old");
    const { getStoredValue, setStoredValue } = await loadStorage();

    await setStoredValue("push", "new", { deviceOnly: true });

    expect(deleteItemAsync).toHaveBeenCalledWith("push");
    expect(deleteItemAsync.mock.invocationCallOrder[0]).toBeLessThan(
      setItemAsync.mock.invocationCallOrder[0]!,
    );
    expect(setItemAsync).toHaveBeenCalledWith("push", "new", { keychainAccessible: 6 });
    await expect(getStoredValue("push")).resolves.toBe("new");
  });

  it("forgets the value on remove, so sign-out leaves nothing to read", async () => {
    store.set("session", "token-1");
    const { getStoredValue, removeStoredValue } = await loadStorage();
    await getStoredValue("session");

    await removeStoredValue("session");

    await expect(getStoredValue("session")).resolves.toBeNull();
    expect(store.has("session")).toBe(false);
    expect(getItemAsync).toHaveBeenCalledTimes(1);
  });

  it("keeps a write made while an older read was still in flight", async () => {
    store.set("session", "old");
    let finishRead: (value: string | null) => void = () => {};
    getItemAsync.mockImplementationOnce(
      () => new Promise<string | null>((resolve) => (finishRead = resolve)),
    );
    const { getStoredValue, setStoredValue } = await loadStorage();

    const staleRead = getStoredValue("session");
    await setStoredValue("session", "new");
    finishRead("old");
    await staleRead;

    await expect(getStoredValue("session")).resolves.toBe("new");
  });

  it("caches nothing a failed write meant to store", async () => {
    setItemAsync.mockRejectedValueOnce(new Error("keychain locked"));
    store.set("session", "old");
    const { getStoredValue, setStoredValue } = await loadStorage();

    await expect(setStoredValue("session", "new")).rejects.toThrow("keychain locked");
    getItemAsync.mockClear();

    await expect(getStoredValue("session")).resolves.toBe("old");
    expect(getItemAsync).toHaveBeenCalledTimes(1);
  });
});

describe("long values on a phone (F-128)", () => {
  beforeEach(() => {
    store.clear();
    vi.clearAllMocks();
  });

  it("stores a value over the limit in pieces under 2,048 bytes and reads it back", async () => {
    const session = JSON.stringify({ access_token: "a".repeat(3000), name: "Zoë 😀".repeat(200) });
    const { getStoredValue, setStoredValue } = await loadStorage();

    await setStoredValue("sb-auth-token", session);

    for (const [key, value] of store) {
      expect(new TextEncoder().encode(value).length, key).toBeLessThanOrEqual(2048);
    }
    expect(store.get("sb-auth-token")).toMatch(/^dubgrid-chunks:[ab]:\d+$/);
    const fresh = await loadStorage();
    await expect(fresh.getStoredValue("sb-auth-token")).resolves.toBe(session);
    await expect(getStoredValue("sb-auth-token")).resolves.toBe(session);
  });

  it("still reads a session stored whole before pieces existed", async () => {
    const whole = "x".repeat(4000);
    store.set("sb-auth-token", whole);
    const { getStoredValue } = await loadStorage();

    await expect(getStoredValue("sb-auth-token")).resolves.toBe(whole);
  });

  it("clears the pieces a shorter value or a removal leaves behind", async () => {
    const { removeStoredValue, setStoredValue } = await loadStorage();

    await setStoredValue("sb-auth-token", "y".repeat(5000));
    await setStoredValue("sb-auth-token", "z".repeat(2000));
    expect([...store.keys()].sort()).toEqual([
      "sb-auth-token",
      "sb-auth-token.chunk.b.0",
      "sb-auth-token.chunk.b.1",
    ]);

    await setStoredValue("sb-auth-token", "short");
    expect([...store.keys()]).toEqual(["sb-auth-token"]);

    await setStoredValue("sb-auth-token", "y".repeat(5000));
    await removeStoredValue("sb-auth-token");
    expect(store.size).toBe(0);
  });

  it("reads a value missing a piece as absent rather than corrupt", async () => {
    const { setStoredValue } = await loadStorage();
    await setStoredValue("sb-auth-token", "y".repeat(5000));
    store.delete("sb-auth-token.chunk.a.1");

    const fresh = await loadStorage();
    await expect(fresh.getStoredValue("sb-auth-token")).resolves.toBeNull();
  });

  it("keeps the previous value whole when a write is cut short", async () => {
    const { setStoredValue } = await loadStorage();
    await setStoredValue("sb-auth-token", "y".repeat(5000));
    setItemAsync.mockImplementation(async (key: string, value: string) => {
      if (key === "sb-auth-token") throw new Error("keychain locked");
      store.set(key, value);
    });

    await expect(setStoredValue("sb-auth-token", "z".repeat(5000))).rejects.toThrow();
    setItemAsync.mockImplementation(async (key: string, value: string) => {
      store.set(key, value);
    });

    const fresh = await loadStorage();
    await expect(fresh.getStoredValue("sb-auth-token")).resolves.toBe("y".repeat(5000));
  });

  it("never splits a character between pieces", async () => {
    const { splitIntoChunks } = await loadStorage();
    const chunks = splitIntoChunks("ab😀😀", 5);

    expect(chunks).toEqual(["ab", "😀", "😀"]);
    expect(chunks.join("")).toBe("ab😀😀");
  });
});
