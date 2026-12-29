import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { createHash } from "node:crypto";
import { serverEnv } from "@/lib/env.server";
import logger from "@/lib/logger";
import { withTimeoutOrThrow } from "@/lib/with-timeout";
import * as Sentry from "@/lib/sentry";

/**
 * SHA-256 of a normalized email, for use as a rate-limit key without storing
 * the raw address in Redis (matches the login route's hashing).
 */
export function hashEmail(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

const hasRedisEnv = !!serverEnv?.UPSTASH_REDIS_REST_URL && !!serverEnv?.UPSTASH_REDIS_REST_TOKEN;
/** Budget for the limiter's Redis round trip. See the call site for why. */
const RATE_LIMIT_TIMEOUT_MS = 2_000;

const isProduction = process.env.NODE_ENV === "production";

function createRedis() {
  if (!hasRedisEnv) return null;
  return Redis.fromEnv();
}

const redis = createRedis();

function createSlidingWindowLimiter(limit: number, window: `${number} ${"s" | "m" | "h"}`) {
  return redis ? new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(limit, window) }) : null;
}

/**
 * Public API rate limiter — 10 requests per 10 seconds per key (IP).
 * Returns `{ success: true }` if Redis is not configured (local dev).
 */
export const apiLimiter = createSlidingWindowLimiter(10, "10 s");

/**
 * Schedule review limiter — 60 requests per 10 seconds per user.
 * Publish/discard review dialogs may refresh repeatedly across tabs, so they
 * need more headroom than the generic protected-route limiter.
 */
export const scheduleReviewLimiter = createSlidingWindowLimiter(60, "10 s");

/**
 * Invite email rate limiter — 100 requests per hour per key (user ID).
 * Returns `{ success: true }` if Redis is not configured (local dev).
 */
export const inviteLimiter = createSlidingWindowLimiter(100, "1 h");

/** Accounts created from an invitation, per IP. Generous because a whole team joins on one Wi-Fi. */
export const inviteRegisterIpLimiter = createSlidingWindowLimiter(300, "10 m");

/** Accounts created from an invitation, per invitation token. */
export const inviteRegisterTokenLimiter = createSlidingWindowLimiter(5, "15 m");

/**
 * Demo request rate limiter — 3 requests per hour per key (IP).
 * Returns `{ success: true }` if Redis is not configured (local dev).
 */
export const demoLimiter = createSlidingWindowLimiter(3, "1 h");

/**
 * Password reset rate limiter — 5 requests per 15 minutes per key (email hash).
 * Returns `{ success: true }` if Redis is not configured (local dev).
 */
export const passwordResetLimiter = createSlidingWindowLimiter(5, "15 m");

const LOGIN_ATTEMPTS_PER_NETWORK = serverEnv?.LOGIN_EMAIL_LIMIT_PER_15_MIN ?? 15;
const LOGIN_WINDOW_SECONDS = 15 * 60;

/**
 * Login rate limiter: 15 attempts per 15 minutes for one email from one
 * network (`loginKey`), so a stranger's wrong passwords can't lock its owner
 * out (F-371).
 *
 * Env-tunable like the two limiters below it: the E2E suite logs in as the
 * same handful of seeded QA accounts from many spec files against a real
 * (non in-memory) Upstash instance, so a full run can exceed 15 logins per
 * account well before brute-force protection is the relevant concern.
 */
export const loginLimiter = createSlidingWindowLimiter(LOGIN_ATTEMPTS_PER_NETWORK, "15 m");

/**
 * One email from every network together (`loginAccountKey`), against guessing
 * spread over many. Spent only by attempts the network limit admits, so using
 * it up takes at least four networks.
 */
export const loginAccountLimiter = createSlidingWindowLimiter(
  LOGIN_ATTEMPTS_PER_NETWORK * 4,
  "15 m",
);

/**
 * The network an address belongs to. One IPv6 connection holds a whole /64, so
 * counting single addresses would hand each one a fresh limit.
 */
export function networkOf(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1]!;
  if (!ip.includes(":")) return ip;
  const [head = "", tail] = ip.toLowerCase().split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - start.length - end.length);
  const groups = [...start, ...Array<string>(zeros).fill("0"), ...end];
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

export const loginKey = (emailHash: string, ip: string) =>
  `login:email:${emailHash}:${networkOf(ip)}`;
export const loginAccountKey = (emailHash: string) => `login:account:${emailHash}`;
const loginLocksKey = (emailHash: string) => `login:locks:${emailHash}`;

/** Remembers which network was refused, so support can see the lock and clear it. */
export async function noteLoginLock(emailHash: string, ip: string): Promise<void> {
  if (!redis) return;
  const key = loginLocksKey(emailHash);
  try {
    await redis
      .multi()
      .sadd(key, networkOf(ip))
      .expire(key, 2 * LOGIN_WINDOW_SECONDS)
      .exec();
  } catch (error) {
    logger.warn({ error }, "noting a login lock failed");
  }
}

/** Whether a login limiter exists to clear (Redis is configured). */
export function loginLimiterConfigured(): boolean {
  return loginLimiter !== null;
}

/** Every limit now counting this email: each refused network's, and the account's. */
async function loginLimitsFor(emailHash: string) {
  const networks = redis ? await redis.smembers(loginLocksKey(emailHash)) : [];
  return [
    { limiter: loginAccountLimiter!, key: loginAccountKey(emailHash) },
    ...networks.map((network) => ({
      limiter: loginLimiter!,
      key: `login:email:${emailHash}:${network}`,
    })),
  ];
}

/**
 * Clears the login limits for this address and reads them back. Another warm
 * server may still refuse until its in-memory block cache ages out.
 */
export async function clearLoginLock(
  email: string,
): Promise<{ locked: boolean; resetsAt: string | null } | null> {
  if (!loginLimiter) return null;
  const emailHash = hashEmail(email);
  await withTimeoutOrThrow(
    loginLimitsFor(emailHash).then((limits) =>
      Promise.all(limits.map(({ limiter, key }) => limiter.resetUsedTokens(key))),
    ),
    RATE_LIMIT_TIMEOUT_MS,
    "login lock reset",
  );
  return readLoginLock(email);
}

/**
 * Whether a login limiter is refusing this address right now, from any
 * network. Null when no limiter runs (no Redis, or outside production), and on
 * a failed read: a support view must not fail over an advisory badge.
 */
export async function readLoginLock(
  email: string,
): Promise<{ locked: boolean; resetsAt: string | null } | null> {
  if (!loginLimiter || (!isProduction && serverEnv?.RATE_LIMIT_IN_DEV !== "1")) return null;
  try {
    const left = await withTimeoutOrThrow(
      loginLimitsFor(hashEmail(email)).then((limits) =>
        Promise.all(limits.map(({ limiter, key }) => limiter.getRemaining(key))),
      ),
      RATE_LIMIT_TIMEOUT_MS,
      "login lock read",
    );
    const resets = left.filter(({ remaining }) => remaining <= 0).map(({ reset }) => reset);
    return resets.length > 0
      ? { locked: true, resetsAt: new Date(Math.max(...resets)).toISOString() }
      : { locked: false, resetsAt: null };
  } catch (error) {
    logger.warn({ error }, "login lock read failed");
    return null;
  }
}

/**
 * A broad burst ceiling that protects shared-office users without replacing
 * per-account brute-force protection. Both values are intentionally tunable
 * so production load testing can adjust capacity without code changes.
 */
export const loginIpLimiter = createSlidingWindowLimiter(
  serverEnv?.LOGIN_IP_LIMIT_PER_MINUTE ?? 120,
  "1 m",
);

/** A global circuit breaker for auth-provider protection during sign-in spikes. */
export const loginSurgeLimiter = createSlidingWindowLimiter(
  serverEnv?.LOGIN_GLOBAL_LIMIT_PER_10_SECONDS ?? 500,
  "10 s",
);

/**
 * Cookie consent records from signed-out visitors, per IP. Generous because a
 * facility's staff often share one office address and all choose on their
 * first day.
 */
export const consentIpLimiter = createSlidingWindowLimiter(300, "10 m");

/** Cookie consent records from a signed-in person, per person. */
export const consentUserLimiter = createSlidingWindowLimiter(20, "10 m");

/**
 * The busiest signed-in routes, per person and route. Bulk work saves cells in
 * batches of up to 50, so even hundreds of saves a minute stay well under it.
 */
export const busyRouteLimiter = createSlidingWindowLimiter(1_000, "1 m");

/** Global circuit breaker for recovery-email abuse and provider protection. */
export const recoverySurgeLimiter = createSlidingWindowLimiter(100, "10 s");

/**
 * Per-TARGET-email limiter — 5 emails per hour to a single recipient, keyed by
 * `hashEmail(targetEmail)`. Layers on top of the per-actor limiters so one
 * actor can't flood a single inbox (invite/password-reset email bombing).
 */
export const emailTargetLimiter = createSlidingWindowLimiter(5, "1 h");

/**
 * How many high-impact changes one person on the DubGrid team can make in an
 * hour (`lib/platform-impact.ts`), and how often an Owner hears it was reached.
 */
export const platformImpactLimiter = createSlidingWindowLimiter(20, "1 h");
export const platformImpactAlertLimiter = createSlidingWindowLimiter(1, "1 h");

export function getRateLimitConfigStatus(): {
  configured: boolean;
  productionReady: boolean;
  message: string | null;
} {
  if (hasRedisEnv) {
    return { configured: true, productionReady: true, message: null };
  }

  if (isProduction) {
    return {
      configured: false,
      productionReady: false,
      message: "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required in production",
    };
  }

  return {
    configured: false,
    productionReady: true,
    message: "Rate limiting is disabled until Upstash Redis env vars are configured",
  };
}

type RateLimitResult = { limited: boolean; reset?: number; misconfigured?: boolean };

async function runLimiter(
  limiter: Ratelimit | null,
  check: (limiter: Ratelimit) => Promise<{ limited: boolean; reset?: number }>,
): Promise<RateLimitResult> {
  // Outside production, allow through without the round trip. This used to be
  // true only when Redis was unconfigured, so a developer who had Upstash
  // configured locally paid a full network hop on every rate-limited request —
  // most visibly on sign-in, where it was the single largest cost. Set
  // RATE_LIMIT_IN_DEV=1 to exercise the limiter locally.
  if (!isProduction && serverEnv?.RATE_LIMIT_IN_DEV !== "1") {
    return { limited: false };
  }

  if (!limiter) {
    // Fail-closed in production: missing Redis = service unavailable (not "too many requests")
    if (isProduction) {
      const message = "Rate limiter unavailable: no Redis configured in production";
      logger.error(message);
      Sentry.captureMessage(message, "error");
      return { limited: true, misconfigured: true };
    }
    return { limited: false };
  }
  try {
    // Bounded: a limiter call is a Redis round trip with no timeout of its own,
    // and this runs before anything else on public endpoints like
    // /api/validate-domain. Unbounded, a half-open connection holds the request
    // open forever and the caller's spinner never stops — a hang is worse than
    // a failure, because a failure at least reaches an error path.
    //
    // A timeout throws into the same catch as an unreachable Redis, so it
    // inherits the same policy below rather than inventing a second one.
    return await withTimeoutOrThrow(check(limiter), RATE_LIMIT_TIMEOUT_MS, "rate limiter");
  } catch (err) {
    // Redis/Upstash unreachable or too slow. Don't let it escape as a framework
    // 500 from whatever callsite invoked us (some call before their try block).
    // Fail closed in production (treat like misconfigured → 503), open in dev. (M-3)
    if (isProduction) {
      const message = "Rate limiter check failed (Redis/Upstash unreachable)";
      logger.error({ error: err }, message);
      // captureException (not captureMessage) so the real error — DNS failure vs.
      // auth failure vs. timeout — is attached instead of just a fixed string.
      // Sentry still groups these by exception type + this call site.
      Sentry.captureException(err, { extra: { context: "rate-limit-check" } });
      return { limited: true, misconfigured: true };
    }
    return { limited: false };
  }
}

/**
 * Check rate limit. In production, fails closed (blocks) when Redis is not
 * configured, signalling `misconfigured` so callers can return 503 instead of 429.
 * In development, allows through for convenience.
 */
export async function checkRateLimit(
  limiter: Ratelimit | null,
  key: string,
): Promise<RateLimitResult> {
  return runLimiter(limiter, async (active) => {
    const { success, reset } = await active.limit(key);
    return { limited: !success, reset };
  });
}

/**
 * Reads whether a limit is used up without spending any of it, failing the
 * same way as `checkRateLimit`. A shared ceiling such as `login:global` is read
 * alongside the per-source limits and spent only for a request they admit, so
 * one source the IP limit is refusing can't use the ceiling up for everyone
 * (F-208). Spending it afterwards keeps sign-in at one Redis round trip; a
 * burst inside that round trip can pass the ceiling slightly.
 */
export async function peekRateLimit(
  limiter: Ratelimit | null,
  key: string,
): Promise<RateLimitResult> {
  return runLimiter(limiter, async (active) => {
    const { remaining, reset } = await active.getRemaining(key);
    return { limited: remaining <= 0, reset };
  });
}
