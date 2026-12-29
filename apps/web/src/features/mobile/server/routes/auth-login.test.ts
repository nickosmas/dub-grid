import { leadRow } from "@/__tests__/helpers/platform-lead-row";
import { beforeEach, describe, expect, it, vi } from "vitest";

const checkRateLimit = vi.fn();
const peekRateLimit = vi.fn(async () => ({ limited: false, misconfigured: false }));
const getServiceClient = vi.fn();
const createClient = vi.fn();
const writeSecurityAuditEvent = vi.fn();
const endUserSession = vi.fn();
const verifyAccessToken = vi.fn();
// Collects each task so a test can run the deferred work, not just see that
// after() was called.
const scheduled: Array<() => unknown> = [];
const after = vi.fn((task: () => unknown) => {
  scheduled.push(task);
});
const runScheduled = () => Promise.all(scheduled.splice(0).map((task) => task()));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => after(task),
}));

vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit,
  peekRateLimit,
  loginIpLimiter: {},
  loginLimiter: {},
  loginAccountLimiter: {},
  loginAccountKey: (hash: string) => `login:account:${hash}`,
  loginKey: (hash: string, ip: string) => `login:email:${hash}:${ip}`,
  noteLoginLock: vi.fn(),
  loginSurgeLimiter: {},
}));

vi.mock("@/lib/auth/security-audit", () => ({
  writeSecurityAuditEvent,
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient,
}));

vi.mock("@/lib/auth/revocation", () => ({
  endUserSession,
}));

vi.mock("@/lib/auth/verify-token", () => ({
  verifyAccessToken,
}));

const resolveMobileAuthForToken = vi.fn(async (_token: string): Promise<unknown> => null);
const buildMobileBootstrap = vi.fn();
vi.mock("@/features/mobile/server", () => ({
  resolveMobileAuthForToken: (token: string) => resolveMobileAuthForToken(token),
}));
vi.mock("./bootstrap", () => ({
  buildMobileBootstrap: (auth: unknown) => buildMobileBootstrap(auth),
}));

async function bootstrapFixture() {
  const { mobileBootstrapResponseSchema, mobilePermissionsSchema } =
    await import("@dubgrid/contracts");
  return mobileBootstrapResponseSchema.parse({
    user: {
      id: "11111111-1111-4111-8111-111111111111",
      email: "m@dubgrid.com",
      firstName: "Morgan",
      lastName: "Lee",
    },
    currentOrg: {
      id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
      name: "DubGrid Health",
      slug: "dubgrid-health",
      timezone: "America/Los_Angeles",
      shiftDisplayMode: "code",
      labels: {
        focusArea: "Focus Areas",
        certification: "Certifications",
        role: "Roles",
        department: "Departments",
      },
      featureFlags: {},
    },
    memberships: [],
    effectiveRole: "admin",
    permissions: Object.fromEntries(
      Object.keys(mobilePermissionsSchema.shape).map((key) => [key, false]),
    ),
    linkedEmployee: null,
    absenceTypes: [],
    focusAreas: [],
    unreadNotificationCount: 0,
  });
}

const DEFAULT_ORG_ID = "577a93d3-8f6a-4b45-a93d-b9731122ce11";
/** Some other organization this user also belongs to. */
const OTHER_ORG_ID = "6f1d0a52-6a9c-4a3a-9c2f-2f5a1f0b8e44";

/**
 * A structurally real access token carrying an org_id claim.
 *
 * The login flow decides whether a switch is still needed by reading the org
 * out of the token it was just handed, so these fixtures have to be decodable
 * JWTs rather than opaque strings. It used to read `is_active` off
 * get_my_organizations instead — a value derived from the user's GLOBAL profile
 * default, which any of their other devices can move.
 */
function tokenForOrg(orgId: string | null): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value))
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

  return [
    encode({ alg: "HS256", typ: "JWT" }),
    encode(
      orgId
        ? { sub: "8af6f242-c060-4920-a7db-91b4cb66fd26", org_id: orgId }
        : { sub: "8af6f242-c060-4920-a7db-91b4cb66fd26" },
    ),
    "signature",
  ].join(".");
}

function createServiceClientMock(input?: {
  organization?: {
    id: string;
    name: string;
    slug: string;
    suspended_at?: string | null;
    subscription_status?: string | null;
    trial_ends_at?: string | null;
  } | null;
  profile?: {
    platform_role: string | null;
  } | null;
}) {
  return {
    from: vi.fn((table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue(
            table === "organizations"
              ? {
                  data:
                    input && "organization" in input
                      ? (input.organization ?? null)
                      : {
                          id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
                          name: "DubGrid Health",
                          slug: "dubgrid-health",
                          suspended_at: null,
                          subscription_status: "active",
                          trial_ends_at: null,
                        },
                  error: null,
                }
              : {
                  data: table === "platform_leads" ? leadRow(input?.profile) : null,
                  error: null,
                },
          ),
        })),
      })),
    })),
  };
}

function createSessionClientMock(input?: {
  memberships?: Array<{
    org_id: string;
    org_name: string;
    org_slug: string | null;
    org_role?: string;
    is_active: boolean;
  }>;
  switchError?: { message: string } | null;
  refreshSession?: {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    token_type: string;
  } | null;
  factors?: Array<{
    id: string;
    friendly_name?: string | null;
    factor_type: "totp";
    status: "verified";
    created_at?: string;
    updated_at?: string;
  }>;
  signInError?: { message: string; status?: number } | null;
  /**
   * The org the freshly signed-in token is pinned to. Defaults to the org being
   * logged into, i.e. nothing to reconcile.
   */
  signedInOrgId?: string | null;
}) {
  const rpc = vi.fn(async (fn: string) => {
    if (fn === "get_my_organizations") {
      return {
        data: input?.memberships ?? [
          {
            org_id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
            org_name: "DubGrid Health",
            org_slug: "dubgrid-health",
            is_active: true,
          },
        ],
        error: null,
      };
    }

    if (fn === "switch_org") {
      return {
        data: null,
        error: input?.switchError ?? null,
      };
    }

    throw new Error(`Unexpected rpc ${fn}`);
  });

  let heldSession: { access_token: string } | null = null;
  const signInWithPassword = vi.fn().mockResolvedValue({
    data: input?.signInError
      ? {
          session: null,
          user: null,
        }
      : {
          session: {
            access_token: tokenForOrg(
              input?.signedInOrgId === undefined ? DEFAULT_ORG_ID : input.signedInOrgId,
            ),
            refresh_token: "refresh-token",
            expires_in: 3600,
            token_type: "bearer",
          },
          user: {
            id: "8af6f242-c060-4920-a7db-91b4cb66fd26",
            email: "manager@dubgrid.com",
            email_confirmed_at: "2026-04-17T00:00:00.000Z",
            factors: input?.factors ?? [],
            user_metadata: {
              first_name: "Mina",
              last_name: "Diaz",
            },
          },
        },
    error: input?.signInError ?? null,
  });

  return {
    rpc,
    auth: {
      // Like the real ephemeral client, it holds what sign-in returned.
      signInWithPassword: vi.fn(async (...args: unknown[]) => {
        const result = await signInWithPassword(...args);
        heldSession = result.data.session;
        return result;
      }),
      getSession: vi.fn(async () => ({ data: { session: heldSession }, error: null })),
      refreshSession: vi.fn().mockResolvedValue({
        data: {
          session: input?.refreshSession ?? {
            access_token: "switched-access-token",
            refresh_token: "switched-refresh-token",
            expires_in: 3600,
            token_type: "bearer",
          },
        },
        error: null,
      }),
    },
  };
}

/**
 * A login request whose client can be made to walk away mid-flight.
 *
 * The signal is defined on the request rather than passed to the constructor:
 * jsdom's AbortSignal is a different class from the one undici's Request
 * accepts, so RequestInit rejects it outright.
 */
function abandonedRequest() {
  let aborted = false;
  const request = new Request("http://localhost/api/mobile/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({
      orgSlug: "dubgrid-health",
      email: "manager@dubgrid.com",
      password: "super-secret",
    }),
  });
  Object.defineProperty(request, "signal", { get: () => ({ aborted }) });
  return {
    request,
    abandon: () => {
      aborted = true;
    },
  };
}

describe("mobile auth login route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    scheduled.length = 0;
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "anon-key");
    writeSecurityAuditEvent.mockResolvedValue(undefined);
  });

  it("returns 403 ACCOUNT_DISABLED when the JWT hook refuses a terminated employee", async () => {
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    getServiceClient.mockReturnValue(createServiceClientMock());
    createClient.mockReturnValue(
      createSessionClientMock({
        signInError: {
          message: "Your account has been disabled. Contact your organization admin.",
        },
      }),
    );

    const { POST } = await import("./auth-login");
    const response = await POST(
      new Request("http://localhost/api/mobile/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          orgSlug: "dubgrid-health",
          email: "manager@dubgrid.com",
          password: "super-secret",
        }),
      }) as never,
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "Your account has been disabled. Contact your organization admin.",
      code: "ACCOUNT_DISABLED",
    });
  });

  it("returns 403 ACCOUNT_SUSPENDED when the JWT hook refuses a suspended employee", async () => {
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    getServiceClient.mockReturnValue(createServiceClientMock());
    createClient.mockReturnValue(
      createSessionClientMock({
        signInError: {
          message: "Your access has been suspended. Contact your organization admin.",
        },
      }),
    );

    const { POST } = await import("./auth-login");
    const response = await POST(
      new Request("http://localhost/api/mobile/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          orgSlug: "dubgrid-health",
          email: "manager@dubgrid.com",
          password: "super-secret",
        }),
      }) as never,
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "Your access has been suspended. Contact your organization admin.",
      code: "ACCOUNT_SUSPENDED",
    });
  });

  it("passes on a suspension's end from the hook's refusal (51g3)", async () => {
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    getServiceClient.mockReturnValue(createServiceClientMock());
    createClient.mockReturnValue(
      createSessionClientMock({
        signInError: {
          message:
            "Your access has been suspended. Contact your organization admin. Until 2026-11-20.",
        },
      }),
    );

    const { POST } = await import("./auth-login");
    const response = await POST(
      new Request("http://localhost/api/mobile/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          orgSlug: "dubgrid-health",
          email: "manager@dubgrid.com",
          password: "super-secret",
        }),
      }) as never,
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "Your access has been suspended. Contact your organization admin.",
      code: "ACCOUNT_SUSPENDED",
      suspendedUntil: "2026-11-20",
    });
  });

  it("returns 429 when the mobile login rate limit is hit", async () => {
    checkRateLimit.mockResolvedValue({
      limited: true,
      misconfigured: false,
      reset: Date.now() + 10_000,
    });

    const { POST } = await import("./auth-login");
    const response = await POST(
      new Request("http://localhost/api/mobile/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          orgSlug: "dubgrid-health",
          email: "manager@dubgrid.com",
          password: "super-secret",
        }),
      }) as never,
    );

    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({
      error: "Too many sign-in attempts. Wait a few minutes and try again.",
    });
  });

  it("returns 403 when the signed-in user is not a member of the requested organization", async () => {
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    getServiceClient.mockReturnValue(createServiceClientMock());
    createClient.mockReturnValue(
      createSessionClientMock({
        memberships: [
          {
            org_id: "11111111-1111-4111-8111-111111111111",
            org_name: "Other Org",
            org_slug: "other-org",
            is_active: true,
          },
        ],
      }),
    );

    const { POST } = await import("./auth-login");
    const response = await POST(
      new Request("http://localhost/api/mobile/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          orgSlug: "dubgrid-health",
          email: "manager@dubgrid.com",
          password: "super-secret",
        }),
      }) as never,
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "Your account is not associated with that organization.",
    });
  });

  // The password was accepted, so a session exists whose tokens the phone
  // never receives; left alone it lists as a signed-in device nobody used.
  it.each([
    ["a Gridmaster", { profile: { platform_role: "gridmaster" } }, {}],
    [
      "a non-member",
      {},
      {
        memberships: [
          {
            org_id: OTHER_ORG_ID,
            org_name: "Other Org",
            org_slug: "other-org",
            is_active: true,
          },
        ],
      },
    ],
    [
      "a member of a locked organization",
      {
        organization: {
          id: DEFAULT_ORG_ID,
          name: "DubGrid Health",
          slug: "dubgrid-health",
          suspended_at: null,
          subscription_status: "trialing",
          trial_ends_at: "2026-01-01T00:00:00.000Z",
        },
      },
      {},
    ],
  ])("ends the session it created when it refuses %s", async (_who, service, session) => {
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    getServiceClient.mockReturnValue(createServiceClientMock(service));
    verifyAccessToken.mockResolvedValue({
      userId: "8af6f242-c060-4920-a7db-91b4cb66fd26",
      sessionId: "session-refused",
    });
    const sessionClient = createSessionClientMock(session);
    createClient.mockReturnValue(sessionClient);

    const { POST } = await import("./auth-login");
    const response = await POST(
      new Request("http://localhost/api/mobile/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          orgSlug: "dubgrid-health",
          email: "manager@dubgrid.com",
          password: "super-secret",
        }),
      }) as never,
    );

    expect(response.status).toBe(403);
    expect(verifyAccessToken).toHaveBeenCalledWith(tokenForOrg(DEFAULT_ORG_ID));
    expect(endUserSession).toHaveBeenCalledWith(
      "8af6f242-c060-4920-a7db-91b4cb66fd26",
      "session-refused",
    );
  });

  it("ends nothing when the password is wrong", async () => {
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    getServiceClient.mockReturnValue(createServiceClientMock());
    createClient.mockReturnValue(
      createSessionClientMock({
        signInError: { message: "Invalid login credentials", status: 400 },
      }),
    );

    const { POST } = await import("./auth-login");
    const response = await POST(
      new Request("http://localhost/api/mobile/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          orgSlug: "dubgrid-health",
          email: "manager@dubgrid.com",
          password: "wrong-password",
        }),
      }) as never,
    );

    expect(response.status).toBe(401);
    expect(endUserSession).not.toHaveBeenCalled();
  });

  it("returns a generic unavailable message for regular users when trial grace has ended", async () => {
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        organization: {
          id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
          name: "DubGrid Health",
          slug: "dubgrid-health",
          suspended_at: null,
          subscription_status: "trialing",
          trial_ends_at: "2026-01-01T00:00:00.000Z",
        },
      }),
    );
    createClient.mockReturnValue(
      createSessionClientMock({
        memberships: [
          {
            org_id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
            org_name: "DubGrid Health",
            org_slug: "dubgrid-health",
            org_role: "user",
            is_active: true,
          },
        ],
      }),
    );

    const { POST } = await import("./auth-login");
    const response = await POST(
      new Request("http://localhost/api/mobile/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          orgSlug: "dubgrid-health",
          email: "manager@dubgrid.com",
          password: "super-secret",
        }),
      }) as never,
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "Organization unavailable. Try again later.",
    });
  });

  // `is_active: true` here is the whole point: it is the value that used to
  // short-circuit the switch, and it is derived from the user's global profile
  // default, which another device moves whenever it switches orgs. The token
  // this device was just handed still names a different org, so the switch is
  // genuinely needed — skipping it returned a session pinned to OTHER_ORG_ID
  // while the response named DubGrid Health, and every later request resolved
  // the other org's roster and permissions from the claim.
  it("switches org context when the issued token names a different org, whatever is_active says", async () => {
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    getServiceClient.mockReturnValue(createServiceClientMock());
    const sessionClient = createSessionClientMock({
      signedInOrgId: OTHER_ORG_ID,
      memberships: [
        {
          org_id: DEFAULT_ORG_ID,
          org_name: "DubGrid Health",
          org_slug: "dubgrid-health",
          is_active: true,
        },
      ],
    });
    createClient.mockReturnValue(sessionClient);

    const { POST } = await import("./auth-login");
    const response = await POST(
      new Request("http://localhost/api/mobile/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          orgSlug: "dubgrid-health",
          email: "manager@dubgrid.com",
          password: "super-secret",
        }),
      }) as never,
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(sessionClient.rpc).toHaveBeenCalledWith("switch_org", {
      target_org_id: DEFAULT_ORG_ID,
    });
    expect(payload).toMatchObject({
      session: {
        accessToken: "switched-access-token",
        refreshToken: "switched-refresh-token",
      },
      organization: {
        slug: "dubgrid-health",
      },
      user: {
        email: "manager@dubgrid.com",
      },
    });
  });

  it("discards the session and answers 504 when the phone has stopped waiting", async () => {
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    getServiceClient.mockReturnValue(createServiceClientMock());
    verifyAccessToken.mockResolvedValue({
      userId: "8af6f242-c060-4920-a7db-91b4cb66fd26",
      sessionId: "session-abandoned",
    });

    const { request, abandon } = abandonedRequest();
    const sessionClient = createSessionClientMock();
    // The phone gives up while the server is still signing in, which is the
    // whole shape of F-78: the session gets made either way.
    const signIn = sessionClient.auth.signInWithPassword;
    sessionClient.auth.signInWithPassword = vi.fn(async (...args: Parameters<typeof signIn>) => {
      abandon();
      return signIn(...args);
    });
    createClient.mockReturnValue(sessionClient);

    const { POST } = await import("./auth-login");
    const response = await POST(request as never);
    const payload = await response.json();

    expect(response.status).toBe(504);
    // The refusal record is written before answering, unlike a success.
    expect(writeSecurityAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ event: "security.auth.login" }),
    );
    // No tokens: handing them back is what leaves the orphan behind.
    expect(payload.session).toBeUndefined();
    expect(endUserSession).toHaveBeenCalledWith(
      "8af6f242-c060-4920-a7db-91b4cb66fd26",
      "session-abandoned",
    );
    expect(writeSecurityAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({ clientGone: true, sessionDiscarded: true }),
      }),
    );
  });

  it("still answers 504 when the session cannot be discarded", async () => {
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    getServiceClient.mockReturnValue(createServiceClientMock());
    verifyAccessToken.mockResolvedValue({
      userId: "8af6f242-c060-4920-a7db-91b4cb66fd26",
      sessionId: "session-abandoned",
    });
    endUserSession.mockRejectedValue(new Error("provider unreachable"));

    const { request, abandon } = abandonedRequest();
    const sessionClient = createSessionClientMock();
    const signIn = sessionClient.auth.signInWithPassword;
    sessionClient.auth.signInWithPassword = vi.fn(async (...args: Parameters<typeof signIn>) => {
      abandon();
      return signIn(...args);
    });
    createClient.mockReturnValue(sessionClient);

    const { POST } = await import("./auth-login");
    const response = await POST(request as never);

    // A cleanup failure must not turn into a 500 that hides the real outcome.
    expect(response.status).toBe(504);
    expect(writeSecurityAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({ clientGone: true, sessionDiscarded: false }),
      }),
    );
  });

  it("leaves a login the phone is still waiting for alone", async () => {
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    getServiceClient.mockReturnValue(createServiceClientMock());
    createClient.mockReturnValue(createSessionClientMock());

    const { POST } = await import("./auth-login");
    const response = await POST(
      new Request("http://localhost/api/mobile/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          orgSlug: "dubgrid-health",
          email: "manager@dubgrid.com",
          password: "super-secret",
        }),
      }) as never,
    );

    expect(response.status).toBe(200);
    expect(endUserSession).not.toHaveBeenCalled();
    // The success record is written after the response, not before it.
    expect(writeSecurityAuditEvent).not.toHaveBeenCalled();
    await runScheduled();
    expect(writeSecurityAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "security.auth.login",
        outcome: "succeeded",
        reason: "accepted",
      }),
    );
  });

  it("returns an MFA-required login payload without rejecting verified TOTP users", async () => {
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    getServiceClient.mockReturnValue(createServiceClientMock());
    createClient.mockReturnValue(
      createSessionClientMock({
        factors: [
          {
            id: "factor-123",
            friendly_name: "DubGrid Authenticator",
            factor_type: "totp",
            status: "verified",
          },
        ],
      }),
    );

    const { POST } = await import("./auth-login");
    const response = await POST(
      new Request("http://localhost/api/mobile/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          orgSlug: "dubgrid-health",
          email: "manager@dubgrid.com",
          password: "super-secret",
        }),
      }) as never,
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({
      session: {
        // The original token, untouched: it already names the org being logged
        // into, so there is nothing to reconcile and no refresh to burn.
        accessToken: tokenForOrg(DEFAULT_ORG_ID),
        refreshToken: "refresh-token",
      },
      mfaRequired: true,
      mfa: {
        factorId: "factor-123",
        friendlyName: "DubGrid Authenticator",
      },
      organization: {
        slug: "dubgrid-health",
      },
    });
    await runScheduled();
    expect(writeSecurityAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        event: "security.auth.login",
        outcome: "challenged",
        reason: "second_factor_required",
      }),
    );
  });

  it("never invokes auth methods on the shared service client (poisoning regression guard)", async () => {
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });

    // Trap every access to `auth.*` on the service client. The shared
    // singleton must only see `.from()` reads + `auth.admin.*`; any other
    // auth call would set a session on it and downgrade every subsequent
    // service-role query to that user's RLS scope.
    const serviceAuthAccess = vi.fn();
    const sneakyServiceClient = {
      ...createServiceClientMock(),
      auth: new Proxy({} as Record<string, unknown>, {
        get: (_target, prop) => {
          serviceAuthAccess(prop);
          return undefined;
        },
      }),
    };
    getServiceClient.mockReturnValue(sneakyServiceClient);
    createClient.mockReturnValue(createSessionClientMock());

    const { POST } = await import("./auth-login");
    const response = await POST(
      new Request("http://localhost/api/mobile/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          orgSlug: "dubgrid-health",
          email: "manager@dubgrid.com",
          password: "super-secret",
        }),
      }) as never,
    );

    expect(response.status).toBe(200);
    expect(serviceAuthAccess).not.toHaveBeenCalled();
  });

  it("returns 404 when the requested organization slug does not exist", async () => {
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        organization: null,
      }),
    );

    const { POST } = await import("./auth-login");
    const response = await POST(
      new Request("http://localhost/api/mobile/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          orgSlug: "missing-org",
          email: "manager@dubgrid.com",
          password: "super-secret",
        }),
      }) as never,
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: "Couldn't find that organization. Check the domain and try again.",
    });
  });

  describe("the bootstrap sent with a sign-in", () => {
    function signIn() {
      checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
      getServiceClient.mockReturnValue(createServiceClientMock());
      createClient.mockReturnValue(createSessionClientMock());
      return import("./auth-login").then(({ POST }) =>
        POST(
          new Request("http://localhost/api/mobile/v1/auth/login", {
            method: "POST",
            body: JSON.stringify({
              orgSlug: "dubgrid-health",
              email: "manager@dubgrid.com",
              password: "super-secret",
            }),
          }) as never,
        ),
      );
    }

    it("carries what GET /bootstrap would answer for the new session", async () => {
      const bootstrap = await bootstrapFixture();
      resolveMobileAuthForToken.mockResolvedValueOnce({ auth: "context" });
      buildMobileBootstrap.mockResolvedValueOnce(bootstrap);

      const response = await signIn();

      expect(response.status).toBe(200);
      expect((await response.json()).bootstrap).toEqual(bootstrap);
      expect(buildMobileBootstrap).toHaveBeenCalledWith({ auth: "context" });
    });

    it("signs in without it when the new session cannot be resolved", async () => {
      resolveMobileAuthForToken.mockResolvedValueOnce(null);

      const response = await signIn();

      expect(response.status).toBe(200);
      expect((await response.json()).bootstrap).toBeUndefined();
      expect(buildMobileBootstrap).not.toHaveBeenCalled();
    });

    it("signs in without it when building it fails", async () => {
      resolveMobileAuthForToken.mockResolvedValueOnce({ auth: "context" });
      buildMobileBootstrap.mockRejectedValueOnce(new Error("bootstrap read failed"));

      const response = await signIn();

      expect(response.status).toBe(200);
      expect((await response.json()).bootstrap).toBeUndefined();
    });
  });
});
