import { encodeSandboxCookieValue, SANDBOX_COOKIE_NAME } from "@/lib/sandbox-cookie";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { calculateEffectiveRole, getRoleLevel, resetMiddlewareOrgAccessMemo } from "../proxy";
import { resetBillingPolicyMemoForTests } from "@/lib/billing-policy";

// ── Mock next/server ─────────────────────────────────────────────────────────
// NextResponse.next() and NextResponse.redirect() need to return objects
// that the middleware can manipulate (headers, cookies).

function makeResponseObject(init?: { headers?: Headers }) {
  const headers = init?.headers ? new Headers(init.headers) : new Headers();
  const cookieJar: Record<string, { value: string; options?: Record<string, unknown> }> = {};
  return {
    headers,
    cookies: {
      set(
        name: string | { name: string; value: string; [key: string]: unknown },
        value?: string,
        options?: Record<string, unknown>,
      ) {
        if (typeof name !== "string") {
          const { name: cookieName, value: cookieValue, ...cookieOptions } = name;
          cookieJar[cookieName] = { value: cookieValue, options: cookieOptions };
          return;
        }
        cookieJar[name] = { value: value ?? "", options };
      },
      get(name: string) {
        return cookieJar[name];
      },
      getAll() {
        return Object.entries(cookieJar).map(([name, { value, options }]) => ({
          name,
          value,
          ...options,
        }));
      },
      _jar: cookieJar,
    },
    _type: "next" as const,
  };
}

function makeRedirectResponse(url: string | URL) {
  const resp = makeResponseObject();
  return { ...resp, _type: "redirect" as const, _redirectUrl: url.toString() };
}

vi.mock("next/server", () => ({
  NextResponse: {
    next: (opts?: { request?: { headers?: Headers } }) => makeResponseObject(opts?.request),
    redirect: (url: string | URL) => makeRedirectResponse(url),
  },
}));

// ── Mock jose ────────────────────────────────────────────────────────────────
const mockJwtVerify = vi.fn();
const mockDecodeJwt = vi.fn();
// Stable mock keyset function returned by createRemoteJWKSet
const mockJwks = vi.fn();

vi.mock("jose", () => ({
  jwtVerify: (...args: unknown[]) => mockJwtVerify(...args),
  decodeJwt: (...args: unknown[]) => mockDecodeJwt(...args),
  // createRemoteJWKSet must be mocked — the middleware calls it at getJwks() time.
  // Return a stable function so jwtVerify receives a consistent keyset argument.
  createRemoteJWKSet: () => mockJwks,
}));

// ── Mock @supabase/ssr ───────────────────────────────────────────────────────
const mockGetSession = vi.fn();
const mockSupabaseFrom = vi.fn();
const mockCacheSet = vi.fn();

const mockCacheGet = vi.fn();
// Service-role reads (organization state, the platform billing policy, sandbox
// lookups) use the request client's table mock unless a test separates them.
const mockServiceFrom = vi.fn();
vi.mock("@supabase/supabase-js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@supabase/supabase-js")>();
  return {
    ...actual,
    createClient: () => ({ from: (table: string) => mockServiceFrom(table) }),
  };
});

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getSession: () => mockGetSession() },
    from: (table: string) => mockSupabaseFrom(table),
  }),
}));

// ── Mock @/lib/impersonation-server ─────────────────────────────────────────
const mockVerifyImpersonationSession = vi.fn();
vi.mock("@/lib/impersonation-server", () => ({
  verifyImpersonationSession: (...args: unknown[]) => mockVerifyImpersonationSession(...args),
}));

const mockVerifyOrganizationView = vi.fn();
const mockEndOrganizationViewOnEscape = vi.fn();
vi.mock("@/lib/organization-view", () => ({
  verifyOrganizationView: (...args: unknown[]) => mockVerifyOrganizationView(...args),
  endOrganizationViewOnEscape: (...args: unknown[]) => mockEndOrganizationViewOnEscape(...args),
}));

// ── Mock @/lib/cache ────────────────────────────────────────────────────────
// Pass-through mock: cacheThrough just calls the fetcher directly, and
// cacheGet misses unless a test says otherwise.
vi.mock("@/lib/cache", () => ({
  cacheThrough: async (_key: string, _ttl: number, fetcher: () => Promise<unknown>) => fetcher(),
  cacheGet: (...args: unknown[]) => mockCacheGet(...args),
  cacheSet: (...args: unknown[]) => mockCacheSet(...args),
  CacheKey: {
    mwProfile: (userId: string) => `dg:mw:profile:${userId}`,
    mwMembership: (userId: string, slug: string) => `dg:mw:membership:${userId}:${slug}`,
    mwOrgSuspended: (orgId: string) => `dg:mw:orgSuspended:${orgId}`,
  },
  TTL: { MIDDLEWARE: 30 },
}));

// ── Environment variables ────────────────────────────────────────────────────
beforeEach(() => {
  vi.clearAllMocks();
  // Module-level memo in front of the org-access lookup, so it survives between
  // cases in this file — one test's org state would otherwise leak into the next.
  resetMiddlewareOrgAccessMemo();
  // SUPABASE_JWT_SECRET is no longer used — middleware now verifies via JWKS.
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-anon-key";
  process.env.NEXT_PUBLIC_BASE_DOMAIN = "localhost";
  process.env.SUPABASE_SECRET_KEY = "test-service-role-key";
  mockVerifyImpersonationSession.mockResolvedValue(null);
  mockVerifyOrganizationView.mockResolvedValue(null);
  mockCacheSet.mockResolvedValue(undefined);
  mockCacheGet.mockResolvedValue(null);
  mockServiceFrom.mockImplementation((table: string) => mockSupabaseFrom(table));
  resetBillingPolicyMemoForTests();
  mockSupabaseFrom.mockImplementation((table: string) => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        maybeSingle: vi.fn().mockResolvedValue({
          data:
            table === "organizations"
              ? {
                  suspended_at: null,
                  subscription_status: "active",
                  trial_ends_at: null,
                }
              : null,
          error: null,
        }),
      })),
    })),
  }));
});

// ── Helper: create a NextRequest-like object ─────────────────────────────────
function makeNextRequest(
  url: string,
  options: {
    host?: string;
    cookies?: { name: string; value: string }[];
    rawCookie?: string;
    headers?: Record<string, string>;
  } = {},
) {
  const parsedUrl = new URL(url);
  const host = options.host ?? parsedUrl.host;
  const headers = new Headers(options.headers);
  headers.set("host", host);
  if (options.rawCookie) {
    headers.set("cookie", options.rawCookie);
  }

  return {
    url,
    nextUrl: {
      pathname: parsedUrl.pathname,
      searchParams: parsedUrl.searchParams,
    },
    headers,
    cookies: {
      get: (name: string) => options.cookies?.find((cookie) => cookie.name === name),
      getAll: () => options.cookies ?? [],
    },
  };
}

// ── Helper: mock a session with JWT claims ───────────────────────────────────
function mockSessionWithClaims(claims: Record<string, unknown>) {
  const resolvedClaims: Record<string, unknown> = {
    session_id: "auth-session-1",
    ...claims,
  };
  const session = {
    access_token: "fake-jwt",
    user: { id: resolvedClaims.sub ?? "user-1" },
  };
  mockGetSession.mockResolvedValue({ data: { session } });
  mockJwtVerify.mockResolvedValue({ payload: resolvedClaims });
  mockDecodeJwt.mockReturnValue(resolvedClaims);
}

// ══════════════════════════════════════════════════════════════════════════════
// Part A: Pure function tests
// ══════════════════════════════════════════════════════════════════════════════

describe("calculateEffectiveRole", () => {
  it("returns 'gridmaster' when platform_role is gridmaster", () => {
    expect(calculateEffectiveRole({ platform_role: "gridmaster" })).toBe("gridmaster");
  });

  it("returns org_role when platform_role is not gridmaster", () => {
    expect(calculateEffectiveRole({ platform_role: "none", org_role: "super_admin" })).toBe(
      "super_admin",
    );
  });

  it("returns 'user' when no org_role is set", () => {
    expect(calculateEffectiveRole({ platform_role: "none" })).toBe("user");
  });

  it("returns 'user' when claims are empty", () => {
    expect(calculateEffectiveRole({})).toBe("user");
  });
});

describe("getRoleLevel", () => {
  it("returns 4 for gridmaster", () => {
    expect(getRoleLevel("gridmaster")).toBe(4);
  });
  it("returns 3 for super_admin", () => {
    expect(getRoleLevel("super_admin")).toBe(3);
  });
  it("returns 2 for admin", () => {
    expect(getRoleLevel("admin")).toBe(2);
  });
  it("returns 0 for user", () => {
    expect(getRoleLevel("user")).toBe(0);
  });
  it("returns 0 for unknown role", () => {
    expect(getRoleLevel("unknown")).toBe(0);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// Part B: Middleware integration tests
// ══════════════════════════════════════════════════════════════════════════════

// Dynamic import of the Proxy entry point — needs mocks set up first.
async function runMiddleware(req: ReturnType<typeof makeNextRequest>) {
  const mod = await import("../proxy");
  return mod.proxy(req as Parameters<typeof mod.proxy>[0]) as unknown;
}

describe("middleware: public routes", () => {
  it("passes through /login", async () => {
    const req = makeNextRequest("http://localhost:3000/login");
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
  });

  it("passes through /auth/callback", async () => {
    const req = makeNextRequest("http://localhost:3000/auth/callback");
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
  });

  it("passes through /api/webhook", async () => {
    const req = makeNextRequest("http://localhost:3000/api/webhook");
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
  });

  it("passes through / (root)", async () => {
    const req = makeNextRequest("http://localhost:3000/");
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
  });

  it("passes through /privacy", async () => {
    const req = makeNextRequest("http://localhost:3000/privacy");
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
  });

  it("passes through /accept-invite", async () => {
    const req = makeNextRequest("http://localhost:3000/accept-invite");
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
  });
});

describe("middleware: marketing page redirects", () => {
  it("opens the organization's app from / on its subdomain", async () => {
    const req = makeNextRequest("http://acme.localhost:3000/", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toBe(
      "http://acme.localhost:3000/dashboard",
    );
  });

  it("sends someone signed out from the organization's address to its sign-in page", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    const req = makeNextRequest("http://acme.localhost:3000/dashboard", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toBe("http://acme.localhost:3000/login");
  });

  it("redirects /privacy on org subdomain to apex", async () => {
    const req = makeNextRequest("http://acme.localhost:3000/privacy", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toBe("http://localhost:3000/privacy");
  });

  it("opens the Gridmaster portal from / on the gridmaster subdomain", async () => {
    const req = makeNextRequest("http://gridmaster.localhost:3000/", {
      host: "gridmaster.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toBe(
      "http://gridmaster.localhost:3000/gridmaster",
    );
  });
});

describe("middleware: unauthenticated access", () => {
  it("redirects to /login when no session", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    const req = makeNextRequest("http://localhost:3000/schedule");
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toContain("/login");
  });
});

describe("middleware: JWT verification", () => {
  it("uses verified claims on successful jwtVerify", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "admin",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    const req = makeNextRequest("http://acme.localhost:3000/schedule", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
    expect(mockJwtVerify).toHaveBeenCalledWith("fake-jwt", mockJwks, {
      issuer: "https://test.supabase.co/auth/v1",
      audience: "authenticated",
    });
  });

  it("falls back to decodeJwt when jwtVerify fails", async () => {
    const session = { access_token: "fake-jwt", user: { id: "user-1" } };
    mockGetSession.mockResolvedValue({ data: { session } });
    mockJwtVerify.mockRejectedValue(new Error("expired"));
    mockDecodeJwt.mockReturnValue({
      platform_role: "none",
      org_role: "admin",
      org_id: "org-1",
      org_slug: "acme",
    });
    const req = makeNextRequest("http://acme.localhost:3000/schedule", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
    expect(mockDecodeJwt).toHaveBeenCalled();
  });

  it("blocks gridmaster from unverified tokens", async () => {
    const session = { access_token: "fake-jwt", user: { id: "user-1" } };
    mockGetSession.mockResolvedValue({ data: { session } });
    mockJwtVerify.mockRejectedValue(new Error("expired"));
    mockDecodeJwt.mockReturnValue({
      platform_role: "gridmaster",
      org_role: "user",
    });
    const req = makeNextRequest("http://localhost:3000/schedule");
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toContain("/login");
  });

  it("blocks a team role from unverified tokens", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "fake-jwt", user: { id: "user-1" } } },
    });
    mockJwtVerify.mockRejectedValue(new Error("expired"));
    mockDecodeJwt.mockReturnValue({ platform_role: "none", platform_staff_role: "security" });
    const res = await runMiddleware(makeNextRequest("http://gridmaster.localhost:3000/gridmaster"));
    expect((res as { _redirectUrl: string })._redirectUrl).toContain("/login");
  });

  it("redirects to /login when both jwtVerify and decodeJwt fail", async () => {
    const session = { access_token: "fake-jwt", user: { id: "user-1" } };
    mockGetSession.mockResolvedValue({ data: { session } });
    mockJwtVerify.mockRejectedValue(new Error("expired"));
    mockDecodeJwt.mockImplementation(() => {
      throw new Error("bad token");
    });
    const req = makeNextRequest("http://localhost:3000/schedule");
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toContain("/login");
  });
});

describe("middleware: MFA challenge", () => {
  it("sends an enrolled session that never answered its challenge back to login", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "admin",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
      mfa_enrolled: true,
      aal: "aal1",
    });
    const req = makeNextRequest("http://acme.localhost:3000/schedule", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toContain("/login?error=mfa_required");
  });

  it("lets the same account through at aal2", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "admin",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
      mfa_enrolled: true,
      aal: "aal2",
    });
    const req = makeNextRequest("http://acme.localhost:3000/schedule", {
      host: "acme.localhost:3000",
    });
    expect(((await runMiddleware(req)) as { _type: string })._type).toBe("next");
  });

  it("does not bounce a token with no claim, which could not answer the challenge", async () => {
    // Finding F-01 fails this state closed, but the login screen cannot mint a
    // claim, so redirecting here would loop forever. The shell renders and
    // migration 041 denies the data instead.
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "admin",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
      aal: "aal1",
    });
    const req = makeNextRequest("http://acme.localhost:3000/schedule", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _redirectUrl?: string })._redirectUrl ?? "").not.toContain("mfa_required");
  });

  it("leaves an account with no factor alone", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "admin",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
      mfa_enrolled: false,
      aal: "aal1",
    });
    const req = makeNextRequest("http://acme.localhost:3000/schedule", {
      host: "acme.localhost:3000",
    });
    expect(((await runMiddleware(req)) as { _type: string })._type).toBe("next");
  });
});

describe("middleware: Content-Security-Policy", () => {
  function scriptSrcOf(res: unknown): string {
    const csp = (res as { headers: Headers }).headers.get("Content-Security-Policy") ?? "";
    return (
      csp
        .split(";")
        .map((d) => d.trim())
        .find((d) => d.startsWith("script-src")) ?? ""
    );
  }

  // F-4: the marketing pages keep 'unsafe-inline' (they're prerendered, no nonce
  // possible); the app, sign-in pages included (F-204), is force-dynamic so it
  // gets a per-request nonce + 'strict-dynamic' and drops 'unsafe-inline'.
  it("keeps 'unsafe-inline' and uses no nonce on the marketing pages", async () => {
    const req = makeNextRequest("http://localhost:3000/privacy");
    const res = await runMiddleware(req);
    const scriptSrc = scriptSrcOf(res);
    expect(scriptSrc).toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'nonce-");
    // Google Places loader (OrganizationLocationFields) under the static policy.
    expect(scriptSrc).toContain("https://maps.googleapis.com");
  });

  it.each([
    "/login",
    "/goodbye",
    "/accept-invite",
    "/forgot-password",
    "/reset-password",
    "/auth/verify",
  ])("gives the sign-in page %s the nonce policy without asking for a session", async (path) => {
    const req = makeNextRequest(`http://acme.localhost:3000${path}`, {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
    const scriptSrc = scriptSrcOf(res);
    expect(scriptSrc).toMatch(/'nonce-[^']+'/);
    expect(scriptSrc).toContain("'strict-dynamic'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");
  });

  it("does not upgrade HTTP assets on local production-mode hosts", async () => {
    const req = makeNextRequest("http://gridmaster.localhost:3000/login", {
      host: "gridmaster.localhost:3000",
    });
    const res = await runMiddleware(req);
    const csp = (res as { headers: Headers }).headers.get("Content-Security-Policy") ?? "";
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  it("keeps HTTPS upgrades enabled on deployed hosts", async () => {
    const req = makeNextRequest("https://app.dubgrid.com/login", {
      host: "app.dubgrid.com",
    });
    const res = await runMiddleware(req);
    const csp = (res as { headers: Headers }).headers.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("upgrade-insecure-requests");
  });

  it("uses a per-request nonce + strict-dynamic and drops 'unsafe-inline' for the authenticated app", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "admin",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    const req = makeNextRequest("http://acme.localhost:3000/schedule", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
    const scriptSrc = scriptSrcOf(res);
    expect(scriptSrc).toMatch(/'nonce-[^']+'/);
    expect(scriptSrc).toContain("'strict-dynamic'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    // Explicit rather than relying on strict-dynamic to trust the
    // bundle-created loader tag, so both policies behave the same.
    expect(scriptSrc).toContain("https://maps.googleapis.com");
    expect(scriptSrc).toContain("https://maps.gstatic.com");
    const csp = (res as { headers: Headers }).headers.get("Content-Security-Policy") ?? "";
    const connectSrc = csp
      .split(";")
      .map((d) => d.trim())
      .find((d) => d.startsWith("connect-src"));
    expect(connectSrc).toContain("https://maps.googleapis.com");
    expect(connectSrc).toContain("https://places.googleapis.com");
  });

  it("allows the realtime heartbeat worker, which is built from a blob: URL", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "user",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    const req = makeNextRequest("http://acme.localhost:3000/schedule", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    const csp = (res as { headers: Headers }).headers.get("Content-Security-Policy") ?? "";
    const workerSrc = csp
      .split(";")
      .map((d) => d.trim())
      .find((d) => d.startsWith("worker-src"));
    expect(workerSrc?.split(/\s+/)).toEqual(["worker-src", "'self'", "blob:"]);
  });
});

describe("middleware: route guards", () => {
  it("allows user role on /people", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "user",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    const req = makeNextRequest("http://acme.localhost:3000/people", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
  });

  it("allows admin role on /people", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "admin",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    const req = makeNextRequest("http://acme.localhost:3000/people", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
  });

  it("redirects user role from /settings to /schedule", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "user",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    const req = makeNextRequest("http://acme.localhost:3000/settings", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string; _redirectUrl: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toBe(
      "http://acme.localhost:3000/schedule",
    );
  });

  it("allows admin role on /settings", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "admin",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    const req = makeNextRequest("http://acme.localhost:3000/settings", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
  });

  it("sends a caller whose organization row is no longer visible to /login without poisoning the memo", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "user",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    // First caller: membership archived after the token was issued, so the
    // RLS-scoped read returns no row.
    mockSupabaseFrom.mockImplementation((table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        })),
      })),
    }));

    const req = makeNextRequest("http://acme.localhost:3000/schedule", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);

    expect((res as { _type: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toBe("http://acme.localhost:3000/login");

    // Second caller in the same isolate still sees the organization.
    mockSupabaseFrom.mockImplementation((table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data:
              table === "organizations"
                ? { suspended_at: null, subscription_status: "active", trial_ends_at: null }
                : null,
            error: null,
          }),
        })),
      })),
    }));
    const res2 = await runMiddleware(
      makeNextRequest("http://acme.localhost:3000/schedule", { host: "acme.localhost:3000" }),
    );
    expect((res2 as { _type: string })._type).not.toBe("redirect");
  });

  it("sends a removed member to /login even while another member's organization state is memoized", async () => {
    const orgRow = { suspended_at: null, archived_at: null, subscription_status: "active" };
    const tableReturning = (data: unknown) => () => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({ maybeSingle: vi.fn().mockResolvedValue({ data, error: null }) })),
      })),
    });
    mockServiceFrom.mockImplementation((table: string) =>
      tableReturning(table === "organizations" ? orgRow : null)(),
    );
    const claimsFor = (sub: string) => ({
      platform_role: "none",
      org_role: "user",
      org_id: "org-1",
      org_slug: "acme",
      sub,
    });
    const visit = () =>
      runMiddleware(
        makeNextRequest("http://acme.localhost:3000/schedule", { host: "acme.localhost:3000" }),
      );

    mockSessionWithClaims(claimsFor("member-1"));
    mockSupabaseFrom.mockImplementation(tableReturning({ id: "org-1" }));
    expect((await visit()) as { _type: string }).toMatchObject({ _type: "next" });

    // The organization's state is now memoized; the removed member's own read
    // as themselves finds no row.
    mockSessionWithClaims(claimsFor("removed-1"));
    mockSupabaseFrom.mockImplementation(tableReturning(null));
    const res = await visit();

    expect((res as { _redirectUrl: string })._redirectUrl).toBe("http://acme.localhost:3000/login");
    expect(mockServiceFrom).toHaveBeenCalledTimes(3); // state, policy and payments switch, first visit only
    // Neither answer goes to Redis: the memo is the only cache.
    expect(mockCacheSet).not.toHaveBeenCalled();
  });

  it("reads visibility, organization state and the billing policy in parallel", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "user",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    const pending: Array<{ source: string; table: string; resolve: (data: unknown) => void }> = [];
    const deferredTable = (source: string) => (table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn(
            () =>
              new Promise((resolve) => {
                pending.push({ source, table, resolve: (data) => resolve({ data, error: null }) });
              }),
          ),
        })),
      })),
    });
    mockSupabaseFrom.mockImplementation(deferredTable("caller"));
    mockServiceFrom.mockImplementation(deferredTable("service"));

    const response = runMiddleware(
      makeNextRequest("http://acme.localhost:3000/schedule", { host: "acme.localhost:3000" }),
    );
    await vi.waitFor(() => expect(pending).toHaveLength(4));

    expect(pending.map(({ source, table }) => `${source}:${table}`).sort()).toEqual([
      "caller:organizations",
      "service:organizations",
      "service:platform_billing_settings",
      "service:platform_feature_flags",
    ]);
    for (const read of pending) {
      read.resolve(
        read.table === "organizations"
          ? { id: "org-1", suspended_at: null, archived_at: null, subscription_status: "active" }
          : null,
      );
    }
    expect((await response) as { _type: string }).toMatchObject({ _type: "next" });
  });

  it("redirects regular users to a neutral unavailable page after trial grace", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "user",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    mockSupabaseFrom.mockImplementation((table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data:
              table === "organizations"
                ? {
                    suspended_at: null,
                    subscription_status: "trialing",
                    trial_ends_at: "2026-01-01T00:00:00.000Z",
                  }
                : null,
            error: null,
          }),
        })),
      })),
    }));

    const req = makeNextRequest("http://acme.localhost:3000/schedule", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);

    expect((res as { _type: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toBe(
      "http://acme.localhost:3000/billing-required",
    );
  });

  it("keeps an organization open through its own longer grace period", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "user",
      org_id: "org-grace",
      org_slug: "acme",
      sub: "user-1",
    });
    const fiveDaysAgo = new Date(Date.now() - 5 * 86_400_000).toISOString();
    mockSupabaseFrom.mockImplementation((table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data:
              table === "organizations"
                ? {
                    suspended_at: null,
                    archived_at: null,
                    subscription_status: "trialing",
                    trial_ends_at: fiveDaysAgo,
                    trial_grace_days_override: 10,
                  }
                : null,
            error: null,
          }),
        })),
      })),
    }));

    const res = await runMiddleware(
      makeNextRequest("http://acme.localhost:3000/schedule", { host: "acme.localhost:3000" }),
    );

    expect((res as { _redirectUrl?: string })._redirectUrl).not.toBe(
      "http://acme.localhost:3000/billing-required",
    );
  });

  it.each([
    [5, false],
    [20, true],
  ])(
    "locks a past-due organization once its payment grace runs out (%i days in)",
    async (daysIn, locked) => {
      mockSessionWithClaims({
        platform_role: "none",
        org_role: "user",
        org_id: `org-past-due-${daysIn}`,
        org_slug: "acme",
        sub: "user-1",
      });
      const started = new Date(Date.now() - daysIn * 86_400_000).toISOString();
      mockSupabaseFrom.mockImplementation((table: string) => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data:
                table === "organizations"
                  ? {
                      suspended_at: null,
                      archived_at: null,
                      subscription_status: "past_due",
                      trial_ends_at: null,
                      payment_grace_started_at: started,
                    }
                  : null,
              error: null,
            }),
          })),
        })),
      }));

      const res = await runMiddleware(
        makeNextRequest("http://acme.localhost:3000/schedule", { host: "acme.localhost:3000" }),
      );

      const redirect = (res as { _redirectUrl?: string })._redirectUrl;
      if (locked) expect(redirect).toBe("http://acme.localhost:3000/billing-required");
      else expect(redirect).not.toBe("http://acme.localhost:3000/billing-required");
    },
  );

  it("keeps a paused organization open after its trial ran out", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "user",
      org_id: "org-paused",
      org_slug: "acme",
      sub: "user-1",
    });
    const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();
    mockSupabaseFrom.mockImplementation((table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data:
              table === "organizations"
                ? {
                    suspended_at: null,
                    archived_at: null,
                    subscription_status: "trialing",
                    trial_ends_at: monthAgo,
                    billing_paused_at: monthAgo,
                  }
                : null,
            error: null,
          }),
        })),
      })),
    }));

    const res = await runMiddleware(
      makeNextRequest("http://acme.localhost:3000/schedule", { host: "acme.localhost:3000" }),
    );

    expect((res as { _redirectUrl?: string })._redirectUrl).not.toBe(
      "http://acme.localhost:3000/billing-required",
    );
  });

  it("bypasses the in-process access memo when a regular user retries the gate", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "user",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    let subscriptionStatus = "canceled";
    mockSupabaseFrom.mockImplementation((table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockImplementation(async () => ({
            data:
              table === "organizations"
                ? {
                    suspended_at: null,
                    archived_at: null,
                    subscription_status: subscriptionStatus,
                    trial_ends_at: null,
                  }
                : null,
            error: null,
          })),
        })),
      })),
    }));

    const heldResponse = await runMiddleware(
      makeNextRequest("http://acme.localhost:3000/schedule", {
        host: "acme.localhost:3000",
      }),
    );
    expect((heldResponse as { _redirectUrl: string })._redirectUrl).toBe(
      "http://acme.localhost:3000/billing-required",
    );

    subscriptionStatus = "active";
    const restoredResponse = await runMiddleware(
      makeNextRequest("http://acme.localhost:3000/billing-required", {
        host: "acme.localhost:3000",
      }),
    );

    expect((restoredResponse as { _redirectUrl: string })._redirectUrl).toBe(
      "http://acme.localhost:3000/schedule",
    );
  });

  it("routes super admins to billing recovery after trial grace", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "super_admin",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    mockSupabaseFrom.mockImplementation((table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data:
              table === "organizations"
                ? {
                    suspended_at: null,
                    subscription_status: "trialing",
                    trial_ends_at: "2026-01-01T00:00:00.000Z",
                  }
                : null,
            error: null,
          }),
        })),
      })),
    }));

    const req = makeNextRequest("http://acme.localhost:3000/schedule", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);

    expect((res as { _type: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toBe(
      "http://acme.localhost:3000/settings?section=org-billing",
    );
  });

  it("keeps super admins locked to billing recovery from direct app URLs", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "super_admin",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    mockSupabaseFrom.mockImplementation((table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data:
              table === "organizations"
                ? {
                    suspended_at: null,
                    subscription_status: "trialing",
                    trial_ends_at: "2026-01-01T00:00:00.000Z",
                  }
                : null,
            error: null,
          }),
        })),
      })),
    }));

    const profileRes = await runMiddleware(
      makeNextRequest("http://acme.localhost:3000/profile", {
        host: "acme.localhost:3000",
      }),
    );
    const settingsRes = await runMiddleware(
      makeNextRequest("http://acme.localhost:3000/settings", {
        host: "acme.localhost:3000",
      }),
    );
    const billingRes = await runMiddleware(
      makeNextRequest("http://acme.localhost:3000/settings?section=org-billing", {
        host: "acme.localhost:3000",
      }),
    );

    expect((profileRes as { _type: string })._type).toBe("redirect");
    expect((profileRes as { _redirectUrl: string })._redirectUrl).toBe(
      "http://acme.localhost:3000/settings?section=org-billing",
    );
    expect((settingsRes as { _type: string })._type).toBe("redirect");
    expect((settingsRes as { _redirectUrl: string })._redirectUrl).toBe(
      "http://acme.localhost:3000/settings?section=org-billing",
    );
    expect((billingRes as { _type: string })._type).toBe("next");
  });

  it("redirects non-gridmaster from /gridmaster to /schedule", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "super_admin",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    const req = makeNextRequest("http://acme.localhost:3000/gridmaster", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toContain("/schedule");
  });

  describe("a DubGrid team member", () => {
    const claims = { platform_role: "none", platform_staff_role: "support", sub: "team-1" };
    const visit = (host: string, path: string) =>
      runMiddleware(makeNextRequest(`http://${host}${path}`, { host }));

    it.each(["/gridmaster", "/profile"])("opens %s on the Gridmaster host", async (path) => {
      mockSessionWithClaims(claims);
      const res = await visit("gridmaster.localhost:3000", path);
      expect((res as { _type: string })._type).toBe("next");
    });

    it.each(["/schedule", "/settings", "/dashboard", "/people", "/gridmasters"])(
      "sends %s back to the portal",
      async (path) => {
        mockSessionWithClaims(claims);
        const res = await visit("gridmaster.localhost:3000", path);
        expect((res as { _redirectUrl: string })._redirectUrl).toBe(
          "http://gridmaster.localhost:3000/gridmaster",
        );
      },
    );

    it("leaves an organization's address for the portal", async () => {
      mockSessionWithClaims(claims);
      const res = await visit("acme.localhost:3000", "/gridmaster");
      expect((res as { _redirectUrl: string })._redirectUrl).toBe(
        "http://gridmaster.localhost:3000/gridmaster",
      );
    });

    it("can't open the portal with a role that isn't on the team", async () => {
      mockSessionWithClaims({ ...claims, platform_staff_role: "owner", org_role: "user" });
      const res = await visit("gridmaster.localhost:3000", "/gridmaster");
      expect((res as { _redirectUrl: string })._redirectUrl).toContain("/login");
    });
  });

  it("redirects gridmaster from the apex to the Gridmaster subdomain", async () => {
    mockSessionWithClaims({
      platform_role: "gridmaster",
      org_role: "user",
      sub: "gm-1",
    });
    const req = makeNextRequest("http://localhost:3000/gridmaster");
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toBe(
      "http://gridmaster.localhost:3000/gridmaster",
    );
  });

  it("hands the theme cookie to the Gridmaster subdomain, whose storage is separate in dev", async () => {
    mockSessionWithClaims({
      platform_role: "gridmaster",
      org_role: "user",
      sub: "gm-1",
    });
    const req = makeNextRequest("http://localhost:3000/gridmaster", {
      cookies: [{ name: "dg-theme", value: "dark" }],
    });
    const res = await runMiddleware(req);
    expect((res as { _redirectUrl: string })._redirectUrl).toBe(
      "http://gridmaster.localhost:3000/gridmaster?theme=dark",
    );
  });
});

describe("middleware: role headers", () => {
  // Nothing reads them, so on the response they only told the browser the
  // session's role, organization and impersonation state.
  it("sends no x-dubgrid headers to the browser", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "admin",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    const req = makeNextRequest("http://acme.localhost:3000/schedule", {
      host: "acme.localhost:3000",
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
    const names = [...(res as { headers: Headers }).headers.keys()];
    expect(names.filter((name) => name.startsWith("x-dubgrid-"))).toEqual([]);
  });

  it("does not forward x-dubgrid headers a client sent", async () => {
    mockSessionWithClaims({
      platform_role: "none",
      org_role: "user",
      org_id: "org-1",
      org_slug: "acme",
      sub: "user-1",
    });
    const req = makeNextRequest("http://acme.localhost:3000/schedule", {
      host: "acme.localhost:3000",
      headers: { "x-dubgrid-role": "super_admin", "x-dubgrid-org-id": "org-2" },
    });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("next");
    // The mocked NextResponse.next exposes the forwarded request headers.
    expect((res as { headers: Headers }).headers.get("x-dubgrid-role")).toBeNull();
    expect((res as { headers: Headers }).headers.get("x-dubgrid-org-id")).toBeNull();
  });
});

describe("middleware: viewing an organization", () => {
  const VIEW_COOKIE = "dubgrid-organization-view";
  const view = { sessionId: "view-1", orgId: "org-2", orgSlug: "acme", orgRole: "admin" };
  const cookie = {
    name: VIEW_COOKIE,
    value: JSON.stringify({ sessionId: "view-1", expiresAt: "2999-01-01T00:00:00Z" }),
  };
  const support = { platform_role: "none", platform_staff_role: "support", sub: "team-1" };
  const visit = async (path: string) =>
    (await runMiddleware(
      makeNextRequest(`http://gridmaster.localhost:3000${path}`, { cookies: [cookie] }),
    )) as {
      _type: string;
      _redirectUrl?: string;
      cookies: { _jar: Record<string, { value: string }> };
    };

  it.each([
    ["the Owner", { platform_role: "gridmaster", org_role: "user", sub: "team-1" }],
    ["Support", support],
  ])("opens the organization's pages to %s as the role shown", async (_name, claims) => {
    mockSessionWithClaims(claims);
    mockVerifyOrganizationView.mockResolvedValue(view);
    for (const path of ["/schedule", "/settings", "/people"]) {
      const res = await visit(path);
      expect(res._type).toBe("next");
      expect(res.cookies._jar[VIEW_COOKIE]).toBeUndefined();
    }
    expect(mockVerifyOrganizationView).toHaveBeenCalledWith(expect.anything(), {
      sessionId: "view-1",
      viewerId: "team-1",
      authSessionId: "auth-session-1",
    });

    mockVerifyOrganizationView.mockResolvedValue({ ...view, orgRole: "user" });
    expect((await visit("/settings"))._redirectUrl).toContain("/schedule");
  });

  it("ends the view on the way into the portal", async () => {
    mockSessionWithClaims(support);
    mockVerifyOrganizationView.mockResolvedValue(view);
    const res = await visit("/gridmaster");
    expect(res._type).toBe("next");
    expect(res.cookies._jar[VIEW_COOKIE].value).toBe("");
    expect(mockEndOrganizationViewOnEscape).toHaveBeenCalledWith(
      expect.anything(),
      view,
      expect.objectContaining({ id: "team-1" }),
    );
  });

  it.each([
    ["the Owner", { platform_role: "gridmaster", org_role: "user", sub: "team-1" }],
    ["Support", support],
  ])("sends %s back to the portal once the view has ended", async (_name, claims) => {
    mockSessionWithClaims(claims);
    const res = await visit("/schedule");
    expect(res._redirectUrl).toBe("http://gridmaster.localhost:3000/gridmaster");
    expect(res.cookies._jar[VIEW_COOKIE].value).toBe("");
    expect(mockEndOrganizationViewOnEscape).not.toHaveBeenCalled();
  });

  it("opens no organization, and keeps refusing changes, while the view can't be checked", async () => {
    mockSessionWithClaims(support);
    mockVerifyOrganizationView.mockRejectedValue(new Error("db down"));
    const res = await visit("/schedule");
    expect(res._redirectUrl).toBe("http://gridmaster.localhost:3000/gridmaster");
    expect(res.cookies._jar[VIEW_COOKIE]).toBeUndefined();
  });

  it("isn't left for whoever signs in next", async () => {
    expect((await visit("/login")).cookies._jar[VIEW_COOKIE].value).toBe("");
  });
});

describe("middleware: a team member's sample organization", () => {
  const MEMBER = "11111111-1111-4111-8111-111111111111";
  const SIGN_IN = "22222222-2222-4222-8222-222222222222";
  const account = { sub: MEMBER, session_id: SIGN_IN };
  const support = { platform_role: "none", platform_staff_role: "support", ...account };
  const cookie = {
    name: SANDBOX_COOKIE_NAME,
    value: encodeSandboxCookieValue({
      sandboxOrgId: "33333333-3333-4333-8333-333333333333",
      userId: MEMBER,
      sessionId: SIGN_IN,
    }),
  };
  const mockSandbox = (sandbox: Record<string, unknown> | null) =>
    mockServiceFrom.mockImplementation(() => {
      const query = {
        select: () => query,
        eq: () => query,
        is: () => query,
        maybeSingle: async () => ({ data: sandbox, error: null }),
      };
      return query;
    });
  const visit = async (path: string) =>
    (await runMiddleware(
      makeNextRequest(`http://gridmaster.localhost:3000${path}`, { cookies: [cookie] }),
    )) as {
      _type: string;
      _redirectUrl?: string;
      cookies: { _jar: Record<string, { value: string }> };
    };

  it.each([
    ["the Owner", { platform_role: "gridmaster", org_role: "user", ...account }],
    ["Support", support],
  ])("opens its pages to %s as its Super Admin", async (_name, claims) => {
    mockSessionWithClaims(claims);
    mockSandbox({ id: "sample-1", slug: "sandbox-1", sandbox_source_org_id: null });
    for (const path of ["/schedule", "/settings", "/people"]) {
      const res = await visit(path);
      expect(res._type).toBe("next");
      expect(res.cookies._jar[SANDBOX_COOKIE_NAME]).toBeUndefined();
    }
  });

  it("is left, not ended, on the way into the portal", async () => {
    mockSessionWithClaims(support);
    mockSandbox({ id: "sample-1", slug: "sandbox-1", sandbox_source_org_id: null });
    const res = await visit("/gridmaster");
    expect(res._type).toBe("next");
    expect(res.cookies._jar[SANDBOX_COOKIE_NAME].value).toBe("");
  });

  it("opens nothing once it is gone", async () => {
    mockSessionWithClaims(support);
    mockSandbox(null);
    const res = await visit("/schedule");
    expect(res._redirectUrl).toBe("http://gridmaster.localhost:3000/gridmaster");
    expect(res.cookies._jar[SANDBOX_COOKIE_NAME].value).toBe("");
  });
});

describe("middleware: impersonation", () => {
  it("overrides claims when gridmaster has valid impersonation cookie", async () => {
    mockSessionWithClaims({
      platform_role: "gridmaster",
      org_role: "user",
      sub: "gm-1",
    });
    mockVerifyImpersonationSession.mockResolvedValue({
      targetUserId: "u-2",
      targetOrgId: "org-2",
      targetOrgRole: "admin",
      targetOrgSlug: "acme",
    });
    const impData = {
      sessionId: "s-1",
      targetUserId: "u-2",
      targetOrgId: "org-2",
      targetOrgSlug: "acme",
      targetOrgRole: "super_admin",
      targetEmail: "test@example.com",
      targetOrgName: "Acme",
      justification: "debug",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    const rawCookie = `dubgrid-impersonation=${encodeURIComponent(JSON.stringify(impData))}`;
    const req = makeNextRequest("http://acme.localhost:3000/schedule", {
      host: "acme.localhost:3000",
      rawCookie,
    });
    const res = await runMiddleware(req);
    // A Gridmaster's own claims would send it to the Gridmaster host.
    expect((res as { _type: string })._type).toBe("next");
    expect(mockVerifyImpersonationSession).toHaveBeenCalledWith(
      expect.anything(),
      "s-1",
      "gm-1",
      "auth-session-1",
    );
  });

  it("clears the cookie and does not override claims when the session isn't verified (forged or expired)", async () => {
    mockSessionWithClaims({
      platform_role: "gridmaster",
      org_role: "user",
      sub: "gm-1",
    });
    mockVerifyImpersonationSession.mockResolvedValue(null);
    const impData = {
      sessionId: "forged-session",
      targetUserId: "u-2",
      targetOrgId: "org-2",
      targetOrgSlug: "acme",
      targetOrgRole: "super_admin",
      targetEmail: "test@example.com",
      targetOrgName: "Acme",
      justification: "debug",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    const rawCookie = `dubgrid-impersonation=${encodeURIComponent(JSON.stringify(impData))}`;
    const req = makeNextRequest("http://localhost:3000/schedule", { rawCookie });
    const res = await runMiddleware(req);
    const cookieJar = (res as { cookies: { _jar: Record<string, unknown> } }).cookies._jar;
    expect(cookieJar["dubgrid-impersonation"]).toBeDefined();
  });

  it("clears expired impersonation cookie", async () => {
    mockSessionWithClaims({
      platform_role: "gridmaster",
      org_role: "user",
      sub: "gm-1",
    });
    const impData = {
      sessionId: "s-1",
      targetUserId: "u-2",
      targetOrgId: "org-2",
      targetOrgSlug: "acme",
      targetOrgRole: "admin",
      targetEmail: "test@example.com",
      targetOrgName: "Acme",
      justification: "debug",
      expiresAt: new Date(Date.now() - 5000).toISOString(), // expired
    };
    const rawCookie = `dubgrid-impersonation=${encodeURIComponent(JSON.stringify(impData))}`;
    const req = makeNextRequest("http://localhost:3000/schedule", { rawCookie });
    const res = await runMiddleware(req);
    // Cookie should be cleared
    const cookieJar = (res as { cookies: { _jar: Record<string, unknown> } }).cookies._jar;
    expect(cookieJar["dubgrid-impersonation"]).toBeDefined();
  });

  it("clears malformed impersonation cookie", async () => {
    mockSessionWithClaims({
      platform_role: "gridmaster",
      org_role: "user",
      sub: "gm-1",
    });
    const rawCookie = "dubgrid-impersonation=not-valid-json";
    const req = makeNextRequest("http://localhost:3000/schedule", { rawCookie });
    const res = await runMiddleware(req);
    const cookieJar = (res as { cookies: { _jar: Record<string, unknown> } }).cookies._jar;
    expect(cookieJar["dubgrid-impersonation"]).toBeDefined();
  });

  it("auto-ends impersonation, then sends gridmaster to its subdomain", async () => {
    mockSessionWithClaims({
      platform_role: "gridmaster",
      org_role: "user",
      sub: "gm-1",
    });
    const impData = {
      sessionId: "s-1",
      targetUserId: "u-2",
      targetOrgId: "org-2",
      targetOrgSlug: "acme",
      targetOrgRole: "admin",
      targetEmail: "test@example.com",
      targetOrgName: "Acme",
      justification: "debug",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    const rawCookie = `dubgrid-impersonation=${encodeURIComponent(JSON.stringify(impData))}`;
    const req = makeNextRequest("http://localhost:3000/gridmaster", { rawCookie });
    const res = await runMiddleware(req);
    expect((res as { _type: string })._type).toBe("redirect");
    expect((res as { _redirectUrl: string })._redirectUrl).toBe(
      "http://gridmaster.localhost:3000/gridmaster",
    );
  });
});
