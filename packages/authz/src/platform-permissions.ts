/**
 * Who on the DubGrid team may do what in Gridmaster (item 69).
 *
 * An Owner and an Administrator are Gridmasters: they live in `platform_leads`,
 * and their token's `platform_role` says `gridmaster`. An Administrator does
 * everything except what `OWNER_ONLY` names. The working roles live in
 * `platform_role_assignments` and never read as `gridmaster`, so every older
 * check that trusts it refuses them until a route asks for one of these
 * permissions by name. Someone may hold several working roles, and has what any
 * of them allows.
 */
export const PLATFORM_STAFF_ROLES = [
  "support",
  "security",
  "operations",
  "billing",
  "engineering",
] as const;

export type PlatformStaffRole = (typeof PLATFORM_STAFF_ROLES)[number];
export type PlatformTeamRole = "owner" | "administrator" | PlatformStaffRole;
/** Everything someone on the team holds: one of the two top roles alone, or working roles. */
export type PlatformAccess = readonly PlatformTeamRole[];

const PERMISSION_HOLDERS = {
  "team.manage": [],
  "team.administrators": [],
  "team.owners": [],
  "numbers.read": [],
  "organizations.lookup": ["support", "operations"],
  "organizations.read": ["operations"],
  "organizations.manage": ["operations"],
  "organizations.archive": [],
  "organizations.export": [],
  "invitations.manage": ["support", "operations"],
  "people.lookup": ["support", "security"],
  "people.record.read": ["support"],
  "people.record.manage": ["support"],
  "people.recover": ["support", "security"],
  "people.access.manage": ["security"],
  "people.history.read": ["security"],
  "people.terminate": [],
  "people.delete": [],
  "people.data.manage": [],
  "people.hide": [],
  "impersonation.view": ["support"],
  "impersonation.change": [],
  "impersonation.history": ["security"],
  "billing.read": ["billing"],
  "billing.manage": ["billing"],
  "billing.defaults": [],
  "billing.switch": [],
  "activity.read": ["security"],
  "sessions.read": ["security"],
  "compliance.read": ["security"],
  "messages.send": [],
  "features.manage": ["engineering"],
  "health.read": ["engineering"],
  // The database names the same roles in is_own_sample_org (184).
  "sample.use": ["support", "operations", "engineering"],
  // Only about what someone's other permissions let them open.
  "notes.use": ["support", "security", "operations", "billing"],
} as const satisfies Record<string, readonly PlatformStaffRole[]>;

export type PlatformPermission = keyof typeof PERMISSION_HOLDERS;

/**
 * What could harm every customer at once, or change who is in charge. Nothing
 * here is needed to help a customer, so nobody waits for the Owner.
 */
const OWNER_ONLY: ReadonlySet<PlatformPermission> = new Set<PlatformPermission>([
  "team.administrators",
  "team.owners",
  "billing.defaults",
  "billing.switch",
]);

export const PLATFORM_PERMISSIONS = Object.keys(PERMISSION_HOLDERS) as PlatformPermission[];

export function isPlatformStaffRole(value: unknown): value is PlatformStaffRole {
  return (PLATFORM_STAFF_ROLES as readonly unknown[]).includes(value);
}

export function platformRoleCan(
  access: PlatformTeamRole | PlatformAccess | null | undefined,
  permission: PlatformPermission,
): boolean {
  if (!access) return false;
  const roles = typeof access === "string" ? [access] : access;
  return roles.some((role) => {
    if (role === "owner") return true;
    if (role === "administrator") return !OWNER_ONLY.has(permission);
    return (
      isPlatformStaffRole(role) &&
      (PERMISSION_HOLDERS[permission] as readonly PlatformStaffRole[]).includes(role)
    );
  });
}

/** An Owner or an Administrator: the accounts the database knows as Gridmasters. */
export function isGridmasterAccess(access: PlatformAccess): boolean {
  return access.includes("owner") || access.includes("administrator");
}

const RANK_WORKING = 1;
const RANKS: Partial<Record<PlatformTeamRole, number>> = { owner: 3, administrator: 2 };

/** 0 for nobody, 1 for working roles, 2 for an Administrator, 3 for an Owner. */
export function platformRank(access: PlatformAccess): number {
  return Math.max(0, ...access.map((role) => RANKS[role] ?? RANK_WORKING));
}

/** You can manage anyone below you. An Owner also manages other Owners. */
export function canManageTeamMember(caller: PlatformAccess, target: PlatformAccess): boolean {
  const rank = platformRank(caller);
  return rank >= 2 && (rank > platformRank(target) || rank === 3);
}

/**
 * What a session's verified claims name, empty for someone not on the team.
 * Good for routing and for choosing what to draw; a route reads the live record
 * before it answers. A token from before migration 185 names an Owner by
 * `gridmaster` alone and a working role in `platform_staff_role`.
 */
export function platformAccessFromClaims(claims: object): PlatformAccess {
  const { platform_role, platform_owner, platform_staff_role, platform_staff_roles } =
    claims as Record<string, unknown>;
  if (platform_role === "gridmaster") {
    return platform_owner === false ? ["administrator"] : ["owner"];
  }
  const named = Array.isArray(platform_staff_roles) ? platform_staff_roles : [platform_staff_role];
  return named.filter(isPlatformStaffRole);
}
