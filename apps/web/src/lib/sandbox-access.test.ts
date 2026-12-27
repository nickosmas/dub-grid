import { leadRow } from "@/__tests__/helpers/platform-lead-row";
import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { findUsableSandbox, getTestSandboxAccess } from "./sandbox-access";

const USER_ID = "user-1";
const SOURCE_ORG = "source-org";
const SANDBOX_ORG = "sandbox-org";
const LIVE_SOURCE = { archived_at: null, suspended_at: null };

interface Membership {
  org_role: string;
  admin_permissions?: Record<string, boolean> | null;
}

interface Rows {
  membership?: Membership | null;
  /** The owner's membership of the copy; the source one unless given. */
  sandboxMembership?: Membership | null;
  profile?: { platform_role: string | null } | null;
  sandbox?: { id: string; sandbox_source_org_id: string | null } | null;
  source?: { archived_at: string | null; suspended_at: string | null } | null;
  employee?: { suspended_at: string | null } | null;
  employeeError?: { message: string };
  isSample?: boolean;
  hasTeamRole?: boolean;
}

function client(rows: Rows) {
  return {
    rpc: async () => ({ data: rows.hasTeamRole ?? false, error: null }),
    from(table: string) {
      const filters: Record<string, unknown> = {};
      const answer = () => {
        if (table === "employees") return rows.employee ?? null;
        if (table === "platform_leads") return leadRow(rows.profile);
        if (table === "organizations") {
          if (filters.workspace_kind === "sandbox") return rows.sandbox ?? null;
          if (filters.id === SANDBOX_ORG) return { sandbox_is_sample: rows.isSample ?? false };
          return rows.source === undefined ? LIVE_SOURCE : rows.source;
        }
        const membership =
          filters.org_id === SANDBOX_ORG && rows.sandboxMembership !== undefined
            ? rows.sandboxMembership
            : rows.membership;
        return membership ? { admin_permissions: null, ...membership } : null;
      };
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          filters[column] = value;
          return query;
        },
        is: () => query,
        maybeSingle: async () => ({
          data: answer(),
          error: table === "employees" ? (rows.employeeError ?? null) : null,
        }),
      };
      return query;
    },
  } as unknown as SupabaseClient;
}

describe("getTestSandboxAccess", () => {
  const access = (rows: Rows) => getTestSandboxAccess(client(rows), USER_ID, SOURCE_ORG);

  it("gives every member the access they already have", async () => {
    await expect(access({ membership: { org_role: "user" } })).resolves.toEqual({
      orgRole: "user",
      adminPermissions: null,
    });
    await expect(access({ membership: { org_role: "super_admin" } })).resolves.toEqual({
      orgRole: "super_admin",
      adminPermissions: null,
    });
    const admin_permissions = { canEditShifts: true, canManageEmployees: false };
    await expect(access({ membership: { org_role: "admin", admin_permissions } })).resolves.toEqual(
      { orgRole: "admin", adminPermissions: admin_permissions },
    );
  });

  it("gives a Gridmaster everything, with or without a membership", async () => {
    await expect(access({ profile: { platform_role: "gridmaster" } })).resolves.toEqual({
      orgRole: "super_admin",
      adminPermissions: null,
    });
  });

  it("refuses a non-member and someone suspended", async () => {
    await expect(access({})).resolves.toBeNull();
    await expect(
      access({
        membership: { org_role: "super_admin" },
        employee: { suspended_at: "2026-11-01T00:00:00.000Z" },
      }),
    ).resolves.toBeNull();
  });

  it("refuses a source organization that is archived, suspended or gone", async () => {
    const owner = { membership: { org_role: "super_admin" } };
    const since = "2026-11-01T00:00:00.000Z";
    await expect(
      access({ ...owner, source: { ...LIVE_SOURCE, archived_at: since } }),
    ).resolves.toBeNull();
    await expect(
      access({ ...owner, source: { ...LIVE_SOURCE, suspended_at: since } }),
    ).resolves.toBeNull();
    await expect(access({ ...owner, source: null })).resolves.toBeNull();
  });

  it("throws when a read fails, rather than answering", async () => {
    await expect(
      access({ membership: { org_role: "user" }, employeeError: { message: "read failed" } }),
    ).rejects.toBeTruthy();
  });
});

describe("findUsableSandbox", () => {
  const input = { sandboxOrgId: SANDBOX_ORG, userId: USER_ID, sessionId: "session-1" };
  const sandbox = { id: SANDBOX_ORG, sandbox_source_org_id: SOURCE_ORG };
  const find = (rows: Rows) => findUsableSandbox(client(rows), input);

  it("finds the sandbox, with its owner's own role", async () => {
    await expect(find({ sandbox, membership: { org_role: "user" } })).resolves.toEqual({
      id: SANDBOX_ORG,
      orgRole: "user",
      isSample: false,
    });
  });

  it("stops finding it once the owner's role changes", async () => {
    await expect(
      find({
        sandbox,
        membership: { org_role: "user" },
        sandboxMembership: { org_role: "super_admin" },
      }),
    ).resolves.toBeNull();
  });

  it("stops finding it once an Admin's permissions change, however they are listed", async () => {
    const admin = (admin_permissions: Record<string, boolean>) => ({
      org_role: "admin",
      admin_permissions,
    });
    await expect(
      find({
        sandbox,
        membership: admin({ canEditShifts: true }),
        sandboxMembership: admin({ canEditShifts: true, canManageEmployees: true }),
      }),
    ).resolves.toBeNull();
    await expect(
      find({
        sandbox,
        membership: admin({ canEditShifts: true, canEditNotes: true }),
        sandboxMembership: admin({ canEditNotes: true, canViewStaff: false, canEditShifts: true }),
      }),
    ).resolves.toEqual({ id: SANDBOX_ORG, orgRole: "admin", isSample: false });
  });

  it("finds nothing for a sandbox this session doesn't own, or one with no source", async () => {
    const membership = { org_role: "super_admin" };
    await expect(find({ membership })).resolves.toBeNull();
    await expect(
      find({ sandbox: { id: SANDBOX_ORG, sandbox_source_org_id: null }, membership }),
    ).resolves.toBeNull();
  });

  it("finds a team member's sample while their role opens it, and no other one with no source", async () => {
    const sample = { id: SANDBOX_ORG, sandbox_source_org_id: null };
    await expect(find({ sandbox: sample, isSample: true, hasTeamRole: true })).resolves.toEqual({
      id: SANDBOX_ORG,
      orgRole: "super_admin",
      isSample: true,
    });
    await expect(find({ sandbox: sample, isSample: true })).resolves.toBeNull();
    await expect(find({ sandbox: sample, hasTeamRole: true })).resolves.toBeNull();
  });
});
