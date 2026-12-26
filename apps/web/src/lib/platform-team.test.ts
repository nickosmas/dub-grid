import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { isPlatformTeamAccount } from "./platform-team";

type Result = { data: unknown; error: unknown };

function client(profile: Result, assignment: Result): SupabaseClient {
  return {
    from: (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        is: () => chain,
        maybeSingle: async () => (table === "profiles" ? profile : assignment),
      };
      return chain;
    },
  } as unknown as SupabaseClient;
}

const none: Result = { data: null, error: null };
const member: Result = { data: { platform_role: "none" }, error: null };

describe("isPlatformTeamAccount", () => {
  it("recognizes the Owner and anyone with an active role", async () => {
    const owner = { data: { platform_role: "gridmaster" }, error: null };
    expect(await isPlatformTeamAccount(client(owner, none), "u")).toBe(true);
    const active = { data: { id: "a" }, error: null };
    expect(await isPlatformTeamAccount(client(member, active), "u")).toBe(true);
    expect(await isPlatformTeamAccount(client(member, none), "u")).toBe(false);
  });

  it("never answers no when it could not read", async () => {
    const failed = { data: null, error: new Error("offline") };
    await expect(isPlatformTeamAccount(client(failed, none), "u")).rejects.toThrow("offline");
    await expect(isPlatformTeamAccount(client(member, failed), "u")).rejects.toThrow("offline");
  });
});
