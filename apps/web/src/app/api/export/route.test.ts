import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAuthenticatedUser = vi.fn();
const requireOrgPermissions = vi.fn();
const checkRateLimit = vi.fn();
const isFeatureEnabled = vi.fn();

vi.mock("@/lib/api-auth", () => ({
  requireAuthenticatedUser: (req: NextRequest) => requireAuthenticatedUser(req),
}));
vi.mock("@/app/api/shared/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/api/shared/permissions")>()),
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
}));
vi.mock("@/lib/rate-limit", () => ({
  apiLimiter: {},
  checkRateLimit: (...args: unknown[]) => checkRateLimit(...args),
}));
vi.mock("@/lib/feature-flags", () => ({
  isFeatureEnabled: (...args: unknown[]) => isFeatureEnabled(...args),
}));
vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));
const fetchPublishedShiftRows = vi.fn();
vi.mock("@/lib/published-shifts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/published-shifts")>()),
  fetchPublishedShiftRows: (...args: unknown[]) => fetchPublishedShiftRows(...args),
}));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));

const REQUESTED_ORG_ID = "11111111-1111-4111-8111-111111111111";
const SANDBOX_ORG_ID = "99999999-9999-4999-8999-999999999999";

function makeRequest(orgId: string) {
  const url = new URL("http://localhost/api/export");
  url.searchParams.set("type", "staff");
  url.searchParams.set("orgId", orgId);
  return new NextRequest(url);
}

function createServiceClientMock(
  tables: {
    employees?: Array<Record<string, unknown>>;
    internalIds?: string[];
    absenceTypes?: Array<Record<string, unknown>>;
    focusAreas?: Array<Record<string, unknown>>;
    shiftCategories?: Array<Record<string, unknown>>;
  } = {},
) {
  const orgIdFilters: string[] = [];
  const auditInsert = vi.fn().mockResolvedValue({ error: null });

  const serviceClient = {
    from(table: string) {
      if (table === "audit_log") {
        return { insert: auditInsert };
      }

      let rows: Array<Record<string, unknown>> =
        table === "employees"
          ? (tables.employees ?? [])
          : table === "profiles"
            ? (tables.internalIds ?? []).map((id) => ({ id }))
            : table === "absence_types"
              ? (tables.absenceTypes ?? [])
              : table === "focus_areas"
                ? (tables.focusAreas ?? [])
                : table === "shift_categories"
                  ? (tables.shiftCategories ?? [])
                  : table === "organizations"
                    ? [{ focus_area_label: "Wings" }]
                    : [];
      const query = {
        select() {
          return query;
        },
        or(filter: string) {
          const dropped = filter.match(/not\.in\.\((.*)\)$/)?.[1]?.split(",") ?? [];
          rows = rows.filter(
            (row) => row.user_id == null || !dropped.includes(String(row.user_id)),
          );
          return query;
        },
        eq(column: string, value: string) {
          if (column === "org_id") orgIdFilters.push(value);
          return query;
        },
        is() {
          return query;
        },
        order() {
          return query;
        },
        limit() {
          return query;
        },
        range() {
          return query;
        },
        maybeSingle() {
          return Promise.resolve({ data: rows[0] ?? null, error: null });
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return Promise.resolve({ data: rows, error: null }).then(onfulfilled, onrejected);
        },
      };
      return query;
    },
  };

  return { serviceClient, orgIdFilters, auditInsert };
}

describe("GET /api/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAuthenticatedUser.mockResolvedValue({
      user: { id: "user-1", email: "staff@example.com" },
    });
    checkRateLimit.mockResolvedValue({ limited: false, reset: null, misconfigured: false });
    isFeatureEnabled.mockResolvedValue(true);
  });

  it("exports and audits the effective sandbox Organization, never the raw query id", async () => {
    const { serviceClient, orgIdFilters, auditInsert } = createServiceClientMock();
    requireOrgPermissions.mockResolvedValue({
      orgId: SANDBOX_ORG_ID,
      serviceClient,
      actor: { id: "user-1" },
      permissions: { isGridmaster: false },
    });

    const { GET } = await import("./route");
    const response = await GET(makeRequest(REQUESTED_ORG_ID));

    expect(response.status).toBe(200);
    expect(orgIdFilters).toContain(SANDBOX_ORG_ID);
    expect(orgIdFilters).not.toContain(REQUESTED_ORG_ID);
    expect(auditInsert).toHaveBeenCalledWith(expect.objectContaining({ org_id: SANDBOX_ORG_ID }));
  });

  it("leaves internal accounts out of a client's staff export, not a Gridmaster's", async () => {
    const employees = [
      { id: "e1", first_name: "Rosa", last_name: "Member", user_id: "member-1" },
      { id: "e2", first_name: "QA", last_name: "Admin", user_id: "qa-person" },
      { id: "e3", first_name: "Ida", last_name: "NoAccount", user_id: null },
    ];
    const { GET } = await import("./route");
    async function exportFor(isGridmaster: boolean) {
      const { serviceClient } = createServiceClientMock({ employees, internalIds: ["qa-person"] });
      requireOrgPermissions.mockResolvedValue({
        orgId: REQUESTED_ORG_ID,
        serviceClient,
        actor: { id: "user-1" },
        permissions: { isGridmaster },
      });
      return (await GET(makeRequest(REQUESTED_ORG_ID))).text();
    }

    const forClient = await exportFor(false);
    expect(forClient).toContain("Rosa");
    expect(forClient).toContain("Ida");
    expect(forClient).not.toContain("QA");
    expect(await exportFor(true)).toContain("QA");
  });

  it("writes the import's columns in the organization's words, with readable statuses", async () => {
    const { serviceClient } = createServiceClientMock({
      employees: [
        {
          id: "e1",
          first_name: "Rosa",
          last_name: "Diaz",
          email: "rosa@x.org",
          phone: "(555) 201-0100",
          status: "inactive",
          away_until: "2027-01-04",
          employment_type: "part_time",
          first_day: "2099-01-01",
          seniority: 2,
          focus_area_ids: [],
          role_ids: [],
          certification_id: null,
          contact_notes: "=HYPERLINK(1)",
          user_id: null,
        },
        {
          id: "e2",
          first_name: "Ida",
          last_name: "Wu",
          email: "",
          phone: "",
          status: "removed",
          employment_type: "full_time",
          first_day: "2020-01-01",
          seniority: 3,
          focus_area_ids: [],
          role_ids: [],
          certification_id: null,
          contact_notes: "",
          user_id: null,
        },
      ],
    });
    requireOrgPermissions.mockResolvedValue({
      orgId: REQUESTED_ORG_ID,
      serviceClient,
      actor: { id: "user-1" },
      permissions: { isGridmaster: false },
    });
    const { GET } = await import("./route");
    const csv = await (await GET(makeRequest(REQUESTED_ORG_ID))).text();
    const lines = csv.replace(/^﻿/, "").trimEnd().split("\r\n");

    expect(lines[0]).toBe(
      "First Name,Last Name,Email,Phone,Wings,Certification,Roles,Employment,First Day,Notes,Status,Seniority",
    );
    expect(lines[1]).toBe(
      "Rosa,Diaz,rosa@x.org,(555) 201-0100,,,,Part-time,2099-01-01,'=HYPERLINK(1),Away until Jan 4,2",
    );
    // A first day already passed isn't one to import again.
    expect(lines[2]).toBe("Ida,Wu,,,,,,Full-time,,,Offboarded,3");
  });

  it("gates staff export on employee details and schedule export on shift editing", async () => {
    requireOrgPermissions.mockResolvedValue({
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    });
    const { GET } = await import("./route");

    await GET(makeRequest(REQUESTED_ORG_ID));
    const staffAllowed = requireOrgPermissions.mock.calls[0][2];
    expect(
      staffAllowed({ isGridmaster: false, isSuperAdmin: false, canViewEmployeeDetails: true }),
    ).toBe(true);
    expect(
      staffAllowed({ isGridmaster: false, isSuperAdmin: false, canViewEmployeeDetails: false }),
    ).toBe(false);

    const scheduleUrl = new URL("http://localhost/api/export");
    scheduleUrl.searchParams.set("type", "schedule");
    scheduleUrl.searchParams.set("orgId", REQUESTED_ORG_ID);
    await GET(new NextRequest(scheduleUrl));
    const scheduleAllowed = requireOrgPermissions.mock.calls[1][2];
    expect(scheduleAllowed({ isGridmaster: false, isSuperAdmin: false, canEditShifts: true })).toBe(
      true,
    );
    expect(
      scheduleAllowed({
        isGridmaster: false,
        isSuperAdmin: false,
        canEditShifts: false,
        canViewSchedule: true,
      }),
    ).toBe(false);
  });

  it("writes a shift with an absence for the rest of the day as one cell, absence last", async () => {
    const { serviceClient } = createServiceClientMock({
      employees: [{ id: "e1", first_name: "Rosa", last_name: "Member", user_id: null }],
      absenceTypes: [{ id: 4, label: "Sick" }],
    });
    requireOrgPermissions.mockResolvedValue({
      orgId: REQUESTED_ORG_ID,
      serviceClient,
      actor: { id: "user-1" },
      permissions: { isGridmaster: false },
    });
    fetchPublishedShiftRows.mockResolvedValue([
      {
        emp_id: "e1",
        date: "2026-05-04",
        resolvedAssignmentIds: [],
        resolvedSegments: [
          { shiftId: 1, jobId: 2, label: "D", startTime: "07:00", endTime: "15:00" },
        ],
        published_absence_type_id: null,
        published_rest_of_day_absence_type_id: 4,
        published_custom_start_time: null,
        published_custom_end_time: null,
      },
      {
        emp_id: "e1",
        date: "2026-05-05",
        resolvedAssignmentIds: [],
        resolvedSegments: [],
        published_absence_type_id: 4,
        published_custom_start_time: null,
        published_custom_end_time: null,
      },
    ]);
    const url = new URL("http://localhost/api/export");
    url.searchParams.set("type", "schedule");
    url.searchParams.set("orgId", REQUESTED_ORG_ID);
    url.searchParams.set("startDate", "2026-05-04");
    url.searchParams.set("endDate", "2026-05-05");
    const { GET } = await import("./route");

    const csv = await (await GET(new NextRequest(url))).text();

    expect(csv).toContain("Rosa Member,,D / Sick,Sick");
  });

  it("names each person's focus areas and the area of work outside them", async () => {
    const { serviceClient } = createServiceClientMock({
      employees: [
        { id: "e1", first_name: "Rosa", last_name: "Member", user_id: null, focus_area_ids: [10] },
      ],
      focusAreas: [
        { id: 10, name: "East Wing" },
        { id: 20, name: "West Wing" },
      ],
      shiftCategories: [
        { id: 1, focus_area_id: 10 },
        { id: 2, focus_area_id: 20 },
      ],
    });
    requireOrgPermissions.mockResolvedValue({
      orgId: REQUESTED_ORG_ID,
      serviceClient,
      actor: { id: "user-1" },
      permissions: { isGridmaster: false },
    });
    const segment = (shiftId: number) => ({
      shiftId,
      jobId: 3,
      label: "Day Shift",
      startTime: "07:00",
      endTime: "15:00",
    });
    fetchPublishedShiftRows.mockResolvedValue(
      [
        ["2026-05-04", 1],
        ["2026-05-05", 2],
      ].map(([date, shiftId]) => ({
        emp_id: "e1",
        date,
        resolvedAssignmentIds: [],
        resolvedSegments: [segment(shiftId as number)],
        published_absence_type_id: null,
        published_custom_start_time: null,
        published_custom_end_time: null,
      })),
    );
    const url = new URL("http://localhost/api/export");
    url.searchParams.set("type", "schedule");
    url.searchParams.set("orgId", REQUESTED_ORG_ID);
    url.searchParams.set("startDate", "2026-05-04");
    url.searchParams.set("endDate", "2026-05-05");
    const { GET } = await import("./route");

    const csv = await (await GET(new NextRequest(url))).text();

    expect(csv.split("\n")[0]).toMatch(/^Employee,Wings,/);
    expect(csv).toContain("Rosa Member,East Wing,Day Shift,Day Shift · West Wing");
  });

  it("refuses a schedule range that is not a calendar date", async () => {
    const { GET } = await import("./route");
    const url = new URL("http://localhost/api/export");
    url.searchParams.set("type", "schedule");
    url.searchParams.set("orgId", REQUESTED_ORG_ID);
    url.searchParams.set("startDate", "next week");
    url.searchParams.set("endDate", "2026-02-30");

    const response = await GET(new NextRequest(url));

    expect(response.status).toBe(400);
  });
});
