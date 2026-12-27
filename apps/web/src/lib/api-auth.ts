import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import {
  createSensitiveActionStepUpRequired,
  evaluateMfaClaimState,
  evaluateSensitiveActionAssurance,
  isPlatformStaffRole,
  platformRoleCan,
  resolveVerifiedTotpFactorPresence,
  type PlatformPermission,
  type PlatformTeamRole,
} from "@dubgrid/authz";
import { API_ERRORS } from "@dubgrid/client-errors";
import { NextRequest, NextResponse } from "next/server";
import type { JwtPayload, Session, User } from "@supabase/supabase-js";
import { getServiceClient } from "@/lib/supabase-service";
import { findUsableSandbox } from "@/lib/sandbox-access";
import { getSandboxFromCookie, SANDBOX_COOKIE_NAME } from "@/lib/sandbox-cookie";
import { readOrganizationView, refuseWhileViewing } from "@/lib/organization-view-request";
import { sandboxEndedResponse } from "@/lib/sandbox-ended";
import { requireSupabasePublishableKey, requireSupabaseUrl } from "@/lib/supabase-keys";
import { extractBearerToken, verifyAccessToken } from "@/lib/auth/verify-token";
import type { VerifiedClaims, VerifiedToken } from "@/lib/auth/verify-token";
import { isSessionRevoked } from "@/lib/auth/revocation";

type Claims = JwtPayload & {
  platform_role?: unknown;
  org_id?: unknown;
  org_role?: unknown;
  in_sandbox?: unknown;
  /** Set in the sample organization, where a team member has no team role. */
  in_sample?: unknown;
  /** Set while a team member is only viewing: what is their own stays out of it. */
  viewing_organization?: unknown;
};

type AuthResult = { session: Session; user: User; sessionId: string } | { response: NextResponse };

export type PlatformAuthResult =
  | { session: Session; user: User; sessionId: string; role: PlatformTeamRole }
  | { response: NextResponse };

type UserAuthResult =
  { user: User; sessionId: string; sessionOrgId: string | null } | { response: NextResponse };

type ClaimsAuthResult =
  { session: Session; user: User; sessionId: string; claims: Claims } | { response: NextResponse };

type SensitiveActionAuthResult =
  | { session: Session; user: User; sessionId: string; claims: VerifiedClaims }
  | { response: NextResponse };

/**
 * A user-scoped Supabase client for this request, honouring whichever
 * transport the caller used.
 *
 * The Bearer header has to be forwarded explicitly. Cookies alone leave the
 * client anonymous for a header-authenticated caller, and every RLS-scoped
 * query and `auth.uid()` RPC made through it then fails — which reads as a
 * permission error rather than an auth one, from a request that authenticated
 * perfectly well.
 */
export function createRequestSupabaseClient(req: NextRequest) {
  const bearer = extractBearerToken(req);
  return createServerClient(requireSupabaseUrl(), requireSupabasePublishableKey(), {
    cookies: {
      getAll() {
        return req.cookies.getAll();
      },
      setAll() {
        // Route handlers use the request-bound response separately.
      },
    },
    ...(bearer ? { global: { headers: { Authorization: `Bearer ${bearer}` } } } : {}),
  });
}

/**
 * Builds a user-scoped Supabase client from a raw access token instead of
 * request cookies — for server contexts (e.g. right after
 * signInWithPassword) that have fresh tokens but no cookie jar yet.
 * `auth.uid()`-scoped RPCs (switch_org, start_trial_for_org) work with this
 * client the same way they do with the cookie-based one.
 */
export function createTokenScopedClient(accessToken: string) {
  return createClient(requireSupabaseUrl(), requireSupabasePublishableKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

/**
 * Builds a fresh, non-cached anon-key client for `.auth.*` calls that must
 * never touch the shared service-role singleton (see supabase-service.ts).
 * signInWithPassword et al mutate the calling client's own session state,
 * which would silently swap getServiceClient()'s Authorization header from
 * service_role to the signed-in user's JWT for the rest of the process.
 */
export function createAnonClient() {
  return createClient(requireSupabaseUrl(), requireSupabasePublishableKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function sessionUnconfirmedResponse(): NextResponse {
  return NextResponse.json({ error: API_ERRORS.SESSION_UNCONFIRMED }, { status: 503 });
}

function expiredSessionResponse(): NextResponse {
  return NextResponse.json({ error: "Your session expired. Sign in again." }, { status: 401 });
}

/**
 * Rebuilds a `User` from signature-verified JWT claims.
 *
 * Everything the app actually reads off `auth.user` — `id`, `email`,
 * `user_metadata` — is carried in the token, so no call to Supabase Auth is
 * needed to produce it. `created_at` and `last_sign_in_at` are NOT in the
 * token; they are stubbed here, and the one route that displays them
 * (features/mobile/server/routes/profile.ts) reads them from its own query
 * rather than from this object.
 */
function userFromClaims(verified: VerifiedToken): User {
  const { claims } = verified;
  return {
    id: verified.userId,
    email: verified.email ?? undefined,
    phone: typeof claims.phone === "string" ? claims.phone : undefined,
    aud: typeof claims.aud === "string" ? claims.aud : "authenticated",
    role: typeof claims.role === "string" ? claims.role : undefined,
    app_metadata: (claims.app_metadata ?? {}) as User["app_metadata"],
    user_metadata: (claims.user_metadata ?? {}) as User["user_metadata"],
    is_anonymous: claims.is_anonymous === true,
    created_at: "",
  } as User;
}

interface AuthenticatedRequest {
  session: Session;
  user: User;
  verified: VerifiedToken;
}

/**
 * The one place a request is turned into an authenticated caller.
 *
 * Verifies the access token locally against Supabase's JWKS and checks the
 * revocation markers, replacing the `supabase.auth.getUser()` network round
 * trip that every authenticated route used to make. Two transports are
 * accepted: `Authorization: Bearer` (mobile) and the Supabase SSR auth cookie
 * (web).
 *
 * The cookie path still goes through `getSession()`, which is a local cookie
 * read — it only reaches the network when the stored token has expired and
 * needs refreshing, which is exactly the behaviour we want to keep. The token
 * it returns is then verified here; nothing trusts the cookie's contents.
 */
async function authenticateRequest(
  req: NextRequest,
): Promise<AuthenticatedRequest | { response: NextResponse }> {
  const token = await verifyRequestToken(req);
  if ("response" in token) return token;
  const auth = await admitVerifiedToken(token);
  if ("response" in auth) return auth;
  const refusal = await refuseWhileViewing(req);
  return refusal ? { response: refusal } : auth;
}

interface VerifiedRequestToken {
  session: Session | null;
  accessToken: string;
  verified: VerifiedToken;
}

/** Finds the request's token and checks its signature; nothing more. */
async function verifyRequestToken(
  req: NextRequest,
): Promise<VerifiedRequestToken | { response: NextResponse }> {
  const bearer = extractBearerToken(req);
  let session: Session | null = null;
  let accessToken = bearer;

  if (!accessToken) {
    const supabase = createRequestSupabaseClient(req);
    const {
      data: { session: cookieSession },
    } = await supabase.auth.getSession();
    session = cookieSession;
    accessToken = cookieSession?.access_token ?? null;
  }

  if (!accessToken) return { response: expiredSessionResponse() };

  let verified: VerifiedToken | null;
  try {
    verified = await verifyAccessToken(accessToken);
  } catch {
    return { response: sessionUnconfirmedResponse() };
  }
  if (!verified) return { response: expiredSessionResponse() };
  return { session, accessToken, verified };
}

/** Applies the revocation markers and the second-factor claim to a genuine token. */
async function admitVerifiedToken({
  session,
  accessToken,
  verified,
}: VerifiedRequestToken): Promise<AuthenticatedRequest | { response: NextResponse }> {
  if (await isSessionRevoked(verified)) {
    return {
      response: NextResponse.json(
        { error: "This session is no longer valid. Sign in again." },
        { status: 401 },
      ),
    };
  }

  // An account with a verified TOTP factor must answer a challenge before
  // anything else. The login screen gates the UI, but a caller holding the
  // password can mint an aal1 token straight from the auth endpoint, and
  // before this every Route Handler accepted it. The claim comes from the
  // access token hook (migration 037) and is recomputed on refresh, so an
  // answered challenge stays answered and an unenrolment heals itself.
  const mfaClaimState = evaluateMfaClaimState(verified.claims);
  if (mfaClaimState === "challenge-required") {
    return {
      response: NextResponse.json(createSensitiveActionStepUpRequired("totp"), { status: 403 }),
    };
  }
  // Finding F-01: an absent or malformed claim no longer reads as "not
  // enrolled". A challenge cannot supply a claim the token never carried, so
  // this is a stale session rather than a step-up, and a fresh sign-in mints a
  // token the hook has stamped.
  if (mfaClaimState === "claim-unusable") {
    return {
      response: NextResponse.json(
        { error: "This session is no longer valid. Sign in again." },
        { status: 401 },
      ),
    };
  }

  const user = userFromClaims(verified);

  // Bearer callers have no cookie session to hand back. Synthesize the shape
  // callers expect; `access_token` is the only field any of them reads.
  const resolvedSession: Session =
    session ??
    ({
      access_token: accessToken,
      refresh_token: "",
      token_type: "bearer",
      expires_in: 0,
      expires_at: typeof verified.claims.exp === "number" ? verified.claims.exp : undefined,
      user,
    } as Session);

  return { session: resolvedSession, user, verified };
}

export async function requireAuthenticatedSession(req: NextRequest): Promise<AuthResult> {
  const auth = await authenticateRequest(req);
  if ("response" in auth) return auth;
  return { session: auth.session, user: auth.user, sessionId: auth.verified.sessionId };
}

export async function requireAuthenticatedUser(req: NextRequest): Promise<UserAuthResult> {
  const auth = await authenticateRequest(req);
  if ("response" in auth) return auth;
  return {
    user: auth.user,
    sessionId: auth.verified.sessionId,
    sessionOrgId: tokenOrgId(auth.verified.claims),
  };
}

function tokenOrgId(claims: { org_id?: unknown }): string | null {
  return typeof claims.org_id === "string" && claims.org_id ? claims.org_id : null;
}

/**
 * The organization this request's session is in, for a caller that has already
 * authenticated it. A token names none when its session's organization is gone.
 * A token that no longer verifies answers its refusal, never "no organization",
 * which a caller would read as nothing to compare.
 */
export async function readSessionOrgId(
  req: NextRequest,
): Promise<{ sessionOrgId: string | null } | { response: NextResponse }> {
  const token = await verifyRequestToken(req);
  if ("response" in token) return token;
  return { sessionOrgId: tokenOrgId(token.verified.claims) };
}

export async function requireLiveAuthenticatedSession(
  req: NextRequest,
): Promise<SensitiveActionAuthResult> {
  const token = await verifyRequestToken(req);
  if ("response" in token) return token;

  // The Auth lookup runs alongside the revocation check, but its answer is
  // read only once the token has been admitted, so a refusal keeps its order.
  const liveLookup = createRequestSupabaseClient(req).auth.getUser();
  const auth = await admitVerifiedToken(token);
  if ("response" in auth) {
    void liveLookup.catch(() => {});
    return auth;
  }
  const refusal = await refuseWhileViewing(req);
  if (refusal) {
    void liveLookup.catch(() => {});
    return { response: refusal };
  }

  const {
    data: { user },
    error,
  } = await liveLookup;

  if (error) {
    return {
      response: NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 }),
    };
  }

  if (!user || user.id !== auth.user.id) {
    return { response: expiredSessionResponse() };
  }

  return {
    session: auth.session,
    user,
    sessionId: auth.verified.sessionId,
    claims: auth.verified.claims,
  };
}

export async function requireSensitiveActionAuth(
  req: NextRequest,
): Promise<SensitiveActionAuthResult> {
  const auth = await requireLiveAuthenticatedSession(req);
  if ("response" in auth) return auth;
  const hasVerifiedTotpFactor = resolveVerifiedTotpFactorPresence(auth.user.factors);
  if (hasVerifiedTotpFactor === null) {
    return {
      response: NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 }),
    };
  }

  const decision = evaluateSensitiveActionAssurance({
    claims: auth.claims,
    hasVerifiedTotpFactor,
  });
  if (!decision.allowed) {
    return {
      response: NextResponse.json(createSensitiveActionStepUpRequired(decision.requiredMethod), {
        status: 403,
      }),
    };
  }

  return auth;
}

/**
 * A grant function refused a Gridmaster whose proof lapsed after the route's
 * own check (051): answer with the same step-up response the route gives, so
 * the client prompts instead of reporting a failure.
 */
export async function stepUpResponseForRefusal(
  req: NextRequest,
  error: unknown,
): Promise<NextResponse | null> {
  // Exactly the guard's refusal: other messages can echo caller input.
  const refusal = error as { message?: unknown; code?: unknown } | null;
  if (refusal?.message !== "STEP_UP_REQUIRED" || refusal.code !== "42501") return null;
  const assurance = await requireSensitiveActionAuth(req);
  if ("response" in assurance) return assurance.response;
  // The route passed and the database refused: the proof crossed the edge of
  // the window between the two checks.
  const method = resolveVerifiedTotpFactorPresence(assurance.user.factors) ? "totp" : "password";
  return NextResponse.json(createSensitiveActionStepUpRequired(method), { status: 403 });
}

/**
 * Returns a 403 response if the caller has an active sandbox cookie.
 *
 * Use as the first line of any side-effecting endpoint that talks to
 * external systems (Stripe, email, GDPR erasure) or persists state
 * that's meant to be irreversible. Sandbox users should never be able
 * to trigger emails, charge cards, or schedule data deletion — even
 * if their cookie is stale, we err on the side of "don't fire real
 * side effects when the user thinks they're in a sandbox."
 *
 * Just checks cookie presence — no DB lookup. Cheap to use everywhere.
 */
export function forbidIfSandboxCookie(req: NextRequest): NextResponse | null {
  const cookie = req.cookies.get(SANDBOX_COOKIE_NAME)?.value;
  if (!cookie) return null;
  return NextResponse.json(
    {
      error: "This isn't available in Practice Mode. Exit Practice Mode to do it.",
    },
    { status: 403 },
  );
}

/** Type guard re-export so callers can use Claims directly. */
export type AuthenticatedClaims = Claims;

/**
 * The verified token's own claims, never rewritten for a sandbox. For the
 * sandbox entry/exit route, which must keep working when the sandbox cookie is
 * stale and must take its source organization from the real session.
 */
export async function requireAuthenticatedUserWithTokenClaims(
  req: NextRequest,
): Promise<ClaimsAuthResult> {
  const result = await authenticateRequest(req);
  if ("response" in result) {
    return result;
  }
  return {
    session: result.session,
    user: result.user,
    sessionId: result.verified.sessionId,
    claims: result.verified.claims as VerifiedClaims & Claims,
  };
}

export async function requireAuthenticatedUserWithClaims(
  req: NextRequest,
): Promise<ClaimsAuthResult> {
  const result = await requireAuthenticatedUserWithTokenClaims(req);
  if ("response" in result) {
    return result;
  }

  // The verified JWT payload IS the claims: `getClaims()` used to re-derive
  // them over a second round trip, which local verification makes redundant.
  const { claims, ...auth } = result;

  // A team member viewing an organization reads it as the role they chose.
  const viewing = await readOrganizationView(req, auth.user.id, auth.sessionId);
  if (viewing) {
    if ("response" in viewing) return viewing;
    return {
      ...auth,
      claims: {
        ...claims,
        platform_role: "none",
        org_id: viewing.view.orgId,
        org_slug: viewing.view.orgSlug,
        org_role: viewing.view.orgRole,
        viewing_organization: true,
      },
    };
  }

  // ── Sandbox claim override ─────────────────────────────────────────────
  // When the caller has a valid sandbox cookie, rewrite claims.org_id to
  // the sandbox so every downstream endpoint that reads auth.claims.org_id
  // (the universal pattern in this codebase) routes its query/write to the
  // sandbox copy, not the user's real organization. Without this rewrite,
  // any mutating endpoint that reads claims.org_id directly will write to
  // the real org while the user thinks they're in the sandbox.
  //
  // Defense in depth: we re-verify ownership server-side here. The cookie
  // alone is not trusted. Middleware also verifies, and so does
  // /api/test-sandbox; this is the third gate.
  const sandboxCookieValue = req.cookies.get(SANDBOX_COOKIE_NAME)?.value;
  if (sandboxCookieValue) {
    const sb = getSandboxFromCookie(`${SANDBOX_COOKIE_NAME}=${sandboxCookieValue}`);
    if (!sb || sb.userId !== auth.user.id || sb.sessionId !== auth.sessionId) {
      return { response: sandboxEndedResponse(req.nextUrl.protocol) };
    }
    try {
      const serviceClient = getServiceClient();
      const ownedSandbox = await findUsableSandbox(serviceClient, {
        sandboxOrgId: sb.sandboxOrgId,
        userId: auth.user.id,
        sessionId: auth.sessionId,
      });
      if (!ownedSandbox) {
        return { response: sandboxEndedResponse(req.nextUrl.protocol) };
      }
      return {
        ...auth,
        claims: {
          ...claims,
          org_id: ownedSandbox.id,
          org_role: ownedSandbox.orgRole,
          in_sandbox: true,
          // In the sample organization a team member is only its Super Admin.
          ...(ownedSandbox.isSample
            ? { platform_role: "none", platform_staff_role: null, in_sample: true }
            : {}),
        },
      };
    } catch {
      // Never fall through to the real organization while temporary tenant
      // state is present but cannot be verified.
      return {
        response: NextResponse.json(
          { error: "We couldn't verify your Practice Mode session. Try again." },
          { status: 503 },
        ),
      };
    }
  }

  return { ...auth, claims };
}

function platformForbiddenResponse(): NextResponse {
  return NextResponse.json(
    { error: "You don't have permission to use that area." },
    { status: 403 },
  );
}

/**
 * Admits a DubGrid team member whose role holds `permission`, the Owner
 * included. The role is read live, so taking one away works on the next
 * request, whatever the token still says.
 *
 * A staff role is refused by is_gridmaster(), so a route that admits one must
 * read and write through the service client after this check.
 */
export async function requirePlatformPermission(
  req: NextRequest,
  permission: PlatformPermission | readonly PlatformPermission[],
): Promise<PlatformAuthResult> {
  const auth = await requireAuthenticatedUserWithTokenClaims(req);
  if ("response" in auth) return auth;

  const role = await readPlatformTeamRole(auth.user.id, auth.claims);
  const accepted = typeof permission === "string" ? [permission] : permission;
  if (!role || !accepted.some((key) => platformRoleCan(role, key))) {
    return { response: platformForbiddenResponse() };
  }
  return { session: auth.session, user: auth.user, sessionId: auth.sessionId, role };
}

/**
 * For a route whose actions belong to different roles: after the route's guard,
 * refuses a role that may not take this one. Null when it may.
 */
export function refusePlatformAction(
  auth: { role: PlatformTeamRole },
  permission: PlatformPermission,
): NextResponse | null {
  return platformRoleCan(auth.role, permission) ? null : platformForbiddenResponse();
}

/**
 * The client for a platform function: the Owner's own token, so the function's
 * identity and fresh-proof checks run too, and the service role for a team
 * role, which the database doesn't know as a Gridmaster.
 */
export function platformRpcClient(req: NextRequest, auth: { role: PlatformTeamRole }) {
  return auth.role === "owner" ? createRequestSupabaseClient(req) : getServiceClient();
}

async function readPlatformTeamRole(
  userId: string,
  claims: Claims,
): Promise<PlatformTeamRole | null> {
  const isOwnerToken = claims.platform_role === "gridmaster";
  if (!isOwnerToken && !isPlatformStaffRole(claims.platform_staff_role)) return null;

  const serviceClient = getServiceClient();
  const [profile, assignment] = await Promise.all([
    serviceClient
      .from("profiles")
      .select("platform_role, deactivated_at, scheduled_deletion_at, terminated_at")
      .eq("id", userId)
      .maybeSingle(),
    isOwnerToken
      ? null
      : serviceClient
          .from("platform_role_assignments")
          .select("role")
          .eq("user_id", userId)
          .is("revoked_at", null)
          .maybeSingle(),
  ]);

  const account = profile.data;
  if (
    profile.error ||
    !account ||
    account.deactivated_at != null ||
    account.scheduled_deletion_at != null ||
    account.terminated_at != null
  ) {
    return null;
  }
  if (isOwnerToken) return account.platform_role === "gridmaster" ? "owner" : null;
  if (!assignment || assignment.error) return null;
  const role = assignment.data?.role;
  return isPlatformStaffRole(role) ? role : null;
}
