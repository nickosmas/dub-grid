import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { loadPersonTarget } from "./person-target";

const isPlatformTeamAccount = vi.fn();
vi.mock("@/lib/platform-team", () => ({
  isPlatformTeamAccount: () => isPlatformTeamAccount(),
}));

const client = {
  from: () => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      maybeSingle: async () => ({
        data: { platform_role: "none", first_name: "Robin", last_name: "Hale" },
        error: null,
      }),
    };
    return chain;
  },
  auth: {
    admin: {
      getUserById: async () => ({ data: { user: { email: "robin@example.com" } }, error: null }),
    },
  },
} as unknown as SupabaseClient;

describe("loadPersonTarget", () => {
  it("hides a team account from every role but the Owner", async () => {
    isPlatformTeamAccount.mockResolvedValue(true);
    expect(await loadPersonTarget(client, "u", "security")).toBeNull();
    expect(await loadPersonTarget(client, "u", "support")).toBeNull();
    expect((await loadPersonTarget(client, "u", "owner"))?.email).toBe("robin@example.com");
  });

  it("gives everyone else's account to a team role", async () => {
    isPlatformTeamAccount.mockResolvedValue(false);
    expect((await loadPersonTarget(client, "u", "support"))?.firstName).toBe("Robin");
  });
});
