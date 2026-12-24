import { NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireMobileAuth = vi.fn();
const fetchLinkedEmployeeForUser = vi.fn();
const fetchMobileShiftRequestHistory = vi.fn();

const fetchMobileHiddenPeople = vi.fn(async (..._args: unknown[]) => [] as string[]);
vi.mock("@/features/mobile/server", () => ({
  requireMobileAuth,
  fetchLinkedEmployeeForUser,
  fetchMobileHiddenPeople: (...args: unknown[]) => fetchMobileHiddenPeople(...args),
  fetchMobileShiftRequestHistory,
}));

const fetchRequestDeciderNames = vi.fn(
  async (..._args: unknown[]) => new Map<string, string | null>(),
);
const fetchShiftRequestEvents = vi.fn(async (..._args: unknown[]) => new Map<string, unknown[]>());
vi.mock("@/features/schedule/server/request-results", () => ({
  fetchRequestDeciderNames: (...args: unknown[]) => fetchRequestDeciderNames(...args),
  fetchShiftRequestEvents: (...args: unknown[]) => fetchShiftRequestEvents(...args),
}));

const DANA = "44444444-4444-4444-8444-444444444444";
const decided = {
  id: "11111111-1111-4111-8111-111111111111",
  orgId: "22222222-2222-4222-8222-222222222222",
  type: "calloff",
  status: "approved",
  requesterEmpId: "33333333-3333-4333-8333-333333333333",
  requesterName: "Alex North",
  requesterShiftDate: "2026-04-18",
  requesterState: {
    kind: "worked",
    segments: [{ shiftId: 1, jobId: 10, position: 0 }],
    absenceTypeId: null,
    customStartTime: null,
    customEndTime: null,
    seriesId: null,
    fromRecurring: false,
  },
  requesterPresentation: {
    label: "Nurse",
    shiftName: "Day Shift",
    startTime: "07:00:00",
    endTime: "15:00:00",
    segments: [],
  },
  targetEmpId: null,
  targetName: null,
  targetShiftDate: null,
  absenceTypeId: 2,
  parentRequestId: null,
  adminUserId: DANA,
  adminNote: null,
  expiresAt: "2026-04-19T00:00:00.000Z",
  resolvedAt: "2026-04-18T10:00:00.000Z",
  createdAt: "2026-04-18T00:00:00.000Z",
  updatedAt: "2026-04-18T10:00:00.000Z",
};

function makeAuth(overrides?: {
  canApproveShiftRequests?: boolean;
  canEditShifts?: boolean;
  canManageEmployees?: boolean;
  staffSeePublisher?: boolean;
}) {
  return {
    currentOrg: {
      id: "org-1",
      timezone: "UTC",
      staffSeePublisher: overrides?.staffSeePublisher,
    },
    permissions: {
      canApproveShiftRequests: overrides?.canApproveShiftRequests ?? false,
      canEditShifts: overrides?.canEditShifts ?? false,
      canManageEmployees: overrides?.canManageEmployees ?? false,
    },
    serviceClient: {},
    user: { id: "user-1" },
    userClient: {},
  };
}

describe("mobile shift-request history route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMobileShiftRequestHistory.mockResolvedValue({ requests: [], nextCursor: null });
  });

  it("returns the auth failure response unchanged", async () => {
    requireMobileAuth.mockResolvedValue({
      response: NextResponse.json({ error: "Unauthenticated" }, { status: 401 }),
    });

    const { GET } = await import("./shift-request-history");
    const response = await GET({
      nextUrl: new URL("http://localhost/api/mobile/v1/shift-requests/history"),
    } as never);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthenticated" });
  });

  it("rejects incomplete cursors before loading history", async () => {
    requireMobileAuth.mockResolvedValue(makeAuth());

    const { GET } = await import("./shift-request-history");
    const response = await GET({
      nextUrl: new URL(
        "http://localhost/api/mobile/v1/shift-requests/history?cursorCreatedAt=2026-04-01T10%3A00%3A00.000Z",
      ),
    } as never);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: API_ERRORS.INVALID_REQUEST });
    expect(fetchLinkedEmployeeForUser).not.toHaveBeenCalled();
    expect(fetchMobileShiftRequestHistory).not.toHaveBeenCalled();
  });

  it("scopes regular users to their linked employee and passes the cursor", async () => {
    requireMobileAuth.mockResolvedValue(makeAuth());
    fetchLinkedEmployeeForUser.mockResolvedValue({ id: "emp-1" });

    const { GET } = await import("./shift-request-history");
    const response = await GET({
      nextUrl: new URL(
        "http://localhost/api/mobile/v1/shift-requests/history?limit=20&cursorCreatedAt=2026-04-01T10%3A00%3A00.000Z&cursorId=00000000-0000-4000-8000-000000000001",
      ),
    } as never);

    expect(response.status).toBe(200);
    expect(fetchMobileShiftRequestHistory).toHaveBeenCalledWith(
      {},
      {
        orgId: "org-1",
        absenceViewer: expect.objectContaining({ showAbsenceNames: true }),
        employeeId: "emp-1",
        limit: 20,
        cursor: {
          createdAt: "2026-04-01T10:00:00.000Z",
          id: "00000000-0000-4000-8000-000000000001",
        },
        hiddenUserIds: [],
        timeZone: "UTC",
      },
    );
  });

  it("reads one request an alert names, still only among the reader's own", async () => {
    requireMobileAuth.mockResolvedValue(makeAuth());
    fetchLinkedEmployeeForUser.mockResolvedValue({ id: "emp-1" });

    const { GET } = await import("./shift-request-history");
    const named = await GET({
      nextUrl: new URL(
        `http://localhost/api/mobile/v1/shift-requests/history?requestId=${decided.id}&limit=1`,
      ),
    } as never);
    expect(named.status).toBe(200);
    expect(fetchMobileShiftRequestHistory).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ requestId: decided.id, employeeId: "emp-1", limit: 1 }),
    );

    const malformed = await GET({
      nextUrl: new URL("http://localhost/api/mobile/v1/shift-requests/history?requestId=1,or"),
    } as never);
    expect(malformed.status).toBe(400);
  });

  it("passes the outcome picked, and refuses one it doesn't know", async () => {
    requireMobileAuth.mockResolvedValue(makeAuth({ canApproveShiftRequests: true }));
    fetchLinkedEmployeeForUser.mockResolvedValue(null);

    const { GET } = await import("./shift-request-history");
    const picked = await GET({
      nextUrl: new URL("http://localhost/api/mobile/v1/shift-requests/history?outcome=approved"),
    } as never);
    expect(picked.status).toBe(200);
    expect(fetchMobileShiftRequestHistory).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ outcome: "approved" }),
    );

    const unknown = await GET({
      nextUrl: new URL("http://localhost/api/mobile/v1/shift-requests/history?outcome=expired"),
    } as never);
    expect(unknown.status).toBe(400);
  });

  it("lets authorized managers load organization history without an employee filter", async () => {
    requireMobileAuth.mockResolvedValue(makeAuth({ canApproveShiftRequests: true }));
    fetchLinkedEmployeeForUser.mockResolvedValue(null);

    const { GET } = await import("./shift-request-history");
    const response = await GET({
      nextUrl: new URL("http://localhost/api/mobile/v1/shift-requests/history"),
    } as never);

    expect(response.status).toBe(200);
    expect(fetchMobileShiftRequestHistory).toHaveBeenCalledWith(
      {},
      {
        orgId: "org-1",
        absenceViewer: expect.objectContaining({ showAbsenceNames: true }),
        limit: 25,
        hiddenUserIds: [],
        timeZone: "UTC",
      },
    );
  });

  it("returns an empty page when a regular user has no linked employee", async () => {
    requireMobileAuth.mockResolvedValue(makeAuth());
    fetchLinkedEmployeeForUser.mockResolvedValue(null);

    const { GET } = await import("./shift-request-history");
    const response = await GET({
      nextUrl: new URL("http://localhost/api/mobile/v1/shift-requests/history"),
    } as never);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ requests: [], nextCursor: null });
    expect(fetchMobileShiftRequestHistory).not.toHaveBeenCalled();
  });

  it("names who decided each request where staff may see it", async () => {
    requireMobileAuth.mockResolvedValue(makeAuth());
    fetchLinkedEmployeeForUser.mockResolvedValue({ id: "emp-1" });
    fetchMobileShiftRequestHistory.mockResolvedValue({ requests: [decided], nextCursor: null });
    fetchRequestDeciderNames.mockResolvedValue(new Map([[DANA, "Dana Ortiz"]]));

    const { GET } = await import("./shift-request-history");
    const response = await GET({
      nextUrl: new URL("http://localhost/api/mobile/v1/shift-requests/history"),
    } as never);

    expect(fetchRequestDeciderNames).toHaveBeenCalledWith({}, "org-1", [DANA], true, "user-1");
    expect((await response.json()).requests[0].adminName).toBe("Dana Ortiz");
  });

  it("asks for no names when the organization keeps the publisher from staff", async () => {
    requireMobileAuth.mockResolvedValue(makeAuth({ staffSeePublisher: false }));
    fetchLinkedEmployeeForUser.mockResolvedValue({ id: "emp-1" });
    fetchMobileShiftRequestHistory.mockResolvedValue({ requests: [decided], nextCursor: null });
    fetchRequestDeciderNames.mockResolvedValue(new Map());

    const { GET } = await import("./shift-request-history");
    const response = await GET({
      nextUrl: new URL("http://localhost/api/mobile/v1/shift-requests/history"),
    } as never);

    expect(fetchRequestDeciderNames).toHaveBeenCalledWith({}, "org-1", [DANA], false, "user-1");
    expect((await response.json()).requests[0].adminName).toBeNull();
  });

  it("tells each request's steps, naming a manager only where staff may see one", async () => {
    const asked = {
      kind: "asked",
      at: "2026-04-18T00:00:00.000Z",
      by: "requester",
      actorUserId: "user-9",
    };
    const approved = {
      kind: "approved",
      at: "2026-04-18T10:00:00.000Z",
      by: "manager",
      actorUserId: DANA,
    };
    for (const [staffSeePublisher, name] of [
      [true, "Dana Ortiz"],
      [false, null],
    ] as const) {
      requireMobileAuth.mockResolvedValue(makeAuth({ staffSeePublisher }));
      fetchLinkedEmployeeForUser.mockResolvedValue({ id: "emp-1" });
      fetchMobileShiftRequestHistory.mockResolvedValue({ requests: [decided], nextCursor: null });
      fetchShiftRequestEvents.mockResolvedValue(new Map([[decided.id, [asked, approved]]]));
      fetchRequestDeciderNames.mockResolvedValue(
        staffSeePublisher ? new Map([[DANA, "Dana Ortiz"]]) : new Map(),
      );

      const { GET } = await import("./shift-request-history");
      const response = await GET({
        nextUrl: new URL("http://localhost/api/mobile/v1/shift-requests/history"),
      } as never);

      expect(fetchShiftRequestEvents).toHaveBeenLastCalledWith({}, "org-1", [decided.id]);
      expect((await response.json()).requests[0].history).toEqual([
        { kind: "asked", at: asked.at, by: "requester", name: null },
        { kind: "approved", at: approved.at, by: "manager", name },
      ]);
    }
  });
});
