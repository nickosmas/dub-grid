import { NextResponse } from "next/server";
import {
  BILLING_ACCESS_SELECT,
  BILLING_POLICY_OVERRIDE_SELECT,
  DEFAULT_BILLING_POLICY,
  billingPolicyOverridesFromRow,
  evaluateBillingAccessWithPolicy,
  resolveBillingPolicy,
  type BillingAccessResult,
  type BillingPolicy,
  type Organization,
  type ResolvedBillingPolicy,
} from "@dubgrid/domain";
import * as Sentry from "@/lib/sentry";

type QueryClient = { from: (table: string) => any };

export { BILLING_ACCESS_SELECT, BILLING_POLICY_OVERRIDE_SELECT };

/**
 * The organization access record the proxy and access-status both cache under
 * one key; they must select the same columns or each overwrites the other.
 */
export const ORG_ACCESS_SELECT = `suspended_at, archived_at, subscription_status, trial_ends_at, ${BILLING_ACCESS_SELECT}`;

const PLATFORM_SELECT =
  "default_trial_days, trial_grace_days, trial_reminder_days, payment_grace_days, billing_off_since, updated_at";

// The proxy and every route read the policy on each request. It is one row a
// Gridmaster changes rarely, so each process keeps it for a minute and reads
// the database directly: a Redis layer in front cost a serial round trip, then
// the database on a miss, on exactly the cold requests that are slowest. The
// saving process forgets it at once; others take up to a minute.
const MEMO_MS = 60_000;
let memo: { policy: BillingPolicy; expiresAt: number } | null = null;
// Outlives the memo so a failed read can fall back to it instead of the
// defaults, which would turn billing back on while it is off.
let lastRead: BillingPolicy | null = null;
let inFlight: Promise<BillingPolicy> | null = null;

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function policyFromRow(row: Record<string, unknown> | null): BillingPolicy {
  if (!row) return DEFAULT_BILLING_POLICY;
  return {
    trialDays: isNumber(row.default_trial_days)
      ? row.default_trial_days
      : DEFAULT_BILLING_POLICY.trialDays,
    trialGraceDays: isNumber(row.trial_grace_days)
      ? row.trial_grace_days
      : DEFAULT_BILLING_POLICY.trialGraceDays,
    trialReminderDays: isNumber(row.trial_reminder_days)
      ? row.trial_reminder_days
      : DEFAULT_BILLING_POLICY.trialReminderDays,
    paymentGraceDays: isNumber(row.payment_grace_days)
      ? row.payment_grace_days
      : DEFAULT_BILLING_POLICY.paymentGraceDays,
    billingOffSince: typeof row.billing_off_since === "string" ? row.billing_off_since : null,
  };
}

async function readPlatformRow(client: QueryClient): Promise<Record<string, unknown> | null> {
  const { data, error } = await client
    .from("platform_billing_settings")
    .select(PLATFORM_SELECT)
    .eq("id", true)
    .maybeSingle();
  if (error) throw error;
  return data as Record<string, unknown> | null;
}

/**
 * When payments were switched off, which the flag's own row dates. A failed
 * read keeps the last answer, so a blip never locks an organization.
 */
async function readPaymentsOffSince(client: QueryClient): Promise<string | null> {
  const { data, error } = await client
    .from("platform_feature_flags")
    .select("enabled, updated_at")
    .eq("key", "stripe")
    .maybeSingle();
  if (error) {
    Sentry.captureException(error, { extra: { context: "payments-switch-read" } });
    return lastRead?.paymentsOffSince ?? null;
  }
  const changedAt = typeof data?.updated_at === "string" ? data.updated_at : null;
  if (data?.enabled === false) return changedAt;
  // Payments just came back with new deadlines. Hold the old ones a moment
  // longer, since this process may still have an organization's earlier date.
  const justBack = changedAt !== null && Date.now() - Date.parse(changedAt) < MEMO_MS;
  return justBack ? (lastRead?.paymentsOffSince ?? null) : null;
}

async function readPlatformPolicy(client: QueryClient): Promise<BillingPolicy> {
  const [row, paymentsOffSince] = await Promise.all([
    readPlatformRow(client),
    readPaymentsOffSince(client),
  ]);
  return { ...policyFromRow(row), paymentsOffSince };
}

/**
 * The platform's billing defaults. A failed read reuses the last policy this
 * process read, else the built-in defaults: a database blip must never
 * silently change a grace period or turn billing back on. The fallback is not
 * memoized, so the next read retries.
 */
export async function getPlatformBillingPolicy(client: QueryClient): Promise<BillingPolicy> {
  if (memo && memo.expiresAt > Date.now()) return memo.policy;
  inFlight ??= readPlatformPolicy(client)
    .then((policy) => {
      memo = { policy, expiresAt: Date.now() + MEMO_MS };
      lastRead = policy;
      return policy;
    })
    .catch((error: unknown) => {
      Sentry.captureException(error, { extra: { context: "platform-billing-policy-read" } });
      return lastRead ?? DEFAULT_BILLING_POLICY;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** An organization's effective policy, from its row's override columns. */
export async function getOrgBillingPolicy(
  client: QueryClient,
  orgRow: Record<string, unknown> | null | undefined,
): Promise<ResolvedBillingPolicy> {
  return resolveBillingPolicy(
    await getPlatformBillingPolicy(client),
    billingPolicyOverridesFromRow(orgRow),
  );
}

export interface OrgBillingRow {
  subscription_status?: string | null;
  trial_ends_at?: string | null;
  suspended_at?: string | null;
  billing_paused_at?: string | null;
  payment_grace_started_at?: string | null;
  [column: string]: unknown;
}

/** Billing access for an organization row, using its effective policy. */
export async function evaluateOrgBillingAccess(
  client: QueryClient,
  org: OrgBillingRow | null | undefined,
  options: {
    now?: Date;
    subscriptionStatus?: string | null;
    trialEndsAt?: string | null;
    /** The platform policy, when the caller already read it alongside the row. */
    policy?: BillingPolicy;
  } = {},
): Promise<BillingAccessResult> {
  return evaluateBillingAccessWithPolicy(
    {
      subscriptionStatus: options.subscriptionStatus ?? org?.subscription_status ?? null,
      trialEndsAt: options.trialEndsAt ?? org?.trial_ends_at ?? null,
      suspendedAt: org?.suspended_at ?? null,
      billingPausedAt: org?.billing_paused_at ?? null,
      paymentGraceStartedAt: org?.payment_grace_started_at ?? null,
      now: options.now,
    },
    options.policy ?? (await getPlatformBillingPolicy(client)),
    billingPolicyOverridesFromRow(org),
  );
}

/** Billing access for a mapped organization, using its effective policy. */
export async function evaluateOrganizationAccess(
  client: QueryClient,
  org: Pick<
    Organization,
    | "subscriptionStatus"
    | "trialEndsAt"
    | "suspendedAt"
    | "billingPolicyOverrides"
    | "billingPausedAt"
    | "paymentGraceStartedAt"
  >,
): Promise<BillingAccessResult> {
  return evaluateBillingAccessWithPolicy(
    {
      subscriptionStatus: org.subscriptionStatus ?? null,
      trialEndsAt: org.trialEndsAt ?? null,
      suspendedAt: org.suspendedAt ?? null,
      billingPausedAt: org.billingPausedAt ?? null,
      paymentGraceStartedAt: org.paymentGraceStartedAt ?? null,
    },
    await getPlatformBillingPolicy(client),
    org.billingPolicyOverrides,
  );
}

/** Call after a Gridmaster changes the platform defaults or switches payments. */
export async function invalidatePlatformBillingPolicyCache(): Promise<void> {
  memo = null;
}

/** Test seam: forgets the per-process memo. */
export function resetBillingPolicyMemoForTests(): void {
  memo = null;
  lastRead = null;
  inFlight = null;
}

/** Whether billing is off for the whole platform. */
export async function isPlatformBillingOff(client: QueryClient): Promise<boolean> {
  return Boolean((await getPlatformBillingPolicy(client)).billingOffSince);
}

/**
 * Checkout and the billing portal refuse while billing is off, so nobody can
 * start paying for something the platform isn't charging for.
 */
export async function refuseWhileBillingOff(client: QueryClient): Promise<NextResponse | null> {
  if (!(await isPlatformBillingOff(client))) return null;
  return NextResponse.json({ error: "Billing is turned off." }, { status: 503 });
}
