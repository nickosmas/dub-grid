import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const steps: string[] = [];
const endUserSessions = vi.fn(async (_userId: string) => {
  steps.push("end sessions");
});
vi.mock("@/lib/auth/revocation", () => ({
  endUserSessions: (userId: string) => endUserSessions(userId),
}));

import { PartialTwoFactorResetError, resetPersonTwoFactor } from "./two-factor-reset";

const FACTORS = [
  { id: "f-1", status: "verified" },
  { id: "f-2", status: "unverified" },
];

function fakeClient(
  options: {
    failDelete?: boolean;
    failDeleteId?: string;
    failList?: boolean;
    failTurnOff?: boolean;
    factors?: { id: string; status: string }[];
  } = {},
) {
  return {
    from: () => ({
      update: (values: Record<string, unknown>) => ({
        eq: async () => {
          steps.push(`profile ${Object.keys(values).join(",")}`);
          const turnOff = "mfa_enabled" in values;
          return { error: turnOff && options.failTurnOff ? { message: "db down" } : null };
        },
      }),
    }),
    auth: {
      admin: {
        mfa: {
          listFactors: async () => {
            steps.push("list factors");
            return options.failList
              ? { data: null, error: { message: "auth down" } }
              : { data: { factors: options.factors ?? FACTORS }, error: null };
          },
          deleteFactor: async ({ id }: { id: string }) => {
            steps.push(`delete ${id}`);
            const fails = options.failDelete || options.failDeleteId === id;
            return { error: fails ? { message: "auth down" } : null };
          },
        },
      },
    },
  } as unknown as SupabaseClient;
}

describe("resetPersonTwoFactor", () => {
  beforeEach(() => {
    steps.length = 0;
    vi.clearAllMocks();
  });

  it("lists factors, flags re-enrollment, removes every factor, turns two-factor off, then ends sessions", async () => {
    expect(await resetPersonTwoFactor(fakeClient(), "user-1")).toEqual({
      factorsRemoved: 2,
      authenticatorRemoved: true,
    });
    expect(steps).toEqual([
      "list factors",
      "profile mfa_reenroll_required_at",
      "delete f-1",
      "delete f-2",
      "profile mfa_enabled",
      "end sessions",
    ]);
    expect(endUserSessions).toHaveBeenCalledWith("user-1");
  });

  it.each([
    ["nobody had set one up", []],
    ["only an unfinished setup went", [{ id: "f-1", status: "unverified" }]],
  ])("says no authenticator was removed when %s", async (_case, factors) => {
    expect(await resetPersonTwoFactor(fakeClient({ factors }), "user-1")).toEqual({
      factorsRemoved: factors.length,
      authenticatorRemoved: false,
    });
    expect(endUserSessions).toHaveBeenCalledWith("user-1");
  });

  it("stops with the flag set when a factor cannot be removed", async () => {
    await expect(resetPersonTwoFactor(fakeClient({ failDelete: true }), "user-1")).rejects.toEqual({
      message: "auth down",
    });
    expect(steps).toEqual(["list factors", "profile mfa_reenroll_required_at", "delete f-1"]);
    expect(endUserSessions).not.toHaveBeenCalled();
  });

  it("reports how many factors it removed when it stops part way (F-90)", async () => {
    const failure = await resetPersonTwoFactor(fakeClient({ failDeleteId: "f-2" }), "user-1").catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(PartialTwoFactorResetError);
    expect(failure).toMatchObject({
      factorsRemoved: 1,
      authenticatorRemoved: true,
      cause: { message: "auth down" },
    });
    expect(endUserSessions).not.toHaveBeenCalled();
  });

  it("changes nothing when the factors cannot be listed (F-102)", async () => {
    await expect(resetPersonTwoFactor(fakeClient({ failList: true }), "user-1")).rejects.toEqual({
      message: "auth down",
    });
    expect(steps).toEqual(["list factors"]);
  });

  it.each([
    ["turning two-factor off", { failTurnOff: true }, { message: "db down" }],
    ["ending sessions", {}, new Error("sessions down")],
  ] as const)(
    "reports every removed factor when %s fails afterwards (F-102)",
    async (_step, options, cause) => {
      if (cause instanceof Error) endUserSessions.mockRejectedValueOnce(cause);
      const failure = await resetPersonTwoFactor(fakeClient(options), "user-1").catch(
        (error: unknown) => error,
      );

      expect(failure).toBeInstanceOf(PartialTwoFactorResetError);
      expect(failure).toMatchObject({ factorsRemoved: 2, cause });
    },
  );
});
