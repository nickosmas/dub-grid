import { after, NextRequest, NextResponse } from "next/server";
import { decodeJwt } from "jose";
import { z } from "zod";
import { platformAccessFromClaims } from "@dubgrid/authz";
import {
  ACCOUNT_DISABLED_CODE,
  ACCOUNT_DISABLED_MESSAGE,
  ACCOUNT_SUSPENDED_CODE,
  ACCOUNT_SUSPENDED_MESSAGE,
  isAccountDisabledMessage,
  isAccountSuspendedMessage,
  suspendedUntilFromMessage,
} from "@dubgrid/domain";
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
import { retryAfterSeconds } from "@/lib/retry-after";
import { validateCsrfOrigin } from "@/lib/csrf";
import { createAnonClient, createTokenScopedClient } from "@/lib/api-auth";
import { isPlatformTeamAccount } from "@/lib/platform-team";
import { getServiceClient } from "@/lib/supabase-service";
import { SANDBOX_COOKIE_NAME } from "@/lib/sandbox-cookie";
import { deleteEndedSessionSandboxes } from "@/features/test-sandbox/server";
import { parseHost } from "@/lib/subdomain";
import { fetchTermsAcceptanceStatus } from "@/features/account/server";
import { lookupOrgBySlug } from "@/lib/org-lookup";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { Timer } from "@/lib/server-timing";
import { API_ERRORS } from "@dubgrid/client-errors";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/supabase-keys";
import {
  GRIDMASTER_POST_LOGIN_DESTINATION,
  POST_LOGIN_DESTINATION,
} from "@/lib/auth/integrity-contract";
import {
  writeSecurityAuditEvent,
  type SecurityEventOutcome,
  type SecurityEventReason,
} from "@/lib/auth/security-audit";
import { endUserSession } from "@/lib/auth/revocation";
import { hashSessionId } from "@/lib/auth/sign-in-completion";
import { authCookiesForSession, type SessionCookie } from "@/lib/auth/session-cookies";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

interface SessionTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
}

type OrchestrationOutcome =
  | {
      ok: true;
      session: SessionTokens;
      destination: string | null;
      /**
       * The session was re-scoped to a different organization during this
       * request. The client must drop its query cache and hard-navigate, and
       * the response must clear any sandbox cookie.
       */
      didSwitchOrg: boolean;
      /** Null when the browser has to set the session itself. */
      sessionCookies: SessionCookie[] | null;
    }
  | Refusal;

/** A sign-in refused after the password was accepted, and what to record. */
type Refusal = {
  ok: false;
  status: number;
  code: string;
  error: string;
  outcome: Extract<SecurityEventOutcome, "rejected" | "failed">;
  reason: SecurityEventReason;
  orgId: string | null;
  suspendedUntil?: string;
};

/** Returned when the user cannot access the organization named by the host. */
const ORG_ACCESS_DENIED_CODE = "ORG_ACCESS_DENIED";
const ORG_SUSPENDED_CODE = "ORG_SUSPENDED";
const ORG_DELETED_CODE = "ORG_DELETED";
const GRIDMASTER_PORTAL_REQUIRED_CODE = "GRIDMASTER_PORTAL_REQUIRED";
const GRIDMASTER_PORTAL_REQUIRED_MESSAGE =
  "Gridmaster accounts must sign in through the Gridmaster Portal before impersonating an organization.";

/** The Owner or anyone on the DubGrid team: they sign in at the portal only. */
async function isGridmasterAccount(
  userId: string,
  claims: ReturnType<typeof decodeJwt>,
): Promise<boolean> {
  if (platformAccessFromClaims(claims).length > 0) return true;
  // A present non-gridmaster claim came from the same access-token hook and is
  // already authoritative for this session. Avoid an extra profile lookup on
  // the normal organization-login path.
  if (typeof claims.platform_role === "string") return false;

  // A newly issued token can occasionally predate the custom access-token
  // hook. Check the authoritative profile so that stale claims cannot let a
  // Gridmaster enter an organization login flow before the token is refreshed.
  return isPlatformTeamAccount(getServiceClient(), userId);
}

/**
 * Re-scope a newly-created session to the organization encoded in the request
 * host. `switch_org` is the authorization boundary: it verifies that the
 * signed-in person has a live membership before the refreshed token is issued.
 */
async function switchSessionToHostOrganization(
  session: SessionTokens,
  hostSlug: string,
): Promise<{ ok: true; session: SessionTokens; claims: ReturnType<typeof decodeJwt> } | Refusal> {
  // Reuses the same 24h Redis-cached lookup app/login/page.tsx already ran for
  // this host moments earlier server-side, instead of a fresh DB round trip.
  const orgLookup = await lookupOrgBySlug(hostSlug);
  // A closed organization gets its own code so the sign-in page can say so;
  // switch_org would refuse it too, but only as a generic denial (F-87).
  if (orgLookup.status === "archived") {
    return {
      ok: false,
      status: 403,
      code: ORG_DELETED_CODE,
      error: "This organization has been deleted.",
      outcome: "rejected",
      reason: "organization_unavailable",
      orgId: null,
    };
  }
  // An outage is not a refusal: it is recorded as a failure, not as an
  // organization that does not exist.
  if (orgLookup.status === "error" || orgLookup.status === "unconfigured") {
    return {
      ok: false,
      status: 403,
      code: ORG_ACCESS_DENIED_CODE,
      error: "Your account isn't part of this organization.",
      outcome: "failed",
      reason: "service_unavailable",
      orgId: null,
    };
  }
  if (orgLookup.status !== "found") {
    return {
      ok: false,
      status: 403,
      code: ORG_ACCESS_DENIED_CODE,
      error: "Your account isn't part of this organization.",
      outcome: "rejected",
      reason: "organization_unavailable",
      orgId: null,
    };
  }
  if (orgLookup.org.suspendedAt) {
    return {
      ok: false,
      status: 403,
      code: ORG_SUSPENDED_CODE,
      error: "This organization is suspended.",
      outcome: "rejected",
      reason: "organization_unavailable",
      // Membership is unknown here, and an organization's log must not show
      // a sign-in by someone who is not its member.
      orgId: null,
    };
  }

  const client = createTokenScopedClient(session.access_token);
  const { error: switchError } = await client.rpc("switch_org", {
    target_org_id: orgLookup.org.id,
  });
  if (isAccountSuspendedMessage(switchError?.message)) {
    const suspendedUntil = suspendedUntilFromMessage(switchError?.message);
    return {
      ok: false,
      status: 403,
      code: ACCOUNT_SUSPENDED_CODE,
      error: ACCOUNT_SUSPENDED_MESSAGE,
      outcome: "rejected",
      reason: "account_suspended",
      orgId: orgLookup.org.id,
      ...(suspendedUntil ? { suspendedUntil } : {}),
    };
  }
  if (switchError) {
    return {
      ok: false,
      status: 403,
      code: ORG_ACCESS_DENIED_CODE,
      error: "Your account isn't part of this organization.",
      outcome: "rejected",
      reason: "organization_access_denied",
      // Not a member, so this organization's log must not carry the row.
      orgId: null,
    };
  }

  const { data, error } = await client.auth.refreshSession({
    refresh_token: session.refresh_token,
  });
  if (error || !data.session) {
    return {
      ok: false,
      status: 401,
      code: "SESSION_REFRESH_FAILED",
      error: "Couldn't verify your session. Sign in again.",
      outcome: "failed",
      reason: "service_unavailable",
      orgId: orgLookup.org.id,
    };
  }

  const next: SessionTokens = {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_in: data.session.expires_in,
    token_type: data.session.token_type,
  };
  return { ok: true, session: next, claims: decodeJwt(next.access_token) };
}

/**
 * Whether the organization at this address has suspended them. A two-factor
 * sign-in stops at the code, before any switch would refuse them, so this answers
 * first rather than asking for a code that can't get them in.
 */
async function suspendedFromHostOrganization(
  userId: string,
  hostSlug: string,
): Promise<Refusal | null> {
  const orgLookup = await lookupOrgBySlug(hostSlug);
  if (orgLookup.status !== "found") return null;
  const { data: employee } = await getServiceClient()
    .from("employees")
    .select("suspended_at, suspended_until")
    .eq("user_id", userId)
    .eq("org_id", orgLookup.org.id)
    .maybeSingle();
  if (employee?.suspended_at == null) return null;
  return {
    ok: false,
    status: 403,
    code: ACCOUNT_SUSPENDED_CODE,
    error: ACCOUNT_SUSPENDED_MESSAGE,
    outcome: "rejected",
    reason: "account_suspended",
    orgId: orgLookup.org.id,
    ...(employee.suspended_until ? { suspendedUntil: employee.suspended_until as string } : {}),
  };
}

/**
 * The suspension at the address being signed in to, for a sign-in the token
 * hook refused before any session existed. Read only after the password was
 * accepted; matched on the staff row's email, which follows the login email
 * (022). Null when that organization hasn't suspended them or couldn't be read.
 */
async function hostSuspensionByEmail(
  email: string,
  hostSlug: string,
): Promise<{ until: string | null } | null> {
  try {
    const orgLookup = await lookupOrgBySlug(hostSlug);
    if (orgLookup.status !== "found") return null;
    const { data, error } = await getServiceClient()
      .from("employees")
      .select("email, suspended_until")
      .eq("org_id", orgLookup.org.id)
      .not("user_id", "is", null)
      .not("suspended_at", "is", null);
    if (error) return null;
    const wanted = email.trim().toLowerCase();
    const row = ((data ?? []) as { email: string | null; suspended_until: string | null }[]).find(
      (candidate) => (candidate.email ?? "").trim().toLowerCase() === wanted,
    );
    return row ? { until: row.suspended_until } : null;
  } catch {
    // The hook's own date still answers.
    return null;
  }
}

async function refreshGridmasterSession(
  session: SessionTokens,
): Promise<{ ok: true; session: SessionTokens } | Refusal> {
  const client = createTokenScopedClient(session.access_token);
  const { data, error } = await client.auth.refreshSession({
    refresh_token: session.refresh_token,
  });
  if (error || !data.session) {
    return {
      ok: false,
      status: 401,
      code: "SESSION_REFRESH_FAILED",
      error: "Couldn't verify your session. Sign in again.",
      outcome: "failed",
      reason: "service_unavailable",
      orgId: null,
    };
  }
  return {
    ok: true,
    session: {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_in: data.session.expires_in,
      token_type: data.session.token_type,
    },
  };
}

/**
 * Everything that has to happen between a correct password and a usable
 * dashboard: host-selected organization context, trial activation, sandbox
 * teardown, the terms check, and the session cookies.
 *
 * All of it is server-side.
 * Only runs for the non-MFA path: MFA-required responses return before this
 * is called, so no trial-activation side effect can fire on a password check
 * alone before the second factor is verified.
 */
async function orchestratePostSignIn(
  initialSession: SessionTokens,
  claims: ReturnType<typeof decodeJwt>,
  req: NextRequest,
  isGridmaster: boolean,
): Promise<OrchestrationOutcome> {
  let session = initialSession;
  let effectiveClaims = claims;
  let didSwitchOrg = false;
  // The terms check needs only the person, so it runs while the session is
  // re-scoped. A refused sign-in discards it; the handler keeps that rejection
  // from going unhandled, and allSettled below still sees it.
  const termsCheck = fetchTermsAcceptanceStatus(claims.sub as string);
  termsCheck.catch(() => {});
  // Kicked off (not awaited) inside the non-gridmaster branch below when
  // applicable, then run concurrently with the terms-check — neither
  // depends on the other's result, and both are already best-effort.
  let trialPromise: Promise<unknown> = Promise.resolve();

  if (isGridmaster) {
    // The token predates the access-token hook (isGridmasterAccount fell back
    // to the profile): refresh once so the hook stamps platform_role before we
    // navigate. A token that already carries it needs no second mint.
    if (platformAccessFromClaims(claims).length === 0) {
      const refreshed = await refreshGridmasterSession(session);
      if (!refreshed.ok) return refreshed;
      session = refreshed.session;
    }
  } else {
    const hostSlug = parseHost(req.headers.get("host") ?? "").subdomain;
    const userSlug = typeof claims.org_slug === "string" ? claims.org_slug : null;

    if (hostSlug && userSlug !== hostSlug) {
      const switched = await switchSessionToHostOrganization(session, hostSlug);
      if (!switched.ok) return switched;
      session = switched.session;
      effectiveClaims = switched.claims;
      didSwitchOrg = true;
    }

    // First super_admin login starts this org's trial. Idempotent and
    // self-gated server-side, so safe to fire whenever a super_admin signs
    // in. Non-fatal: never blocks sign-in on failure.
    const signedInOrgId =
      typeof effectiveClaims.org_id === "string" ? effectiveClaims.org_id : null;
    if (signedInOrgId && effectiveClaims.org_role === "super_admin") {
      trialPromise = (async () => {
        try {
          await createTokenScopedClient(session.access_token).rpc("start_trial_for_org", {
            p_org_id: signedInOrgId,
          });
        } catch {
          // Non-fatal: never block sign-in on trial activation.
        }
      })();
    }
  }

  // A sign-in never resumes a sandbox: the response clears the cookie, and a
  // sandbox opens only for the session that created it. Sandboxes whose
  // session has ended are removed here; one still open in another live
  // session stays, and entering a new one asks before replacing it.
  const sandboxTeardown = (async () => {
    try {
      await deleteEndedSessionSandboxes(getServiceClient(), claims.sub as string);
    } catch {
      // Non-fatal: never block sign-in on sandbox teardown.
    }
  })();

  const home = isGridmaster ? GRIDMASTER_POST_LOGIN_DESTINATION : POST_LOGIN_DESTINATION;
  let destination: string = home;
  const [, , termsResult, cookiesResult] = await Promise.allSettled([
    trialPromise,
    sandboxTeardown,
    termsCheck,
    authCookiesForSession(req, session),
  ]);
  // Best-effort: a rejection here means the user lands on the destination
  // without a ToS check this turn. They'll be re-checked next sign-in.
  if (termsResult.status === "fulfilled" && !termsResult.value.acceptedCurrentTerms) {
    destination = `/accept-terms?next=${encodeURIComponent(home)}`;
  }

  const sessionCookies = cookiesResult.status === "fulfilled" ? cookiesResult.value : null;
  return { ok: true, session, destination, didSwitchOrg, sessionCookies };
}

/**
 * Records a sign-in refused after the password was accepted, and ends the Auth
 * session that password just created: its tokens never reach the browser, so
 * nothing else would end it. Ending it is best-effort and never changes the
 * response.
 */
async function refuseSignIn(input: {
  userId: string;
  sessionId: string | null;
  refusal: Pick<Refusal, "outcome" | "reason" | "orgId">;
  emailHash: string;
}): Promise<void> {
  await writeSecurityAuditEvent({
    event: "security.auth.login",
    outcome: input.refusal.outcome,
    reason: input.refusal.reason,
    actorId: input.userId,
    orgId: input.refusal.orgId,
    metadata: { targetHash: input.emailHash, surface: "web" },
  });
  if (!input.sessionId) return;
  try {
    await endUserSession(input.userId, input.sessionId);
  } catch (error) {
    logger.error({ error, userId: input.userId }, "Ending a refused sign-in's session failed");
  }
}

/**
 * POST /api/auth/login
 * Server-side login wrapper with brute-force protection. Also orchestrates
 * trial activation and the terms-check server-side for the non-MFA path so
 * the browser gets final tokens and a destination in one round trip.
 * Rate-limits by SHA-256 hash of email (never stores raw email in Redis).
 */
export async function POST(req: NextRequest) {
  const timer = new Timer();
  // ── CSRF: validate Origin header ──────────────────────────────────
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  // ── Input validation ──────────────────────────────────────────────
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  const { email, password } = parsed.data;

  // ── Rate limit by hashed email ────────────────────────────────────
  // Hash the email so we never store raw PII in Redis
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(email.toLowerCase()));
  const emailHash = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const limits = await timer.time("ratelimit", () =>
    Promise.all([
      checkRateLimit(loginLimiter, loginKey(emailHash, clientIp)),
      checkRateLimit(loginIpLimiter, `login:ip:${clientIp}`),
      peekRateLimit(loginSurgeLimiter, "login:global"),
      peekRateLimit(loginAccountLimiter, loginAccountKey(emailHash)),
    ]),
  );

  if (limits.some((limit) => limit.misconfigured)) {
    await writeSecurityAuditEvent({
      event: "security.auth.login",
      outcome: "failed",
      reason: "service_unavailable",
      metadata: { targetHash: emailHash, surface: "web" },
    });
    return NextResponse.json(
      { success: false, error: API_ERRORS.SERVICE_UNAVAILABLE },
      { status: 503 },
    );
  }

  const limited = limits.filter((limit) => limit.limited);
  if (limited.length > 0) {
    if (limits[0].limited) after(() => noteLoginLock(emailHash, clientIp));
    const retryAfter = Math.max(1, ...limited.map((limit) => retryAfterSeconds(limit.reset)));
    logger.warn(
      { emailHash, path: "/api/auth/login", limitCount: limited.length },
      "Login rate limited",
    );
    Sentry.captureMessage("Login load shed", "warning");
    await writeSecurityAuditEvent({
      event: "security.auth.login",
      outcome: "throttled",
      reason: "rate_limited",
      metadata: { targetHash: emailHash, surface: "web" },
    });
    return NextResponse.json(
      {
        success: false,
        error: "Sign-in is busy right now. Wait a moment and try again.",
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

  // ── Authenticate via Supabase ─────────────────────────────────────
  const supabaseUrl = getSupabaseUrl();
  const anonKey = getSupabasePublishableKey();

  if (!supabaseUrl || !anonKey) {
    logger.error("Supabase env vars not configured for login route");
    Sentry.captureMessage("Supabase env vars not configured for login route", "error");
    return NextResponse.json({ success: false, error: "Server misconfigured" }, { status: 500 });
  }

  const supabase = createAnonClient();

  const { data, error } = await timer.time("signin", () =>
    supabase.auth.signInWithPassword({ email, password }),
  );

  if (error) {
    logger.info({ emailHash, path: "/api/auth/login", errorMsg: error.message }, "Login failed");
    // The JWT hook refuses terminated employees with a sentinel message
    // (ACCOUNT_DISABLED_MESSAGE). Surface that as a structured 403 so the
    // login UI can show a friendly "account disabled" modal instead of the
    // generic invalid-credentials toast.
    if (isAccountDisabledMessage(error.message)) {
      // The password was right; the hook refused the account (F-29). No
      // session exists yet, so the attempt is recorded by the address hash.
      await writeSecurityAuditEvent({
        event: "security.auth.login",
        outcome: "rejected",
        reason: "account_disabled",
        metadata: { targetHash: emailHash, surface: "web" },
      });
      return NextResponse.json(
        {
          success: false,
          code: ACCOUNT_DISABLED_CODE,
          error: ACCOUNT_DISABLED_MESSAGE,
        },
        { status: 403 },
      );
    }
    // A suspended employee (101) gets their own code, for "Access suspended".
    if (isAccountSuspendedMessage(error.message)) {
      const hostSlug = parseHost(req.headers.get("host") ?? "").subdomain;
      const hostSuspension = hostSlug ? await hostSuspensionByEmail(email, hostSlug) : null;
      // The hook names the default organization's date; at an organization's
      // own address, that organization's date is the one to show (F-236).
      const suspendedUntil = hostSuspension
        ? (hostSuspension.until ?? undefined)
        : suspendedUntilFromMessage(error.message);
      await writeSecurityAuditEvent({
        event: "security.auth.login",
        outcome: "rejected",
        reason: "account_suspended",
        metadata: { targetHash: emailHash, surface: "web" },
      });
      return NextResponse.json(
        {
          success: false,
          code: ACCOUNT_SUSPENDED_CODE,
          error: ACCOUNT_SUSPENDED_MESSAGE,
          // The hook names a suspension's end (105), for "until Fri, Nov 20".
          ...(suspendedUntil ? { suspendedUntil } : {}),
        },
        { status: 403 },
      );
    }
    // A 5xx from GoTrue (e.g. the custom_access_token_hook or its DB
    // connection blipping) is an infra failure, not a rejected password —
    // telling the user their credentials are wrong here is actively
    // misleading. Only a genuine credential rejection (4xx) gets the
    // generic "Invalid email or password" (to avoid email enumeration).
    // No status means Auth couldn't be reached at all.
    // Every sign-in reaches Auth from our own servers, so its limits are shared
    // and say nothing about this password either (F-325).
    if (error.status === 429) {
      await writeSecurityAuditEvent({
        event: "security.auth.login",
        outcome: "failed",
        reason: "service_unavailable",
        metadata: { targetHash: emailHash, surface: "web" },
      });
      return NextResponse.json(
        { success: false, error: "DubGrid is busy right now. Wait a minute and try again." },
        { status: 503, headers: { "Retry-After": "60" } },
      );
    }
    if (!error.status || error.status >= 500) {
      await writeSecurityAuditEvent({
        event: "security.auth.login",
        outcome: "failed",
        reason: "service_unavailable",
        metadata: { targetHash: emailHash, surface: "web" },
      });
      return NextResponse.json(
        { success: false, error: "DubGrid is unavailable right now. Try again." },
        { status: 503 },
      );
    }
    await writeSecurityAuditEvent({
      event: "security.auth.login",
      outcome: "rejected",
      reason: "invalid_credentials",
      metadata: { targetHash: emailHash, surface: "web" },
    });
    return NextResponse.json(
      { success: false, error: "Check your email and password and try again." },
      { status: 401 },
    );
  }

  // Check if user has verified TOTP factors (MFA enrolled)
  const verifiedTotpFactors = (data.user.factors ?? []).filter(
    (f) => f.factor_type === "totp" && f.status === "verified",
  );
  const mfaRequired = verifiedTotpFactors.length > 0;

  let session: SessionTokens = {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_in: data.session.expires_in,
    token_type: data.session.token_type,
  };
  let destination: string | null = null;
  let didSwitchOrg = false;
  let sessionCookies: SessionCookie[] | null = null;

  // Email not yet confirmed: the client stops without ever calling
  // setBrowserSession, so orchestration (which assumes a fully-usable
  // session) would be wasted work here.
  const emailConfirmed = !!data.user.email_confirmed_at;
  const claims = decodeJwt(session.access_token);
  const isGridmaster = await timer.time("gridmaster_login_intent", () =>
    isGridmasterAccount(data.user.id, claims),
  );
  const loginHost = parseHost(req.headers.get("host") ?? "").subdomain;

  // A Gridmaster's tenant access always starts from the platform portal and a
  // verified impersonation session. Reject this before the browser receives
  // tokens, including for MFA-enrolled accounts.
  const sessionId = typeof claims.session_id === "string" ? claims.session_id : null;
  if (isGridmaster && loginHost !== "gridmaster") {
    await refuseSignIn({
      userId: data.user.id,
      sessionId,
      refusal: { outcome: "rejected", reason: "gridmaster_portal_required", orgId: null },
      emailHash,
    });
    const res = NextResponse.json(
      {
        success: false,
        code: GRIDMASTER_PORTAL_REQUIRED_CODE,
        error: GRIDMASTER_PORTAL_REQUIRED_MESSAGE,
      },
      { status: 403 },
    );
    timer.applyTo(res.headers);
    return res;
  }

  const refuse = async (refusal: Refusal) => {
    await refuseSignIn({ userId: data.user.id, sessionId, refusal, emailHash });
    const res = NextResponse.json(
      {
        success: false,
        code: refusal.code,
        error: refusal.error,
        ...(refusal.suspendedUntil ? { suspendedUntil: refusal.suspendedUntil } : {}),
      },
      { status: refusal.status },
    );
    timer.applyTo(res.headers);
    return res;
  };

  if (mfaRequired && emailConfirmed && loginHost && !isGridmaster) {
    const suspended = await suspendedFromHostOrganization(data.user.id, loginHost);
    if (suspended) return refuse(suspended);
  }

  if (!mfaRequired && emailConfirmed) {
    const outcome = await timer.time("post_signin_orchestration", () =>
      orchestratePostSignIn(session, claims, req, isGridmaster),
    );
    if (!outcome.ok) return refuse(outcome);
    session = outcome.session;
    destination = outcome.destination;
    didSwitchOrg = outcome.didSwitchOrg;
    sessionCookies = outcome.sessionCookies;
  }

  // The tokens still go to the client, which brings its auth client up to date
  // with them; when the cookies are already set it does so without holding up
  // the navigation. The whole user goes too, so the client can paint as this
  // user before its auth client has re-read them from the auth server.
  const res = NextResponse.json({
    success: true,
    session,
    user: data.user,
    mfa_required: mfaRequired,
    destination,
    didSwitchOrg,
    sessionCookieSet: sessionCookies !== null,
  });
  for (const cookie of sessionCookies ?? []) {
    res.cookies.set(cookie.name, cookie.value, cookie.options);
  }
  // A completed sign-in never resumes a sandbox, and clearing its cookie here
  // means the requests that follow this response already see the real
  // organization rather than racing the client's sandbox exit.
  if (destination !== null) {
    res.cookies.set(SANDBOX_COOKIE_NAME, "", { path: "/", maxAge: 0 });
  }
  timer.applyTo(res.headers);
  // A password alone is not a sign-in when a second factor is enrolled or the
  // email is unconfirmed: that step is challenged, and only a completed sign-in
  // records a success. A completed sign-in names the organization the session
  // ended in, after any switch. A challenge happens before the switch, so it
  // names the session's organization only when that is the one the host asked
  // for; otherwise the person may not be a member, and no organization's log
  // should carry it.
  const challenge: SecurityEventReason | null = !emailConfirmed
    ? "email_unconfirmed"
    : mfaRequired
      ? "second_factor_required"
      : null;
  const signedInClaims = didSwitchOrg ? decodeJwt(session.access_token) : claims;
  const sessionOrgId = typeof signedInClaims.org_id === "string" ? signedInClaims.org_id : null;
  // The record does not change the answer, and the write swallows its own
  // failures, so it lands after the response.
  after(() =>
    writeSecurityAuditEvent({
      event: "security.auth.login",
      outcome: challenge ? "challenged" : "succeeded",
      reason: challenge ?? "accepted",
      actorId: data.user.id,
      orgId: !challenge || !loginHost || claims.org_slug === loginHost ? sessionOrgId : null,
      // A completed sign-in carries its session, so the completion endpoint
      // never records the same sign-in a second time.
      metadata: {
        targetHash: emailHash,
        surface: "web",
        ...(!challenge && sessionId ? { sessionHash: hashSessionId(sessionId) } : {}),
      },
    }),
  );
  return res;
}
