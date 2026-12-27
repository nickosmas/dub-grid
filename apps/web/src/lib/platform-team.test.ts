import { leadRow } from "@/__tests__/helpers/platform-lead-row";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { isPlatformTeamAccount, platformActorCan } from "./platform-team";

type Result = { data: unknown; error: unknown };

function client(profile: Result, assignment: Result): SupabaseClient {
  return {
    from: (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        is: async () => assignment,
        maybeSingle: async () =>
          table === "platform_leads"
            ? { ...profile, data: leadRow(profile.data as object) }
            : profile,
      };
      return chain;
    },
  } as unknown as SupabaseClient;
}

const none: Result = { data: [], error: null };
const member: Result = { data: { platform_role: "none" }, error: null };

describe("isPlatformTeamAccount", () => {
  it("recognizes a Gridmaster and anyone with an active role", async () => {
    const owner = { data: { platform_role: "gridmaster" }, error: null };
    expect(await isPlatformTeamAccount(client(owner, none), "u")).toBe(true);
    const active = { data: [{ role: "billing" }], error: null };
    expect(await isPlatformTeamAccount(client(member, active), "u")).toBe(true);
    expect(await isPlatformTeamAccount(client(member, none), "u")).toBe(false);
  });

  it("never answers no when it could not read", async () => {
    const failed = { data: null, error: new Error("offline") };
    await expect(isPlatformTeamAccount(client(failed, none), "u")).rejects.toThrow("offline");
    await expect(isPlatformTeamAccount(client(member, failed), "u")).rejects.toThrow("offline");
  });
});

describe("platformActorCan", () => {
  const active = { platform_role: "none", deactivated_at: null };
  const holds = (role: string): Result => ({ data: [{ role }], error: null });

  it("answers from the live role", async () => {
    const support = client({ data: active, error: null }, holds("support"));
    expect(await platformActorCan(support, "u", "people.record.manage")).toBe(true);
    expect(await platformActorCan(support, "u", "people.access.manage")).toBe(false);
    const admin = client({ data: { ...active, platform_role: "gridmaster" }, error: null }, none);
    expect(await platformActorCan(admin, "u", "team.manage")).toBe(true);
    expect(await platformActorCan(admin, "u", "team.administrators")).toBe(false);
  });

  it("refuses someone with no role, and a deactivated team member", async () => {
    expect(await platformActorCan(client(member, none), "u", "people.lookup")).toBe(false);
    const off = { data: { ...active, deactivated_at: "2026-12-01" }, error: null };
    expect(await platformActorCan(client(off, holds("support")), "u", "people.lookup")).toBe(false);
  });
});
