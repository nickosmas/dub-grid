import { beforeEach, describe, expect, it, vi } from "vitest";

const requireMobileAuth = vi.fn();
const fetchMobileScheduleEntries = vi.fn();
const fetchMobileScheduleNotes = vi.fn(async () => []);
const resolveMobileDateRange = vi.fn();

const fetchMobileHiddenPeople = vi.fn(async (..._args: unknown[]) => [] as string[]);
const fetchLinkedEmployeeForUser = vi.fn(
  async (..._args: unknown[]) => null as { id: string } | null,
);
vi.mock("@/features/mobile/server", () => ({
  requireMobileAuth,
  fetchLinkedEmployeeForUser: (...args: unknown[]) => fetchLinkedEmployeeForUser(...args),
  fetchMobileHiddenPeople: (...args: unknown[]) => fetchMobileHiddenPeople(...args),
  fetchMobileScheduleEntries,
  fetchMobileScheduleNotes,
  resolveMobileDateRange,
}));

const fetchMobileRequestResults = vi.fn(async (..._args: unknown[]) => ({
  results: [],
  departed: [],
}));
vi.mock("@/features/mobile/server/request-results", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/mobile/server/request-results")>()),
  fetchMobileRequestResults,
}));

describe("mobile org-schedule route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveMobileDateRange.mockReturnValue({
      startDate: "2026-04-16",
      endDate: "2026-04-22",
    });
  });

  it("rejects users who cannot view the org schedule", async () => {
    requireMobileAuth.mockResolvedValue({
      user: { id: "viewer-user" },
      currentOrg: {
        id: "org-1",
      },
      permissions: {
        level: 1,
        canViewSchedule: false,
        canEditShifts: false,
        canApproveShiftRequests: false,
        canManageEmployees: false,
      },
      serviceClient: {},
    });

    const { GET } = await import("./org-schedule");
    const response = await GET({
      nextUrl: new URL("http://localhost/api/mobile/v1/org/schedule"),
    } as never);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "You don't have permission to view the organization schedule.",
    });
    expect(fetchMobileHiddenPeople).not.toHaveBeenCalled();
  });

  it("reads the schedule without the shifts of people the viewer must not see", async () => {
    requireMobileAuth.mockResolvedValue({
      user: { id: "viewer-user" },
      currentOrg: { id: "org-1" },
      permissions: {
        level: 0,
        canViewSchedule: true,
        canEditShifts: false,
        canApproveShiftRequests: false,
        canManageEmployees: false,
      },
      serviceClient: {},
    });
    fetchMobileHiddenPeople.mockResolvedValueOnce(["qa-person"]);
    fetchMobileScheduleEntries.mockResolvedValue([]);

    const { GET } = await import("./org-schedule");
    await GET({ nextUrl: new URL("http://localhost/api/mobile/v1/org/schedule") } as never);

    expect(fetchMobileScheduleEntries).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ hiddenUserIds: ["qa-person"] }),
    );
  });

  it("returns published entries for users with schedule view access", async () => {
    requireMobileAuth.mockResolvedValue({
      user: { id: "viewer-user" },
      currentOrg: {
        id: "org-1",
      },
      permissions: {
        level: 0,
        canViewSchedule: true,
        canEditShifts: false,
        canApproveShiftRequests: false,
        canManageEmployees: false,
      },
      serviceClient: {},
    });
    fetchMobileScheduleEntries.mockResolvedValue([
      {
        employeeId: "00000000-0000-0000-0000-000000000001",
        employeeName: "Mina Diaz",
        date: "2026-04-16",
        state: {
          kind: "worked",
          segments: [{ shiftId: 1, jobId: 1, position: 0 }],
          absenceTypeId: null,
          customStartTime: null,
          customEndTime: null,
          seriesId: null,
          fromRecurring: false,
        },
        presentation: {
          label: "D",
          shiftName: "Day Shift",
          focusAreaId: null,
          focusAreaName: null,
          startTime: "07:00:00",
          endTime: "15:00:00",
          segments: [],
        },
        publishedAt: "2026-04-15T18:30:00.000Z",
        publishedByName: "Mina Diaz",
      },
    ]);

    fetchLinkedEmployeeForUser.mockResolvedValueOnce({ id: "own-employee" });

    const { GET } = await import("./org-schedule");
    const response = await GET({
      nextUrl: new URL("http://localhost/api/mobile/v1/org/schedule"),
    } as never);
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(fetchMobileScheduleEntries).toHaveBeenCalledWith(
      {},
      {
        orgId: "org-1",
        viewerUserId: expect.any(String),
        absenceViewer: expect.objectContaining({ showAbsenceNames: true }),
        startDate: "2026-04-16",
        endDate: "2026-04-22",
        hiddenUserIds: [],
      },
    );
    // 42b: the notes are read for the same organization and range.
    expect(fetchMobileScheduleNotes).toHaveBeenCalledWith(
      {},
      {
        orgId: "org-1",
        startDate: "2026-04-16",
        endDate: "2026-04-22",
      },
    );
    // Staff read how only their own shifts came to them.
    expect(fetchMobileRequestResults).toHaveBeenCalledWith(expect.anything(), "own-employee", {
      startDate: "2026-04-16",
      endDate: "2026-04-22",
    });
    expect(payload.entries[0].requestResults).toEqual([]);
    expect(payload.entries).toHaveLength(1);
    expect(payload.range).toEqual({
      startDate: "2026-04-16",
      endDate: "2026-04-22",
    });
  });

  it("allows schedule editors to view the team schedule without approval permission", async () => {
    requireMobileAuth.mockResolvedValue({
      user: { id: "viewer-user" },
      currentOrg: {
        id: "org-1",
      },
      permissions: {
        level: 1,
        canViewSchedule: false,
        canEditShifts: true,
        canApproveShiftRequests: false,
        canManageEmployees: false,
      },
      serviceClient: {},
    });
    fetchMobileScheduleEntries.mockResolvedValue([]);

    const { GET } = await import("./org-schedule");
    const response = await GET({
      nextUrl: new URL("http://localhost/api/mobile/v1/org/schedule"),
    } as never);

    expect(response.status).toBe(200);
    // Editors read every shift's story.
    expect(fetchMobileRequestResults).toHaveBeenCalledWith(expect.anything(), null, {
      startDate: "2026-04-16",
      endDate: "2026-04-22",
    });
    expect(fetchLinkedEmployeeForUser).not.toHaveBeenCalled();
    expect(fetchMobileScheduleEntries).toHaveBeenCalledWith(
      {},
      {
        orgId: "org-1",
        viewerUserId: expect.any(String),
        absenceViewer: expect.objectContaining({ showAbsenceNames: true }),
        startDate: "2026-04-16",
        endDate: "2026-04-22",
        hiddenUserIds: [],
      },
    );
  });
});
