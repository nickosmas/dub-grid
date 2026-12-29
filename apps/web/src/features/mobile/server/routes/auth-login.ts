import { after, NextResponse, type NextRequest } from "next/server";
import {
  MOBILE_LOGIN_SERVER_DEADLINE_MS,
  mobileAuthLoginBodySchema,
  mobileAuthLoginResponseSchema,
} from "@dubgrid/contracts";
import {
  createMobileEphemeralAuthClient,
  isValidMobileOrgSlug,
  loginMobileUser,
  MobileApiRequestError,
  normalizeMobileOrgSlug,
  startMobileOrganizationLookup,
} from "@dubgrid/mobile-api-core";
import {
  checkRateLimit,
  loginIpLimiter,
  loginAccountKey,
  loginAccountLimiter,
  loginKey,
  loginLimiter,
  loginSurgeLimiter,
  noteLoginLock,
  peekRateLimit,
} from "@/lib/rate-limit";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { getServiceClient } from "@/lib/supabase-service";
import { getPlatformBillingPolicy } from "@/lib/billing-policy";
import { RESERVED_SUBDOMAINS } from "@/lib/subdomain";
import { createMobileOptionsHandler, withMobileCors } from "./cors";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/supabase-keys";
import { API_ERRORS } from "@dubgrid/client-errors";
import { withTiming, type Timer } from "@/lib/server-timing";
import { writeSecurityAuditEvent } from "@/lib/auth/security-audit";
import { sessionHashOf } from "@/lib/auth/sign-in-completion";
import { endUserSession } from "@/lib/auth/revocation";
import { verifyAccessToken } from "@/lib/auth/verify-token";
import { resolveMobileAuthForToken } from "@/features/mobile/server";
import { buildMobileBootstrap } from "./bootstrap";

async function hashIdentifier(value: string): Promise<string> {
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(value.toLowerCase()));

  return Array.from(new Uint8Array(hashBuffer))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

export const dynamic = "force-dynamic";
const CORS_METHODS = ["POST", "OPTIONS"] as const;

export const OPTIONS = createMobileOptionsHandler(CORS_METHODS);

/**
 * The phone stops waiting after MOBILE_REQUEST_TIMEOUT_MS, but the server keeps
 * going and still creates a session (18.6 s observed under load), which then
 * lists as a signed-in device nobody used (F-78). Past the deadline, or once
 * the client has actually disconnected, the session is ended instead of
 * returned: answering with tokens nobody is waiting for is what leaves the
 * orphan.
 */
function clientHasGoneAway(req: NextRequest, startedAt: number): boolean {
  return req.signal?.aborted === true || Date.now() - startedAt >= MOBILE_LOGIN_SERVER_DEADLINE_MS;
}

/**
 * The app asks for the bootstrap the moment sign-in answers, so it is built
 * here, with the token just minted, and sent with the session: one round trip
 * and one auth pass fewer. Best effort and bounded well inside the deadline
 * above; without it the app asks as it always has.
 */
const LOGIN_BOOTSTRAP_BUDGET_MS = 3_000;

async function bootstrapForNewSession(accessToken: string, startedAt: number) {
  const remaining = MOBILE_LOGIN_SERVER_DEADLINE_MS - 2_000 - (Date.now() - startedAt);
  const budget = Math.min(LOGIN_BOOTSTRAP_BUDGET_MS, remaining);
  if (budget <= 0) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const build = resolveMobileAuthForToken(accessToken).then((auth) =>
    auth ? buildMobileBootstrap(auth) : undefined,
  );
  const outOfTime = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), budget);
  });
  try {
    return await Promise.race([build, outOfTime]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** Best effort: a login already too slow to use must not also fail on cleanup. */
async function discardSession(accessToken: string): Promise<boolean> {
  try {
    const verified = await verifyAccessToken(accessToken);
    if (!verified?.sessionId) return false;
    await endUserSession(verified.userId, verified.sessionId);
    return true;
  } catch {
    return false;
  }
}

/**
 * A refusal after the password was accepted (a Gridmaster, a non-member, a
 * locked organization) still created a session, and its tokens never reach the
 * phone, so nothing else would end it. The ephemeral client holds it in memory.
 */
async function discardRefusedSession(
  sessionClient: ReturnType<typeof createMobileEphemeralAuthClient>,
): Promise<void> {
  try {
    const { data } = await sessionClient.auth.getSession();
    if (data.session) await discardSession(data.session.access_token);
  } catch {
    // Best effort, like discardSession: the refusal is the answer either way.
  }
}

async function handlePOST(req: NextRequest, timer: Timer) {
  const startedAt = Date.now();
  const json = (body: unknown, init?: ResponseInit) =>
    withMobileCors(req, NextResponse.json(body, init), CORS_METHODS);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Couldn't sign you in. Try again." }, { status: 400 });
  }

  const parsed = mobileAuthLoginBodySchema.safeParse(body);
  const normalizedOrgSlug = parsed.success ? normalizeMobileOrgSlug(parsed.data.orgSlug) : "";

  if (!parsed.success || !isValidMobileOrgSlug(normalizedOrgSlug, RESERVED_SUBDOMAINS)) {
    return json(
      { error: "Enter a valid organization slug, email, and password." },
      { status: 400 },
    );
  }

  const serviceClient = getServiceClient();
  // Read beside the rate-limit check rather than after it; a throttled
  // sign-in never looks at it.
  const organization = startMobileOrganizationLookup(serviceClient, normalizedOrgSlug);

  const sourceIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const [emailHash, sourceHash] = await Promise.all([
    hashIdentifier(parsed.data.email),
    hashIdentifier(sourceIp),
  ]);
  const limits = await timer.time("rate_limit", () =>
    Promise.all([
      checkRateLimit(loginLimiter, loginKey(emailHash, sourceIp)),
      checkRateLimit(loginIpLimiter, `login:ip:${sourceIp}`),
      peekRateLimit(loginSurgeLimiter, "login:global"),
      peekRateLimit(loginAccountLimiter, loginAccountKey(emailHash)),
    ]),
  );

  if (limits.some((limit) => limit.misconfigured)) {
    await writeSecurityAuditEvent({
      event: "security.auth.login",
      outcome: "failed",
      reason: "service_unavailable",
      metadata: { targetHash: emailHash, sourceHash, surface: "mobile" },
    });
    return json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
  }

  const limited = limits.filter((limit) => limit.limited);
  if (limited.length > 0) {
    if (limits[0].limited) after(() => noteLoginLock(emailHash, sourceIp));
    const retryAfter = Math.max(
      1,
      ...limited.map((limit) => (limit.reset ? Math.ceil((limit.reset - Date.now()) / 1000) : 60)),
    );
    await writeSecurityAuditEvent({
      event: "security.auth.login",
      outcome: "throttled",
      reason: "rate_limited",
      metadata: { targetHash: emailHash, sourceHash, surface: "mobile" },
    });
    return json(
      {
        error: "Too many sign-in attempts. Wait a few minutes and try again.",
        retryAfter,
      },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }
  after(() =>
    Promise.all([
      checkRateLimit(loginSurgeLimiter, "login:global"),
      checkRateLimit(loginAccountLimiter, loginAccountKey(emailHash)),
    ]),
  );

  const supabaseUrl = getSupabaseUrl();
  const anonKey = getSupabasePublishableKey();
  if (!supabaseUrl || !anonKey) {
    return json({ error: "Server misconfigured" }, { status: 500 });
  }

  const sessionClient = createMobileEphemeralAuthClient(supabaseUrl, anonKey);

  try {
    const payload = await timer.time("login_flow", () =>
      loginMobileUser(
        serviceClient,
        sessionClient,
        { ...parsed.data, orgSlug: normalizedOrgSlug },
        {
          loadPlatformBillingPolicy: () => getPlatformBillingPolicy(serviceClient),
          organization,
        },
      ),
    );

    const bootstrap = payload.mfaRequired
      ? undefined
      : await timer.time("bootstrap", () =>
          bootstrapForNewSession(payload.session.accessToken, startedAt),
        );

    if (clientHasGoneAway(req, startedAt)) {
      const discarded = await discardSession(payload.session.accessToken);
      await writeSecurityAuditEvent({
        event: "security.auth.login",
        outcome: "failed",
        reason: "service_unavailable",
        actorId: payload.user.id,
        orgId: payload.organization.id,
        metadata: {
          targetHash: emailHash,
          sourceHash,
          surface: "mobile",
          clientGone: true,
          sessionDiscarded: discarded,
        },
      });
      return json(
        { error: "That took too long. Check your connection and sign in again." },
        { status: 504 },
      );
    }

    // With a second factor enrolled the password step is only challenged;
    // /api/mobile/v1/auth/sign-in-complete records the success. A success
    // carries its session so no completion call records it again. Written
    // after the response: the write never changes the answer, and the phone
    // should not wait on it.
    const sessionHash = payload.mfaRequired ? null : sessionHashOf(payload.session.accessToken);
    after(() =>
      writeSecurityAuditEvent({
        event: "security.auth.login",
        outcome: payload.mfaRequired ? "challenged" : "succeeded",
        reason: payload.mfaRequired ? "second_factor_required" : "accepted",
        actorId: payload.user.id,
        orgId: payload.organization.id,
        metadata: {
          targetHash: emailHash,
          sourceHash,
          surface: "mobile",
          ...(sessionHash ? { sessionHash } : {}),
        },
      }),
    );

    return json(
      mobileAuthLoginResponseSchema.parse(bootstrap ? { ...payload, bootstrap } : payload),
    );
  } catch (error) {
    await discardRefusedSession(sessionClient);
    if (error instanceof MobileApiRequestError) {
      await writeSecurityAuditEvent({
        event: "security.auth.login",
        outcome: error.status >= 500 ? "failed" : "rejected",
        reason:
          error.status >= 500
            ? "service_unavailable"
            : error.status === 401
              ? "invalid_credentials"
              : "policy_denied",
        metadata: { targetHash: emailHash, sourceHash, surface: "mobile" },
      });
      return json(
        {
          error: formatClientErrorMessage(error, "Couldn't sign you in. Try again."),
          ...(error.code ? { code: error.code } : {}),
          ...error.details,
        },
        { status: error.status },
      );
    }

    await writeSecurityAuditEvent({
      event: "security.auth.login",
      outcome: "failed",
      reason: "service_unavailable",
      metadata: { targetHash: emailHash, sourceHash, surface: "mobile" },
    });
    return json({ error: "Couldn't sign you in. Try again." }, { status: 503 });
  }
}

export const POST = withTiming(handlePOST);
