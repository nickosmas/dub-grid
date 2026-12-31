import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("server-only", () => ({}));

import {
  anotherSuperAdminCanSignIn,
  isOnlySuperAdmin,
  readAccountOrganizations,
} from "./only-super-admin";

const ORG = "org-1";
const ME = "user-me";

interface Options {
  myRole?: string;
  superAdmins?: string[];
  blocked?: string[];
  turnedOff?: string[];
  failMyRead?: boolean;
  failPeers?: boolean;
  failBlocked?: boolean;
}

function client(options: Options) {
  const failed = { data: null, error: new Error("read failed") };
  return {
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      const answer = () => {
        if (table === "employees") {
          if (options.failBlocked) return failed;
          return { data: (options.blocked ?? []).map((user_id) => ({ user_id })), error: null };
        }
        if (table === "profiles") {
          return { data: (options.turnedOff ?? []).map((id) => ({ id })), error: null };
        }
        if (filters.org_role === "super_admin") {
          if (options.failPeers) return failed;
          return { data: (options.superAdmins ?? []).map((user_id) => ({ user_id })), error: null };
        }
        if (options.failMyRead) return failed;
        const mine = { org_id: ORG, org_role: options.myRole ?? "super_admin" };
        return { data: filters.org_id ? mine : [mine], error: null };
      };
      const query: Record<string, unknown> = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          filters[column] = value;
          return query;
        },
        is: () => query,
        in: () => query,
        or: () => query,
        maybeSingle: async () => answer(),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(answer()).then(resolve),
      };
      return query;
    },
  } as unknown as SupabaseClient;
}

describe("anotherSuperAdminCanSignIn", () => {
  it("doesn't count a suspended or offboarded Super Admin", async () => {
    const superAdmins = [ME, "suspended", "other"];
    await expect(
      anotherSuperAdminCanSignIn(client({ superAdmins, blocked: ["suspended"] }), ORG, ME),
    ).resolves.toBe(true);
    await expect(
      anotherSuperAdminCanSignIn(client({ superAdmins, blocked: ["suspended", "other"] }), ORG, ME),
    ).resolves.toBe(false);
  });
});

describe("a Super Admin whose account is turned off", () => {
  it("doesn't count", async () => {
    const superAdmins = [ME, "off"];
    await expect(
      anotherSuperAdminCanSignIn(client({ superAdmins, turnedOff: ["off"] }), ORG, ME),
    ).resolves.toBe(false);
  });
});

describe("isOnlySuperAdmin", () => {
  it("is true only for a Super Admin with no peer who can sign in", async () => {
    await expect(isOnlySuperAdmin(client({ superAdmins: [ME] }), ORG, ME)).resolves.toBe(true);
    await expect(isOnlySuperAdmin(client({ superAdmins: [ME, "other"] }), ORG, ME)).resolves.toBe(
      false,
    );
    await expect(isOnlySuperAdmin(client({ myRole: "admin" }), ORG, ME)).resolves.toBe(false);
  });

  it.each(["failMyRead", "failPeers", "failBlocked"] as const)("throws on %s", async (failure) => {
    const options = { superAdmins: [ME, "other"], [failure]: true };
    await expect(isOnlySuperAdmin(client(options), ORG, ME)).rejects.toThrow("read failed");
  });
});

describe("readAccountOrganizations", () => {
  it("names the organizations and flags one left with only a suspended Super Admin", async () => {
    await expect(
      readAccountOrganizations(client({ superAdmins: [ME, "other"], blocked: ["other"] }), ME),
    ).resolves.toEqual({ orgIds: [ORG], isOnlySuperAdmin: true });
    await expect(
      readAccountOrganizations(client({ superAdmins: [ME, "other"] }), ME),
    ).resolves.toEqual({ orgIds: [ORG], isOnlySuperAdmin: false });
  });

  it("throws when the memberships can't be read", async () => {
    await expect(readAccountOrganizations(client({ failMyRead: true }), ME)).rejects.toThrow(
      "read failed",
    );
  });
});
