import type { OrganizationRole } from "@/types";

/** Why nobody can use an account. */
export type UnusedAccountKind = "left" | "never-joined" | "former-team" | "terminated";

export interface UnusedAccount {
  kind: UnusedAccountKind;
  /** When it may be deleted without anyone asking. Null for a terminated account. */
  dueOn: string | null;
}

export interface DeletedAccountOrganization {
  orgId: string;
  orgName: string;
  orgRole: OrganizationRole;
  joinedAt: string | null;
  leftAt: string | null;
  employeeId: string | null;
}

/** What is kept of an account after it is deleted. */
export interface DeletedAccount {
  userId: string;
  /** Null once the person asked for their data to be deleted. */
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
  organizations: DeletedAccountOrganization[];
  teamRoles: { role: string; from: string; to: string | null }[];
  terminatedAt: string | null;
  terminatedReason: string | null;
  deletedAt: string;
  deletedBy: string | null;
  reason: string;
  /** When their contact details were deleted, at their request. */
  erasedAt: string | null;
}

/** The most accounts one request deletes. */
export const DELETE_ACCOUNTS_LIMIT = 20;

/** The most accounts the daily job deletes, so a mistake is noticed while it is small. */
export const ACCOUNTS_DELETED_A_DAY = 20;
