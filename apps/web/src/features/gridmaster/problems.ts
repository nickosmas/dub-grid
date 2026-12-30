import type { PlatformStaffRole } from "@dubgrid/authz";

/** Records that contradict each other, which nobody would otherwise be told about. */
export type PlatformProblemKind =
  | "no_super_admin"
  | "archived_can_sign_in"
  | "active_cannot_sign_in"
  | "stripe_differs"
  | "stripe_ended"
  | "stripe_unknown"
  | "archived_still_billed";

/** Whose job each one is. */
export const PROBLEM_ROLES: Record<PlatformProblemKind, PlatformStaffRole> = {
  no_super_admin: "support",
  archived_can_sign_in: "security",
  active_cannot_sign_in: "support",
  stripe_differs: "billing",
  stripe_ended: "billing",
  stripe_unknown: "billing",
  archived_still_billed: "billing",
};

export interface ProblemPerson {
  userId: string;
  name: string;
}

export interface PlatformProblem {
  kind: PlatformProblemKind;
  orgId: string;
  orgName: string;
  people: ProblemPerson[];
  /** Seats as DubGrid has them and as Stripe does, when that is what differs. */
  seats?: { recorded: number; stripe: number };
}

export interface ProblemsReport {
  problems: PlatformProblem[];
  /** Stripe didn't answer, so seats may be wrong without being listed. */
  stripeUnchecked: boolean;
}

export interface ProblemOrganization {
  id: string;
  name: string;
  /** Set when its first Super Admin signed in. */
  trial_started_at: string | null;
}
export interface ProblemMember {
  org_id: string;
  user_id: string;
  org_role: string | null;
}
export interface ProblemEmployee {
  org_id: string;
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  status: string | null;
  archived_at: string | null;
  suspended_at: string | null;
}

const key = (row: { org_id: string; user_id: string }) => `${row.org_id}:${row.user_id}`;
const hasLeft = (row: ProblemEmployee) => row.archived_at !== null || row.status === "removed";
const personOf = (row: ProblemEmployee): ProblemPerson => ({
  userId: row.user_id,
  name: [row.first_name, row.last_name].filter(Boolean).join(" ") || "Someone",
});

/** Who can and can't sign in, against who should. `members` and `employees` are of `organizations` only. */
export function findAccessProblems({
  organizations,
  members,
  employees,
  blockedUserIds,
}: {
  organizations: readonly ProblemOrganization[];
  /** Memberships that aren't archived. */
  members: readonly ProblemMember[];
  /** Staff records linked to an account, archived ones included. */
  employees: readonly ProblemEmployee[];
  /** Accounts that can't sign in anywhere. */
  blockedUserIds: ReadonlySet<string>;
}): PlatformProblem[] {
  const memberKeys = new Set(members.map(key));
  const staying = new Set(employees.filter((row) => !hasLeft(row)).map(key));
  const suspended = new Set(employees.filter((row) => row.suspended_at !== null).map(key));
  const problems: PlatformProblem[] = [];
  for (const org of organizations) {
    const add = (kind: PlatformProblemKind, people: ProblemEmployee[]) => {
      const once = [...new Map(people.map((row) => [row.user_id, personOf(row)])).values()];
      if (once.length > 0) {
        problems.push({ kind, orgId: org.id, orgName: org.name, people: once });
      }
    };
    const staff = employees.filter((row) => row.org_id === org.id);
    const superAdmin = members.some(
      (row) =>
        row.org_id === org.id &&
        row.org_role === "super_admin" &&
        !blockedUserIds.has(row.user_id) &&
        !suspended.has(key(row)),
    );
    // Until its first Super Admin has joined or signed in, it is only being set up.
    const started = org.trial_started_at !== null || members.some((row) => row.org_id === org.id);
    if (!superAdmin && started) {
      problems.push({ kind: "no_super_admin", orgId: org.id, orgName: org.name, people: [] });
    }
    add(
      "archived_can_sign_in",
      staff.filter(
        (row) =>
          hasLeft(row) &&
          !staying.has(key(row)) &&
          memberKeys.has(key(row)) &&
          !blockedUserIds.has(row.user_id),
      ),
    );
    add(
      "active_cannot_sign_in",
      staff.filter(
        (row) =>
          row.status === "active" &&
          !hasLeft(row) &&
          row.suspended_at === null &&
          (!memberKeys.has(key(row)) || blockedUserIds.has(row.user_id)),
      ),
    );
  }
  return problems;
}

export interface RecordedSubscription {
  org_id: string;
  stripe_subscription_id: string | null;
  quantity: number | null;
}
export interface StripeSubscriptionFacts {
  id: string;
  orgId: string | null;
  seats: number;
}

/** What DubGrid has recorded, against the subscriptions Stripe says are live. */
export function findStripeProblems(
  organizations: readonly Pick<ProblemOrganization, "id" | "name">[],
  /** Subscriptions DubGrid believes are live. */
  recorded: readonly RecordedSubscription[],
  live: readonly StripeSubscriptionFacts[],
): PlatformProblem[] {
  const liveById = new Map(live.map((sub) => [sub.id, sub]));
  const recordedIds = new Set(recorded.map((row) => row.stripe_subscription_id));
  return organizations.flatMap((org): PlatformProblem[] => {
    const about = { orgId: org.id, orgName: org.name, people: [] };
    const problems: PlatformProblem[] = [];
    const row = recorded.find((item) => item.org_id === org.id);
    const match = row?.stripe_subscription_id ? liveById.get(row.stripe_subscription_id) : null;
    if (row?.stripe_subscription_id && !match) problems.push({ ...about, kind: "stripe_ended" });
    if (row && match && row.quantity !== null && row.quantity !== match.seats) {
      problems.push({
        ...about,
        kind: "stripe_differs",
        seats: { recorded: row.quantity, stripe: match.seats },
      });
    }
    if (live.some((sub) => sub.orgId === org.id && !recordedIds.has(sub.id))) {
      problems.push({ ...about, kind: "stripe_unknown" });
    }
    return problems;
  });
}

/** Archived organizations Stripe still charges. `recorded` holds every subscription DubGrid knows, ended or not. */
export function findArchivedStillBilled(
  archived: readonly Pick<ProblemOrganization, "id" | "name">[],
  recorded: readonly RecordedSubscription[],
  live: readonly StripeSubscriptionFacts[],
): PlatformProblem[] {
  const liveIds = new Set(live.map((sub) => sub.id));
  const billed = new Set([
    ...live.map((sub) => sub.orgId),
    ...recorded
      .filter((row) => row.stripe_subscription_id && liveIds.has(row.stripe_subscription_id))
      .map((row) => row.org_id),
  ]);
  return archived
    .filter((org) => billed.has(org.id))
    .map((org) => ({
      kind: "archived_still_billed",
      orgId: org.id,
      orgName: org.name,
      people: [],
    }));
}
