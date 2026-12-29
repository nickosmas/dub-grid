import {
  canManageTeamMember,
  platformRank,
  platformRoleCan,
  type PlatformAccess,
  type PlatformTeamRole,
} from "@dubgrid/authz";

/** Who made a visit, once their name is removed from it. */
export const UNNAMED_TEAM_MEMBER = "DubGrid Support";

export interface PlatformTeamMember {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  access: PlatformAccess;
  createdAt: string | null;
  lastSignInAt: string | null;
  deactivatedAt: string | null;
  /** When a waiting invitation runs out. Null once they have a password, or with none sent. */
  invitedUntil: string | null;
}

export type PlatformTeamAction =
  | {
      action: "add";
      email: string;
      firstName: string;
      lastName: string;
      access: PlatformTeamRole[];
    }
  | { action: "changeAccess"; userId: string; access: PlatformTeamRole[] }
  | { action: "setActive"; userId: string; active: boolean }
  | { action: "invite"; userId: string }
  | { action: "remove"; userId: string };

export const TEAM_ROLE_LABELS: Record<PlatformTeamRole, string> = {
  owner: "Owner",
  administrator: "Administrator",
  support: "Support",
  security: "Security",
  operations: "Operations",
  billing: "Billing",
  engineering: "Engineering",
};

/** "Support, Billing": every role someone holds. */
export function teamAccessLabel(access: PlatformAccess): string {
  return access.map((role) => TEAM_ROLE_LABELS[role]).join(", ");
}

/** What the signed-in person may do to someone else on the team. */
export function teamMemberActions(
  caller: { id: string | null; access: PlatformAccess },
  member: PlatformTeamMember,
): { manage: boolean; deactivate: boolean; reactivate: boolean } {
  if (member.id === caller.id) return { manage: false, deactivate: false, reactivate: false };
  const manage = canManageTeamMember(caller.access, member.access);
  // In an emergency an Administrator may deactivate another; only an Owner undoes it.
  const peers = platformRank(caller.access) === 2 && platformRank(member.access) === 2;
  return { manage, deactivate: manage || peers, reactivate: manage };
}

/** A DubGrid team account: an Owner, an Administrator or a working role. It belongs to no organization. */
export function isTeamAccount(permissions: {
  isGridmaster: boolean;
  teamAccess?: PlatformAccess;
}): boolean {
  return permissions.isGridmaster || Boolean(permissions.teamAccess?.length);
}

/**
 * Whether the app is this person's portal rather than an organization's app. A
 * team account viewing or impersonating an organization is in that organization.
 */
export function opensPortal(permissions: {
  isGridmaster: boolean;
  isImpersonating: boolean;
  teamAccess?: PlatformAccess;
}): boolean {
  return isTeamAccount(permissions) && !permissions.isImpersonating;
}

/** Billing belongs to its own team role, so a view leaves it out for the others. */
export function hidesBilling(permissions: {
  isImpersonating: boolean;
  viewerAccess?: PlatformAccess;
}): boolean {
  const { isImpersonating, viewerAccess } = permissions;
  return (
    isImpersonating &&
    Boolean(viewerAccess?.length) &&
    !platformRoleCan(viewerAccess, "billing.read")
  );
}

/** What each role does, said where a role is given out. */
export const TEAM_ROLE_DUTIES: Record<PlatformTeamRole, string> = {
  owner: "Everything, including pricing, Owners and Administrators",
  administrator: "Everything customers need, and the team below them",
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
