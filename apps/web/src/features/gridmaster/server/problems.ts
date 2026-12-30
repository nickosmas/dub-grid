import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { isLiveSubscriptionStatus } from "@dubgrid/domain";
import { fetchAllRows } from "@/lib/db/shared";
import logger from "@/lib/logger";
import { getStripe } from "@/lib/stripe";
import {
  findAccessProblems,
  findArchivedStillBilled,
  findStripeProblems,
  type PlatformProblem,
  type ProblemEmployee,
  type ProblemMember,
  type ProblemOrganization,
  type ProblemsReport,
  type RecordedSubscription,
  type StripeSubscriptionFacts,
} from "../problems";

async function readAccessProblems(
  db: SupabaseClient,
  organizations: ProblemOrganization[],
): Promise<PlatformProblem[]> {
  const known = new Set(organizations.map(({ id }) => id));
  const ours = (row: { org_id: string }) => known.has(row.org_id);
  const [members, employees, blocked] = await Promise.all([
    fetchAllRows<ProblemMember>((from, to) =>
      // eslint-disable-next-line design/no-raw-tenant-query -- compared across every organization, for the DubGrid team only
      db
        .from("organization_memberships")
        .select("org_id, user_id, org_role")
        .is("archived_at", null)
        .order("id")
        .range(from, to),
    ),
    fetchAllRows<ProblemEmployee>((from, to) =>
      // eslint-disable-next-line design/no-raw-tenant-query -- compared across every organization, for the DubGrid team only
      db
        .from("employees")
        .select("org_id, user_id, first_name, last_name, status, archived_at, suspended_at")
        .not("user_id", "is", null)
        .order("id")
        .range(from, to),
    ),
    fetchAllRows<{ id: string }>((from, to) =>
      db
        .from("profiles")
        .select("id")
        .or("deactivated_at.not.is.null,terminated_at.not.is.null")
        .order("id")
        .range(from, to),
    ),
  ]);
  return findAccessProblems({
    organizations,
    members: members.filter(ours),
    employees: employees.filter(ours),
    blockedUserIds: new Set(blocked.map(({ id }) => id)),
  });
}

/** Every subscription Stripe hasn't ended, or null where Stripe isn't set up. */
async function readLiveSubscriptions(): Promise<StripeSubscriptionFacts[] | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const found: StripeSubscriptionFacts[] = [];
  for await (const sub of stripe.subscriptions.list({ limit: 100 })) {
    if (!isLiveSubscriptionStatus(sub.status)) continue;
    found.push({
      id: sub.id,
      orgId: sub.metadata?.org_id ?? null,
      seats: sub.items.data[0]?.quantity ?? 0,
    });
  }
  return found;
}

async function readStripeProblems(
  db: SupabaseClient,
  organizations: ProblemOrganization[],
): Promise<ProblemsReport> {
  const [recorded, archived] = await Promise.all([
    fetchAllRows<RecordedSubscription & { status: string }>((from, to) =>
      // eslint-disable-next-line design/no-raw-tenant-query -- compared across every organization, for the DubGrid team only
      db
        .from("subscriptions")
        .select("org_id, stripe_subscription_id, quantity, status")
        .order("org_id")
        .range(from, to),
    ),
    fetchAllRows<ProblemOrganization>((from, to) =>
      db
        .from("organizations")
        .select("id, name, trial_started_at")
        .eq("workspace_kind", "real")
        .not("archived_at", "is", null)
        .order("id")
        .range(from, to),
    ),
  ]);
  let live: StripeSubscriptionFacts[] | null;
  try {
    live = await readLiveSubscriptions();
  } catch (error) {
    logger.warn({ error }, "Couldn't compare subscriptions with Stripe");
    return { problems: [], stripeUnchecked: true };
  }
  return {
    problems: live
      ? [
          ...findStripeProblems(
            organizations,
            recorded.filter((row) => isLiveSubscriptionStatus(row.status)),
            live,
          ),
          ...findArchivedStillBilled(archived, recorded, live),
        ]
      : [],
    stripeUnchecked: false,
  };
}

/** Everything that doesn't add up about people, billing or both. */
export async function readProblems(
  db: SupabaseClient,
  about: { people: boolean; billing: boolean },
): Promise<ProblemsReport> {
  const organizations = await fetchAllRows<ProblemOrganization>((from, to) =>
    db
      .from("organizations")
      .select("id, name, trial_started_at")
      .eq("workspace_kind", "real")
      .is("archived_at", null)
      .order("name")
      .order("id")
      .range(from, to),
  );
  const [people, stripe] = await Promise.all([
    about.people ? readAccessProblems(db, organizations) : [],
    about.billing
      ? readStripeProblems(db, organizations)
      : { problems: [], stripeUnchecked: false },
  ]);
  return { ...stripe, problems: [...people, ...stripe.problems] };
}
