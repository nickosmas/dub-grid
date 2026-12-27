import { platformRoleCan, type PlatformStaffRole, type PlatformTeamRole } from "@dubgrid/authz";

export interface PlatformTeamMember {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  role: PlatformTeamRole;
  createdAt: string | null;
  lastSignInAt: string | null;
  deactivatedAt: string | null;
}

export type PlatformTeamAction =
  | {
      action: "add";
      email: string;
      firstName: string;
      lastName: string;
      role: PlatformStaffRole;
    }
  | { action: "changeRole"; userId: string; role: PlatformStaffRole }
  | { action: "setActive"; userId: string; active: boolean }
  | { action: "remove"; userId: string };

export const TEAM_ROLE_LABELS: Record<PlatformTeamRole, string> = {
  owner: "Owner",
  support: "Support",
  security: "Security",
  operations: "Operations",
  billing: "Billing",
  engineering: "Engineering",
};

/** A DubGrid team account: the Owner or a team role. It belongs to no organization. */
export function isTeamAccount(permissions: {
  isGridmaster: boolean;
  teamRole?: PlatformTeamRole | null;
}): boolean {
  return permissions.isGridmaster || Boolean(permissions.teamRole);
}

/**
 * Whether the app is this person's portal rather than an organization's app. A
 * team account viewing or impersonating an organization is in that organization.
 */
export function opensPortal(permissions: {
  isGridmaster: boolean;
  isImpersonating: boolean;
  teamRole?: PlatformTeamRole | null;
}): boolean {
  return isTeamAccount(permissions) && !permissions.isImpersonating;
}

/** Billing belongs to its own team role, so a view leaves it out for the others. */
export function hidesBilling(permissions: {
  isImpersonating: boolean;
  teamRole?: PlatformTeamRole | null;
}): boolean {
  const { isImpersonating, teamRole } = permissions;
  return isImpersonating && Boolean(teamRole) && !platformRoleCan(teamRole!, "billing.read");
}

/** What each role does, said where a role is given out. */
export const TEAM_ROLE_DUTIES: Record<PlatformTeamRole, string> = {
  owner: "Full access, including this page",
  support: "Helps customers and fixes staff records",
  security: "Access, sessions, activity and compliance",
  operations: "Sets up, suspends and restores organizations",
  billing: "Trials, subscriptions and seats",
  engineering: "Features, jobs and health",
};

export function teamMemberName(
  member: Pick<PlatformTeamMember, "firstName" | "lastName" | "email">,
): string {
  return (
    [member.firstName, member.lastName].filter(Boolean).join(" ") || member.email || "No name yet"
  );
}
