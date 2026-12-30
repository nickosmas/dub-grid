import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireOrgPermissions = vi.fn();
const loadOperationsReport = vi.fn();
const loadOperationsReportFilterOptions = vi.fn();
const buildOperationsReportCsv = vi.fn();
const buildOperationsReportPdf = vi.fn();
const auditInsert = vi.fn();
const checkRateLimit = vi.fn();

vi.mock("@/lib/rate-limit", () => ({
  apiLimiter: {},
  checkRateLimit: (...args: unknown[]) => checkRateLimit(...args),
}));

vi.mock("@/app/api/shared/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/api/shared/permissions")>()),
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
}));

vi.mock("@/lib/logger", () => ({
  default: { error: vi.fn() },
}));

vi.mock("@/lib/sentry", () => ({
  captureException: vi.fn(),
}));

vi.mock("@/lib/feature-flags", () => ({
  isFeatureEnabled: vi.fn().mockResolvedValue(true),
}));

vi.mock("@/features/reports/server/operations", async () => {
  const actual = await vi.importActual<typeof import("@/features/reports/server/operations")>(
    "@/features/reports/server/operations",
  );
  return {
    ...actual,
    loadOperationsReport: (...args: unknown[]) => loadOperationsReport(...args),
    loadOperationsReportFilterOptions: (...args: unknown[]) =>
      loadOperationsReportFilterOptions(...args),
    buildOperationsReportCsv: (...args: unknown[]) => buildOperationsReportCsv(...args),
    buildOperationsReportPdf: (...args: unknown[]) => buildOperationsReportPdf(...args),
  };
});

import { GET as GET_REPORT } from "./route";
import { GET as GET_EXPORT } from "./export/route";
import { internalProfilesFrom } from "@/__tests__/helpers/internal-people";

const ORG_ID = "11111111-1111-4111-8111-111111111111";

function makeReportRequest(query = "") {
  return new NextRequest(
    `http://localhost/api/reports/operations?${query || `orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&report=staff-hours`}`,
  );
}

function makeExportRequest(query = "") {
  return new NextRequest(
    `http://localhost/api/reports/operations/export?${
      query || `orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&report=staff-hours`
    }`,
  );
}

describe("reports operations API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auditInsert.mockResolvedValue({ error: null });
    checkRateLimit.mockResolvedValue({ limited: false, reset: 0, misconfigured: false });
    requireOrgPermissions.mockResolvedValue({
      actor: { id: "user-1", email: "owner@example.com" },
      orgId: ORG_ID,
      permissions: { role: "admin", isSuperAdmin: false },
      scheduleVisibility: { showAbsenceNames: false },
      serviceClient: {
        from: internalProfilesFrom(["qa-person"], (table) => {
          if (table === "audit_log") {
            return { insert: auditInsert };
          }
          throw new Error(`Unexpected table ${table}`);
        }),
      },
    });
    loadOperationsReport.mockResolvedValue({
      orgId: ORG_ID,
      orgName: "Acme",
      orgTimezone: "America/Los_Angeles",
      generatedAt: "2026-05-05T00:00:00.000Z",
      range: { startDate: "2026-05-03", endDate: "2026-05-09" },
      payPeriodStartDate: null,
      filters: {
        employeeIds: [],
        focusAreaIds: [],
        dates: [],
        jobIds: [],
        indicatorTypeIds: [],
        shiftCategoryIds: [],
      },
      filterOptions: { employees: [], focusAreas: [], dates: [] },
      metrics: [],
      reports: {
        employeeDirectory: [],
        staffHours: [],
        coverage: [],
        shiftPeriodSummary: {
          startDate: "2026-05-03",
          endDate: "2026-05-09",
          dayCount: 7,
          activeStaffCount: 0,
          scheduledStaffCount: 0,
          totalScheduledHours: 0,
          totalShifts: 0,
          totalAbsences: 0,
          overtimeAlertCount: 0,
          openSlotCount: 0,
          coveragePct: null,
          requestCount: 0,
        },
        shiftRequests: [],
        absencesCalloffs: [],
        rosterStatus: [],
        certificationRoleMatrix: [],
        accountAccess: [],
        scheduleMatrix: { dates: [], rows: [] },
      },
    });
    buildOperationsReportCsv.mockReturnValue("Employee,Hours\r\nAvery,8");
    buildOperationsReportPdf.mockReturnValue(new TextEncoder().encode("%PDF-1.4").buffer);
  });

  it("validates org ids before resolving permissions", async () => {
    const response = await GET_REPORT(
      makeReportRequest("orgId=bad&startDate=2026-05-03&endDate=2026-05-09"),
    );

    expect(response.status).toBe(400);
    expect(requireOrgPermissions).not.toHaveBeenCalled();
  });

  it("rejects reversed and overlong date ranges", async () => {
    const reversed = await GET_REPORT(
      makeReportRequest(`orgId=${ORG_ID}&startDate=2026-05-10&endDate=2026-05-09`),
    );
    const overlong = await GET_REPORT(
      makeReportRequest(`orgId=${ORG_ID}&startDate=2026-01-01&endDate=2026-04-15`),
    );

    expect(reversed.status).toBe(400);
    expect(overlong.status).toBe(400);
    expect(requireOrgPermissions).not.toHaveBeenCalled();
  });

  it("authorizes the reports permission and super admins only", async () => {
    await GET_REPORT(makeReportRequest());

    expect(requireOrgPermissions).toHaveBeenCalledWith(
      expect.any(NextRequest),
      ORG_ID,
      expect.any(Function),
    );
    const isAllowed = requireOrgPermissions.mock.calls[0][2];
    expect(isAllowed({ role: "admin", isSuperAdmin: false, canViewReports: true })).toBe(true);
    expect(isAllowed({ role: "user", isSuperAdmin: true, canViewReports: false })).toBe(true);
    // Being an admin is no longer enough on its own, nor is any other view key.
    expect(
      isAllowed({
        role: "admin",
        isSuperAdmin: false,
        canViewReports: false,
        canViewDashboardAnalytics: true,
      }),
    ).toBe(false);
  });

  it("gates exports on the same permission as the report itself", async () => {
    await GET_EXPORT(makeExportRequest());

    const isAllowed = requireOrgPermissions.mock.calls[0][2];
    expect(isAllowed({ role: "admin", isSuperAdmin: false, canViewReports: true })).toBe(true);
    expect(isAllowed({ role: "admin", isSuperAdmin: false, canViewReports: false })).toBe(false);
  });

  it("returns the operations report as no-store JSON", async () => {
    const response = await GET_REPORT(makeReportRequest());

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({ orgId: ORG_ID });
    expect(loadOperationsReport).toHaveBeenCalledWith(expect.any(Object), {
      orgId: ORG_ID,
      range: { startDate: "2026-05-03", endDate: "2026-05-09" },
      filters: {
        employeeIds: [],
        focusAreaIds: [],
        dates: [],
        jobIds: [],
        indicatorTypeIds: [],
        shiftCategoryIds: [],
      },
      hiddenUserIds: ["qa-person"],
      includeContactDetails: false,
      showAbsenceNames: false,
      report: "staff-hours",
    });
  });

  it("answers optionsOnly with the dropdown lists and no report load", async () => {
    loadOperationsReportFilterOptions.mockResolvedValue({
      filterOptions: {
        employees: [],
        focusAreas: [],
        shiftCategories: [],
        jobs: [],
        indicators: [],
        dates: [],
      },
    });

    const response = await GET_REPORT(
      makeReportRequest(`orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&optionsOnly=1`),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      filterOptions: {
        employees: [],
        focusAreas: [],
        shiftCategories: [],
        jobs: [],
        indicators: [],
        dates: [],
      },
    });
    expect(loadOperationsReportFilterOptions).toHaveBeenCalledWith(expect.any(Object), {
      orgId: ORG_ID,
      range: { startDate: "2026-05-03", endDate: "2026-05-09" },
      hiddenUserIds: ["qa-person"],
    });
    expect(loadOperationsReport).not.toHaveBeenCalled();
  });

  it("passes validated target filters into report loading", async () => {
    const response = await GET_REPORT(
      makeReportRequest(
        `orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&employeeIds=22222222-2222-4222-8222-222222222222&focusAreaIds=10,11&dates=2026-05-03,2026-05-06&report=staff-hours`,
      ),
    );

    expect(response.status).toBe(200);
    expect(loadOperationsReport).toHaveBeenCalledWith(expect.any(Object), {
      orgId: ORG_ID,
      range: { startDate: "2026-05-03", endDate: "2026-05-09" },
      filters: {
        employeeIds: ["22222222-2222-4222-8222-222222222222"],
        focusAreaIds: [10, 11],
        dates: ["2026-05-03", "2026-05-06"],
        jobIds: [],
        indicatorTypeIds: [],
        shiftCategoryIds: [],
      },
      hiddenUserIds: ["qa-person"],
      includeContactDetails: false,
      showAbsenceNames: false,
      report: "staff-hours",
    });
  });

  it("gives contact details only to those who can see them, in the report and its export", async () => {
    const grantFor = (permissions: Record<string, boolean>) =>
      requireOrgPermissions.mockResolvedValueOnce({
        actor: { id: "user-1", email: "owner@example.com" },
        orgId: ORG_ID,
        permissions: { isSuperAdmin: false, isGridmaster: false, ...permissions },
        scheduleVisibility: { showAbsenceNames: true },
        serviceClient: {
          from: internalProfilesFrom(["qa-person"], () => ({ insert: auditInsert })),
        },
      });
    const contactFlag = () => loadOperationsReport.mock.calls.at(-1)?.[1].includeContactDetails;

    grantFor({ canViewReports: true, canViewEmployeeDetails: false });
    await GET_REPORT(
      makeReportRequest(
        `orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&report=employee-directory`,
      ),
    );
    expect(contactFlag()).toBe(false);

    grantFor({ canViewReports: true, canViewEmployeeDetails: true });
    await GET_REPORT(
      makeReportRequest(
        `orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&report=employee-directory`,
      ),
    );
    expect(contactFlag()).toBe(true);

    grantFor({ isSuperAdmin: true });
    await GET_REPORT(
      makeReportRequest(
        `orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&report=employee-directory`,
      ),
    );
    expect(contactFlag()).toBe(true);

    grantFor({ canViewReports: true, canViewEmployeeDetails: false });
    buildOperationsReportCsv.mockReturnValueOnce("csv");
    await GET_EXPORT(
      makeExportRequest(
        `orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&report=account-access`,
      ),
    );
    expect(contactFlag()).toBe(false);
  });

  it("answers a person past the rate limit with 429 and when to retry", async () => {
    checkRateLimit.mockResolvedValue({
      limited: true,
      reset: Date.now() + 30_000,
      misconfigured: false,
    });

    const report = await GET_REPORT(makeReportRequest());
    const exported = await GET_EXPORT(makeExportRequest());

    expect(report.status).toBe(429);
    expect(exported.status).toBe(429);
    expect(Number(report.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(checkRateLimit).toHaveBeenCalledWith(expect.anything(), "user-1");
    expect(loadOperationsReport).not.toHaveBeenCalled();
  });

  it("asks a page from before per-report loading to refresh", async () => {
    const response = await GET_REPORT(
      makeReportRequest(`orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09`),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Refresh the page, then generate the report again.",
    });
    expect(loadOperationsReport).not.toHaveBeenCalled();
  });

  it("rejects target dates outside the selected range", async () => {
    const response = await GET_REPORT(
      makeReportRequest(`orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&dates=2026-05-12`),
    );

    expect(response.status).toBe(400);
    expect(loadOperationsReport).not.toHaveBeenCalled();
  });

  it("rejects non-numeric indicator filters", async () => {
    const response = await GET_REPORT(
      makeReportRequest(
        `orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&indicatorTypeIds=late`,
      ),
    );

    expect(response.status).toBe(400);
    expect(loadOperationsReport).not.toHaveBeenCalled();
  });

  it("passes indicator filters into report loading", async () => {
    const response = await GET_REPORT(
      makeReportRequest(
        `orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&indicatorTypeIds=80,81&report=shift-notes`,
      ),
    );

    expect(response.status).toBe(200);
    expect(loadOperationsReport).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        filters: expect.objectContaining({ indicatorTypeIds: [80, 81] }),
      }),
    );
  });

  it("hides internal accounts from a client's report and its export", async () => {
    await GET_REPORT(makeReportRequest());
    await GET_EXPORT(makeExportRequest());
    await GET_REPORT(
      makeReportRequest(`${makeReportRequest().nextUrl.search.slice(1)}&optionsOnly=1`),
    );

    for (const call of [
      ...loadOperationsReport.mock.calls,
      ...loadOperationsReportFilterOptions.mock.calls,
    ]) {
      expect(call[1]).toEqual(expect.objectContaining({ hiddenUserIds: ["qa-person"] }));
    }
    expect(loadOperationsReport).toHaveBeenCalledTimes(2);
    expect(loadOperationsReportFilterOptions).toHaveBeenCalledTimes(1);
  });

  it("passes through unauthenticated or forbidden permission responses", async () => {
    requireOrgPermissions.mockResolvedValueOnce({
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });

    const response = await GET_REPORT(makeReportRequest());

    expect(response.status).toBe(401);
    expect(loadOperationsReport).not.toHaveBeenCalled();
  });

  it("refuses an export that leaves no audit record", async () => {
    auditInsert.mockResolvedValueOnce({ error: { message: "insert failed" } });

    const response = await GET_EXPORT(makeExportRequest());

    expect(response.status).toBe(500);
    expect(response.headers.get("content-type")).not.toContain("text/csv");
  });

  it("streams CSV exports with audit logging", async () => {
    const response = await GET_EXPORT(makeExportRequest());

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="reports-staff-hours-2026-05-03-2026-05-09.csv"',
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("Employee,Hours\r\nAvery,8");
    expect(auditInsert).toHaveBeenCalledWith({
      org_id: ORG_ID,
      actor_id: "user-1",
      actor_email: "owner@example.com",
      action: "data.exported",
      resource_type: "data_export",
      resource_id: "staff-hours",
      details: {
        type: "reports.operations",
        report: "staff-hours",
        format: "csv",
        filters: {
          employeeIds: [],
          focusAreaIds: [],
          dates: [],
          jobIds: [],
          indicatorTypeIds: [],
          shiftCategoryIds: [],
        },
        startDate: "2026-05-03",
        endDate: "2026-05-09",
      },
    });
  });

  it("streams PDF exports with audit logging", async () => {
    const response = await GET_EXPORT(
      makeExportRequest(
        `orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&report=staff-hours&format=pdf`,
      ),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/pdf");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="reports-staff-hours-2026-05-03-2026-05-09.pdf"',
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("%PDF-1.4");
    expect(buildOperationsReportPdf).toHaveBeenCalledWith(
      expect.any(Object),
      "staff-hours",
      undefined,
    );
    expect(auditInsert).toHaveBeenCalledWith({
      org_id: ORG_ID,
      actor_id: "user-1",
      actor_email: "owner@example.com",
      action: "data.exported",
      resource_type: "data_export",
      resource_id: "staff-hours",
      details: {
        type: "reports.operations",
        report: "staff-hours",
        format: "pdf",
        filters: {
          employeeIds: [],
          focusAreaIds: [],
          dates: [],
          jobIds: [],
          indicatorTypeIds: [],
          shiftCategoryIds: [],
        },
        startDate: "2026-05-03",
        endDate: "2026-05-09",
      },
    });
  });

  it("exports in the order the person sorted the preview", async () => {
    const query = `orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&report=staff-hours`;

    await GET_EXPORT(makeExportRequest(`${query}&sortColumn=2&sortDir=desc`));
    expect(buildOperationsReportCsv).toHaveBeenLastCalledWith(expect.any(Object), "staff-hours", {
      column: 2,
      dir: "desc",
    });

    await GET_EXPORT(makeExportRequest(`${query}&format=pdf&sortColumn=0`));
    expect(buildOperationsReportPdf).toHaveBeenLastCalledWith(expect.any(Object), "staff-hours", {
      column: 0,
      dir: "asc",
    });

    // The sort never changes what the export's audit record says.
    expect(auditInsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        details: expect.not.objectContaining({ sortColumn: expect.anything() }),
      }),
    );
  });

  it("rejects a malformed sort before exporting", async () => {
    const query = `orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&report=staff-hours`;

    for (const sortQuery of ["sortColumn=-1", "sortColumn=first", "sortColumn=1&sortDir=up"]) {
      const response = await GET_EXPORT(makeExportRequest(`${query}&${sortQuery}`));
      expect(response.status).toBe(400);
    }
    expect(buildOperationsReportCsv).not.toHaveBeenCalled();
  });

  it("rejects unknown export report types", async () => {
    const response = await GET_EXPORT(
      makeExportRequest(`orgId=${ORG_ID}&startDate=2026-05-03&endDate=2026-05-09&report=bogus`),
    );

    expect(response.status).toBe(400);
    expect(requireOrgPermissions).not.toHaveBeenCalled();
  });
});
