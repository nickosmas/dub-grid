import { beforeEach, describe, expect, it, vi } from "vitest";

const stored = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => stored.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => void stored.set(key, value)),
  },
}));

describe("takeDeal", () => {
  beforeEach(() => {
    vi.resetModules();
    stored.clear();
  });

  it("carries on from the count the app last stored", async () => {
    stored.set("dubgrid.calm-home.deal", "41");
    const { dealRestored, takeDeal } = await import("./deal");
    await dealRestored;
    expect(takeDeal()).toBe(41);
    expect(takeDeal()).toBe(42);
    await Promise.resolve();
    expect(stored.get("dubgrid.calm-home.deal")).toBe("43");
  });

  it("starts from the minute before anything is stored", async () => {
    const { dealRestored, takeDeal } = await import("./deal");
    await dealRestored;
    expect(takeDeal(5 * 60_000)).toBe(5);
    expect(takeDeal(5 * 60_000)).toBe(6);
  });

  it("ignores a count it can't read", async () => {
    stored.set("dubgrid.calm-home.deal", "soon");
    const { dealRestored, takeDeal } = await import("./deal");
    await dealRestored;
    expect(takeDeal(3 * 60_000)).toBe(3);
  });
});
