import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlatformAccess, PlatformTeamRole } from "@dubgrid/authz";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadPersonTarget } from "./person-target";

const readTeamAccess = vi.fn<() => Promise<PlatformAccess>>();
vi.mock("@/lib/platform-team", () => ({ readTeamAccess: () => readTeamAccess() }));

const client = {
  from: () => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      maybeSingle: async () => ({
        data: { first_name: "Robin", last_name: "Hale" },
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

const target = (access: PlatformTeamRole, userId = "u") =>
  loadPersonTarget(client, userId, { user: { id: "caller" }, access: [access] });

describe("loadPersonTarget", () => {
  beforeEach(() => readTeamAccess.mockReset());

  it("gives a team account only to someone above it", async () => {
    readTeamAccess.mockResolvedValue(["billing"]);
    expect(await target("security")).toBeNull();
    expect((await target("administrator"))?.email).toBe("robin@example.com");
    readTeamAccess.mockResolvedValue(["administrator"]);
    expect(await target("administrator")).toBeNull();
    expect((await target("owner"))?.email).toBe("robin@example.com");
    readTeamAccess.mockResolvedValue(["owner"]);
    expect(await target("administrator")).toBeNull();
    expect((await target("owner"))?.email).toBe("robin@example.com");
  });

  it("never gives someone on the team their own account", async () => {
    readTeamAccess.mockResolvedValue(["owner"]);
    expect(await target("owner", "CALLER")).toBeNull();
  });

  it("gives everyone else's account to a team role", async () => {
    readTeamAccess.mockResolvedValue([]);
    expect((await target("support"))?.firstName).toBe("Robin");
  });
});
