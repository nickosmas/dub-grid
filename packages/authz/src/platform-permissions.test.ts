import { describe, expect, it } from "vitest";
import {
  canManageTeamMember,
  PLATFORM_PERMISSIONS,
  PLATFORM_STAFF_ROLES,
  platformAccessFromClaims,
  platformRoleCan,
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
    "notes.use",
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
    "notes.use",
  ],
  operations: [
    "organizations.lookup",
    "organizations.read",
    "organizations.manage",
    "invitations.manage",
    "sample.use",
    "notes.use",
  ],
  billing: ["billing.read", "billing.manage", "notes.use"],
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

  it("keeps from an Administrator only what could harm every customer or change who is in charge", () => {
    const reserved = PLATFORM_PERMISSIONS.filter(
      (permission) => !platformRoleCan("administrator", permission),
    );
    expect(reserved.sort()).toEqual([
      "billing.defaults",
      "billing.switch",
      "team.administrators",
      "team.owners",
    ]);
  });

  it("gives someone with several roles what any of them allows", () => {
    const held = PLATFORM_PERMISSIONS.filter((permission) =>
      platformRoleCan(["billing", "engineering"], permission),
    );
    expect(held.sort()).toEqual([...APPROVED.billing, ...APPROVED.engineering].sort());
    expect(platformRoleCan([], "billing.read")).toBe(false);
  });

  it("lets people manage only those below them, and Owners each other", () => {
    expect(canManageTeamMember(["owner"], ["owner"])).toBe(true);
    expect(canManageTeamMember(["owner"], ["administrator"])).toBe(true);
    expect(canManageTeamMember(["administrator"], ["support", "billing"])).toBe(true);
    expect(canManageTeamMember(["administrator"], ["administrator"])).toBe(false);
    expect(canManageTeamMember(["administrator"], ["owner"])).toBe(false);
    expect(canManageTeamMember(["security"], ["support"])).toBe(false);
    expect(canManageTeamMember(["security"], [])).toBe(false);
  });

  it("reads what someone holds from claims, Gridmasters first", () => {
    expect(platformAccessFromClaims({ platform_role: "gridmaster", platform_owner: true })).toEqual(
      ["owner"],
    );
    expect(
      platformAccessFromClaims({ platform_role: "gridmaster", platform_owner: false }),
    ).toEqual(["administrator"]);
    expect(
      platformAccessFromClaims({
        platform_role: "none",
        platform_staff_roles: ["billing", "owner"],
      }),
    ).toEqual(["billing"]);
    expect(platformAccessFromClaims({ platform_role: "none", platform_owner: true })).toEqual([]);
    expect(platformAccessFromClaims({ platform_role: "none" })).toEqual([]);
  });

  it("still reads a token from before migration 185", () => {
    expect(platformAccessFromClaims({ platform_role: "gridmaster" })).toEqual(["owner"]);
    expect(
      platformAccessFromClaims({ platform_role: "none", platform_staff_role: "billing" }),
    ).toEqual(["billing"]);
  });
});
