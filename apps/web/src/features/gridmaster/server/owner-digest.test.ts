// @vitest-environment node
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runOwnerDigest } from "./owner-digest";

const { notifyOwners } = vi.hoisted(() => ({ notifyOwners: vi.fn() }));
vi.mock("./owner-alerts", async (original) => ({
  ...(await original<typeof import("./owner-alerts")>()),
  notifyOwners,
}));

const SUNDAY = new Date("2026-12-27T10:00:00Z");
const MONDAY = new Date("2026-12-28T10:00:00Z");

function db(requestedAt: string | null, counts: Record<string, number> = {}) {
  return {
    from: (table: string) => ({
      select: () =>
        table === "platform_succession"
          ? {
              maybeSingle: async () => ({
                data: { successor_id: "s", requested_at: requestedAt },
                error: null,
              }),
            }
          : {
              in: (_column: string, actions: string[]) => ({
                gte: async () => ({ count: counts[actions[0]!] ?? 0, error: null }),
              }),
            },
    }),
    auth: {
      admin: {
        getUserById: async () => ({ data: { user: { email: "sam@example.com" } }, error: null }),
      },
    },
  } as unknown as SupabaseClient;
}

describe("runOwnerDigest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(SUNDAY);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("says nothing on an ordinary day", async () => {
    expect(await runOwnerDigest(db(null), SUNDAY)).toEqual({ reminded: false, summary: false });
    expect(notifyOwners).not.toHaveBeenCalled();
  });

  it("repeats a waiting request every day, with when it takes effect", async () => {
    await runOwnerDigest(db("2026-12-24T20:00:00Z"), SUNDAY);
    expect(notifyOwners.mock.calls[0]![1].message).toBe(
      "sam@example.com is waiting to become an Owner and can take over on December 31, 2026 at 12:00 PM PST, unless an Owner refuses. To refuse, open Team in Gridmaster.",
    );
    await runOwnerDigest(db("2026-12-10T20:00:00Z"), SUNDAY);
    expect(notifyOwners.mock.calls[1]![1].message).toContain("can now become an Owner");
  });

  it("sums up the week on Mondays, leaving out what didn't happen", async () => {
    await runOwnerDigest(db(null, { "org.created": 2, "org.exported": 1 }), MONDAY);
    expect(notifyOwners).toHaveBeenCalledOnce();
    expect(notifyOwners.mock.calls[0]![1]).toMatchObject({
      type: "platform_weekly_summary",
      message: "Organizations created: 2. Data exports: 1.",
    });
  });

  it("says so when a week was quiet", async () => {
    await runOwnerDigest(db(null), MONDAY);
    expect(notifyOwners.mock.calls[0]![1].message).toBe(
      "Nothing to report from the last seven days.",
    );
  });
});
