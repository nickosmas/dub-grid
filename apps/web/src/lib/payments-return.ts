import {
  BILLING_POLICY_LIMITS,
  BILLING_POLICY_OVERRIDE_SELECT,
  billingPolicyOverridesFromRow,
  deadlineWhenPaymentsReturn,
  isLiveSubscriptionStatus,
  locksSubscription,
  needsPaymentAttention,
  resolveBillingPolicy,
} from "@dubgrid/domain";
import { getPlatformBillingPolicy } from "@/lib/billing-policy";
import { invalidateOrganizationBillingCache } from "@/lib/stripe";
import type { getServiceClient } from "@/lib/supabase-service";

type ServiceClient = ReturnType<typeof getServiceClient>;

const DAY_MS = 86_400_000;
const PAGE = 500;
const LONGEST_GRACE_DAYS = Math.max(
  BILLING_POLICY_LIMITS.trialGraceDays.max,
  BILLING_POLICY_LIMITS.paymentGraceDays.max,
);

const SELECT = `id, subscription_status, trial_ends_at, payment_grace_started_at, billing_paused_at, suspended_at, archived_at, subscriptions(stripe_subscription_id, status), ${BILLING_POLICY_OVERRIDE_SELECT}`;

interface OrgRow extends Record<string, unknown> {
  id: string;
  subscription_status: string | null;
  trial_ends_at: string | null;
  payment_grace_started_at: string | null;
  billing_paused_at: string | null;
  suspended_at: string | null;
  archived_at: string | null;
}

export interface MovedDeadline {
  orgId: string;
  reason: "trial" | "payment" | "subscription";
  /** When the organization now locks unless it pays. */
  deadline: string;
  previousDeadline: string;
  /** The column the deadline counts from, before and after. */
  previousStart: string;
  start: string;
  /** False where asking for a payment would be wrong. */
  tell: boolean;
}

/** The date a lock counts from, and how many days after it the lock falls. */
function lockClock(org: OrgRow, trialGraceDays: number, paymentGraceDays: number) {
  const status = org.subscription_status;
  if (needsPaymentAttention(status) || locksSubscription(status)) {
    if (!org.payment_grace_started_at) return null;
    return {
      reason: isLiveSubscriptionStatus(status) ? ("payment" as const) : ("subscription" as const),
      column: "payment_grace_started_at",
      start: org.payment_grace_started_at,
      graceDays: paymentGraceDays,
    };
  }
  const onTrial = !status || status === "trialing";
  if (!onTrial || !org.trial_ends_at) return null;
  return {
    reason: "trial" as const,
    column: "trial_ends_at",
    start: org.trial_ends_at,
    graceDays: trialGraceDays,
  };
}

function hasLiveSubscription(org: OrgRow): boolean {
  const rows = [org.subscriptions ?? []].flat() as {
    stripe_subscription_id?: string | null;
    status?: string | null;
  }[];
  return rows.some((row) => row.stripe_subscription_id && isLiveSubscriptionStatus(row.status));
}

async function readClocks(db: ServiceClient, paymentsOffSince: string): Promise<OrgRow[]> {
  // An older start had locked before payments went off, whatever its grace.
  const oldest = new Date(Date.parse(paymentsOffSince) - LONGEST_GRACE_DAYS * DAY_MS).toISOString();
  const rows: OrgRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("organizations")
      .select(SELECT)
      .eq("workspace_kind", "real")
      .or(`trial_ends_at.gte.${oldest},payment_grace_started_at.gte.${oldest}`)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    const page = (data ?? []) as unknown as OrgRow[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

/**
 * Gives every organization that was due to lock while nobody could pay, or is
 * about to, a full week to pay. Run it before payments come back on: until
 * then the outage itself holds those locks, so there is no moment when one
 * falls. Throws if any date can't be moved, and payments then stay off.
 */
export async function moveDeadlinesForPaymentsReturn(
  db: ServiceClient,
  paymentsOffSince: string,
  now: Date = new Date(),
): Promise<MovedDeadline[]> {
  const platformPolicy = await getPlatformBillingPolicy(db);
  const moved: MovedDeadline[] = [];

  for (const org of await readClocks(db, paymentsOffSince)) {
    const { values } = resolveBillingPolicy(platformPolicy, billingPolicyOverridesFromRow(org));
    const clock = lockClock(org, values.trialGraceDays, values.paymentGraceDays);
    if (!clock) continue;
    const graceMs = clock.graceDays * DAY_MS;
    const previousDeadline = new Date(Date.parse(clock.start) + graceMs);
    // A paused organization's clock stands at the pause until it resumes.
    const clockNow = org.billing_paused_at ? new Date(org.billing_paused_at) : now;
    const deadline = deadlineWhenPaymentsReturn(previousDeadline, paymentsOffSince, clockNow);
    if (!deadline) continue;

    const start = new Date(deadline.getTime() - graceMs).toISOString();
    const { data, error } = await db
      .from("organizations")
      .update({ [clock.column]: start })
      .eq("id", org.id)
      // A date someone changed meanwhile is theirs to keep.
      .eq(clock.column, clock.start)
      .select("id");
    if (error) throw error;
    if (!data?.length) continue;
    await invalidateOrganizationBillingCache(org.id);

    moved.push({
      orgId: org.id,
      reason: clock.reason,
      deadline: deadline.toISOString(),
      previousDeadline: previousDeadline.toISOString(),
      previousStart: clock.start,
      start,
      tell:
        !platformPolicy.billingOffSince &&
        !org.billing_paused_at &&
        !org.suspended_at &&
        !org.archived_at &&
        // Subscribing during a trial keeps it: this one has already paid up.
        !(clock.reason === "trial" && hasLiveSubscription(org)),
    });
  }
  return moved;
}
