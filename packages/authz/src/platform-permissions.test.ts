import { describe, expect, it } from "vitest";
import {
  PLATFORM_PERMISSIONS,
  PLATFORM_STAFF_ROLES,
  platformRoleCan,
  platformRoleFromClaims,
  type PlatformPermission,
  type PlatformStaffRole,
} from "./platform-permissions";

// The split the owner approved on 2026-12-26, written out rather than derived,
// so widening a role is a change to this list too.
const APPROVED: Record<PlatformStaffRole, PlatformPermission[]> = {
  support: [
    "organizations.lookup",
    "invitations.manage",
    "people.lookup",
    "people.record.read",
    "people.record.manage",
    "people.recover",
    "impersonation.view",
    "sample.use",
  ],
  security: [
    "people.lookup",
    "people.recover",
    "people.access.manage",
    "people.history.read",
    "impersonation.history",
    "activity.read",
    "sessions.read",
    "compliance.read",
  ],
  operations: [
    "organizations.lookup",
    "organizations.read",
    "organizations.manage",
    "invitations.manage",
    "sample.use",
  ],
  billing: ["billing.read", "billing.manage"],
  engineering: ["features.manage", "health.read", "sample.use"],
};

describe("platform permissions", () => {
  it.each(PLATFORM_STAFF_ROLES)("gives %s exactly what was approved", (role) => {
    const held = PLATFORM_PERMISSIONS.filter((permission) => platformRoleCan(role, permission));
    expect(held.sort()).toEqual([...APPROVED[role]].sort());
  });

  it("gives the Owner everything and an unknown role nothing", () => {
    for (const permission of PLATFORM_PERMISSIONS) {
      expect(platformRoleCan("owner", permission)).toBe(true);
      expect(platformRoleCan(null, permission)).toBe(false);
      expect(platformRoleCan("gridmaster" as never, permission)).toBe(false);
    }
  });

  it("reads the role from claims, the Owner first", () => {
    expect(platformRoleFromClaims({ platform_role: "gridmaster" })).toBe("owner");
    expect(
      platformRoleFromClaims({ platform_role: "gridmaster", platform_staff_role: "support" }),
    ).toBe("owner");
    expect(platformRoleFromClaims({ platform_role: "none", platform_staff_role: "billing" })).toBe(
      "billing",
    );
    expect(
      platformRoleFromClaims({ platform_role: "none", platform_staff_role: "owner" }),
    ).toBeNull();
    expect(platformRoleFromClaims({ platform_role: "none" })).toBeNull();
  });
});
