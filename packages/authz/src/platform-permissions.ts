/**
 * Who on the DubGrid team may do what in Gridmaster (item 69).
 *
 * The Owner is the account whose profile says `gridmaster`, and has every
 * permission. The other roles live in `platform_role_assignments`, never in
 * `platform_role`, so every older check that trusts `gridmaster` refuses them
 * until a route asks for one of these permissions by name.
 */
export const PLATFORM_STAFF_ROLES = [
  "support",
  "security",
  "operations",
  "billing",
  "engineering",
] as const;

export type PlatformStaffRole = (typeof PLATFORM_STAFF_ROLES)[number];
export type PlatformTeamRole = "owner" | PlatformStaffRole;

const PERMISSION_HOLDERS = {
  "team.manage": [],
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
  "people.hide": [],
  "impersonation.view": ["support"],
  "impersonation.change": [],
  "impersonation.history": ["security"],
  "billing.read": ["billing"],
  "billing.manage": ["billing"],
  "billing.defaults": [],
  "activity.read": ["security"],
  "sessions.read": ["security"],
  "compliance.read": ["security"],
  "features.manage": ["engineering"],
  "health.read": ["engineering"],
  // The database names the same roles in is_own_sample_org (184).
  "sample.use": ["support", "operations", "engineering"],
} as const satisfies Record<string, readonly PlatformStaffRole[]>;

export type PlatformPermission = keyof typeof PERMISSION_HOLDERS;

export const PLATFORM_PERMISSIONS = Object.keys(PERMISSION_HOLDERS) as PlatformPermission[];

export function isPlatformStaffRole(value: unknown): value is PlatformStaffRole {
  return (PLATFORM_STAFF_ROLES as readonly unknown[]).includes(value);
}

export function platformRoleCan(
  role: PlatformTeamRole | null | undefined,
  permission: PlatformPermission,
): boolean {
  if (role === "owner") return true;
  if (!isPlatformStaffRole(role)) return false;
  return (PERMISSION_HOLDERS[permission] as readonly PlatformStaffRole[]).includes(role);
}

/**
 * The team role a session's verified claims name. Good for routing and for
 * choosing what to draw; a route reads the live assignment before it answers.
 */
export function platformRoleFromClaims(claims: object): PlatformTeamRole | null {
  const { platform_role, platform_staff_role } = claims as Record<string, unknown>;
  if (platform_role === "gridmaster") return "owner";
  return isPlatformStaffRole(platform_staff_role) ? platform_staff_role : null;
}
