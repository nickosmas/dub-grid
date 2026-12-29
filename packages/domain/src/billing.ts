export const TRIAL_ADMIN_NOTICE_DAYS = 7;
export const TRIAL_GRACE_DAYS = 3;
export const DEFAULT_TRIAL_DAYS = 14;
export const PAYMENT_GRACE_DAYS = 14;

export type BillingAccessState =
  | "active"
  | "trial_pending"
  | "trialing"
  | "trial_ending_soon"
  | "trial_grace"
  | "payment_attention_required"
  | "locked"
  | "suspended"
  | "paused"
  | "billing_off";

export type BillingAccessReason =
  | "active_subscription"
  | "trial_not_started"
  | "trial_active"
  | "trial_ending_soon"
  | "trial_grace"
  | "trial_expired"
  | "payment_status"
  | "suspended"
  | "billing_paused"
  | "payment_grace_expired"
  | "billing_off";

export interface BillingAccessInput {
  subscriptionStatus?: string | null;
  trialEndsAt?: string | null;
  suspendedAt?: string | null;
  /** Set while a Gridmaster holds the organization's billing; see `paused`. */
  billingPausedAt?: string | null;
  /** When the organization first needed payment attention; none never locks. */
  paymentGraceStartedAt?: string | null;
  /** Set while billing is off for the whole platform; see `billing_off`. */
  billingOffSince?: string | null;
  /**
   * Set while nobody can pay because DubGrid has payments switched off. A
   * deadline that passes meanwhile locks nobody; one that had passed stands.
   */
  paymentsOffSince?: string | null;
  now?: Date;
  trialGraceDays?: number;
  paymentGraceDays?: number;
  trialAdminNoticeDays?: number;
}

export interface BillingAccessResult {
  state: BillingAccessState;
  reason: BillingAccessReason;
  isLocked: boolean;
  shouldNotifyAdmins: boolean;
  daysUntilTrialEnd: number | null;
  trialGraceEndsAt: string | null;
  /** When a payment-attention organization locks, if its grace has a start. */
  paymentGraceEndsAt?: string | null;
}

const ENDED_SUBSCRIPTION_STATUSES = new Set(["canceled", "incomplete_expired"]);

/**
 * Whether a Stripe subscription still exists to manage. An ended one can't be
 * revived from Stripe's billing portal, so the organization subscribes anew.
 */
export function isLiveSubscriptionStatus(status: string | null | undefined): boolean {
  return Boolean(status) && !ENDED_SUBSCRIPTION_STATUSES.has(status as string);
}

/** The stored status for a trial a Gridmaster ended with no grace period. */
export const TRIAL_EXPIRED_STATUS = "trial_expired";

/**
 * Stored statuses that lock at once, unless the subscription ended while nobody
 * could pay: a payment grace start is then recorded and counts down first.
 */
export const LOCKING_SUBSCRIPTION_STATUSES = ["canceled", "incomplete_expired", "unpaid"] as const;
const LOCKED_STATUSES = new Set<string>(LOCKING_SUBSCRIPTION_STATUSES);

export function locksSubscription(status: string | null | undefined): boolean {
  return Boolean(status) && LOCKED_STATUSES.has(status as string);
}

/** Stored statuses that ask for payment; each starts the payment grace. */
export const PAYMENT_ATTENTION_STATUSES = ["incomplete", "past_due", "paused"] as const;
const PAYMENT_ATTENTION = new Set<string>(PAYMENT_ATTENTION_STATUSES);

/** Whether a stored status asks for payment, which starts the payment grace. */
export function needsPaymentAttention(status: string | null | undefined): boolean {
  return Boolean(status) && PAYMENT_ATTENTION.has(status as string);
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

function daysUntil(from: Date, to: Date): number {
  return Math.ceil((to.getTime() - from.getTime()) / 86_400_000);
}

/** Whether a deadline can't lock anyone, since paying by it was impossible. */
export function deadlineHeldByPaymentsOff(
  deadline: Date,
  paymentsOffSince: string | null | undefined,
): boolean {
  const offSince = parseDate(paymentsOffSince);
  return offSince !== null && deadline.getTime() > offSince.getTime();
}

/** Days to pay after payments return, for a deadline the outage reached. */
export const PAYMENTS_RETURN_DAYS = 7;

/**
 * Where a lock's deadline moves when payments come back on: a full
 * `PAYMENTS_RETURN_DAYS` from now, or null when it stands. One that had passed
 * before payments went off stands, and so does one that is further away.
 */
export function deadlineWhenPaymentsReturn(
  deadline: Date,
  paymentsOffSince: string,
  now: Date,
): Date | null {
  if (!deadlineHeldByPaymentsOff(deadline, paymentsOffSince)) return null;
  const earliest = addDays(now, PAYMENTS_RETURN_DAYS);
  return deadline.getTime() < earliest.getTime() ? earliest : null;
}

export interface EndedSubscriptionGraceInput {
  /** When Stripe ended it; null for one it only marked unpaid. */
  endedAt?: string | null;
  /** The start already recorded, for an organization that was past due. */
  paymentGraceStartedAt?: string | null;
  paymentsOffSince?: string | null;
  paymentGraceDays: number;
  now?: Date;
}

/**
 * The payment grace start to record when a subscription ends, so that one
 * ending while nobody can pay leaves `PAYMENTS_RETURN_DAYS` to subscribe again.
 * Null locks the organization at once, as it does whenever payments work.
 */
export function endedSubscriptionGraceStart(input: EndedSubscriptionGraceInput): string | null {
  const now = input.now ?? new Date();
  const heldByOutage = (deadline: Date) =>
    deadlineHeldByPaymentsOff(deadline, input.paymentsOffSince);
  if (!heldByOutage(parseDate(input.endedAt) ?? now)) return null;

  const start = addDays(now, PAYMENTS_RETURN_DAYS - input.paymentGraceDays);
  const recorded = parseDate(input.paymentGraceStartedAt);
  if (!recorded) return start.toISOString();
  // A payment deadline that had passed before the outage had locked it already.
  if (!heldByOutage(addDays(recorded, input.paymentGraceDays))) return null;
  return (recorded > start ? recorded : start).toISOString();
}

export function evaluateOrganizationBillingAccess(input: BillingAccessInput): BillingAccessResult {
  const now = input.now ?? new Date();
  const status = input.subscriptionStatus ?? null;
  const trialEndsAt = parseDate(input.trialEndsAt);
  const graceDays = input.trialGraceDays ?? TRIAL_GRACE_DAYS;
  const noticeDays = input.trialAdminNoticeDays ?? TRIAL_ADMIN_NOTICE_DAYS;

  if (input.suspendedAt) {
    return {
      state: "suspended",
      reason: "suspended",
      isLocked: true,
      shouldNotifyAdmins: true,
      daysUntilTrialEnd: trialEndsAt ? daysUntil(now, trialEndsAt) : null,
      trialGraceEndsAt: trialEndsAt ? addDays(trialEndsAt, graceDays).toISOString() : null,
    };
  }

  // With billing off for the platform nothing locks for billing and the trial
  // clock stands still, so the days left stay where they were when it went off.
  const billingOffSince = parseDate(input.billingOffSince);
  if (billingOffSince) {
    return {
      state: "billing_off",
      reason: "billing_off",
      isLocked: false,
      shouldNotifyAdmins: false,
      daysUntilTrialEnd: trialEndsAt ? daysUntil(billingOffSince, trialEndsAt) : null,
      trialGraceEndsAt: null,
    };
  }

  // Stored only by a Gridmaster expiring a trial early; Stripe never sends it.
  if (status === TRIAL_EXPIRED_STATUS) {
    return {
      state: "locked",
      reason: "trial_expired",
      isLocked: true,
      shouldNotifyAdmins: true,
      daysUntilTrialEnd: trialEndsAt ? daysUntil(now, trialEndsAt) : null,
      trialGraceEndsAt: null,
    };
  }

  // Stripe keeps retrying the payment; DubGrid decides when access stops, and
  // only from a recorded start, so a missing one never locks a late payment.
  const graceStartedAt = parseDate(input.paymentGraceStartedAt);
  const paymentGraceEndsAt = graceStartedAt
    ? addDays(graceStartedAt, input.paymentGraceDays ?? PAYMENT_GRACE_DAYS)
    : null;
  const held =
    paymentGraceEndsAt !== null &&
    deadlineHeldByPaymentsOff(paymentGraceEndsAt, input.paymentsOffSince);
  const overdue =
    !held && paymentGraceEndsAt !== null && now.getTime() >= paymentGraceEndsAt.getTime();

  if (locksSubscription(status) && (paymentGraceEndsAt === null || overdue)) {
    return {
      state: "locked",
      reason: "payment_status",
      isLocked: true,
      shouldNotifyAdmins: true,
      daysUntilTrialEnd: trialEndsAt ? daysUntil(now, trialEndsAt) : null,
      trialGraceEndsAt: trialEndsAt ? addDays(trialEndsAt, graceDays).toISOString() : null,
    };
  }

  // A hold keeps access open and stops the trial clock, so the days left stay
  // where they were at the pause. It never reopens a hard-locked organization.
  const pausedAt = parseDate(input.billingPausedAt);
  if (pausedAt) {
    return {
      state: "paused",
      reason: "billing_paused",
      isLocked: false,
      shouldNotifyAdmins: false,
      daysUntilTrialEnd: trialEndsAt ? daysUntil(pausedAt, trialEndsAt) : null,
      trialGraceEndsAt: null,
    };
  }

  if (status === "active") {
    return {
      state: "active",
      reason: "active_subscription",
      isLocked: false,
      shouldNotifyAdmins: false,
      daysUntilTrialEnd: null,
      trialGraceEndsAt: null,
    };
  }

  if (needsPaymentAttention(status) || locksSubscription(status)) {
    return {
      state: overdue ? "locked" : "payment_attention_required",
      reason: overdue ? "payment_grace_expired" : "payment_status",
      isLocked: overdue,
      shouldNotifyAdmins: true,
      daysUntilTrialEnd: trialEndsAt ? daysUntil(now, trialEndsAt) : null,
      trialGraceEndsAt: trialEndsAt ? addDays(trialEndsAt, graceDays).toISOString() : null,
      paymentGraceEndsAt: held ? null : (paymentGraceEndsAt?.toISOString() ?? null),
    };
  }

  if (status === "trialing" || !status) {
    if (!trialEndsAt) {
      // Trialing with no end date = the trial clock has not started yet. It
      // starts when the first super_admin signs in (custom_access_token_hook).
      // Not locked, but non-super-admins are gated until it starts (middleware).
      return {
        state: "trial_pending",
        reason: "trial_not_started",
        isLocked: false,
        shouldNotifyAdmins: false,
        daysUntilTrialEnd: null,
        trialGraceEndsAt: null,
      };
    }

    const trialDaysRemaining = daysUntil(now, trialEndsAt);
    if (now.getTime() < trialEndsAt.getTime()) {
      const shouldNotifyAdmins = trialDaysRemaining <= noticeDays;
      return {
        state: shouldNotifyAdmins ? "trial_ending_soon" : "trialing",
        reason: shouldNotifyAdmins ? "trial_ending_soon" : "trial_active",
        isLocked: false,
        shouldNotifyAdmins,
        daysUntilTrialEnd: trialDaysRemaining,
        trialGraceEndsAt: addDays(trialEndsAt, graceDays).toISOString(),
      };
    }

    const graceEndsAt = addDays(trialEndsAt, graceDays);
    const held = deadlineHeldByPaymentsOff(graceEndsAt, input.paymentsOffSince);
    if (held || now.getTime() < graceEndsAt.getTime()) {
      return {
        state: "trial_grace",
        reason: "trial_grace",
        isLocked: false,
        shouldNotifyAdmins: true,
        daysUntilTrialEnd: trialDaysRemaining,
        // Held open, it has no day it locks on.
        trialGraceEndsAt: held ? null : graceEndsAt.toISOString(),
      };
    }

    return {
      state: "locked",
      reason: "trial_expired",
      isLocked: true,
      shouldNotifyAdmins: true,
      daysUntilTrialEnd: trialDaysRemaining,
      trialGraceEndsAt: graceEndsAt.toISOString(),
    };
  }

  return {
    state: "payment_attention_required",
    reason: "payment_status",
    isLocked: false,
    shouldNotifyAdmins: true,
    daysUntilTrialEnd: trialEndsAt ? daysUntil(now, trialEndsAt) : null,
    trialGraceEndsAt: trialEndsAt ? addDays(trialEndsAt, graceDays).toISOString() : null,
  };
}

/**
 * The status to show for an organization. Stripe leaves a lapsed trial on
 * `trialing`, so a trial whose end date has passed reads as its grace period
 * or as expired, and one whose clock has not started reads as pending.
 */
export function effectiveBillingStatus(
  status: string | null | undefined,
  trialEndsAt: string | null | undefined,
  now: Date = new Date(),
  trialGraceDays?: number,
): string | null {
  const stored = status ?? null;
  if (stored !== null && stored !== "trialing") return stored;
  if (!trialEndsAt) return stored === "trialing" ? "trial_pending" : null;

  const { reason } = evaluateOrganizationBillingAccess({
    subscriptionStatus: stored,
    trialEndsAt,
    now,
    trialGraceDays,
  });
  if (reason === "trial_grace") return "trial_grace";
  if (reason === "trial_expired") return "trial_expired";
  return "trialing";
}

/** The display status for a held organization that isn't otherwise locked. */
export const BILLING_PAUSED_STATUS = "billing_paused";

/**
 * `effectiveBillingStatus` with the billing hold applied: a paused organization
 * reads as paused unless its status locks it anyway.
 */
export function displayBillingStatus(
  status: string | null | undefined,
  trialEndsAt: string | null | undefined,
  options: { now?: Date; trialGraceDays?: number; billingPausedAt?: string | null } = {},
): string | null {
  const stored = status ?? null;
  const hardLocked =
    stored !== null && (LOCKED_STATUSES.has(stored) || stored === TRIAL_EXPIRED_STATUS);
  if (options.billingPausedAt && !hardLocked) return BILLING_PAUSED_STATUS;
  return effectiveBillingStatus(stored, trialEndsAt, options.now, options.trialGraceDays);
}

export interface TrialControlInput {
  status: string | null | undefined;
  trialEndsAt: string | null | undefined;
  hasStripeSubscription: boolean;
  /** A paused organization's trial isn't running, so it can't be changed. */
  billingPausedAt?: string | null;
  now?: Date;
}

export interface TrialControls {
  /** Set the days left, which also reopens an ended or expired trial. */
  change: boolean;
  /** End the trial now; the grace period still applies. */
  end: boolean;
  /** Lock the organization now with no grace period. */
  expire: boolean;
  /** Why the controls are off, when none of them apply. */
  reason: string | null;
}

/**
 * Which trial actions a Gridmaster may take. The server enforces the same
 * answer, so a paying organization can never be put back on a trial and an
 * organization billed through Stripe never has its trial ended from here.
 */
export function trialControls(input: TrialControlInput): TrialControls {
  if (input.billingPausedAt) {
    return {
      change: false,
      end: false,
      expire: false,
      reason: "Billing is paused. Resume it to change the trial.",
    };
  }
  const status = input.status ?? null;
  if (status !== null && status !== "trialing" && status !== TRIAL_EXPIRED_STATUS) {
    return {
      change: false,
      end: false,
      expire: false,
      reason: "This organization isn't on a trial.",
    };
  }
  if (status === TRIAL_EXPIRED_STATUS) {
    return { change: true, end: false, expire: false, reason: null };
  }
  if (input.hasStripeSubscription) {
    return {
      change: true,
      end: false,
      expire: false,
      reason: "Stripe bills this trial. Cancel the subscription to end it.",
    };
  }
  const now = input.now ?? new Date();
  const endsAt = input.trialEndsAt ? new Date(input.trialEndsAt).getTime() : null;
  const running = endsAt === null || endsAt > now.getTime();
  return { change: true, end: running, expire: true, reason: null };
}

export interface BillingActionGate {
  allowed: boolean;
  /** Why the action is off; null when it applies. */
  reason: string | null;
}

export interface BillingHoldInput {
  status: string | null | undefined;
  trialEndsAt: string | null | undefined;
  suspendedAt?: string | null;
  billingPausedAt?: string | null;
  paymentGraceStartedAt?: string | null;
  trialGraceDays?: number;
  paymentGraceDays?: number;
  now?: Date;
}

export interface BillingHoldControls {
  pause: BillingActionGate;
  resume: BillingActionGate;
  extendGrace: BillingActionGate;
}

function gate(reason: string | null): BillingActionGate {
  return { allowed: reason === null, reason };
}

/**
 * Which hold and grace actions a Gridmaster may take. The server enforces the
 * same answer. A pause keeps access open, so it only applies to an
 * organization that is open now; grace only extends a trial that has ended.
 */
export function billingHoldControls(input: BillingHoldInput): BillingHoldControls {
  const now = input.now ?? new Date();
  const status = input.status ?? null;
  const paused = Boolean(input.billingPausedAt);
  const access = evaluateOrganizationBillingAccess({
    subscriptionStatus: status,
    trialEndsAt: input.trialEndsAt,
    suspendedAt: input.suspendedAt,
    paymentGraceStartedAt: input.paymentGraceStartedAt,
    trialGraceDays: input.trialGraceDays,
    paymentGraceDays: input.paymentGraceDays,
    now,
  });

  const pauseReason = paused
    ? "Billing is already paused."
    : access.state === "suspended"
      ? "This organization is suspended."
      : access.isLocked
        ? "This organization is locked. Reopen it before pausing billing."
        : null;

  const trialEndsAt = input.trialEndsAt ? Date.parse(input.trialEndsAt) : null;
  const graceReason = paused
    ? "Billing is paused, so the trial isn't counting down."
    : input.suspendedAt
      ? "This organization is suspended."
      : status === TRIAL_EXPIRED_STATUS
        ? "The trial was expired with no grace period. Change the trial to reopen it."
        : status !== null && status !== "trialing"
          ? "This organization isn't on a trial."
          : trialEndsAt === null || trialEndsAt > now.getTime()
            ? "The trial hasn't ended yet."
            : null;

  return {
    pause: gate(pauseReason),
    resume: gate(paused ? null : "Billing isn't paused."),
    extendGrace: gate(graceReason),
  };
}

export interface ResumeTrialInput {
  status: string | null | undefined;
  trialEndsAt: string | null | undefined;
  trialStartedAt: string | null | undefined;
  billingPausedAt: string;
  now?: Date;
}

/**
 * The trial end after a resume, moved later by the time the trial spent
 * paused, or null when there is no trial to move. A trial that started during
 * the pause only gives back the time since it started.
 */
export function resumedTrialEndsAt(input: ResumeTrialInput): string | null {
  const status = input.status ?? null;
  if (status !== null && status !== "trialing") return null;
  const trialEndsAt = parseDate(input.trialEndsAt);
  const pausedAt = parseDate(input.billingPausedAt);
  if (!trialEndsAt || !pausedAt) return null;
  const startedAt = parseDate(input.trialStartedAt);
  const heldFrom = startedAt && startedAt > pausedAt ? startedAt : pausedAt;
  const now = input.now ?? new Date();
  const held = Math.max(0, now.getTime() - heldFrom.getTime());
  return new Date(trialEndsAt.getTime() + held).toISOString();
}

/** Stripe Checkout refuses a trial that ends less than 48 hours ahead. */
export const CHECKOUT_TRIAL_MIN_MS = 48 * 3_600_000;
// A checkout started right at the limit would be refused on clock skew alone.
const CHECKOUT_TRIAL_MARGIN_MS = 10 * 60_000;

export interface CheckoutTrialInput {
  status: string | null | undefined;
  trialEndsAt: string | null | undefined;
  billingPausedAt?: string | null;
  now?: Date;
}

/**
 * The Unix time a subscription started now first charges, as Stripe's
 * `trial_end`: the organization's own trial end, so subscribing keeps the
 * days left. Null charges at once: no trial is running, it is paused, or less
 * of it is left than Stripe Checkout accepts.
 */
export function checkoutTrialEnd(input: CheckoutTrialInput): number | null {
  const status = input.status ?? null;
  if (status !== null && status !== "trialing") return null;
  if (input.billingPausedAt) return null;
  const endsAt = parseDate(input.trialEndsAt);
  if (!endsAt) return null;
  const now = input.now ?? new Date();
  if (endsAt.getTime() - now.getTime() < CHECKOUT_TRIAL_MIN_MS + CHECKOUT_TRIAL_MARGIN_MS) {
    return null;
  }
  // Rounded up so Stripe's trial never ends before DubGrid's.
  return Math.ceil(endsAt.getTime() / 1000);
}
