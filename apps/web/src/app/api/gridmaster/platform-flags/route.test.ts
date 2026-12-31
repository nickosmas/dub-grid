import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const validateCsrfOrigin = vi.fn();
const requirePlatformPermission = vi.fn();
const requireSensitiveActionAuth = vi.fn();
const refusePlatformAction = vi.fn();
const checkRateLimit = vi.fn();
const serviceFrom = vi.fn();
const invalidatePlatformFlagsCache = vi.fn();
const revalidateTag = vi.fn();
const writeGridmasterAuditLog = vi.fn();

vi.mock("@/lib/csrf", () => ({
  validateCsrfOrigin: (req: NextRequest) => validateCsrfOrigin(req),
}));

vi.mock("@/lib/api-auth", () => ({
  requirePlatformPermission: async (req: NextRequest, permission: unknown) => ({
    access: ["owner"],
    ...(await requirePlatformPermission(req, permission)),
  }),
  refusePlatformAction: (_auth: unknown, permission: string) => refusePlatformAction(permission),
  requireSensitiveActionAuth: (req: NextRequest) => requireSensitiveActionAuth(req),
}));

vi.mock("@/lib/rate-limit", () => ({
  apiLimiter: {},
  checkRateLimit: (...args: unknown[]) => checkRateLimit(...args),
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({ from: serviceFrom }),
}));

vi.mock("@/lib/feature-flags", () => ({
  invalidatePlatformFlagsCache: (...args: unknown[]) => invalidatePlatformFlagsCache(...args),
  PLATFORM_FLAGS_TAG: "platform-feature-flags",
}));

vi.mock("next/cache", () => ({
  revalidateTag: (...args: unknown[]) => revalidateTag(...args),
}));

vi.mock("@/app/api/gridmaster/_lib/audit", () => ({
  writeGridmasterAuditLog: (...args: unknown[]) => writeGridmasterAuditLog(...args),
  writeGridmasterAuditLogAfterCommit: (...args: unknown[]) => writeGridmasterAuditLog(...args),
}));

const invalidatePlatformBillingPolicyCache = vi.fn();
vi.mock("@/lib/billing-policy", () => ({
  invalidatePlatformBillingPolicyCache: () => invalidatePlatformBillingPolicyCache(),
}));

const moveDeadlinesForPaymentsReturn = vi.fn();
vi.mock("@/lib/payments-return", () => ({
  moveDeadlinesForPaymentsReturn: (...args: unknown[]) => moveDeadlinesForPaymentsReturn(...args),
}));

const dispatchNotificationEvent = vi.fn();
vi.mock("@/features/notifications/server/events", () => ({
  dispatchNotificationEvent: (...args: unknown[]) => dispatchNotificationEvent(...args),
}));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => task(),
}));

const announcePlatformChange = vi.fn();
vi.mock("@/lib/announce-platform-change", () => ({
  announcePlatformChange: (_db: unknown, table: string) => announcePlatformChange(table),
}));

vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));

import { GET, POST } from "./route";

const GRIDMASTER = { id: "gridmaster-user", email: "gm@example.com" };
const FLAG_ROW = {
  key: "stripe",
  enabled: true,
  description: "Stripe billing routes.",
  updated_by: null,
  updated_at: "2026-01-01T00:00:00.000Z",
};

function makeRequest(body?: unknown) {
  return new NextRequest("http://localhost/api/gridmaster/platform-flags", {
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("/api/gridmaster/platform-flags", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    validateCsrfOrigin.mockReturnValue(null);
    requirePlatformPermission.mockResolvedValue({ user: GRIDMASTER });
    requireSensitiveActionAuth.mockResolvedValue({ user: GRIDMASTER });
    refusePlatformAction.mockReturnValue(null);
    checkRateLimit.mockResolvedValue({ limited: false });
  });

  describe("GET", () => {
    it("rejects non-gridmasters", async () => {
      requirePlatformPermission.mockResolvedValue({
        response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
      });

      const response = await GET(makeRequest());

      expect(response.status).toBe(403);
      expect(serviceFrom).not.toHaveBeenCalled();
    });

    it("returns flags mapped to camelCase", async () => {
      const order = vi.fn().mockResolvedValue({ data: [FLAG_ROW], error: null });
      serviceFrom.mockReturnValue({ select: vi.fn(() => ({ order })) });

      const response = await GET(makeRequest());

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({
        flags: [
          {
            key: "stripe",
            enabled: true,
            description: "Stripe billing routes.",
            updatedBy: null,
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      });
    });
  });

  describe("POST", () => {
    it("rejects CSRF failures before gridmaster auth", async () => {
      validateCsrfOrigin.mockReturnValueOnce(
        NextResponse.json({ error: "Forbidden" }, { status: 403 }),
      );

      const response = await POST(
        makeRequest({ key: "stripe", enabled: false, expectedUpdatedAt: "x" }),
      );

      expect(response.status).toBe(403);
      expect(requirePlatformPermission).not.toHaveBeenCalled();
    });

    it("returns 409 when expectedUpdatedAt is stale", async () => {
      const updateEq2 = vi.fn(() => ({
        select: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        })),
      }));
      const updateEq1 = vi.fn(() => ({ eq: updateEq2 }));
      const currentMaybeSingle = vi.fn().mockResolvedValue({ data: FLAG_ROW, error: null });
      serviceFrom.mockImplementation(() => ({
        update: vi.fn(() => ({ eq: updateEq1 })),
        select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: currentMaybeSingle })) })),
      }));

      const response = await POST(
        makeRequest({ key: "stripe", enabled: false, expectedUpdatedAt: "stale" }),
      );

      expect(response.status).toBe(409);
      expect(invalidatePlatformFlagsCache).not.toHaveBeenCalled();
      expect(revalidateTag).not.toHaveBeenCalled();
      expect(writeGridmasterAuditLog).not.toHaveBeenCalled();
    });

    it("refuses a key no code checks", async () => {
      const response = await POST(
        makeRequest({ key: "made_up", enabled: false, expectedUpdatedAt: null }),
      );

      expect(response.status).toBe(404);
      expect(serviceFrom).not.toHaveBeenCalled();
    });

    it("turns nothing off without fresh proof", async () => {
      requireSensitiveActionAuth.mockResolvedValueOnce({
        response: NextResponse.json({ code: "STEP_UP_REQUIRED" }, { status: 403 }),
      });

      const response = await POST(
        makeRequest({ key: "reports", enabled: false, expectedUpdatedAt: null }),
      );

      expect(response.status).toBe(403);
      expect(serviceFrom).not.toHaveBeenCalled();
    });

    it("turns a feature back on without waiting for proof", async () => {
      serviceFrom.mockReturnValue({
        insert: () => ({
          select: () => ({
            maybeSingle: async () => ({ data: { ...FLAG_ROW, key: "reports" }, error: null }),
          }),
        }),
      });

      const response = await POST(
        makeRequest({ key: "reports", enabled: true, expectedUpdatedAt: null }),
      );

      expect(response.status).toBe(200);
      expect(requireSensitiveActionAuth).not.toHaveBeenCalled();
    });

    it("starts automatic deletion only for who may delete an account, with fresh proof", async () => {
      const turn = (enabled: boolean) =>
        POST(makeRequest({ key: "cron_unused_accounts", enabled, expectedUpdatedAt: null }));
      const refused = () => NextResponse.json({ error: "No" }, { status: 403 });

      refusePlatformAction.mockReturnValueOnce(refused());
      expect((await turn(true)).status).toBe(403);
      expect(refusePlatformAction).toHaveBeenCalledWith("people.delete");
      requireSensitiveActionAuth.mockResolvedValueOnce({ response: refused() });
      expect((await turn(true)).status).toBe(403);
      expect(serviceFrom).not.toHaveBeenCalled();

      // Stopping it waits for neither.
      vi.clearAllMocks();
      await turn(false);
      expect(refusePlatformAction).not.toHaveBeenCalled();
      expect(requireSensitiveActionAuth).not.toHaveBeenCalled();
      expect(serviceFrom).toHaveBeenCalled();
    });

    it("creates the row the first time a switch is used", async () => {
      const insert = vi.fn(() => ({
        select: () => ({
          maybeSingle: async () => ({
            data: { ...FLAG_ROW, key: "reports", enabled: false },
            error: null,
          }),
        }),
      }));
      serviceFrom.mockReturnValue({ insert });

      const response = await POST(
        makeRequest({ key: "reports", enabled: false, expectedUpdatedAt: null }),
      );

      expect(response.status).toBe(200);
      expect(insert).toHaveBeenCalledWith(
        expect.objectContaining({ key: "reports", enabled: false, updated_by: GRIDMASTER.id }),
      );
      expect(invalidatePlatformBillingPolicyCache).toHaveBeenCalledTimes(1);
    });

    it("says so when someone else used it first", async () => {
      serviceFrom.mockReturnValue({
        insert: () => ({
          select: () => ({
            maybeSingle: async () => ({ data: null, error: { code: "23505" } }),
          }),
        }),
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: FLAG_ROW, error: null }) }),
        }),
      });

      const response = await POST(
        makeRequest({ key: "reports", enabled: false, expectedUpdatedAt: null }),
      );

      expect(response.status).toBe(409);
      expect(invalidatePlatformFlagsCache).not.toHaveBeenCalled();
    });

    it("updates the flag, invalidates the cache, and writes an audit log", async () => {
      const updatedRow = { ...FLAG_ROW, enabled: false, updated_by: GRIDMASTER.id };
      const updateMaybeSingle = vi.fn().mockResolvedValue({ data: updatedRow, error: null });
      const updateEq2 = vi.fn(() => ({
        select: vi.fn(() => ({ maybeSingle: updateMaybeSingle })),
      }));
      const updateEq1 = vi.fn(() => ({ eq: updateEq2 }));
      serviceFrom.mockReturnValue({
        update: vi.fn(() => ({ eq: updateEq1 })),
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: FLAG_ROW, error: null }) }),
        }),
      });
      writeGridmasterAuditLog.mockResolvedValue(undefined);

      const response = await POST(
        makeRequest({
          key: "stripe",
          enabled: false,
          expectedUpdatedAt: FLAG_ROW.updated_at,
        }),
      );

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({
        flag: {
          key: "stripe",
          enabled: false,
          description: "Stripe billing routes.",
          updatedBy: GRIDMASTER.id,
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      });
      expect(invalidatePlatformFlagsCache).toHaveBeenCalledTimes(1);
      // Both layers: Redis above, and Next's Data Cache, which is what the
      // prerendered pages read the flags through.
      expect(revalidateTag).toHaveBeenCalledWith("platform-feature-flags", { expire: 0 });
      // Told any earlier, an open page would read the old answer back.
      expect(announcePlatformChange).toHaveBeenCalledExactlyOnceWith("platform_feature_flags");
      expect(announcePlatformChange.mock.invocationCallOrder[0]).toBeGreaterThan(
        revalidateTag.mock.invocationCallOrder[0]!,
      );
      expect(writeGridmasterAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actor: GRIDMASTER,
          action: "platform_feature_flags.updated",
          resourceType: "platform_feature_flag",
          resourceId: "stripe",
          details: { key: "stripe", enabled: false },
        }),
      );
    });

    describe("turning payments back on", () => {
      const OFF_ROW = { ...FLAG_ROW, enabled: false, updated_at: "2026-12-20T00:00:00Z" };
      const MOVED = {
        orgId: "org-1",
        reason: "trial",
        deadline: "2027-01-03T12:00:00.000Z",
        previousDeadline: "2026-12-22T00:00:00.000Z",
        previousStart: "2026-12-19T00:00:00.000Z",
        start: "2026-12-31T12:00:00.000Z",
        tell: true,
      };
      const update = vi.fn();
      const turn = (enabled: boolean) =>
        POST(makeRequest({ key: "stripe", enabled, expectedUpdatedAt: OFF_ROW.updated_at }));

      beforeEach(() => {
        update.mockImplementation(() => ({
          eq: () => ({
            eq: () => ({
              select: () => ({
                maybeSingle: async () => ({ data: { ...OFF_ROW, enabled: true }, error: null }),
              }),
            }),
          }),
        }));
        serviceFrom.mockReturnValue({
          update,
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: OFF_ROW, error: null }) }),
          }),
        });
      });

      it("moves the deadlines first, records each, and tells who can be asked to pay", async () => {
        moveDeadlinesForPaymentsReturn.mockImplementation(async () => {
          expect(update).not.toHaveBeenCalled();
          return [MOVED, { ...MOVED, orgId: "org-2", tell: false }];
        });

        expect((await turn(true)).status).toBe(200);
        expect(moveDeadlinesForPaymentsReturn).toHaveBeenCalledWith(
          expect.anything(),
          OFF_ROW.updated_at,
        );
        expect(writeGridmasterAuditLog).toHaveBeenCalledWith(
          expect.objectContaining({ action: "billing.trial_changed", orgId: "org-1" }),
        );
        expect(dispatchNotificationEvent.mock.calls).toEqual([
          [
            GRIDMASTER.id,
            {
              action: "billing_payments_returned",
              orgId: "org-1",
              reason: "trial",
              deadline: MOVED.deadline,
            },
          ],
        ]);
      });

      it("keeps payments off when a deadline can't be moved", async () => {
        moveDeadlinesForPaymentsReturn.mockRejectedValue(new Error("down"));

        expect((await turn(true)).status).toBe(500);
        expect(update).not.toHaveBeenCalled();
        expect(dispatchNotificationEvent).not.toHaveBeenCalled();
      });

      it("never restarts an outage that is already on", async () => {
        expect((await turn(false)).status).toBe(200);
        expect(update).not.toHaveBeenCalled();
        expect(moveDeadlinesForPaymentsReturn).not.toHaveBeenCalled();
      });
    });
  });
});
