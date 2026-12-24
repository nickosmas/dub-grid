// @vitest-environment node

import type { Employee } from "@dubgrid/domain";
import { describe, expect, it, vi } from "vitest";

const from = vi.fn();
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => ({ from }) }));

import {
  employeeForSelf,
  fetchSelfWorkProfileSnapshot,
  recordSelfMfaOff,
  updateSelfProfileDetails,
} from "./profile";

function tableBuilder(result: { data: unknown; error: null }) {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "is", "in", "order"]) {
    builder[method] = vi.fn(() => builder);
  }
  builder.maybeSingle = vi.fn(() => Promise.resolve(result));
  return builder;
}

describe("fetchSelfWorkProfileSnapshot", () => {
  it("answers a non-member with an empty work snapshot instead of throwing", async () => {
    // A gridmaster viewing an organization through role-scoped impersonation
    // holds no membership there; /api/account/self used to turn that into 500.
    const tables: Record<string, ReturnType<typeof tableBuilder>> = {
      profiles: tableBuilder({
        data: { first_name: "QA", last_name: "Gridmaster", mfa_enabled: false, terms_version: 1 },
        error: null,
      }),
      organization_memberships: tableBuilder({ data: null, error: null }),
    };
    from.mockImplementation((table: string) => {
      const builder = tables[table];
      if (!builder) throw new Error(`unexpected query on ${table}`);
      return builder;
    });

    await expect(fetchSelfWorkProfileSnapshot("user-1", "org-1")).resolves.toEqual({
      profile: { first_name: "QA", last_name: "Gridmaster", mfa_enabled: false },
      isOrgMember: false,
      employee: null,
      managementDepartmentIds: [],
      shifts: {},
      recurringShifts: [],
    });
    expect(from).not.toHaveBeenCalledWith("employees");
  });

  it("flags a member with no linked employee as an org member", async () => {
    const tables: Record<string, ReturnType<typeof tableBuilder>> = {
      profiles: tableBuilder({
        data: { first_name: "QA", last_name: "Management", mfa_enabled: false, terms_version: 1 },
        error: null,
      }),
      organization_memberships: tableBuilder({
        data: { user_id: "user-2", department_ids: [7] },
        error: null,
      }),
      employees: tableBuilder({ data: null, error: null }),
    };
    from.mockImplementation((table: string) => {
      const builder = tables[table];
      if (!builder) throw new Error(`unexpected query on ${table}`);
      return builder;
    });

    await expect(fetchSelfWorkProfileSnapshot("user-2", "org-1")).resolves.toMatchObject({
      isOrgMember: true,
      employee: null,
      managementDepartmentIds: [7],
    });
  });
});

describe("employeeForSelf", () => {
  const employee = { id: "emp-1", contactNotes: "Written by a manager" } as Employee;

  it("leaves internal notes out for someone who doesn't manage staff", async () => {
    from.mockReturnValue(
      tableBuilder({ data: { org_role: "user", admin_permissions: null }, error: null }),
    );

    await expect(employeeForSelf(employee, "user-1", "org-1")).resolves.toMatchObject({
      contactNotes: "",
    });
  });

  // A manager's editor saves the whole record, so a blank here would erase them.
  it("keeps them for a manager", async () => {
    from.mockReturnValue(
      tableBuilder({ data: { org_role: "super_admin", admin_permissions: null }, error: null }),
    );

    await expect(employeeForSelf(employee, "user-1", "org-1")).resolves.toMatchObject({
      contactNotes: "Written by a manager",
    });
  });
});

describe("recordSelfMfaOff", () => {
  function profiles(prior: { data: unknown; error: unknown }) {
    const updates: unknown[] = [];
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "eq", "is", "in", "order"]) {
      builder[method] = vi.fn(() => builder);
    }
    builder.maybeSingle = vi.fn(() => Promise.resolve(prior));
    builder.update = vi.fn((values: unknown) => {
      updates.push(values);
      return { eq: () => Promise.resolve({ error: null }) };
    });
    from.mockImplementation(() => builder);
    return updates;
  }

  it("turns the flag off and reports that it was on", async () => {
    const updates = profiles({ data: { mfa_enabled: true }, error: null });

    await expect(recordSelfMfaOff("user-1")).resolves.toBe(true);
    expect(updates).toEqual([expect.objectContaining({ mfa_enabled: false })]);
  });

  it("reports an already-off flag so the caller stays quiet", async () => {
    profiles({ data: { mfa_enabled: false }, error: null });

    await expect(recordSelfMfaOff("user-1")).resolves.toBe(false);
  });

  it("writes nothing when the prior value cannot be read", async () => {
    const updates = profiles({ data: null, error: new Error("read failed") });

    await expect(recordSelfMfaOff("user-1")).rejects.toThrow("read failed");
    expect(updates).toEqual([]);
  });
});

describe("updateSelfProfileDetails", () => {
  function renameIn(workspaceKind: string) {
    const renamed: string[] = [];
    from.mockImplementation((table: string) => {
      const builder = tableBuilder({
        data: table === "organizations" ? { workspace_kind: workspaceKind } : null,
        error: null,
      });
      builder.update = vi.fn(() => {
        renamed.push(table);
        return { eq: () => Promise.resolve({ error: null }) };
      });
      return builder;
    });
    return updateSelfProfileDetails({
      userId: "user-1",
      firstName: "Practice",
      lastName: "Name",
      orgId: "org-1",
    }).then(() => renamed);
  }

  it("renames the account from an organization, never from a test sandbox", async () => {
    await expect(renameIn("real")).resolves.toEqual(["profiles"]);
    await expect(renameIn("sandbox")).resolves.toEqual([]);
  });
});
