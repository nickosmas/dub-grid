import { leadRow } from "@/__tests__/helpers/platform-lead-row";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAuthenticatedUser = vi.fn();
const validateCsrfOrigin = vi.fn();
const checkRateLimit = vi.fn();
const loggerError = vi.fn();
const captureException = vi.fn();
const fetchScheduleDraftBreakdown = vi.fn();
const publishScheduleDirect = vi.fn();
const fetchPendingNotePublishChanges = vi.fn();
const recordNotePublishChanges = vi.fn();
const membershipMaybeSingle = vi.fn();
const profileMaybeSingle = vi.fn();
const organizationMaybeSingle = vi.fn();
const auditInsert = vi.fn();
const notifyPublishedShiftChanges = vi.fn();
const afterCallbacks: Array<() => unknown> = [];

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (callback: () => unknown) => {
    afterCallbacks.push(callback);
  },
}));

vi.mock("@/features/notifications/server/publish-alerts", () => ({
  notifyPublishedShiftChanges: (...args: unknown[]) => notifyPublishedShiftChanges(...args),
}));

vi.mock("@/lib/api-auth", () => ({
  createRequestSupabaseClient: vi.fn(() => ({})),
  readSessionOrgId: vi.fn(async () => ({ sessionOrgId: "11111111-1111-4111-8111-111111111111" })),
  requireAuthenticatedUser: (req: NextRequest) => requireAuthenticatedUser(req),
}));

vi.mock("@/lib/csrf", () => ({
  validateCsrfOrigin: (req: NextRequest) => validateCsrfOrigin(req),
}));

vi.mock("@/lib/rate-limit", () => ({
  apiLimiter: {},
  checkRateLimit: (...args: unknown[]) => checkRateLimit(...args),
}));

vi.mock("@/lib/logger", () => ({
  default: {
    error: (...args: unknown[]) => loggerError(...args),
  },
}));

vi.mock("@/lib/sentry", () => ({
  captureException: (...args: unknown[]) => captureException(...args),
}));

const fetchOrgToday = vi.fn(async (..._args: unknown[]) => "2026-04-01");
vi.mock("@/features/employees/server/org-today", () => ({
  fetchOrgToday: (...args: unknown[]) => fetchOrgToday(...args),
}));
const fetchScheduleDraftsFingerprint = vi.fn();
const findOverlappingDrafts = vi.fn();
class DraftsChangedSinceReviewError extends Error {}
vi.mock("@/lib/server/schedule-draft-safety", () => ({
  get DraftsChangedSinceReviewError() {
    return DraftsChangedSinceReviewError;
  },
  fetchScheduleDraftsFingerprint: (...args: unknown[]) => fetchScheduleDraftsFingerprint(...args),
  isOverlapConflictError: (error: Error) => error.message.includes("overlapping"),
  findOverlappingDrafts: (...args: unknown[]) => findOverlappingDrafts(...args),
  fetchScheduleDraftBreakdown: (...args: unknown[]) => fetchScheduleDraftBreakdown(...args),
  publishScheduleDirect: (...args: unknown[]) => publishScheduleDirect(...args),
  fetchPendingNotePublishChanges: (...args: unknown[]) => fetchPendingNotePublishChanges(...args),
  recordNotePublishChanges: (...args: unknown[]) => recordNotePublishChanges(...args),
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    from: (table: string) => {
      const setupRowsByTable: Record<string, unknown[] | null> = {
        departments: [{ id: 10, type: "scheduled", archived_at: null }],
        focus_areas: [{ id: 20, department_id: 10, archived_at: null }],
        shift_categories: [{ id: 30, focus_area_id: 20, archived_at: null }],
        jobs: [
          {
            id: 40,
            assignment_mode: "with_shift",
            show_on_grid: true,
            focus_area_ids: [20],
            department_ids: [],
            applicable_shift_ids: [30],
            archived_at: null,
          },
        ],
        certifications: [{ id: 50, archived_at: null }],
        organization_roles: [{ id: 60, archived_at: null }],
        employees: null,
      };

      if (table === "organization_memberships") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                is: vi.fn(() => ({
                  maybeSingle: membershipMaybeSingle,
                })),
                // No Super Admin has finished setup, so the setup rows decide.
                not: vi.fn(async () => ({ count: 0, error: null })),
              })),
            })),
          })),
        };
      }

      if (table === "platform_leads") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: leadRow((await profileMaybeSingle()).data),
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "profiles") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: profileMaybeSingle,
              single: profileMaybeSingle,
            })),
          })),
        };
      }

      if (table === "organizations") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: organizationMaybeSingle,
            })),
          })),
        };
      }

      if (table === "audit_log") {
        return {
          insert: auditInsert,
        };
      }

      if (table in setupRowsByTable) {
        return {
          select: vi.fn((_columns?: string, options?: { count?: string }) => {
            const query = {
              eq: vi.fn(() => query),
              is: vi.fn(() => query),
              maybeSingle: vi.fn(() => Promise.resolve({ data: null, error: null })),
              then: vi.fn((resolve, reject) =>
                Promise.resolve({
                  data: setupRowsByTable[table],
                  error: null,
                  count: table === "employees" && options?.count === "exact" ? 1 : null,
                }).then(resolve, reject),
              ),
            };
            return query;
          }),
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  }),
}));

import { GET, POST } from "@/app/api/shifts/publish/route";

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/shifts/publish", {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.10",
      "user-agent": "vitest",
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/shifts/publish", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    validateCsrfOrigin.mockReturnValue(null);
    requireAuthenticatedUser.mockResolvedValue({
      user: {
        id: "22222222-2222-4222-8222-222222222222",
        email: "admin@example.com",
      },
    });
    checkRateLimit.mockResolvedValue({
      limited: false,
      reset: null,
      misconfigured: false,
    });
    membershipMaybeSingle.mockResolvedValue({
      data: {
        org_role: "admin",
        admin_permissions: { canPublishSchedule: true },
      },
      error: null,
    });
    profileMaybeSingle.mockResolvedValue({
      data: { platform_role: "none" },
      error: null,
    });
    organizationMaybeSingle.mockResolvedValue({
      data: {
        suspended_at: null,
        subscription_status: "active",
        trial_ends_at: null,
      },
      error: null,
    });
    auditInsert.mockResolvedValue({ error: null });
    fetchPendingNotePublishChanges.mockResolvedValue([]);
    recordNotePublishChanges.mockResolvedValue(undefined);
  });

  it("publishes and records the post-publish summary in the audit log", async () => {
    const summary = {
      newShifts: 2,
      modifiedShifts: 1,
      deletedShifts: 0,
      newNotes: 1,
      deletedNotes: 0,
      totalChanges: 4,
    };
    fetchScheduleDraftBreakdown.mockResolvedValue(summary);
    publishScheduleDirect.mockResolvedValue(undefined);

    const response = await POST(
      makeRequest({
        orgId: "11111111-1111-4111-8111-111111111111",
        startDate: "2026-04-12",
        endDate: "2026-04-18",
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(
      expect.objectContaining({
        success: true,
        summary,
      }),
    );
    expect(publishScheduleDirect).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: "11111111-1111-4111-8111-111111111111",
        startDate: "2026-04-12",
        endDate: "2026-04-18",
        actorId: "22222222-2222-4222-8222-222222222222",
      }),
    );
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "schedule.published",
        details: expect.objectContaining({
          startDate: "2026-04-12",
          endDate: "2026-04-18",
          summary,
        }),
      }),
    );
  });

  it("publishes only the drafts the publisher reviewed", async () => {
    fetchScheduleDraftBreakdown.mockResolvedValue({ totalChanges: 1 });
    publishScheduleDirect.mockRejectedValue(new DraftsChangedSinceReviewError());
    const reviewed = "0123456789abcdef0123456789abcdef";

    const response = await POST(
      makeRequest({
        orgId: "11111111-1111-4111-8111-111111111111",
        startDate: "2026-04-12",
        endDate: "2026-04-18",
        reviewed,
      }),
    );

    expect(publishScheduleDirect).toHaveBeenCalledWith(expect.objectContaining({ reviewed }));
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ code: "DRAFTS_CHANGED" });
    expect(auditInsert).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalledWith(
      expect.any(DraftsChangedSinceReviewError),
      expect.anything(),
    );
  });

  it("says whose shifts overlap, and when, instead of failing without a reason", async () => {
    fetchScheduleDraftBreakdown.mockResolvedValue({ totalChanges: 5 });
    publishScheduleDirect.mockRejectedValue(new Error("Worked segments 0 and 1 overlapping"));
    const request = {
      orgId: "11111111-1111-4111-8111-111111111111",
      startDate: "2026-04-12",
      endDate: "2026-04-18",
    };
    const overlap = (name: string) => ({ name, date: "2026-04-14" });
    findOverlappingDrafts.mockResolvedValue(["Ana", "Ben", "Cy", "Di", "Eve"].map(overlap));

    const response = await POST(makeRequest(request));
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error:
        "Overlapping shifts can't be published: Ana on Tue, Apr 14; Ben on Tue, Apr 14; Cy on Tue, Apr 14; 2 more. Change them, then publish.",
    });
    expect(auditInsert).not.toHaveBeenCalled();

    findOverlappingDrafts.mockResolvedValue([]);
    expect((await POST(makeRequest(request))).status).toBe(500);
  });

  it("names the drafts a publish would put out", async () => {
    fetchScheduleDraftsFingerprint.mockResolvedValue("0123456789abcdef0123456789abcdef");
    const query = "startDate=2026-04-12&endDate=2026-04-18";
    const url =
      "http://localhost:3000/api/shifts/publish?orgId=11111111-1111-4111-8111-111111111111";

    const response = await GET(new NextRequest(`${url}&${query}`));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      reviewed: "0123456789abcdef0123456789abcdef",
    });

    expect((await GET(new NextRequest(url))).status).toBe(400);
  });

  // F-253: a day before today changes only through Correct this day.
  it("refuses a period that has wholly passed", async () => {
    fetchOrgToday.mockResolvedValueOnce("2026-04-20");

    const response = await POST(
      makeRequest({
        orgId: "11111111-1111-4111-8111-111111111111",
        startDate: "2026-04-12",
        endDate: "2026-04-18",
      }),
    );

    expect(response.status).toBe(409);
    expect(publishScheduleDirect).not.toHaveBeenCalled();
  });

  it("publishes from today on and reports the past drafts it discards", async () => {
    fetchOrgToday.mockResolvedValueOnce("2026-04-15");
    fetchScheduleDraftBreakdown
      .mockResolvedValueOnce({ totalChanges: 3 })
      .mockResolvedValueOnce({ totalChanges: 2 });
    publishScheduleDirect.mockResolvedValue("history-1");

    const response = await POST(
      makeRequest({
        orgId: "11111111-1111-4111-8111-111111111111",
        startDate: "2026-04-12",
        endDate: "2026-04-18",
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(
      expect.objectContaining({ discardedPastChanges: 3 }),
    );
    expect(fetchScheduleDraftBreakdown).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ startDate: "2026-04-12", endDate: "2026-04-14" }),
    );
    expect(publishScheduleDirect).toHaveBeenCalledWith(
      expect.objectContaining({ startDate: "2026-04-15", endDate: "2026-04-18" }),
    );
  });

  it("sends each changed person's alert after the response, without the publish waiting on it", async () => {
    afterCallbacks.length = 0;
    fetchScheduleDraftBreakdown.mockResolvedValue({ totalChanges: 1 });
    publishScheduleDirect.mockResolvedValue("history-1");

    const response = await POST(
      makeRequest({
        orgId: "11111111-1111-4111-8111-111111111111",
        startDate: "2026-04-12",
        endDate: "2026-04-18",
      }),
    );

    expect(response.status).toBe(200);
    expect(notifyPublishedShiftChanges).not.toHaveBeenCalled();
    expect(afterCallbacks).toHaveLength(1);
    await afterCallbacks[0]!();
    expect(notifyPublishedShiftChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: "11111111-1111-4111-8111-111111111111",
        publishHistoryId: "history-1",
        actorId: "22222222-2222-4222-8222-222222222222",
      }),
    );
  });

  it("does not 409 even when the live draft count differs from an old client summary", async () => {
    // Regression guard: the strict expectedSummary equality check was removed.
    // The route should ignore the expectedSummary param entirely and proceed
    // with publishing whatever drafts exist in the DB at the moment.
    const liveSummary = {
      newShifts: 5,
      modifiedShifts: 0,
      deletedShifts: 0,
      newNotes: 0,
      deletedNotes: 0,
      totalChanges: 5,
    };
    fetchScheduleDraftBreakdown.mockResolvedValue(liveSummary);
    publishScheduleDirect.mockResolvedValue(undefined);

    const response = await POST(
      makeRequest({
        orgId: "11111111-1111-4111-8111-111111111111",
        startDate: "2026-04-12",
        endDate: "2026-04-18",
        // Bogus stale summary that the old code would have used to 409.
        expectedSummary: {
          newShifts: 1,
          modifiedShifts: 0,
          deletedShifts: 0,
          newNotes: 0,
          deletedNotes: 0,
          totalChanges: 1,
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(publishScheduleDirect).toHaveBeenCalled();
  });

  it("records the note changes against the publish it just made", async () => {
    const noteChange = {
      empId: "33333333-3333-4333-8333-333333333333",
      date: "2026-04-13",
      kind: "new" as const,
      updatedBy: "22222222-2222-4222-8222-222222222222",
      state: {
        type: "note" as const,
        indicatorTypeId: 7,
        focusAreaId: 20,
        indicatorName: "Float",
        indicatorColor: "#ff0000",
      },
    };
    fetchScheduleDraftBreakdown.mockResolvedValue({
      newShifts: 0,
      modifiedShifts: 0,
      deletedShifts: 0,
      newNotes: 1,
      deletedNotes: 0,
      totalChanges: 1,
    });
    fetchPendingNotePublishChanges.mockResolvedValue([noteChange]);
    publishScheduleDirect.mockResolvedValue("44444444-4444-4444-8444-444444444444");

    const response = await POST(
      makeRequest({
        orgId: "11111111-1111-4111-8111-111111111111",
        startDate: "2026-04-12",
        endDate: "2026-04-18",
      }),
    );

    expect(response.status).toBe(200);
    // Read before the publish: the RPC promotes the draft notes and deletes the
    // removed ones, so afterwards there is nothing left to describe.
    expect(fetchPendingNotePublishChanges.mock.invocationCallOrder[0]).toBeLessThan(
      publishScheduleDirect.mock.invocationCallOrder[0],
    );
    expect(recordNotePublishChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: "11111111-1111-4111-8111-111111111111",
        publishHistoryId: "44444444-4444-4444-8444-444444444444",
        changes: [noteChange],
      }),
    );
  });

  it("still reports a successful publish when the note history cannot be recorded", async () => {
    fetchScheduleDraftBreakdown.mockResolvedValue({
      newShifts: 0,
      modifiedShifts: 0,
      deletedShifts: 0,
      newNotes: 1,
      deletedNotes: 0,
      totalChanges: 1,
    });
    fetchPendingNotePublishChanges.mockResolvedValue([]);
    publishScheduleDirect.mockResolvedValue("44444444-4444-4444-8444-444444444444");
    recordNotePublishChanges.mockRejectedValue(new Error("insert failed"));

    const response = await POST(
      makeRequest({
        orgId: "11111111-1111-4111-8111-111111111111",
        startDate: "2026-04-12",
        endDate: "2026-04-18",
      }),
    );

    expect(response.status).toBe(200);
    expect(loggerError).toHaveBeenCalled();
  });
});
