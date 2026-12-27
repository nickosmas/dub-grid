// proxy.ts
import { NextRequest, NextResponse } from "next/server";
import { jwtVerify, decodeJwt } from "jose";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { endOrganizationViewOnEscape, verifyOrganizationView } from "@/lib/organization-view";
import {
  ORGANIZATION_VIEW_COOKIE_NAME,
  parseOrganizationView,
} from "@/lib/organization-view-cookie";
import { getSandboxFromCookie, SANDBOX_COOKIE_NAME } from "@/lib/sandbox-cookie";
import { clearEndedSandboxCookies } from "@/lib/sandbox-ended";
import { endImpersonationOnEscape, verifyImpersonationSession } from "@/lib/impersonation-server";
import {
  evaluateOrgBillingAccess,
  getPlatformBillingPolicy,
  ORG_ACCESS_SELECT,
} from "@/lib/billing-policy";
import {
  hostedSupabaseConnectSources,
  localSupabaseConnectSources,
} from "@/lib/local-supabase-csp";
import { evaluateMfaClaimState, platformAccessFromClaims } from "@dubgrid/authz";
import { buildSubdomainHost, parseHost } from "@/lib/subdomain";
import { THEME_COOKIE_NAME, withThemeParam } from "@/lib/theme-preference";
import { cacheThrough, CacheKey, TTL } from "@/lib/cache";
import { Timer } from "@/lib/server-timing";
import { getProxyJwks, supabaseTokenClaimChecks } from "@/lib/auth/verify-token";
import * as Sentry from "@/lib/sentry";
import { getSupabaseSecretKey, requireSupabasePublishableKey } from "./lib/supabase-keys";
import { getSupabaseUrl, requireSupabaseUrl } from "@/lib/supabase-keys";
import { authCookieOptions } from "@/lib/auth/auth-cookie-options";
import {
  GRIDMASTER_POST_LOGIN_DESTINATION,
  POST_LOGIN_DESTINATION,
} from "@/lib/auth/integrity-contract";

/**
 * Vercel Edge Proxy for RBAC Route Protection
 *
 * This middleware implements route-level access control at the CDN edge:
 * - Uses @supabase/ssr createServerClient to read the session from cookies
 *   (handles the sb-<project-ref>-auth-token format and multi-chunk cookies)
 * - Verifies the access token JWT via Supabase's JWKS endpoint (supports ES256)
 * - Parses platform_role and org_role top-level claims from the JWT
 * - Calculates effective role based on role hierarchy
 * - Blocks unauthorized access to protected routes
 * - Injects verified role and org_id into request headers
 *
 * Requirements: 11.1, 11.2, 11.3, 11.4, 11.5
 */

/**
 * The JWKS keyset now lives in lib/auth/verify-token.ts so middleware and the
 * API routes share one keyset and one per-isolate cache rather than each
 * fetching Supabase's public keys separately.
 */

/**
 * Per-isolate memo in front of the org-access lookup below.
 *
 * This check runs on every authenticated navigation, including each RSC
 * request, so a user clicking around would otherwise pay a database round trip
 * per page. On a miss it reads the database directly. It used to try Redis
 * first, but its 30s entries rarely outlived the gap between one person's hard
 * loads, so a miss cost a Redis GET and then the query, in series, from the
 * edge PoP (fix/login-speed, 2026-10-30).
 *
 * This is an access-revocation path, so the staleness is stated plainly: an
 * answer is at most MW_ORG_ACCESS_MEMO_MS old. That sits inside the window
 * this check exists to cover in the first place: a pre-suspension JWT remains
 * usable for up to an hour, which is the whole reason for the check.
 */
const MW_ORG_ACCESS_MEMO_MS = 10_000;
// Visibility is memoized per person, so the map is bounded by sweeping expired
// entries once it grows past this, and dropping everything if none had expired.
const MW_MEMO_MAX_ENTRIES = 5_000;
type MwOrgAccess = {
  suspended_at: string | null;
  archived_at: string | null;
  subscription_status: string | null;
  trial_ends_at: string | null;
  /** The billing policy override columns (see ORG_ACCESS_SELECT). */
  [column: string]: unknown;
} | null;
type MemoEntry<T> = { value: T; expiresAt: number };
// The organization's own state, read with the service client: the same for
// every member, so it is safe to share per organization.
const mwOrgAccessMemo = new Map<string, MemoEntry<NonNullable<MwOrgAccess>>>();
// Whether this caller can still see the organization, keyed by person and
// organization. Only `true` is ever kept.
const mwOrgVisibleMemo = new Map<string, MemoEntry<true>>();

// Organization state and the platform billing policy are read with the service
// client; whether the caller may see the organization is read as the caller.
// The client is built only when a memo and Redis both miss.
let platformPolicyServiceClient: ReturnType<typeof createClient> | null = null;
function platformPolicyClient(): { from: (table: string) => any } {
  return {
    from: (table: string) => {
      if (!platformPolicyServiceClient) {
        const url = getSupabaseUrl();
        const key = getSupabaseSecretKey();
        if (!url || !key) throw new Error("Supabase service credentials are not configured");
        platformPolicyServiceClient = createClient(url, key, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
      }
      return platformPolicyServiceClient.from(table);
    },
  };
}

/** Test seam: clears the in-process org-access memos between cases. */
export function resetMiddlewareOrgAccessMemo(): void {
  mwOrgAccessMemo.clear();
  mwOrgVisibleMemo.clear();
}

function redirectWithCookies(url: URL, source: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(url);
  for (const cookie of source.cookies.getAll()) {
    redirect.cookies.set(cookie);
  }
  return redirect;
}

function remember<T>(memo: Map<string, MemoEntry<T>>, key: string, value: T, now: number): void {
  if (memo.size >= MW_MEMO_MAX_ENTRIES) {
    for (const [entryKey, entry] of memo) if (entry.expiresAt <= now) memo.delete(entryKey);
    if (memo.size >= MW_MEMO_MAX_ENTRIES) memo.clear();
  }
  memo.set(key, { value, expiresAt: now + MW_ORG_ACCESS_MEMO_MS });
}

/**
 * Memo, then `load`. A null answer is never kept: for visibility it is one
 * person's lost membership, and the next read must ask again. `refresh` skips
 * the memo and replaces it with a fresh read.
 */
async function readMemoized<T>(
  memo: Map<string, MemoEntry<T>>,
  memoKey: string,
  load: () => Promise<T | null>,
  refresh: boolean,
): Promise<T | null> {
  const now = Date.now();
  if (!refresh) {
    const memoized = memo.get(memoKey);
    if (memoized && memoized.expiresAt > now) return memoized.value;
  }
  const value = await load();
  if (value === null) return null;
  remember(memo, memoKey, value, now);
  return value;
}

/**
 * Role hierarchy levels for permission checks.
 * Higher numbers indicate more permissions.
 */
const ROLE_HIERARCHY: Record<string, number> = {
  gridmaster: 4,
  super_admin: 3,
  admin: 2,
  user: 0,
};

/**
 * JWT claims structure expected from Supabase tokens.
 * These are top-level claims injected by the custom_access_token_hook.
 */
interface JWTClaims {
  session_id?: string;
  platform_role?: string;
  /** A DubGrid team member's role; the Owner has platform_role instead. */
  platform_staff_role?: string;
  platform_staff_roles?: string[];
  platform_owner?: boolean;
  org_role?: string;
  org_id?: string;
  org_slug?: string;
  aal?: string;
  mfa_enrolled?: boolean;
}

/** Pages a DubGrid team member can open; everything else is the portal. */
const TEAM_STAFF_PATHS = [GRIDMASTER_POST_LOGIN_DESTINATION, "/profile", "/accept-terms"];

/** An organization's own pages, empty to the Owner outside a view, a sample or an impersonation. */
const ORGANIZATION_PATHS = ["/schedule", "/people", "/reports", "/settings"];

function isWithinPath(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

/**
 * Calculates the effective role based on platform_role and org_role.
 * Gridmaster platform_role takes precedence over org_role.
 */
export function calculateEffectiveRole(claims: JWTClaims): string {
  return claims.platform_role === "gridmaster" ? "gridmaster" : (claims.org_role ?? "user");
}

/**
 * Gets the numeric level for a role from the hierarchy.
 */
export function getRoleLevel(role: string): number {
  return ROLE_HIERARCHY[role] ?? 0;
}

export async function proxy(req: NextRequest) {
  const timer = new Timer();
  const host = req.headers.get("host") ?? "";
  const pathname = req.nextUrl.pathname;
  const parsedHost = parseHost(host);
  const subdomain = parsedHost.subdomain;
  // `upgrade-insecure-requests` is correct for real deployments, but a
  // production-mode local server (`next start`) deliberately speaks HTTP.
  // WebKit honors the directive for `*.localhost`, upgrades every relative
  // CSS/JS request to HTTPS, and therefore prevents the client from
  // hydrating. Keep the protection everywhere else while allowing the local
  // browser-qualification environment to load its own HTTP assets.
  const isLoopbackHost =
    parsedHost.hostname === "localhost" ||
    parsedHost.hostname.endsWith(".localhost") ||
    parsedHost.hostname === "127.0.0.1" ||
    parsedHost.hostname === "::1";

  // CSP. Two script-src policies (SECURITY_AUDIT.md F-4):
  //  - The marketing pages are pre-rendered and can't carry a per-request nonce,
  //    so they keep 'unsafe-inline'. They hold no user data and no session.
  //  - Everything under the (app) group, the sign-in pages included (F-204), is
  //    rendered dynamically (`export const dynamic = "force-dynamic"`), so in
  //    production it drops 'unsafe-inline' for a per-request nonce + 'strict-dynamic'.
  //    Next.js stamps the nonce onto its inline bootstrap scripts (read from this
  //    request CSP header) and the nonced bundle loads analytics by propagation.
  // In development both policies stay on 'unsafe-inline' so HMR / React Refresh work.
  const isDev = process.env.NODE_ENV === "development";
  const nonce = isDev
    ? ""
    : btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const analyticsSrc = "https://va.vercel-scripts.com";
  // Google Places for OrganizationLocationFields (google-maps.ts appends the
  // loader script itself). Listed explicitly so the address autocomplete works
  // under both policies rather than only where 'strict-dynamic' happens to
  // extend trust to a bundle-created script tag.
  const mapsSrc = "https://maps.googleapis.com https://maps.gstatic.com";
  // AutocompleteSuggestion and Place.fetchFields (Places API New) call
  // places.googleapis.com, not the maps host the loader comes from.
  const mapsConnectSrc = "https://maps.googleapis.com https://places.googleapis.com";
  // @vercel/analytics/next injects its own bootstrap inline script (not via
  // next/script), so it never picks up the per-request nonce and its trust
  // never chains from strict-dynamic — the browser blocks it outright on
  // every authenticated page load. The script's content is fixed for a given
  // package version, so a hash source (CSP's own suggested remedy) allowlists
  // exactly that script without weakening strict-dynamic for anything else.
  // Recompute this if `@vercel/analytics` is upgraded and starts failing again.
  const analyticsInlineScriptHash = "'sha256-N+t4k5q6GzjvL1q+njUuAvlUpYZ9j7Yv2/Lax5Edtak='";
  const devScriptExtras = isDev ? "'unsafe-eval'" : "";
  // Gated on NEXT_PUBLIC_SUPABASE_URL being a loopback address, not on isDev —
  // a *production build* (`next start`) run against local Supabase (e.g. the
  // e2e CI job) needs this too, and a real deployment's Supabase URL is never
  // 127.0.0.1/localhost, so this never loosens the CSP for an actual prod
  // deployment. Without it, the client-side Supabase SDK's own calls (session
  // refresh, getUser, etc.) are silently blocked by CSP after a successful
  // server-side login, leaving the user stuck on the login page.
  const supabaseUrl = getSupabaseUrl();
  const supabaseConnectSrc = `${hostedSupabaseConnectSources(supabaseUrl)} ${localSupabaseConnectSources(supabaseUrl)}`;
  // worker-src: the Supabase realtime client runs its heartbeat in a Worker
  // it builds from a blob: URL (realtime: { worker: true } in lib/supabase.ts).
  const buildCsp = (scriptSrc: string) =>
    `
    default-src 'self';
    script-src ${scriptSrc};
    style-src 'self' 'unsafe-inline';
    img-src 'self' blob: data:;
    font-src 'self';
    worker-src 'self' blob:;
    connect-src 'self' ${supabaseConnectSrc} https://*.ingest.sentry.io https://*.stripe.com https://*.posthog.com https://us.i.posthog.com https://eu.i.posthog.com ${mapsConnectSrc};
    frame-ancestors 'self';
    object-src 'none';
    base-uri 'none';
    form-action 'self';
    ${isDev || isLoopbackHost ? "" : "upgrade-insecure-requests;"}
  `
      .replace(/\s{2,}/g, " ")
      .trim();

  // Static/public pages keep 'unsafe-inline'.
  const contentSecurityPolicyHeaderValue = buildCsp(
    `'self' 'unsafe-inline' ${devScriptExtras} ${analyticsSrc} ${mapsSrc}`,
  );
  // Authenticated app: nonce + 'strict-dynamic' in production (its pages are
  // force-dynamic, so Next can stamp the nonce); 'unsafe-inline' in dev.
  const dynamicCspHeaderValue = isDev
    ? contentSecurityPolicyHeaderValue
    : buildCsp(
        `'self' 'nonce-${nonce}' 'strict-dynamic' ${analyticsSrc} ${mapsSrc} ${analyticsInlineScriptHash}`,
      );

  const requestHeaders = new Headers(req.headers);
  // Nothing upstream may claim to have been set by this proxy.
  for (const name of [...requestHeaders.keys()]) {
    if (name.startsWith("x-dubgrid-")) requestHeaders.delete(name);
  }
  requestHeaders.set("Content-Security-Policy", contentSecurityPolicyHeaderValue);

  // An organization's address is its app: the root opens where signing in
  // lands, which sends someone signed out to that organization's sign-in page.
  // Marketing content stays canonical on the apex.
  if (subdomain) {
    if (pathname === "/") {
      const url = new URL(req.url);
      url.pathname =
        subdomain === "gridmaster" ? GRIDMASTER_POST_LOGIN_DESTINATION : POST_LOGIN_DESTINATION;
      const res = NextResponse.redirect(url);
      res.headers.set("Content-Security-Policy", contentSecurityPolicyHeaderValue);
      return res;
    }
    const isMarketingPage =
      pathname === "/privacy" || pathname === "/terms" || pathname === "/request-demo";
    if (isMarketingPage) {
      const url = new URL(req.url);
      url.pathname = pathname;
      url.host = `${parsedHost.rootDomain}${parsedHost.port}`;
      const res = NextResponse.redirect(url);
      res.headers.set("Content-Security-Policy", contentSecurityPolicyHeaderValue);
      return res;
    }
  }

  // Public routes — accessible without authentication.
  // Note: /api routes are also excluded at the matcher level (line 400),
  // so the /api check here is a safety net for if the matcher changes.
  if (
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/goodbye" ||
    pathname === "/privacy" ||
    pathname === "/terms" ||
    pathname === "/cookie-policy" ||
    pathname === "/accept-invite" ||
    pathname === "/request-demo" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/api")
  ) {
    // The sign-in pages live in the dynamic (app) group, so they can take the
    // nonce policy; a script injected there would otherwise read the session.
    const isSignInPage =
      pathname === "/login" ||
      pathname === "/goodbye" ||
      pathname === "/accept-invite" ||
      pathname === "/forgot-password" ||
      pathname === "/reset-password" ||
      pathname.startsWith("/auth/");
    const publicCsp = isSignInPage ? dynamicCspHeaderValue : contentSecurityPolicyHeaderValue;
    requestHeaders.set("Content-Security-Policy", publicCsp);
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set("Content-Security-Policy", publicCsp);
    // Whoever signs in next must not be held to a view the last person left open.
    if (isSignInPage && req.cookies.get(ORGANIZATION_VIEW_COOKIE_NAME)) {
      res.cookies.set(ORGANIZATION_VIEW_COOKIE_NAME, "", { path: "/", maxAge: 0 });
    }
    return res;
  }

  // Past the public/static branches: this is the authenticated, force-dynamic
  // app. Swap in the nonce-based CSP so Next.js stamps the nonce onto its inline
  // scripts (it reads the nonce from this request CSP header) and we drop
  // 'unsafe-inline'.
  requestHeaders.set("Content-Security-Policy", dynamicCspHeaderValue);

  // Create a mutable response so @supabase/ssr can refresh session cookies
  // and pass the modified request headers forward for Next.js SSR hydration
  const res = NextResponse.next({
    request: { headers: requestHeaders },
  });

  // Apply CSP to the response sent to the browser
  res.headers.set("Content-Security-Policy", dynamicCspHeaderValue);

  // Use @supabase/ssr to read the session from cookies. This correctly handles
  // the sb-<project-ref>-auth-token cookie format and multi-chunk cookie
  // reconstruction used by @supabase/ssr browser clients.
  const supabase = createServerClient(requireSupabaseUrl(), requireSupabasePublishableKey(), {
    cookieOptions: authCookieOptions(req.nextUrl.protocol),
    cookies: {
      getAll() {
        return req.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });

  const stopTotal = timer.start("mw_total");
  // Untimed until now, yet it refreshes an access token within 90s of expiry.
  const {
    data: { session },
  } = await timer.time("mw_session", () => supabase.auth.getSession());

  // Unauthenticated redirect - Requirement 11.4
  if (!session) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  // Verify JWT and read top-level custom claims - Requirement 11.4
  // If jwtVerify fails (expired token, wrong secret, etc.), fall back to
  // unverified decode so the user isn't blocked. Real data security is
  // enforced by Supabase RLS, not edge middleware. However, we never trust
  // elevated roles (gridmaster) from unverified tokens.
  let claims: JWTClaims;
  let claimsVerified = false;
  try {
    const jwks = getProxyJwks();
    const claimChecks = supabaseTokenClaimChecks();
    if (jwks && claimChecks) {
      const { payload } = await timer.time("jwt_verify", () =>
        jwtVerify(session.access_token, jwks, claimChecks),
      );
      claims = payload as JWTClaims;
      claimsVerified = true;
    } else {
      claims = decodeJwt(session.access_token) as JWTClaims;
    }
  } catch (e) {
    Sentry.captureException(e, { extra: { context: "middleware-jwt-verify" } });
    try {
      claims = decodeJwt(session.access_token) as JWTClaims;
      // Don't trust gridmaster from unverified tokens — a forged JWT could
      // claim platform-level access. Org-level roles (super_admin/admin) are
      // safe to pass through because RLS enforces all data access anyway.
      if (platformAccessFromClaims(claims).length > 0) {
        const loginUrl = new URL("/login", req.url);
        loginUrl.searchParams.set("error", "session_invalid");
        return NextResponse.redirect(loginUrl);
      }
    } catch (e) {
      Sentry.captureException(e, { extra: { context: "middleware-jwt-decode-fallback" } });
      return NextResponse.redirect(new URL("/login", req.url));
    }
  }

  if (platformAccessFromClaims(claims).length > 0 && !claimsVerified) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("error", "session_invalid");
    return NextResponse.redirect(loginUrl);
  }

  // An enrolled account that has not answered its challenge goes back to the
  // login screen, which runs the challenge and hands the session on. The API
  // refuses the same token (api-auth), so this only decides whether the shell
  // renders before the user is told to finish signing in.
  // Only the actionable state redirects. An absent claim cannot be answered by
  // a challenge, so bouncing it here would loop; it falls through to the
  // missing-claims path below, and migration 041 denies its data at the
  // policy layer regardless of what this shell renders.
  if (claimsVerified && evaluateMfaClaimState(claims) === "challenge-required") {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("error", "mfa_required");
    return NextResponse.redirect(loginUrl);
  }

  // Fallback path: if custom JWT claims are missing, resolve role/org
  // from the caller's profile so route guards still work.
  // Gridmaster legitimately has no org_id/org_slug — skip fallback for them.
  let isGridmaster = claims.platform_role === "gridmaster";
  // A team member has no organization either. Their data comes only from
  // routes that ask for their exact permission.
  const isTeamStaff = !isGridmaster && platformAccessFromClaims(claims).length > 0;
  const subdomainMismatch =
    !isGridmaster && subdomain && subdomain !== "gridmaster" && claims.org_slug !== subdomain;

  if (
    !isTeamStaff &&
    (!claims.platform_role ||
      !claims.org_role ||
      (!isGridmaster && (!claims.org_id || !claims.org_slug)) ||
      subdomainMismatch)
  ) {
    const userId = session.user.id;

    try {
      // 1 & 2 are independent — membership doesn't depend on profile's result,
      // it only overrides the fallback default profile provides below — so
      // fetch both Redis-cached lookups concurrently instead of serially.
      const membershipSubdomain = subdomain && subdomain !== "gridmaster" ? subdomain : null;

      const [profile, membership] = await Promise.all([
        timer.time("mw_profile", () =>
          cacheThrough(CacheKey.mwProfile(userId), TTL.MIDDLEWARE, async () => {
            const { data } = await supabase
              .from("profiles")
              .select("platform_role, org_id")
              .eq("id", userId)
              .maybeSingle();
            return data;
          }),
        ),
        membershipSubdomain
          ? timer.time("mw_membership", () =>
              cacheThrough(
                CacheKey.mwMembership(userId, membershipSubdomain),
                TTL.MIDDLEWARE,
                async () => {
                  const { data } = await supabase
                    .from("organization_memberships")
                    .select("org_role, org_id, organizations!inner(slug)")
                    .eq("user_id", userId)
                    .is("archived_at", null)
                    .eq("organizations.slug", membershipSubdomain)
                    .maybeSingle<{
                      org_role: string;
                      org_id: string;
                      organizations: { slug: string };
                    }>();
                  return data;
                },
              ),
            )
          : Promise.resolve(null),
      ]);

      // Resolve the user's organization role on the requested subdomain.
      let resolvedOrgRole = "user";
      let resolvedOrgId = profile?.org_id;
      let resolvedOrgSlug: string | undefined = undefined;

      if (membershipSubdomain) {
        if (membership) {
          resolvedOrgRole = membership.org_role;
          resolvedOrgId = membership.org_id;
          resolvedOrgSlug = membership.organizations?.slug;
        } else if (subdomainMismatch) {
          return NextResponse.redirect(new URL("/login", req.url));
        }
      }

      claims = {
        platform_role: claims.platform_role ?? profile?.platform_role ?? "none",
        org_role: claims.org_role ?? resolvedOrgRole,
        org_id: claims.org_id ?? resolvedOrgId ?? undefined,
        org_slug: claims.org_slug ?? resolvedOrgSlug ?? undefined,
      };
    } catch (e) {
      Sentry.captureException(e, { extra: { context: "middleware-claims-fallback" } });
      // DB/cache unavailable — proceed with JWT claims as-is.
      // RLS enforces real data security; middleware guards are best-effort.
    }
  }

  // The fallback above may have resolved the platform role from the profile.
  isGridmaster = claims.platform_role === "gridmaster";

  // Calculate effective role - Requirement 11.1
  let effectiveRole = calculateEffectiveRole(claims);
  let isImpersonating = false;

  // ── Impersonation context override ───────────────────────────────────
  // When a gridmaster has an active impersonation cookie, override the
  // org context and effective role to match the target user. This makes
  // route guards and headers reflect the impersonated identity.
  // The gridmaster's JWT is unchanged — RLS still sees full access.
  if (isGridmaster) {
    const rawCookie = req.headers.get("cookie") ?? "";
    const impCookiePrefix = "dubgrid-impersonation=";
    const impCookie = rawCookie.split("; ").find((c) => c.startsWith(impCookiePrefix));

    if (impCookie) {
      try {
        const impData = JSON.parse(decodeURIComponent(impCookie.slice(impCookiePrefix.length)));
        const expired = !impData.expiresAt || new Date(impData.expiresAt).getTime() <= Date.now();

        if (expired) {
          // Clear expired cookie
          res.cookies.set("dubgrid-impersonation", "", {
            path: "/",
            maxAge: 0,
          });
        } else if (pathname.startsWith("/gridmaster")) {
          // Safety escape: navigating to /gridmaster auto-ends impersonation.
          // End the row as well as the cookie, or the session keeps counting
          // as active and blocks the next start until it expires (F-72).
          res.cookies.set("dubgrid-impersonation", "", {
            path: "/",
            maxAge: 0,
          });
          if (typeof impData.sessionId === "string") {
            await timer.time("mw_impersonation_escape", () =>
              endImpersonationOnEscape(supabase, impData.sessionId),
            );
          }
        } else {
          // The cookie is client-writable and populated mostly from
          // client-held state, not start_impersonation's return value — cross
          // -check its sessionId against the authoritative impersonation_
          // sessions row before trusting targetOrgId/targetUserId, the same
          // way the sandbox cookie is re-verified against the DB below.
          const supabaseUrl3 = getSupabaseUrl();
          const serviceKey3 = getSupabaseSecretKey();
          const verified =
            typeof impData.sessionId === "string" &&
            typeof claims.session_id === "string" &&
            supabaseUrl3 &&
            serviceKey3
              ? await timer.time("mw_impersonation_verify", () =>
                  verifyImpersonationSession(
                    createClient(supabaseUrl3, serviceKey3, {
                      auth: { autoRefreshToken: false, persistSession: false },
                    }),
                    impData.sessionId,
                    session.user.id,
                    claims.session_id as string,
                  ),
                )
              : null;

          if (verified) {
            // Active impersonation — override context to target user. Use
            // the DB-verified org id, not the cookie's copy; org_slug/
            // org_role are display-only for route gating during
            // impersonation and stay sourced from the cookie.
            isImpersonating = true;
            claims = {
              ...claims,
              org_id: verified.targetOrgId,
              org_slug: verified.targetOrgSlug,
              org_role: verified.targetOrgRole,
            };
            effectiveRole = verified.targetOrgRole;
          } else {
            // No matching active session — the cookie doesn't correspond to
            // a real, still-active impersonation. Clear it rather than
            // trusting any of its fields.
            res.cookies.set("dubgrid-impersonation", "", {
              path: "/",
              maxAge: 0,
            });
          }
        }
      } catch {
        // Malformed cookie — clear it
        res.cookies.set("dubgrid-impersonation", "", {
          path: "/",
          maxAge: 0,
        });
      }
    }
  }

  // ── Viewing an organization ─────────────────────────────────────────────
  // The Owner or Support, looking at the app without a way to change it. As
  // with an impersonation, the pages open as the role shown and the portal
  // ends it; every API call checks the session again for itself.
  const viewCookie = req.cookies.get(ORGANIZATION_VIEW_COOKIE_NAME)?.value;
  if ((isGridmaster || isTeamStaff) && !isImpersonating && viewCookie !== undefined) {
    const viewUrl = getSupabaseUrl();
    const viewKey = getSupabaseSecretKey();
    const sessionId = parseOrganizationView(viewCookie)?.sessionId;
    const client =
      viewUrl && viewKey
        ? createClient(viewUrl, viewKey, {
            auth: { autoRefreshToken: false, persistSession: false },
          })
        : null;
    try {
      const view =
        client && sessionId && typeof claims.session_id === "string"
          ? await timer.time("mw_organization_view", () =>
              verifyOrganizationView(client, {
                sessionId,
                viewerId: session.user.id,
                authSessionId: claims.session_id as string,
              }),
            )
          : null;
      if (view && !pathname.startsWith("/gridmaster")) {
        isImpersonating = true;
        claims = {
          ...claims,
          org_id: view.orgId,
          org_slug: view.orgSlug,
          org_role: view.orgRole,
        };
        effectiveRole = view.orgRole;
      } else {
        res.cookies.set(ORGANIZATION_VIEW_COOKIE_NAME, "", { path: "/", maxAge: 0 });
        if (view && client) await endOrganizationViewOnEscape(client, view, session.user);
      }
    } catch (error) {
      // The cookie stays: while it can't be checked, every API call refuses it.
      Sentry.captureException(error, { extra: { context: "middleware-organization-view" } });
    }
  }

  // The organization the caller's token names, before a sandbox swaps in the
  // copy: RLS answers visibility from the token's claim, never the sandbox.
  const memberOrgId = claims.org_id;

  // ── Sandbox mode override ──────────────────────────────────────────────
  // When a user has an active sandbox cookie, override the org context to
  // the sandbox org id WITHOUT touching the JWT or the current subdomain.
  // The user stays signed in on their real organization subdomain while every
  // org_id-scoped read/write is routed to the sandbox copy.
  const sandboxCookiePresent = req.cookies.get(SANDBOX_COOKIE_NAME) !== undefined;
  if (
    sandboxCookiePresent &&
    (isGridmaster || isTeamStaff) &&
    (isImpersonating || isWithinPath(pathname, "/gridmaster"))
  ) {
    // The portal is where a team member leaves their sample organization, and a
    // look at a real one never mixes with it. The sample stays as they left it.
    res.cookies.set(SANDBOX_COOKIE_NAME, "", { path: "/", maxAge: 0 });
  } else if (!isImpersonating && session?.user?.id) {
    // Read through req.cookies, which decodes the value once as every other
    // reader does. The raw Cookie header carries it percent-encoded twice (the
    // route encodes the JSON, Set-Cookie encodes it again), so parsing the
    // header directly never matched and this override silently never ran.
    const sandboxCookieValue = req.cookies.get(SANDBOX_COOKIE_NAME)?.value;
    const sandboxCookie = sandboxCookieValue
      ? getSandboxFromCookie(`${SANDBOX_COOKIE_NAME}=${sandboxCookieValue}`)
      : null;
    if (sandboxCookie) {
      if (
        sandboxCookie.userId !== session?.user?.id ||
        sandboxCookie.sessionId !== claims.session_id
      ) {
        // Cookie was set for another user or an earlier session: clear it.
        clearEndedSandboxCookies(res, req.nextUrl.protocol);
      } else {
        try {
          const supabaseUrl2 = getSupabaseUrl();
          const serviceKey = getSupabaseSecretKey();
          if (supabaseUrl2 && serviceKey) {
            const svc = createClient(supabaseUrl2, serviceKey, {
              auth: { autoRefreshToken: false, persistSession: false },
            });
            const { data, error } = await timer.time("mw_sandbox", async () =>
              svc
                .from("organizations")
                .select("id, slug, sandbox_source_org_id")
                .eq("id", sandboxCookie.sandboxOrgId)
                .eq("workspace_kind", "sandbox")
                .eq("sandbox_owner_user_id", session?.user?.id)
                .eq("sandbox_owner_session_id", claims.session_id)
                .is("archived_at", null)
                .maybeSingle(),
            );
            if (data) {
              claims = {
                ...claims,
                org_id: data.id,
                // Keep claims.org_slug so the user stays on their real
                // organization subdomain.
              };
              if ((isGridmaster || isTeamStaff) && !data.sandbox_source_org_id) {
                // A team member's sample organization, whose pages open to them
                // as its Super Admin. Every API call checks their role again.
                isImpersonating = true;
                claims = { ...claims, org_slug: data.slug, org_role: "super_admin" };
                effectiveRole = "super_admin";
              }
            } else if (!error) {
              // A definite "no such sandbox" (exited in another tab, removed
              // by a new sign-in or the cleanup cron). Every API refuses this
              // cookie, and the browser cannot remove it (HttpOnly), so drop
              // it here and the page loads the real organization. A failed
              // lookup keeps it: the APIs answer 503 and nothing is lost.
              clearEndedSandboxCookies(res, req.nextUrl.protocol);
            }
          }
        } catch (e) {
          Sentry.captureException(e, {
            extra: { context: "middleware-sandbox-verify" },
          });
        }
      }
    }
  }

  // Only the DubGrid team may use the reserved Gridmaster host.
  if (
    subdomain === "gridmaster" &&
    effectiveRole !== "gridmaster" &&
    !isTeamStaff &&
    !isImpersonating
  ) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  // Gridmasters use their dedicated wildcard subdomain on every authenticated
  // route. This also fixes a Gridmaster login that began from the apex host.
  if ((isGridmaster || isTeamStaff) && !isImpersonating && subdomain !== "gridmaster") {
    const url = new URL(req.url);
    url.host = buildSubdomainHost("gridmaster", parsedHost);
    // In dev the theme cookie is host-only, so the hop hands the theme over in
    // the URL, as the subdomain login page does when it bounces to the apex.
    const theme = req.cookies.get(THEME_COOKIE_NAME)?.value;
    return redirectWithCookies(new URL(withThemeParam(url.toString(), theme)), res);
  }

  // A team member has the portal and their own account, never an
  // organization's screens.
  if (
    isTeamStaff &&
    !isImpersonating &&
    !TEAM_STAFF_PATHS.some((path) => isWithinPath(pathname, path))
  ) {
    return redirectWithCookies(new URL(GRIDMASTER_POST_LOGIN_DESTINATION, req.url), res);
  }

  // An impersonation that can't be checked right now keeps its page: opening the
  // portal would end it.
  if (
    isGridmaster &&
    !isImpersonating &&
    subdomain === "gridmaster" &&
    !req.cookies.get("dubgrid-impersonation") &&
    ORGANIZATION_PATHS.some((path) => isWithinPath(pathname, path))
  ) {
    return redirectWithCookies(new URL(GRIDMASTER_POST_LOGIN_DESTINATION, req.url), res);
  }

  // Keep regular organization users on the host named by their active-org
  // claim. Gridmasters move to their dedicated host below.
  if (!isImpersonating && effectiveRole !== "gridmaster" && claims.org_slug) {
    const expectedHost = buildSubdomainHost(claims.org_slug, parsedHost);
    if (host !== expectedHost) {
      const url = new URL(req.url);
      url.host = expectedHost;
      return redirectWithCookies(url, res);
    }
  }

  // ── Organization access check ───────────────────────────────────────────
  // The JWT hook filters out suspended orgs on token refresh, but a user
  // with a pre-suspension JWT can still access the app until it expires
  // (up to 1 hour). This check catches that window.
  // Billing follows the same pattern: active trials and grace periods keep
  // regular users out of billing, but a hard lock blocks organization access.
  // Skip for gridmasters (they manage suspended orgs) and impersonation.
  if (claims.org_id && !isGridmaster && !isImpersonating) {
    try {
      const orgId = claims.org_id;
      const userId = session.user.id;
      const refresh = pathname === "/billing-required";
      // All three are independent, so they are read together; the decisions
      // below still run in order, visibility first.
      const [visible, orgAccess, billingPolicy] = await timer.time("mw_org_access", () =>
        Promise.all([
          memberOrgId
            ? readMemoized(
                mwOrgVisibleMemo,
                `${userId}:${memberOrgId}`,
                async () => {
                  const { data, error } = await supabase
                    .from("organizations")
                    .select("id")
                    .eq("id", memberOrgId)
                    .maybeSingle();
                  // A lookup failure is an outage, handled below as best-effort;
                  // an empty result is a verdict, so the two must not look the same.
                  if (error) throw error;
                  return data ? (true as const) : null;
                },
                refresh,
              )
            : null,
          readMemoized(
            mwOrgAccessMemo,
            orgId,
            async () => {
              const { data, error } = await platformPolicyClient()
                .from("organizations")
                .select(ORG_ACCESS_SELECT)
                .eq("id", orgId)
                .maybeSingle();
              if (error) throw error;
              return (data as MwOrgAccess) ?? null;
            },
            refresh,
          ),
          getPlatformBillingPolicy(platformPolicyClient()),
        ]),
      );

      // The visibility read runs as the caller under RLS, so no row means the
      // organization is no longer visible to them: the membership was archived
      // (removal, termination) after this token was issued. Without this, the
      // null row read as a pending trial and sent the person to the billing gate.
      if (!visible || orgAccess === null) {
        return NextResponse.redirect(new URL("/login", req.url));
      }

      // A deleted (archived) org revokes access just like a suspended one. A
      // user with a pre-deletion JWT can still hit the app until it clears, so
      // catch that window here.
      if (orgAccess?.archived_at !== null && orgAccess?.archived_at !== undefined) {
        const loginUrl = new URL("/login", req.url);
        loginUrl.searchParams.set("deleted", "true");
        return NextResponse.redirect(loginUrl);
      }

      if (orgAccess?.suspended_at !== null && orgAccess?.suspended_at !== undefined) {
        const loginUrl = new URL("/login", req.url);
        loginUrl.searchParams.set("suspended", "true");
        return NextResponse.redirect(loginUrl);
      }

      const billingAccess = await timer.time("mw_billing", () =>
        evaluateOrgBillingAccess(platformPolicyClient(), orgAccess, {
          policy: billingPolicy,
        }),
      );

      const canRecoverBilling = getRoleLevel(effectiveRole) >= ROLE_HIERARCHY.super_admin;

      if (billingAccess.isLocked) {
        const isBillingRecoveryPath =
          pathname === "/settings" && req.nextUrl.searchParams.get("section") === "org-billing";

        if (canRecoverBilling && !isBillingRecoveryPath) {
          const billingUrl = new URL("/settings", req.url);
          billingUrl.searchParams.set("section", "org-billing");
          return NextResponse.redirect(billingUrl);
        }

        if (!canRecoverBilling && pathname !== "/billing-required") {
          return NextResponse.redirect(new URL("/billing-required", req.url));
        }
      } else if (billingAccess.state === "trial_pending" && !canRecoverBilling) {
        // Trial clock has not started yet (no super_admin has signed in). Hold
        // non-super-admins on the setup screen until a super_admin starts it.
        if (pathname !== "/billing-required") {
          return NextResponse.redirect(new URL("/billing-required", req.url));
        }
      } else if (pathname === "/billing-required") {
        return NextResponse.redirect(new URL("/schedule", req.url));
      }
    } catch (e) {
      Sentry.captureException(e, { extra: { context: "middleware-org-access-check" } });
      // DB/cache unavailable — proceed without blocking.
      // RLS + JWT hook are the primary enforcement; this is defense-in-depth.
    }
  }

  // Route guards - Requirements 11.2, 11.3
  // People is accessible to authenticated org members, with mutations gated deeper
  // by canManageEmployees. Settings is reserved for admins, super admins, and
  // gridmasters; page-level guards still enforce per-section permissions.

  if (pathname.startsWith("/settings") && getRoleLevel(effectiveRole) < ROLE_HIERARCHY.admin) {
    return NextResponse.redirect(new URL("/schedule", req.url));
  }

  // Gridmaster-only route — always allow actual gridmasters (even during impersonation,
  // since /gridmaster access auto-ends impersonation above)
  if (pathname.startsWith("/gridmaster") && !isGridmaster && !isTeamStaff) {
    return NextResponse.redirect(new URL("/schedule", req.url));
  }

  stopTotal();
  timer.applyTo(res.headers);
  return res;
}

export const config = {
  // sitemap.xml is named rather than folded into the extension list: a blanket
  // .xml exemption would take any future .xml route out of the auth check too.
  // The Open Graph and Twitter image routes have no extension at all, so they
  // are named the same way; link-preview crawlers fetch them anonymously.
  // `.well-known` holds the app's domain files, which Apple and Google fetch
  // anonymously and refuse behind a redirect.
  matcher: [
    "/((?!_next|\\.well-known/|favicon\\.ico|sitemap\\.xml$|opengraph-image$|twitter-image$|api|monitoring|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|css|js|woff2?|ttf|eot|txt)$).*)",
  ],
};
