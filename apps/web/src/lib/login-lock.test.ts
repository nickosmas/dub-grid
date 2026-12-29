// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const locks = new Map<string, Set<string>>();
const used = new Map<string, number>();

vi.mock("@upstash/redis", () => {
  const redis = {
    smembers: async (key: string) => [...(locks.get(key) ?? [])],
    multi: () => {
      const steps: (() => void)[] = [];
      const chain = {
        sadd: (key: string, value: string) => {
          steps.push(() => locks.set(key, new Set([...(locks.get(key) ?? []), value])));
          return chain;
        },
        expire: () => chain,
        exec: async () => steps.forEach((step) => step()),
      };
      return chain;
    },
  };
  return { Redis: { fromEnv: () => redis } };
});
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow = (limit: number) => limit;
    private readonly limitTo: number;
    constructor({ limiter }: { limiter: number }) {
      this.limitTo = limiter;
    }
    limit = async (key: string) => {
      const count = (used.get(key) ?? 0) + 1;
      used.set(key, count);
      return { success: count <= this.limitTo, reset: 1_000 };
    };
    getRemaining = async (key: string) => ({
      remaining: Math.max(0, this.limitTo - (used.get(key) ?? 0)),
      reset: 1_000,
    });
    // As the library does: only this exact key, never one that starts with it.
    resetUsedTokens = async (key: string) => void used.delete(key);
  },
}));
vi.mock("@/lib/env.server", () => ({
  serverEnv: {
    UPSTASH_REDIS_REST_URL: "https://redis.test",
    UPSTASH_REDIS_REST_TOKEN: "test",
    RATE_LIMIT_IN_DEV: "1",
  },
}));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/sentry", () => ({ captureMessage: vi.fn(), captureException: vi.fn() }));

import {
  checkRateLimit,
  clearLoginLock,
  hashEmail,
  loginKey,
  loginLimiter,
  networkOf,
  noteLoginLock,
  readLoginLock,
} from "./rate-limit";

const EMAIL = "ada@example.com";
const hash = hashEmail(EMAIL);
const STRANGER = "203.0.113.9";

beforeEach(() => {
  locks.clear();
  used.clear();
});

describe("networkOf", () => {
  it.each([
    ["203.0.113.9", "203.0.113.9"],
    ["::ffff:203.0.113.9", "203.0.113.9"],
    ["2001:db8:1:2:aaaa:bbbb:cccc:dddd", "2001:db8:1:2::/64"],
    ["2001:0DB8:0001:0002::1", "2001:db8:1:2::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["unknown", "unknown"],
  ])("reads %s as %s", (ip, network) => expect(networkOf(ip)).toBe(network));
});

describe("the sign-in lock (F-371)", () => {
  async function lockStrangerOut() {
    for (let attempt = 0; attempt < 15; attempt += 1) {
      expect((await checkRateLimit(loginLimiter, loginKey(hash, STRANGER))).limited).toBe(false);
    }
    expect((await checkRateLimit(loginLimiter, loginKey(hash, STRANGER))).limited).toBe(true);
    await noteLoginLock(hash, STRANGER);
  }

  it("locks the network guessing, never the person on their own", async () => {
    await lockStrangerOut();
    expect((await checkRateLimit(loginLimiter, loginKey(hash, "198.51.100.4"))).limited).toBe(
      false,
    );
  });

  it("shows support a lock on any network, and clears it", async () => {
    expect(await readLoginLock(EMAIL)).toEqual({ locked: false, resetsAt: null });
    await lockStrangerOut();
    expect(await readLoginLock(EMAIL)).toEqual({
      locked: true,
      resetsAt: new Date(1_000).toISOString(),
    });
    expect(await clearLoginLock(EMAIL)).toEqual({ locked: false, resetsAt: null });
    expect((await checkRateLimit(loginLimiter, loginKey(hash, STRANGER))).limited).toBe(false);
  });
});
