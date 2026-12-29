import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireSensitiveActionAuth = vi.fn();
const forbidIfSandboxCookie = vi.fn();
const validateCsrfOrigin = vi.fn();
const checkRateLimit = vi.fn();
const getServiceClient = vi.fn();
const canDeleteAccountDirectly = vi.fn();
const captureException = vi.fn();
const loggerError = vi.fn();
const loggerInfo = vi.fn();

const holds = vi.hoisted(() => ({ people: [] as string[], organizations: [] as string[] }));
vi.mock("@/lib/db/legal-holds", () => ({
  ACCOUNT_KEPT_MESSAGE: "kept",
  isAccountHeld: async (_db: unknown, id: string) => holds.people.includes(id),
  readHeldAccounts: async () => new Set(holds.people),
  readHeldOrganizations: async () => holds.organizations,
}));
vi.mock("@/lib/api-auth", () => ({
  requireSensitiveActionAuth: (req: NextRequest) => requireSensitiveActionAuth(req),
  forbidIfSandboxCookie: (req: NextRequest) => forbidIfSandboxCookie(req),
}));
vi.mock("@/lib/csrf", () => ({
  validateCsrfOrigin: (req: NextRequest) => validateCsrfOrigin(req),
}));
vi.mock("@/lib/rate-limit", () => ({
  apiLimiter: {},
  checkRateLimit: (...args: unknown[]) => checkRateLimit(...args),
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => getServiceClient(),
}));
vi.mock("@/features/account/server", () => ({
  canDeleteAccountDirectly: (...args: unknown[]) => canDeleteAccountDirectly(...args),
}));
const isPlatformTeamAccount = vi.fn();
vi.mock("@/lib/platform-team", () => ({
  isPlatformTeamAccount: (...args: unknown[]) => isPlatformTeamAccount(...args),
}));
vi.mock("@/lib/sentry", () => ({
  captureException: (...args: unknown[]) => captureException(...args),
}));
const scheduleAccountDeletedNotice = vi.fn();
vi.mock("@/features/account/server/account-deleted-notice", () => ({
  scheduleAccountDeletedNotice: (...args: unknown[]) => scheduleAccountDeletedNotice(...args),
}));
const rejectDeletedAccountTokens = vi.fn();
vi.mock("@/features/account/server/account-deletion", () => ({
  rejectDeletedAccountTokens: (...args: unknown[]) => rejectDeletedAccountTokens(...args),
}));

const readAccountOrganizations = vi.fn();
vi.mock("@/features/employees/server/only-super-admin", () => ({
  readAccountOrganizations: (...args: unknown[]) => readAccountOrganizations(...args),
}));
const dispatchAfterResponse = vi.fn();
vi.mock("@/features/notifications/server/after-response", () => ({
  dispatchNotificationEventAfterResponse: (...args: unknown[]) => dispatchAfterResponse(...args),
}));

vi.mock("@/lib/logger", () => ({
  default: {
    error: (...args: unknown[]) => loggerError(...args),
    info: (...args: unknown[]) => loggerInfo(...args),
  },
}));

const USER_ID = "00000000-0000-0000-0000-000000000001";
const ORG_ID = "11111111-1111-1111-1111-111111111111";

type ServiceOpts = {
  platformRole?: "user" | "admin" | "super_admin" | "gridmaster" | null;
  staff?: Array<Record<string, unknown>>;
  startedOrgIds?: string[];
  cleanupFailures?: Set<string>;
  authDeleteError?: { message: string } | null;
  auditError?: { message: string } | null;
  deletionStarted?: boolean;
  keepError?: { message: string };
};

function buildServiceClient(opts: ServiceOpts) {
  isPlatformTeamAccount.mockResolvedValue(opts.platformRole === "gridmaster");
  const cleanup = opts.cleanupFailures ?? new Set<string>();
  const auditInsert = vi.fn(async () => ({ error: opts.auditError ?? null }));
  const authDeleteUser = vi.fn(async () => ({
    error: opts.authDeleteError ?? null,
  }));

  const rpc = vi.fn(async (_name: string) => ({ error: opts.keepError ?? null }));
  const client = {
    rpc,
    auth: { admin: { deleteUser: authDeleteUser } },
    from: (table: string) => {
      if (table === "profiles") {
        const profileMaybeSingle = vi.fn(async () => ({
          data: { platform_role: opts.platformRole ?? "user" },
          error: null,
        }));
        const deleteEq = vi.fn(async () => ({
          error: cleanup.has("profiles") ? { message: "fail" } : null,
        }));
        const delete_ = vi.fn(() => ({ eq: deleteEq }));
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({ single: profileMaybeSingle })),
          })),
          delete: delete_,
        };
      }
      if (table === "organization_memberships") {
        const deleteEq = vi.fn(async () => ({
          error: cleanup.has("organization_memberships") ? { message: "fail" } : null,
        }));
        return {
          delete: vi.fn(() => ({ eq: deleteEq })),
        };
      }
      if (table === "employees") {
        const updateEq = vi.fn(async () => ({
          error: cleanup.has("employees") ? { message: "fail" } : null,
        }));
        return {
          select: () => ({ eq: async () => ({ data: opts.staff ?? [], error: null }) }),
          update: vi.fn(() => ({ eq: updateEq })),
        };
      }
      if (
        table === "notification_preferences" ||
        table === "user_sessions" ||
        table === "cookie_consents" ||
        table === "terms_acceptances"
      ) {
        const deleteEq = vi.fn(async () => ({
          error: cleanup.has(table) ? { message: "fail" } : null,
        }));
        return { delete: vi.fn(() => ({ eq: deleteEq })) };
      }
      if (table === "audit_log") {
        const limit = vi.fn(async () => ({
          data: opts.deletionStarted ? [{ id: 1 }] : [],
          error: null,
        }));
        const eq3 = vi.fn(() => ({
          gte: vi.fn(() => ({
            limit,
            not: async () => ({
              data: (opts.startedOrgIds ?? []).map((org_id) => ({ org_id })),
              error: null,
            }),
          })),
        }));
        const eq2 = vi.fn(() => ({ eq: eq3 }));
        const eq1 = vi.fn(() => ({ eq: eq2 }));
        return { insert: auditInsert, select: vi.fn(() => ({ eq: eq1 })) };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return { client, auditInsert, authDeleteUser, rpc };
}

function makeRequest(body: unknown): NextRequest {
  return new NextRequest("https://app.test/api/auth/delete-account", {
    method: "DELETE",
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  forbidIfSandboxCookie.mockReturnValue(null);
  validateCsrfOrigin.mockReturnValue(null);
  checkRateLimit.mockResolvedValue({
    limited: false,
    reset: 0,
    misconfigured: false,
  });
  canDeleteAccountDirectly.mockResolvedValue(true);
  readAccountOrganizations.mockResolvedValue({ orgIds: [], isOnlySuperAdmin: false });
  requireSensitiveActionAuth.mockResolvedValue({
    user: { id: USER_ID, email: "u@test.com" },
    session: { access_token: "tok" },
    claims: { org_id: ORG_ID },
  });
});

async function importRoute() {
  return import("./route");
}

describe("DELETE /api/auth/delete-account", () => {
  it("stops when the memberships can't be read", async () => {
    readAccountOrganizations.mockRejectedValue(new Error("read failed"));
    const { client, authDeleteUser, auditInsert } = buildServiceClient({});
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(res.status).toBe(500);
    expect(auditInsert).not.toHaveBeenCalled();
    expect(authDeleteUser).not.toHaveBeenCalled();
  });

  it("logs the deletion in each organization and tells its other Super Admins", async () => {
    readAccountOrganizations.mockResolvedValue({
      orgIds: [ORG_ID, "org-2"],
      isOnlySuperAdmin: false,
    });
    const { client, auditInsert } = buildServiceClient({
      staff: [{ org_id: ORG_ID, first_name: "Dana", last_name: "Reed", status: "active" }],
    });
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));

    expect(res.status).toBe(200);
    expect(auditInsert).toHaveBeenLastCalledWith([
      expect.objectContaining({
        action: "account.deleted",
        org_id: ORG_ID,
        details: { name: "Dana Reed", email: "u@test.com", reason: "self_deleted" },
      }),
      expect.objectContaining({ action: "account.deleted", org_id: "org-2" }),
    ]);
    expect(dispatchAfterResponse.mock.calls).toEqual([
      [
        USER_ID,
        {
          action: "member_deleted_account",
          orgId: ORG_ID,
          name: "Dana Reed",
          stillActiveStaff: true,
        },
      ],
      [
        USER_ID,
        {
          action: "member_deleted_account",
          orgId: "org-2",
          name: "u@test.com",
          stillActiveStaff: false,
        },
      ],
    ]);
  });

  it("still logs it in the organizations a resumed deletion began in", async () => {
    const { client, auditInsert } = buildServiceClient({
      deletionStarted: true,
      startedOrgIds: [ORG_ID],
    });
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(auditInsert).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining({ action: "account.deleted", org_id: ORG_ID }),
    ]);
  });

  it("returns 429 when rate-limited", async () => {
    checkRateLimit.mockResolvedValueOnce({
      limited: true,
      reset: 1000,
      misconfigured: false,
    });
    const { client } = buildServiceClient({});
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(res.status).toBe(429);
  });

  it("returns STEP_UP_REQUIRED before accessing account data when proof is stale", async () => {
    requireSensitiveActionAuth.mockResolvedValueOnce({
      response: NextResponse.json(
        { error: "Confirm your identity.", code: "STEP_UP_REQUIRED", method: "password" },
        { status: 403 },
      ),
    });
    const { client, authDeleteUser } = buildServiceClient({});
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({ code: "STEP_UP_REQUIRED" });
    expect(getServiceClient).not.toHaveBeenCalled();
    expect(authDeleteUser).not.toHaveBeenCalled();
  });

  it("rejects gridmaster accounts", async () => {
    const { client, authDeleteUser } = buildServiceClient({
      platformRole: "gridmaster",
    });
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(res.status).toBe(403);
    expect(authDeleteUser).not.toHaveBeenCalled();
  });

  it("rejects when caller is the sole super_admin of an org", async () => {
    const { client, authDeleteUser } = buildServiceClient({});
    readAccountOrganizations.mockResolvedValue({ orgIds: [ORG_ID], isOnlySuperAdmin: true });
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(res.status).toBe(409);
    expect(authDeleteUser).not.toHaveBeenCalled();
  });

  it("rejects wrong confirmation text", async () => {
    const { client, authDeleteUser } = buildServiceClient({});
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "delete my account" }));
    expect(res.status).toBe(400);
    expect(authDeleteUser).not.toHaveBeenCalled();
  });

  it("deletes nothing when their name can't be kept for the history they are in", async () => {
    const { client, authDeleteUser, rpc } = buildServiceClient({ keepError: { message: "down" } });
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(res.status).toBe(500);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("keep_deleted_account", expect.anything());
    expect(authDeleteUser).not.toHaveBeenCalled();
  });

  it("aborts WITHOUT calling auth.deleteUser when a cleanup step fails", async () => {
    const { client, authDeleteUser, auditInsert } = buildServiceClient({
      cleanupFailures: new Set(["notification_preferences"]),
    });
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(res.status).toBe(500);
    expect(authDeleteUser).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalledWith([
      expect.objectContaining({ action: "account.deleted" }),
    ]);
    expect(captureException).toHaveBeenCalled();
  });

  it("returns 500 without writing audit when auth.deleteUser fails after cleanup", async () => {
    const { client, authDeleteUser, auditInsert } = buildServiceClient({
      authDeleteError: { message: "auth-down" },
    });
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(res.status).toBe(500);
    expect(authDeleteUser).toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalledWith([
      expect.objectContaining({ action: "account.deleted" }),
    ]);
    // The account still exists, so its tokens are left alone for the retry.
    expect(rejectDeletedAccountTokens).not.toHaveBeenCalled();
    expect(scheduleAccountDeletedNotice).not.toHaveBeenCalled();
    expect(captureException).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        extra: expect.objectContaining({
          context: "auth-delete-after-cleanup",
        }),
      }),
    );
  });

  it("happy path: cleanup, auth delete, audit, returns binary success", async () => {
    const { client, authDeleteUser, auditInsert } = buildServiceClient({});
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(res.status).toBe(200);
    expect(authDeleteUser).toHaveBeenCalledWith(USER_ID);
    // Web verifies tokens locally, so a deleted account's tokens are rejected
    // once the account is gone (41b1).
    expect(rejectDeletedAccountTokens).toHaveBeenCalledWith(
      USER_ID,
      "self-deletion-token-revocation",
    );
    expect(authDeleteUser.mock.invocationCallOrder[0]).toBeLessThan(
      rejectDeletedAccountTokens.mock.invocationCallOrder[0],
    );
    expect(scheduleAccountDeletedNotice).toHaveBeenCalledExactlyOnceWith("u@test.com");
    expect(authDeleteUser.mock.invocationCallOrder[0]).toBeLessThan(
      scheduleAccountDeletedNotice.mock.invocationCallOrder[0],
    );
    expect(auditInsert).toHaveBeenCalledWith([
      expect.objectContaining({ action: "account.deleted" }),
    ]);
    const audited = (auditInsert.mock.calls as unknown[][])
      .flatMap((call) => call[0] as { action: string; details: Record<string, unknown> }[])
      .find((row) => row.action === "account.deleted")!;
    // cleanupFailures should no longer be part of the audit details
    expect(audited.details).not.toHaveProperty("cleanupFailures");
    await expect(res.json()).resolves.toEqual({ success: true });
  });

  it("records that the deletion began before removing anything", async () => {
    const { client, auditInsert, authDeleteUser } = buildServiceClient({});
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(auditInsert).toHaveBeenNthCalledWith(1, [
      expect.objectContaining({
        action: "account.deletion_started",
        resource_type: "user",
        resource_id: USER_ID,
      }),
    ]);
    expect(auditInsert.mock.invocationCallOrder[0]).toBeLessThan(
      authDeleteUser.mock.invocationCallOrder[0],
    );
  });

  it("does not start deleting when the started record can't be written", async () => {
    const { client, authDeleteUser } = buildServiceClient({
      auditError: { message: "audit down" },
    });
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(res.status).toBe(500);
    expect(authDeleteUser).not.toHaveBeenCalled();
  });

  // The first attempt removed the membership that granted the permission, then
  // Auth failed. The retry used to fail the live permission check forever.
  it("lets the same user finish a deletion they began after the membership is gone", async () => {
    canDeleteAccountDirectly.mockResolvedValue(false);
    const { client, authDeleteUser, auditInsert } = buildServiceClient({
      deletionStarted: true,
    });
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(res.status).toBe(200);
    expect(authDeleteUser).toHaveBeenCalledWith(USER_ID);
    expect(auditInsert).not.toHaveBeenCalledWith([
      expect.objectContaining({ action: "account.deletion_started" }),
    ]);
  });

  it("still re-checks the sole super admin guard when resuming", async () => {
    const { client, authDeleteUser } = buildServiceClient({
      deletionStarted: true,
    });
    readAccountOrganizations.mockResolvedValue({ orgIds: [ORG_ID], isOnlySuperAdmin: true });
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(res.status).toBe(409);
    expect(authDeleteUser).not.toHaveBeenCalled();
  });

  it("still refuses someone without permission who never began a deletion", async () => {
    canDeleteAccountDirectly.mockResolvedValue(false);
    const { client, authDeleteUser } = buildServiceClient({});
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    expect(res.status).toBe(403);
    expect(authDeleteUser).not.toHaveBeenCalled();
  });

  it("deletes nothing while their records are on a legal hold", async () => {
    holds.people = [USER_ID];
    const { client, authDeleteUser } = buildServiceClient({});
    getServiceClient.mockReturnValue(client);
    const { DELETE } = await importRoute();
    const res = await DELETE(makeRequest({ confirmation: "DELETE MY ACCOUNT" }));
    holds.people = [];
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "kept" });
    expect(client.rpc).not.toHaveBeenCalled();
    expect(authDeleteUser).not.toHaveBeenCalled();
  });
});
