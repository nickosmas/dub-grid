import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildOperationsReportCsv,
  buildOperationsReportFilterOptions,
  buildOperationsReportPdf,
  buildOperationsReportPayload,
  buildOperationsReportTable,
  coverageCellsFromSnapshots,
  reportNeedsCoverage,
  scopeReportPayload,
  getDatesInReportRange,
  getReportWeeksWindow,
  overtimeHoursOnDates,
  type OperationsReportType,
  type OperationsReportSourceData,
  loadOperationsReport,
  loadOperationsReportFilterOptions,
  reportNeedsSchedule,
  withoutContactDetails,
} from "./operations";
import {
  buildOperationsReportMetrics,
  formatReportCellForDisplay,
  type OperationsReportCell,
} from "@/features/reports/shared/table";
import { resolvePublishedScheduleEntry } from "@/lib/published-shifts";
import { assembleDashboardCoverage } from "@dubgrid/schedule-core";

const ORG_ID = "11111111-1111-4111-8111-111111111111";

/** A row as a person reads it, whatever sort key a cell carries. */
function displayed(row: OperationsReportCell[]): string[] {
  return row.map(formatReportCellForDisplay);
}

function pdfHex(value: string): string {
  return Buffer.from(value, "latin1").toString("hex");
}

function buildSource(
  overrides: Partial<OperationsReportSourceData> = {},
): OperationsReportSourceData {
  return {
    org: {
      id: ORG_ID,
      name: "Acme Health",
      timezone: "America/Los_Angeles",
      pay_period_start_date: "2026-04-19",
    },
    employees: [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        employee_number: 1001,
        first_name: "Avery",
        last_name: "Ng",
        employment_type: "full_time",
        email: "avery@example.com",
        phone: "555-0101",
        status: "active",
        seniority: 1,
        focus_area_ids: [10],
        certification_id: 30,
        role_ids: [20],
        department_ids: [40],
        user_id: "user-1",
      },
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        employee_number: 1002,
        first_name: "Blake",
        last_name: "Diaz",
        employment_type: "part_time",
        email: "blake@example.com",
        phone: "",
        status: "inactive",
        seniority: 2,
        focus_area_ids: [10],
        certification_id: null,
        role_ids: [],
        department_ids: [],
        user_id: null,
      },
    ],
    historicalEmployees: [],
    focusAreas: [{ id: 10, name: "North" }],
    roles: [{ id: 20, name: "RN", abbr: "RN" }],
    certifications: [{ id: 30, name: "CNA", abbr: "CNA" }],
    departments: [{ id: 40, name: "Care", abbr: "CAR" }],
    absenceTypes: [{ id: 50, label: "Sick", name: "Sick" }],
    coverage: [
      {
        date: "2026-05-03",
        focusAreaId: 10,
        shift: "Day",
        job: "Caregiver",
        required: 2,
        scheduled: 1,
      },
    ],
    shiftCategories: [{ id: 60, name: "Day", focus_area_id: 10 }],
    jobs: [{ id: 70, name: "Caregiver" }],
    shiftRequests: [
      {
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        type: "calloff",
        status: "approved",
        requester_emp_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        target_emp_id: null,
        requester_shift_date: "2026-05-03",
        target_shift_date: null,
        absence_type_id: 50,
        created_at: "2026-05-02T10:00:00.000Z",
        resolved_at: "2026-05-02T12:30:00.000Z",
        updated_at: "2026-05-02T12:30:00.000Z",
      },
    ],
    invitations: [
      {
        employee_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        email: "blake@example.com",
        expires_at: "2026-05-20T00:00:00.000Z",
      },
    ],
    indicatorTypes: [
      { id: 80, name: "Late" },
      { id: 81, name: "Training" },
    ],
    scheduleNotes: [
      {
        emp_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        date: "2026-05-03",
        indicator_type_id: 80,
        focus_area_id: 10,
        status: "published",
      },
      {
        emp_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        date: "2026-05-03",
        indicator_type_id: 81,
        focus_area_id: 10,
        status: "published",
      },
      {
        emp_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        date: "2026-05-04",
        indicator_type_id: 80,
        focus_area_id: 10,
        status: "draft_deleted",
      },
      {
        emp_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        date: "2026-05-04",
        indicator_type_id: 81,
        focus_area_id: 10,
        status: "draft",
      },
    ],
    publishedRows: [
      {
        emp_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        date: "2026-05-03",
        focus_area_id: 10,
        published_absence_type_id: null,
        published_custom_start_time: null,
        published_custom_end_time: null,
        resolvedAssignmentIds: [],
        resolvedSegments: [
          {
            shiftId: 60,
            jobId: 70,
            label: "DAY Caregiver",
            isMentored: true,
            startTime: "07:00",
            endTime: "15:00",
          },
        ],
      },
      {
        emp_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        date: "2026-05-04",
        focus_area_id: 10,
        published_absence_type_id: 50,
        published_custom_start_time: null,
        published_custom_end_time: null,
        resolvedAssignmentIds: [],
      },
    ],
    generatedAt: "2026-05-05T00:00:00.000Z",
    ...overrides,
  };
}

describe("operations reports", () => {
  it("counts the real hours of a night across the fall-back change", () => {
    const night = {
      emp_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      date: "2026-10-31",
      focus_area_id: 10,
      published_absence_type_id: null,
      published_custom_start_time: null,
      published_custom_end_time: null,
      resolvedAssignmentIds: [],
      resolvedSegments: [
        {
          shiftId: 60,
          jobId: 70,
          label: "NOC Caregiver",
          startTime: "23:00",
          endTime: "07:00",
          durationHours: 8,
        },
      ],
    };
    const source = buildSource({ publishedRows: [night], shiftRequests: [], scheduleNotes: [] });
    const range = { startDate: "2026-10-31", endDate: "2026-10-31" };

    const payload = buildOperationsReportPayload(source, range);
    expect(payload.reports.staffHours[0]).toMatchObject({ scheduledHours: 9 });

    const filtered = buildOperationsReportPayload(source, range, { jobIds: [70] });
    expect(filtered.reports.staffHours[0]).toMatchObject({ scheduledHours: 9 });

    const noZone = buildOperationsReportPayload(
      { ...source, org: { ...source.org, timezone: null } },
      range,
    );
    expect(noZone.reports.staffHours[0]).toMatchObject({ scheduledHours: 8 });
  });

  it("resolves published segmented durations without counting gaps as worked hours", () => {
    const entry = resolvePublishedScheduleEntry(
      {
        emp_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        date: "2026-05-03",
        published_absence_type_id: null,
        published_custom_start_time: null,
        published_custom_end_time: null,
        resolvedAssignmentIds: [],
        resolvedSegments: [
          {
            shiftId: 60,
            jobId: 70,
            label: "DAY Caregiver",
            startTime: "07:00",
            endTime: "11:00",
            breakMinutes: 30,
          },
          {
            shiftId: 61,
            jobId: 71,
            label: "EVE Med Tech",
            startTime: "15:00",
            endTime: "19:00",
          },
          {
            shiftId: null,
            jobId: 72,
            label: "Meeting",
            startTime: null,
            endTime: null,
            durationHours: 1.5,
          },
        ],
      },
      new Map(),
    );

    expect(entry).toMatchObject({
      kind: "shift",
      durationHours: 9,
    });
  });

  it("computes staff, HR, coverage, request, absence, roster, and matrix reports", () => {
    const payload = buildOperationsReportPayload(buildSource(), {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });

    expect(buildOperationsReportMetrics(payload, "shift-period-summary")).toEqual(
      expect.arrayContaining([
        { label: "Scheduled hours", value: "8" },
        { label: "Open slots", value: "1" },
      ]),
    );
    expect(buildOperationsReportMetrics(payload, "account-access")).toEqual(
      expect.arrayContaining([{ label: "Unlinked staff", value: "1" }]),
    );
    expect(payload.reports.employeeDirectory[0]).toMatchObject({
      employeeName: "Avery Ng",
      email: "avery@example.com",
      phone: "555-0101",
      roles: "RN",
      certification: "CNA",
    });
    expect(payload.reports.staffHours[0]).toMatchObject({
      employeeName: "Avery Ng",
      scheduledHours: 8,
      shiftCount: 1,
      absenceCount: 0,
      overtime: false,
    });
    expect(payload.reports.mentoringHours).toEqual([
      {
        employeeId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        employeeName: "Avery Ng",
        mentoringHours: 8,
        mentoredAssignmentCount: 1,
        mentoredDays: 1,
      },
    ]);
    expect(payload.reports.mentoringDetail).toEqual([
      expect.objectContaining({
        employeeName: "Avery Ng",
        date: "2026-05-03",
        focusArea: "North",
        shift: "Day",
        job: "Caregiver",
        mentoringHours: 8,
      }),
    ]);
    expect(payload.reports.coverage[0]).toMatchObject({
      date: "2026-05-03",
      required: 2,
      scheduled: 1,
      openSlots: 1,
      coveragePct: 50,
    });
    expect(payload.reports.shiftRequests[0]).toMatchObject({
      type: "calloff",
      status: "approved",
      requester: "Avery Ng",
      absenceType: "Sick",
      resolutionHours: 2.5,
      decidedBy: "",
      note: "",
    });
    expect(payload.reports.absencesCalloffs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "absence",
          employeeName: "Blake Diaz",
          absenceType: "Sick",
        }),
        expect.objectContaining({
          kind: "calloff",
          employeeName: "Avery Ng",
          absenceType: "Sick",
        }),
      ]),
    );
    expect(payload.reports.rosterStatus[1]).toMatchObject({
      employeeName: "Blake Diaz",
      pendingInvitation: "blake@example.com",
      linkedAccount: false,
    });
    expect(payload.reports.certificationRoleMatrix[1]).toMatchObject({
      employeeName: "Blake Diaz",
      missingCertification: true,
      missingRole: true,
    });
    expect(payload.reports.accountAccess[1]).toMatchObject({
      employeeName: "Blake Diaz",
      accountAccessStatus: "Invitation pending",
    });
    expect(payload.reports.scheduleMatrix.rows[0].cells["2026-05-03"]).toBe(
      "DAY Caregiver / Late / Training",
    );
  });

  describe("absence for the rest of the day", () => {
    function sourceWithRestOfDaySick() {
      const source = buildSource();
      return buildSource({
        jobs: [...source.jobs, { id: 71, name: "Med Tech" }],
        // An absence a manager wrote, not one an approved call-off left.
        shiftRequests: [],
        publishedRows: [
          { ...source.publishedRows[0], published_rest_of_day_absence_type_id: 50 },
          source.publishedRows[1],
        ],
      });
    }

    it("counts it as an absence with no hours", () => {
      const payload = buildOperationsReportPayload(sourceWithRestOfDaySick(), {
        startDate: "2026-05-03",
        endDate: "2026-05-04",
      });

      expect(payload.reports.staffHours[0]).toMatchObject({
        employeeName: "Avery Ng",
        scheduledHours: 8,
        shiftCount: 1,
        absenceCount: 1,
      });
      expect(payload.reports.staffActivity.summaries[0]).toMatchObject({
        employeeName: "Avery Ng",
        publishedAbsenceDays: 1,
        absenceBreakdown: expect.stringContaining("Sick"),
      });
      expect(payload.reports.absencesCalloffs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            kind: "absence",
            employeeName: "Avery Ng",
            date: "2026-05-03",
            absenceType: "Sick",
          }),
        ]),
      );
      expect(payload.reports.shiftPeriodSummary).toMatchObject({
        totalAbsences: 2,
        totalShifts: 1,
        totalScheduledHours: 8,
      });
      expect(payload.reports.scheduleMatrix.rows[0].cells["2026-05-03"]).toBe(
        "DAY Caregiver / Sick / Late / Training",
      );
    });

    it("names its time in the schedule matrix, first when they arrived late (item 50)", () => {
      const source = buildSource();
      const withSick = (start: string, end: string, customStart: string | null) =>
        buildOperationsReportPayload(
          buildSource({
            jobs: [...source.jobs, { id: 71, name: "Med Tech" }],
            publishedRows: [
              {
                ...source.publishedRows[0],
                published_custom_start_time: customStart,
                published_custom_end_time: customStart ? "15:30" : null,
                published_rest_of_day_absence_type_id: 50,
                published_rest_of_day_absence_start_time: start,
                published_rest_of_day_absence_end_time: end,
              },
              source.publishedRows[1],
            ],
          }),
          { startDate: "2026-05-03", endDate: "2026-05-04" },
        ).reports.scheduleMatrix.rows[0].cells["2026-05-03"];

      expect(withSick("07:00", "11:00", "11:00")).toBe(
        "Sick 7:00 AM - 11:00 AM / DAY Caregiver / Late / Training",
      );
    });

    it("keeps it when a job filter leaves the shift out, as for a whole-day absence", () => {
      const payload = buildOperationsReportPayload(
        sourceWithRestOfDaySick(),
        { startDate: "2026-05-03", endDate: "2026-05-04" },
        { jobIds: [71] },
      );

      expect(payload.filters.jobIds).toEqual([71]);
      expect(payload.reports.staffHours[0]).toMatchObject({
        employeeName: "Avery Ng",
        scheduledHours: 0,
        absenceCount: 1,
      });
    });
  });

  it("attributes removed employees in historical schedule reports without restoring them to the current roster", () => {
    const removedEmployee = {
      ...buildSource().employees[0],
      id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      employee_number: 1003,
      first_name: "Riley",
      last_name: "Stone",
      email: "riley@example.com",
      status: "removed",
      seniority: 3,
      user_id: null,
    };
    const payload = buildOperationsReportPayload(
      buildSource({
        historicalEmployees: [removedEmployee],
        publishedRows: [
          ...buildSource().publishedRows,
          {
            emp_id: removedEmployee.id,
            date: "2026-05-03",
            focus_area_id: 10,
            published_absence_type_id: null,
            published_custom_start_time: null,
            published_custom_end_time: null,
            resolvedAssignmentIds: [],
            resolvedSegments: [
              {
                shiftId: 60,
                jobId: 70,
                label: "DAY Caregiver",
                isMentored: true,
                startTime: "07:00",
                endTime: "15:00",
              },
            ],
          },
        ],
      }),
      { startDate: "2026-05-03", endDate: "2026-05-04" },
    );

    expect(payload.reports.staffHours).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ employeeName: "Riley Stone", scheduledHours: 8 }),
      ]),
    );
    expect(payload.reports.scheduleMatrix.rows).toEqual(
      expect.arrayContaining([expect.objectContaining({ employeeName: "Riley Stone" })]),
    );
    expect(payload.reports.mentoringHours).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ employeeName: "Riley Stone", mentoringHours: 8 }),
      ]),
    );
    expect(payload.reports.mentoringDetail).toEqual(
      expect.arrayContaining([expect.objectContaining({ employeeName: "Riley Stone" })]),
    );

    expect(payload.filterOptions.employees.map((employee) => employee.label)).not.toContain(
      "Riley Stone",
    );
    expect(
      payload.reports.employeeDirectory.map((employee) => employee.employeeName),
    ).not.toContain("Riley Stone");
    expect(payload.reports.rosterStatus.map((employee) => employee.employeeName)).not.toContain(
      "Riley Stone",
    );
  });

  it("narrows reports to selected staff, focus areas, and individual dates", () => {
    const source = buildSource({
      focusAreas: [
        { id: 10, name: "North" },
        { id: 11, name: "South" },
      ],
      employees: buildSource().employees.map((employee) =>
        employee.id === "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
          ? { ...employee, focus_area_ids: [11] }
          : employee,
      ),
    });

    const payload = buildOperationsReportPayload(
      source,
      {
        startDate: "2026-05-03",
        endDate: "2026-05-04",
      },
      {
        employeeIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
        focusAreaIds: [10],
        dates: ["2026-05-03"],
      },
    );

    expect(payload.filters).toEqual({
      employeeIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
      focusAreaIds: [10],
      shiftCategoryIds: [],
      jobIds: [],
      indicatorTypeIds: [],
      dates: ["2026-05-03"],
    });
    expect(payload.filterOptions.focusAreas).toEqual([
      { id: "10", label: "North" },
      { id: "11", label: "South" },
    ]);
    expect(payload.reports.staffHours).toHaveLength(1);
    expect(payload.reports.staffHours[0]).toMatchObject({
      employeeName: "Avery Ng",
      scheduledHours: 8,
    });
    expect(payload.reports.scheduleMatrix.dates).toEqual(["2026-05-03"]);
    expect(payload.reports.coverage).toHaveLength(1);
    expect(payload.reports.absencesCalloffs).toEqual([
      expect.objectContaining({ kind: "calloff", employeeName: "Avery Ng" }),
    ]);
  });

  it("reports when a call-off was made and how much notice it gave, in the org's time zone", () => {
    const source = buildSource({
      shiftCategories: [
        { id: 60, name: "Day", focus_area_id: 10, start_time: "07:00:00", end_time: "15:30:00" },
      ],
      shiftRequests: [
        {
          ...buildSource().shiftRequests[0],
          // 7:00 AM Pacific on May 3 is 14:00 UTC; submitted 20 hours before.
          created_at: "2026-05-02T18:00:00.000Z",
          resolved_at: "2026-05-02T19:00:00.000Z",
          admin_note: "Feel better",
          requester_state: {
            kind: "worked",
            segments: [{ shiftId: 60, jobId: 70, position: 0 }],
            absenceTypeId: 50,
            customStartTime: null,
            customEndTime: null,
            seriesId: null,
            fromRecurring: false,
          },
        },
      ],
    });
    const payload = buildOperationsReportPayload(source, {
      startDate: "2026-05-03",
      endDate: "2026-05-09",
    });

    expect(payload.reports.absencesCalloffs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "calloff",
          employeeName: "Avery Ng",
          droppedShift: "Day",
          droppedShiftFocusArea: "North",
          droppedShiftTime: "7:00 AM - 3:30 PM",
          submittedAt: "2026-05-02T18:00:00.000Z",
          noticeHours: 20,
          decidedAt: "2026-05-02T19:00:00.000Z",
          note: "Feel better",
        }),
      ]),
    );
    const table = buildOperationsReportTable(payload, "absences-calloffs");
    const calloffRow = table.rows.find((row) => row[0] === "Call-off")!;
    expect(displayed(calloffRow.slice(5))).toEqual([
      "Day",
      "North",
      "7:00 AM - 3:30 PM",
      "May 2, 2026, 11:00 AM PDT",
      "20 hours before",
      "May 2, 2026, 12:00 PM PDT",
      "-",
      "Feel better",
    ]);
  });

  it("builds staff activity from published cells and request snapshots", () => {
    const source = buildSource({
      shiftCategories: [
        { id: 60, name: "Day", focus_area_id: 10, start_time: "07:00:00", end_time: "15:30:00" },
        { id: 61, name: "Night", focus_area_id: 10, start_time: "23:00:00", end_time: "07:00:00" },
      ],
      publishedRows: [
        {
          ...buildSource().publishedRows[0],
          resolvedSegments: [
            {
              shiftId: 60,
              jobId: 70,
              label: "DAY Caregiver",
              startTime: "07:00",
              endTime: "15:00",
            },
            {
              shiftId: 61,
              jobId: 70,
              label: "NIGHT Caregiver",
              startTime: "15:00",
              endTime: "23:00",
            },
          ],
        },
      ],
      shiftRequests: [
        {
          ...buildSource().shiftRequests[0],
          type: "swap",
          status: "approved",
          target_emp_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          target_shift_date: "2026-05-04",
          requester_state: {
            kind: "worked",
            segments: [{ shiftId: 60, jobId: 70, position: 0 }],
            absenceTypeId: null,
            customStartTime: null,
            customEndTime: null,
            seriesId: null,
            fromRecurring: false,
          },
          target_state: {
            kind: "worked",
            segments: [{ shiftId: 61, jobId: 70, position: 0 }],
            absenceTypeId: null,
            customStartTime: null,
            customEndTime: null,
            seriesId: null,
            fromRecurring: false,
          },
        },
      ],
    });

    const payload = buildOperationsReportPayload(
      source,
      { startDate: "2026-05-03", endDate: "2026-05-04" },
      { employeeIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"], shiftCategoryIds: [60] },
    );

    // The request row carries both sides of the swap as the card shows them.
    expect(payload.reports.shiftRequests[0]).toMatchObject({
      type: "swap",
      requester: "Avery Ng",
      requesterShift: "Day",
      requesterJobs: "Caregiver",
      requesterFocusArea: "North",
      requesterTime: "7:00 AM - 3:30 PM",
      target: "Blake Diaz",
      targetShiftDate: "2026-05-04",
      targetShift: "Night",
      targetTime: "Mon 11:00 PM - Tue 7:00 AM",
    });
    expect(payload.reports.staffHours[0]).toMatchObject({
      scheduledHours: 8,
      shiftBreakdown: "Day (1, 8h)",
      jobBreakdown: "Caregiver (1, 8h)",
    });
    expect(payload.reports.staffActivity.summaries[0]).toMatchObject({
      employeeName: "Avery Ng",
      publishedAbsenceDays: 0,
      unscheduledDays: 1,
      approvedImpactCount: 1,
      allRequestCount: 1,
      initiatedRequestCount: 1,
      receivedRequestCount: 0,
    });
    expect(payload.reports.staffActivity.events).toEqual([
      expect.objectContaining({
        employeeName: "Avery Ng",
        requestType: "swap",
        participation: "initiated",
        shiftCategories: "Day",
      }),
    ]);
  });

  it("keeps two shifts with the same name in different focus areas apart", () => {
    const base = buildSource();
    const source = buildSource({
      focusAreas: [
        { id: 10, name: "North" },
        { id: 11, name: "South" },
      ],
      shiftCategories: [
        { id: 60, name: "Day", focus_area_id: 10 },
        { id: 61, name: "Night", focus_area_id: 10 },
        { id: 62, name: "Day", focus_area_id: 11 },
      ],
      shiftRequests: [],
      publishedRows: [
        base.publishedRows[0],
        {
          ...base.publishedRows[0],
          date: "2026-05-04",
          focus_area_id: 11,
          resolvedSegments: [
            {
              shiftId: 62,
              jobId: 70,
              label: "DAY Caregiver",
              startTime: "07:00",
              endTime: "13:00",
            },
          ],
        },
      ],
    });

    const payload = buildOperationsReportPayload(source, {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });
    const avery = payload.reports.staffHours.find((row) => row.employeeName === "Avery Ng");

    expect(avery?.shiftBreakdown).toBe("Day · North (1, 8h); Day · South (1, 6h)");
    expect(avery?.jobBreakdown).toBe("Caregiver (2, 14h)");
    expect(
      payload.reports.scheduleMatrix.rows.find((row) => row.employeeName === "Avery Ng"),
    ).toMatchObject({
      focusAreas: "North",
      cells: {
        "2026-05-03": "DAY Caregiver / Late / Training",
        "2026-05-04": "DAY Caregiver · South",
      },
    });
    expect(payload.filterOptions.shiftCategories).toEqual([
      { id: "60", label: "Day", focusArea: "North" },
      { id: "61", label: "Night", focusArea: "North" },
      { id: "62", label: "Day", focusArea: "South" },
    ]);
  });

  it("labels valid shiftless assignments as General shift", () => {
    const source = buildSource({
      publishedRows: [
        {
          ...buildSource().publishedRows[0],
          resolvedSegments: [
            {
              shiftId: null,
              jobId: 70,
              label: "Office",
              startTime: "08:00",
              endTime: "12:00",
            },
          ],
        },
      ],
    });

    const payload = buildOperationsReportPayload(source, {
      startDate: "2026-05-03",
      endDate: "2026-05-03",
    });

    expect(payload.reports.staffHours[0]).toMatchObject({
      shiftBreakdown: "General shift (1, 4h)",
      jobBreakdown: "Caregiver (1, 4h)",
    });
  });

  it("intersects selected shift categories and jobs for one employee", () => {
    const source = buildSource({
      jobs: [
        { id: 70, name: "Caregiver" },
        { id: 71, name: "Supervisor" },
      ],
      publishedRows: [
        {
          ...buildSource().publishedRows[0],
          resolvedSegments: [
            {
              shiftId: 60,
              jobId: 70,
              label: "DAY Caregiver",
              startTime: "07:00",
              endTime: "11:00",
            },
            {
              shiftId: 60,
              jobId: 71,
              label: "DAY Supervisor",
              startTime: "11:00",
              endTime: "15:00",
            },
          ],
        },
      ],
    });

    const payload = buildOperationsReportPayload(
      source,
      { startDate: "2026-05-03", endDate: "2026-05-03" },
      {
        employeeIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
        shiftCategoryIds: [60],
        jobIds: [71],
      },
    );

    expect(payload.reports.staffHours).toEqual([
      expect.objectContaining({
        employeeName: "Avery Ng",
        scheduledHours: 4,
        shiftBreakdown: "Day (1, 4h)",
        jobBreakdown: "Supervisor (1, 4h)",
      }),
    ]);
  });

  it("counts only published mentored segments with their own duration and focus area", () => {
    const source = buildSource({
      employees: [{ ...buildSource().employees[0], focus_area_ids: [10, 11] }],
      focusAreas: [
        { id: 10, name: "North" },
        { id: 11, name: "South" },
      ],
      shiftCategories: [
        { id: 60, name: "Day", focus_area_id: 10 },
        { id: 61, name: "Evening", focus_area_id: 11 },
      ],
      publishedRows: [
        {
          ...buildSource().publishedRows[0],
          resolvedSegments: [
            {
              shiftId: 60,
              jobId: 70,
              label: "DAY Caregiver",
              isMentored: true,
              startTime: "07:00",
              endTime: "15:00",
              breakMinutes: 30,
            },
            {
              shiftId: 61,
              jobId: 70,
              label: "EVE Caregiver",
              isMentored: false,
              startTime: "15:00",
              endTime: "23:00",
            },
            {
              shiftId: null,
              jobId: 70,
              label: "Mentoring meeting",
              isMentored: true,
              startTime: null,
              endTime: null,
              durationHours: 1.5,
            },
          ],
        },
        {
          ...buildSource().publishedRows[0],
          date: "2026-05-04",
          resolvedSegments: [
            {
              shiftId: 60,
              jobId: 70,
              label: "DAY Caregiver",
              isMentored: true,
              startTime: "23:00",
              endTime: "03:00",
            },
          ],
        },
      ],
    });

    const payload = buildOperationsReportPayload(
      source,
      { startDate: "2026-05-03", endDate: "2026-05-04" },
      { focusAreaIds: [10], dates: ["2026-05-04"] },
    );

    expect(payload.reports.mentoringHours).toEqual([
      expect.objectContaining({
        employeeName: "Avery Ng",
        mentoringHours: 4,
        mentoredAssignmentCount: 1,
        mentoredDays: 1,
      }),
    ]);
    expect(payload.reports.mentoringDetail).toEqual([
      expect.objectContaining({
        date: "2026-05-04",
        focusArea: "North",
        mentoringHours: 4,
      }),
    ]);

    const fullRangePayload = buildOperationsReportPayload(source, {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });
    expect(fullRangePayload.reports.mentoringHours[0]).toMatchObject({
      mentoringHours: 13,
      mentoredAssignmentCount: 3,
      mentoredDays: 2,
    });
  });

  it("keeps management-only staff (no focus area) in roster reports but not schedule reports, even with a focus area filter", () => {
    const source = buildSource({
      departments: [
        { id: 40, name: "Care", abbr: "CAR" },
        { id: 41, name: "HR", abbr: "HR" },
      ],
      employees: [
        ...buildSource().employees,
        {
          id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          employee_number: 1003,
          first_name: "Casey",
          last_name: "Lee",
          employment_type: "full_time",
          email: "casey@example.com",
          phone: "555-0103",
          status: "active",
          seniority: 3,
          focus_area_ids: [],
          certification_id: null,
          role_ids: [],
          department_ids: [41],
          user_id: null,
        },
      ],
    });

    const payload = buildOperationsReportPayload(
      source,
      { startDate: "2026-05-03", endDate: "2026-05-04" },
      { focusAreaIds: [10] },
    );

    expect(payload.reports.employeeDirectory.map((row) => row.employeeName)).toContain("Casey Lee");
    expect(payload.reports.rosterStatus.map((row) => row.employeeName)).toContain("Casey Lee");
    expect(payload.reports.certificationRoleMatrix.map((row) => row.employeeName)).toContain(
      "Casey Lee",
    );
    expect(payload.reports.accountAccess.map((row) => row.employeeName)).toContain("Casey Lee");
    expect(payload.reports.staffHours.map((row) => row.employeeName)).not.toContain("Casey Lee");
    expect(payload.reports.scheduleMatrix.rows.map((row) => row.employeeName)).not.toContain(
      "Casey Lee",
    );

    const directoryRow = payload.reports.employeeDirectory.find(
      (row) => row.employeeName === "Casey Lee",
    );
    expect(directoryRow).toMatchObject({
      employeeNumber: 1003,
      departments: "HR",
      focusAreas: "",
    });
  });

  it("resolves a scheduled department from the employee's focus area, not just department_ids", () => {
    const source = buildSource({
      focusAreas: [{ id: 10, name: "North", department_id: 41 }],
      departments: [
        { id: 40, name: "Care", abbr: "CAR" },
        { id: 41, name: "Nursing", abbr: "NUR" },
      ],
      employees: buildSource().employees.map((employee) =>
        employee.id === "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
          ? { ...employee, department_ids: [] }
          : employee,
      ),
    });

    const payload = buildOperationsReportPayload(source, {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });

    expect(payload.reports.employeeDirectory[0]).toMatchObject({
      employeeName: "Avery Ng",
      departments: "Nursing",
    });
    expect(payload.reports.rosterStatus[0]).toMatchObject({
      employeeName: "Avery Ng",
      departments: "Nursing",
    });
    expect(payload.reports.certificationRoleMatrix[0]).toMatchObject({
      employeeName: "Avery Ng",
      departments: "Nursing",
    });
  });

  it("shows the scheduled department, not a department-admin grant, when an employee has both", () => {
    const source = buildSource({
      focusAreas: [{ id: 10, name: "North", department_id: 41 }],
      departments: [
        { id: 40, name: "Care", abbr: "CAR" },
        { id: 41, name: "Nursing", abbr: "NUR" },
      ],
      // employees[0] already has department_ids: [40] ("Care" — a department-admin
      // permission grant unrelated to where they work) and focus_area_ids: [10]
      // (scheduled "Nursing" via the focus area above, where they actually work).
    });

    const payload = buildOperationsReportPayload(source, {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });

    expect(payload.reports.employeeDirectory[0]).toMatchObject({
      employeeName: "Avery Ng",
      departments: "Nursing",
    });
    expect(payload.reports.rosterStatus[0]).toMatchObject({
      employeeName: "Avery Ng",
      departments: "Nursing",
    });
    expect(payload.reports.certificationRoleMatrix[0]).toMatchObject({
      employeeName: "Avery Ng",
      departments: "Nursing",
    });
  });

  it("computes segmented hours and coverage from matching schedule segments", () => {
    const source = buildSource({
      focusAreas: [
        { id: 10, name: "North" },
        { id: 11, name: "South" },
      ],
      employees: [
        {
          ...buildSource().employees[0],
          focus_area_ids: [10, 11],
        },
      ],
      shiftCategories: [
        { id: 60, name: "Day", focus_area_id: 10 },
        { id: 61, name: "Evening", focus_area_id: 11 },
      ],
      jobs: [
        { id: 70, name: "Caregiver" },
        { id: 71, name: "Med Tech" },
        { id: 72, name: "Meeting" },
      ],
      coverage: [
        {
          date: "2026-05-03",
          focusAreaId: 11,
          shift: "Evening",
          job: "Med Tech",
          required: 1,
          scheduled: 1,
        },
      ],
      shiftRequests: [],
      publishedRows: [
        {
          emp_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          date: "2026-05-03",
          focus_area_id: 10,
          published_absence_type_id: null,
          published_custom_start_time: null,
          published_custom_end_time: null,
          resolvedAssignmentIds: [],
          resolvedSegments: [
            {
              shiftId: 60,
              jobId: 70,
              label: "DAY Caregiver",
              startTime: "07:00",
              endTime: "11:00",
              durationHours: 4,
            },
            {
              shiftId: 61,
              jobId: 71,
              label: "EVE Med Tech",
              startTime: "15:00",
              endTime: "19:00",
              durationHours: 4,
            },
            {
              shiftId: null,
              jobId: 72,
              label: "Meeting",
              startTime: null,
              endTime: null,
              durationHours: 1.5,
            },
          ],
        },
      ],
    });

    const fullPayload = buildOperationsReportPayload(source, {
      startDate: "2026-05-03",
      endDate: "2026-05-03",
    });
    expect(fullPayload.reports.staffHours[0]).toMatchObject({
      scheduledHours: 9.5,
      shiftCount: 3,
    });
    expect(fullPayload.reports.shiftPeriodSummary).toMatchObject({
      totalScheduledHours: 9.5,
      totalShifts: 3,
    });
    expect(fullPayload.reports.coverage[0]).toMatchObject({
      focusArea: "South",
      scheduled: 1,
      openSlots: 0,
      coveragePct: 100,
    });

    const northPayload = buildOperationsReportPayload(
      source,
      {
        startDate: "2026-05-03",
        endDate: "2026-05-03",
      },
      { focusAreaIds: [10] },
    );
    expect(northPayload.reports.staffHours[0]).toMatchObject({
      scheduledHours: 5.5,
      shiftCount: 2,
    });
    expect(northPayload.reports.coverage).toHaveLength(0);

    const southPayload = buildOperationsReportPayload(
      source,
      {
        startDate: "2026-05-03",
        endDate: "2026-05-03",
      },
      { focusAreaIds: [11] },
    );
    expect(southPayload.reports.staffHours[0]).toMatchObject({
      scheduledHours: 4,
      shiftCount: 1,
    });
    expect(southPayload.reports.coverage[0]).toMatchObject({
      scheduled: 1,
      openSlots: 0,
    });
  });

  it("exports the selected report as escaped CSV", () => {
    const payload = buildOperationsReportPayload(buildSource(), {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });

    expect(buildOperationsReportTable(payload, "staff-hours")).toMatchObject({
      headers: [
        "Employee",
        "Scheduled hours",
        "Shifts worked",
        "Days worked",
        "Shift breakdown",
        "Job breakdown",
        "Schedule notes",
        "Absence days",
        "Overtime hours",
      ],
      rows: [
        ["Avery Ng", 8, 1, 1, "Day (1, 8h)", "Caregiver (1, 8h)", "Late (1); Training (1)", 0, 0],
        ["Blake Diaz", 0, 0, 0, "No categorized shifts", "No jobs", "Late (1)", 1, 0],
      ],
    });
    expect(buildOperationsReportCsv(payload, "staff-hours")).toContain(
      'Employee,Scheduled hours,Shifts worked,Days worked,Shift breakdown,Job breakdown,Schedule notes,Absence days,Overtime hours\r\nAvery Ng,8,1,1,"Day (1, 8h)","Caregiver (1, 8h)",Late (1); Training (1),0,0',
    );
    const employeeDirectoryCsv = buildOperationsReportCsv(payload, "employee-directory");
    expect(employeeDirectoryCsv).toContain(
      "Employee ID,Employee,Staff status,Employment type,Email,Phone,Schedule areas,Roles,Certification,Departments\r\n#1001,Avery Ng,Active,Full-time,avery@example.com,555-0101,North,RN,CNA,Care",
    );
    expect(employeeDirectoryCsv).not.toContain("full_time");
    expect(buildOperationsReportCsv(payload, "account-access")).toContain(
      "#1002,Blake Diaz,Away,blake@example.com,Not linked,Pending invitation (blake@example.com),Invitation pending",
    );
    expect(buildOperationsReportCsv(payload, "schedule-matrix")).toContain(
      'Employee,Schedule areas,"May 3, 2026","May 4, 2026"',
    );
  });

  it("exports rows in the order the person sorted the preview", () => {
    const payload = buildOperationsReportPayload(buildSource(), {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });
    const firstCells = (csv: string) =>
      csv
        .split("\r\n")
        .slice(1)
        .map((line) => line.split(",")[0]);

    expect(firstCells(buildOperationsReportCsv(payload, "staff-hours"))).toEqual([
      "Avery Ng",
      "Blake Diaz",
    ]);
    expect(
      firstCells(buildOperationsReportCsv(payload, "staff-hours", { column: 1, dir: "asc" })),
    ).toEqual(["Blake Diaz", "Avery Ng"]);
    expect(
      buildOperationsReportTable(payload, "staff-hours", { column: 0, dir: "desc" }).rows.map(
        (row) => row[0],
      ),
    ).toEqual(["Blake Diaz", "Avery Ng"]);
    expect(buildOperationsReportCsv(payload, "staff-hours", { column: 99, dir: "asc" })).toBe(
      buildOperationsReportCsv(payload, "staff-hours"),
    );
    expect(
      buildOperationsReportCsv(payload, "shift-period-summary", { column: 0, dir: "desc" }),
    ).toBe(buildOperationsReportCsv(payload, "shift-period-summary"));
  });

  it("builds every export table from the preview column and row shape", () => {
    const payload = buildOperationsReportPayload(buildSource(), {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });
    const expectations: Array<{
      report: OperationsReportType;
      headers: string[];
      firstRow: Array<string | number | boolean | null | undefined>;
    }> = [
      {
        report: "employee-directory",
        headers: [
          "Employee ID",
          "Employee",
          "Staff status",
          "Employment type",
          "Email",
          "Phone",
          "Schedule areas",
          "Roles",
          "Certification",
          "Departments",
        ],
        firstRow: [
          "#1001",
          "Avery Ng",
          "Active",
          "Full-time",
          "avery@example.com",
          "555-0101",
          "North",
          "RN",
          "CNA",
          "Care",
        ],
      },
      {
        report: "staff-hours",
        headers: [
          "Employee",
          "Scheduled hours",
          "Shifts worked",
          "Days worked",
          "Shift breakdown",
          "Job breakdown",
          "Schedule notes",
          "Absence days",
          "Overtime hours",
        ],
        firstRow: [
          "Avery Ng",
          8,
          1,
          1,
          "Day (1, 8h)",
          "Caregiver (1, 8h)",
          "Late (1); Training (1)",
          0,
          0,
        ],
      },
      {
        report: "staff-activity",
        headers: [
          "Staff member",
          "Scheduled hours",
          "Shift assignments",
          "Work days",
          "Shift breakdown",
          "Job breakdown",
          "Schedule notes",
          "Published absences",
          "Unscheduled days",
          "Approved impact",
          "All request activity",
          "Request breakdown",
        ],
        firstRow: [
          "Avery Ng",
          8,
          1,
          1,
          "Day (1, 8h)",
          "Caregiver (1, 8h)",
          "Late (1); Training (1)",
          0,
          1,
          1,
          1,
          "Sent call-off (approved) (1)",
        ],
      },
      {
        report: "mentoring-hours",
        headers: ["Staff member", "Mentoring hours", "Mentored assignments", "Mentored days"],
        firstRow: ["Avery Ng", 8, 1, 1],
      },
      {
        report: "mentoring-detail",
        headers: [
          "Staff member",
          "Date",
          "Shift",
          "Job",
          "Schedule area",
          "Start time",
          "End time",
          "Mentoring hours",
        ],
        firstRow: ["Avery Ng", "May 3, 2026", "Day", "Caregiver", "North", "7:00 AM", "3:00 PM", 8],
      },
      {
        report: "coverage",
        headers: ["Date", "Shift", "Job", "Schedule area", "Required", "Scheduled", "Open slots"],
        firstRow: ["May 3, 2026", "Day", "Caregiver", "North", 2, 1, 1],
      },
      {
        report: "shift-period-summary",
        headers: ["Metric", "Value"],
        firstRow: ["Scheduled hours", 8],
      },
      {
        report: "shift-requests",
        headers: [
          "Request type",
          "Request status",
          "Requester",
          "Requester's shift date",
          "Requester's shift",
          "Requester's job",
          "Requester's schedule area",
          "Requester's time",
          "Teammate",
          "Teammate's shift date",
          "Teammate's shift",
          "Teammate's job",
          "Teammate's schedule area",
          "Teammate's time",
          "Absence type",
          "Submitted",
          "Decided",
          "Decided by",
          "Time to resolution",
          "Note",
        ],
        firstRow: [
          "Call-off",
          "Approved",
          "Avery Ng",
          "May 3, 2026",
          "-",
          "-",
          "-",
          "-",
          "No teammate",
          "-",
          "-",
          "-",
          "-",
          "-",
          "Sick",
          "May 2, 2026, 3:00 AM PDT",
          "May 2, 2026, 5:30 AM PDT",
          "-",
          "2.5 hours",
          "-",
        ],
      },
      {
        report: "absences-calloffs",
        headers: [
          "Entry type",
          "Staff member",
          "Schedule date",
          "Absence type",
          "Status",
          "Dropped shift",
          "Schedule area",
          "Shift time",
          "Called off at",
          "Notice given",
          "Decided",
          "Decided by",
          "Note",
        ],
        // The fixture's call-off carries no shift snapshot, so the shift and
        // notice columns are blank; the timing test below covers them.
        firstRow: [
          "Call-off",
          "Avery Ng",
          "May 3, 2026",
          "Sick",
          "Approved",
          "-",
          "-",
          "-",
          "May 2, 2026, 3:00 AM PDT",
          "-",
          "May 2, 2026, 5:30 AM PDT",
          "-",
          "-",
        ],
      },
      {
        report: "roster-status",
        headers: [
          "Employee ID",
          "Employee",
          "Staff status",
          "Employment type",
          "Schedule areas",
          "Roles",
          "Account linked",
          "Invitation status",
        ],
        firstRow: [
          "#1001",
          "Avery Ng",
          "Active",
          "Full-time",
          "North",
          "RN",
          "Linked",
          "No pending invitation",
        ],
      },
      {
        report: "certification-role-matrix",
        headers: [
          "Employee ID",
          "Employee",
          "Staff status",
          "Certification",
          "Roles",
          "Schedule areas",
          "Departments",
          "Certification status",
          "Role status",
        ],
        firstRow: [
          "#1001",
          "Avery Ng",
          "Active",
          "CNA",
          "RN",
          "North",
          "Care",
          "Certification recorded",
          "Role assigned",
        ],
      },
      {
        report: "account-access",
        headers: [
          "Employee ID",
          "Employee",
          "Staff status",
          "Email",
          "Account linked",
          "Invitation status",
          "Access status",
        ],
        firstRow: [
          "#1001",
          "Avery Ng",
          "Active",
          "avery@example.com",
          "Linked",
          "No pending invitation",
          "Linked",
        ],
      },
      {
        report: "schedule-matrix",
        headers: ["Employee", "Schedule areas", "May 3, 2026", "May 4, 2026"],
        firstRow: ["Avery Ng", "North", "DAY Caregiver / Late / Training", ""],
      },
      {
        report: "shift-notes",
        headers: ["Date", "Employee", "Schedule note", "Schedule area"],
        firstRow: ["May 3, 2026", "Avery Ng", "Late", "North"],
      },
    ];

    for (const expectation of expectations) {
      const table = buildOperationsReportTable(payload, expectation.report);
      expect(table.headers).toEqual(expectation.headers);
      expect(displayed(table.rows[0])).toEqual(displayed(expectation.firstRow));
      expect(table.rows[0]).toHaveLength(table.headers.length);
    }
  });

  it("exports the selected report as a PDF document", () => {
    const source = buildSource();
    source.employees[0] = {
      ...source.employees[0],
      first_name: "Avery ·",
      last_name: "No Ellipsis Through December Reporting Review With Full Client Friendly Detail",
    };
    const payload = buildOperationsReportPayload(source, {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });

    const pdf = buildOperationsReportPdf(payload, "staff-hours");
    const text = new TextDecoder().decode(pdf);

    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("/Subtype /Image");
    expect(text).toContain("q 81.81 0 0 25.50 32.00 555.25 cm /Lockup Do Q");
    expect(text).toContain("q 0.059 0.090 0.141 rg 32.00 532.00 728.00 1.40 re f Q");
    expect(text).not.toContain(`<${pdfHex("dubgrid")}> Tj`);
    expect(text).toContain("q 0.580 0.639 0.722 rg 121.61 560.00 0.80 16.00 re f Q");
    expect(text).not.toContain(`Tm <${pdfHex("|")}> Tj`);
    expect(text).toContain(`/F1 11 Tf 1 0 0 1 130.21 564.15 Tm <${pdfHex("Acme Health")}> Tj`);
    expect(text).toContain(pdfHex("Acme Health"));
    expect(text).toContain(pdfHex("Staff hours - May 3, 2026 to May 4, 2026"));
    expect(text).toContain(pdfHex("Printed May 4, 2026"));
    expect(text.indexOf(pdfHex("Staff hours - May 3, 2026 to May 4, 2026"))).toBeLessThan(
      text.indexOf("q 0.059 0.090 0.141 rg 32.00 532.00 728.00 1.40 re f Q"),
    );
    expect(text).not.toContain(pdfHex("Generated"));
    expect(text).toContain(pdfHex("Scheduled hours: 8 | Shifts: 1 | Overtime alerts: 0"));
    expect(text).not.toContain(pdfHex("Coverage:"));
    expect(text).not.toContain(pdfHex("Requests:"));
    expect(text).not.toContain(pdfHex("Avery ? Ng"));
    expect(text).toContain(pdfHex("Avery · No Ellipsis Through December"));
    expect(text).toContain(pdfHex("Friendly Detail"));
    expect(text).not.toContain(pdfHex("..."));
    expect(text).toContain("0.945 0.945 0.945 rg");
    expect(text).toContain("%%EOF");
  });

  it("omits date ranges from snapshot PDF headers", () => {
    const payload = buildOperationsReportPayload(buildSource(), {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });

    const text = new TextDecoder().decode(buildOperationsReportPdf(payload, "employee-directory"));

    expect(text).toContain(pdfHex("Acme Health"));
    expect(text).toContain(pdfHex("Employee directory"));
    expect(text).toContain(pdfHex("Printed May 4, 2026"));
    expect(text).not.toContain(pdfHex("Employee directory - May 3, 2026 to May 4, 2026"));
  });

  it("reports published shift notes and leaves unpublished drafts out", () => {
    const payload = buildOperationsReportPayload(buildSource(), {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });

    expect(payload.reports.shiftNotes).toEqual([
      {
        employeeId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        employeeName: "Avery Ng",
        date: "2026-05-03",
        indicator: "Late",
        focusArea: "North",
      },
      {
        employeeId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        employeeName: "Avery Ng",
        date: "2026-05-03",
        indicator: "Training",
        focusArea: "North",
      },
      {
        employeeId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        employeeName: "Blake Diaz",
        date: "2026-05-04",
        indicator: "Late",
        focusArea: "North",
      },
    ]);
  });

  it("narrows shift notes to the selected indicators", () => {
    const payload = buildOperationsReportPayload(
      buildSource(),
      { startDate: "2026-05-03", endDate: "2026-05-04" },
      { indicatorTypeIds: [81] },
    );

    expect(payload.reports.shiftNotes.map((row) => row.indicator)).toEqual(["Training"]);
    expect(payload.filters.indicatorTypeIds).toEqual([81]);
  });

  it("summarizes shift notes per employee on staff hours and activity", () => {
    const payload = buildOperationsReportPayload(buildSource(), {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });

    const avery = payload.reports.staffHours.find((row) => row.employeeName === "Avery Ng")!;
    expect(avery.indicatorBreakdown).toBe("Late (1); Training (1)");

    const averyActivity = payload.reports.staffActivity.summaries.find(
      (row) => row.employeeName === "Avery Ng",
    )!;
    expect(averyActivity.indicatorBreakdown).toBe("Late (1); Training (1)");
  });

  it("keeps a note-only employee out of staff hours but in the shift notes report", () => {
    // A note outlives the shift it was written against: schedule_notes has no
    // foreign key to the cell, so deleting a shift leaves its notes behind.
    // Staff hours stays a report about worked time; the orphan surfaces here.
    const source = buildSource({
      publishedRows: [],
      scheduleNotes: [
        {
          emp_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          date: "2026-05-03",
          indicator_type_id: 80,
          focus_area_id: 10,
          status: "published",
        },
      ],
    });
    const payload = buildOperationsReportPayload(source, {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });

    expect(buildOperationsReportTable(payload, "staff-hours").rows).toEqual([]);
    expect(buildOperationsReportTable(payload, "shift-notes").rows.map(displayed)).toEqual([
      ["May 3, 2026", "Avery Ng", "Late", "North"],
    ]);
  });

  it("adds shift notes to their schedule matrix cell after the shift label", () => {
    const payload = buildOperationsReportPayload(buildSource(), {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });

    const avery = payload.reports.scheduleMatrix.rows.find(
      (row) => row.employeeName === "Avery Ng",
    )!;

    expect(avery.cells["2026-05-03"]).toBe("DAY Caregiver / Late / Training");
  });

  it("exports the shift notes report as CSV", () => {
    const payload = buildOperationsReportPayload(buildSource(), {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });

    const csv = buildOperationsReportCsv(payload, "shift-notes");

    expect(csv.split("\r\n")[0]).toBe("\uFEFFDate,Employee,Schedule note,Schedule area");
    expect(csv).toContain('"May 3, 2026",Avery Ng,Late,North');
    expect(csv).toContain('"May 4, 2026",Blake Diaz,Late,North');
    expect(csv.split("\r\n")).toHaveLength(4);
  });

  it("counts shift note metrics", () => {
    const payload = buildOperationsReportPayload(buildSource(), {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    });

    expect(buildOperationsReportMetrics(payload, "shift-notes")).toEqual([
      { label: "Schedule notes", value: "3" },
      { label: "Staff tagged", value: "2" },
      { label: "Schedule note types used", value: "2" },
    ]);
  });
});

describe("an archived job", () => {
  const archived = { id: 70, name: "Caregiver", archived_at: "2026-05-01T00:00:00.000Z" };
  const range = { startDate: "2026-05-03", endDate: "2026-05-04" };

  it("is named on the shifts that still hold it", () => {
    const payload = buildOperationsReportPayload(buildSource({ jobs: [archived] }), range);
    expect(payload.reports.staffHours[0]?.jobBreakdown).toContain("Caregiver");
  });

  it("isn't offered as a Job filter", () => {
    const payload = buildOperationsReportPayload(buildSource({ jobs: [archived] }), range);
    expect(payload.filterOptions.jobs).toEqual([]);
  });

  it("is read by the report, archived or not", async () => {
    const jobCalls: Array<[string, unknown[]]> = [];
    const client = {
      from(table: string) {
        const chain: Record<string, unknown> = {};
        for (const method of ["select", "eq", "is", "not", "order", "in", "or", "gte", "lte"]) {
          chain[method] = vi.fn((...args: unknown[]) => {
            if (table === "jobs") jobCalls.push([method, args]);
            return chain;
          });
        }
        chain.range = vi.fn(async () => ({
          data: table === "jobs" ? [archived, { id: 71, name: "Med Tech", archived_at: null }] : [],
          error: null,
        }));
        return chain;
      },
    } as unknown as SupabaseClient;

    const { filterOptions } = await loadOperationsReportFilterOptions(client, {
      orgId: ORG_ID,
      range,
      hiddenUserIds: [],
    });

    expect(jobCalls.some(([method, args]) => method === "is" && args[0] === "archived_at")).toBe(
      false,
    );
    expect(filterOptions.jobs).toEqual([{ id: "71", label: "Med Tech" }]);
  });
});

describe("buildOperationsReportFilterOptions", () => {
  // The options-only loader (build plan item 30) builds the dropdown lists
  // from this function alone, so it must be exactly what the full payload
  // carries: same rows in, same options out.
  it("matches the filter options the full payload carries", () => {
    const source = buildSource();
    const range = { startDate: "2026-06-01", endDate: "2026-06-07" };

    const full = buildOperationsReportPayload(source, range, {
      employeeIds: [source.employees[0]!.id],
      jobIds: [source.jobs[0]!.id],
    });
    const optionsOnly = buildOperationsReportFilterOptions(source, getDatesInReportRange(range));

    expect(optionsOnly).toEqual(full.filterOptions);
    // Range-scoped, never filter-scoped: the applied employee/job filters
    // above did not shrink what is offered for the next report.
    expect(optionsOnly.employees.length).toBe(source.employees.length);
    expect(optionsOnly.jobs.length).toBe(source.jobs.length);
    expect(optionsOnly.dates).toHaveLength(7);
  });
});

describe("report reads page past the API row cap", () => {
  /**
   * PostgREST answers at most `db.max_rows` rows (1,000 here) for every role,
   * the service role included, so a report that asked once came back short
   * for a large organization with no error. Each table answers a full page
   * and then a short one.
   */
  function pagingServiceClient(pageSize: number) {
    const ranges: Array<[number, number]> = [];
    const rowsByTable: Record<string, Array<Record<string, unknown>>> = {
      employees: Array.from({ length: pageSize + 3 }, (_, index) => ({
        id: `emp-${index}`,
        first_name: "Page",
        last_name: `Row ${index}`,
        status: "active",
        seniority: index,
        focus_area_ids: [],
        role_ids: [],
        department_ids: [],
      })),
      focus_areas: [{ id: 1, name: "Wing", department_id: null }],
      shift_categories: [{ id: 1, label: "D", name: "Day", color: null }],
      jobs: [{ id: 1, name: "Nurse" }],
      indicator_types: [{ id: 1, name: "Note", color: null }],
    };

    const client = {
      from(table: string) {
        const chain: Record<string, unknown> = {};
        for (const method of ["select", "eq", "is", "not", "order", "in", "or", "gte", "lte"]) {
          chain[method] = vi.fn(() => chain);
        }
        chain.range = vi.fn(async (from: number, to: number) => {
          ranges.push([from, to]);
          const all = rowsByTable[table] ?? [];
          return { data: all.slice(from, to + 1), error: null };
        });
        return chain;
      },
    } as unknown as SupabaseClient;

    return { client, ranges };
  }

  it("keeps asking until a page comes back short", async () => {
    // fetchAllRows' own page size, which is what the report now ranges by.
    const pageSize = 500;
    const { client, ranges } = pagingServiceClient(pageSize);

    const { filterOptions } = await loadOperationsReportFilterOptions(client, {
      orgId: "11111111-1111-4111-8111-111111111111",
      range: { startDate: "2026-09-01", endDate: "2026-09-07" },
      hiddenUserIds: [],
    });

    // The employee list is longer than one page, so every row survived.
    expect(filterOptions.employees).toHaveLength(pageSize + 3);
    expect(ranges).toContainEqual([0, pageSize - 1]);
    expect(ranges).toContainEqual([pageSize, pageSize * 2 - 1]);
  });
});

describe("operations report PDF without the lockup image", () => {
  it("draws the symbol and a text wordmark spaced by the lockup rule", async () => {
    // The lockup is read relative to the working directory and cached per
    // module, so a fresh module in a directory without it takes the fallback.
    vi.resetModules();
    const cwd = vi.spyOn(process, "cwd").mockReturnValue("/nonexistent");
    try {
      const fresh = await import("./operations");
      const payload = fresh.buildOperationsReportPayload(buildSource(), {
        startDate: "2026-05-03",
        endDate: "2026-05-04",
      });
      const text = new TextDecoder().decode(fresh.buildOperationsReportPdf(payload, "staff-hours"));

      expect(text).not.toContain("/Lockup");
      expect(text).toMatch(/q 0\.561 0\.690 0\.973 rg .* h f Q/);
      expect(text).toMatch(/q 1\.000 1\.000 1\.000 rg .* h f Q/);
      expect(text).toMatch(/q 0\.145 0\.388 0\.922 rg .* h f Q/);
      // 17 pt wordmark: the symbol's ink is 15.87 wide, then 0.149 em (2.53) to
      // the text's origin, so the word's ink starts 0.20 em past the symbol.
      expect(text).toContain(`/F2 17 Tf 1 0 0 1 50.40 563.58 Tm <${pdfHex("dubgrid")}> Tj`);
    } finally {
      cwd.mockRestore();
      vi.resetModules();
    }
  });
});

describe("reports read the schedule's own rules", () => {
  const AVERY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const BLAKE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const tenHourShift = (empId: string, date: string, shiftId = 60, focusAreaId = 10) => ({
    emp_id: empId,
    date,
    focus_area_id: focusAreaId,
    published_absence_type_id: null,
    published_custom_start_time: null,
    published_custom_end_time: null,
    resolvedAssignmentIds: [],
    resolvedSegments: [
      { shiftId, jobId: 70, label: "Day", isMentored: false, startTime: "07:00", endTime: "17:00" },
    ],
  });
  const absenceDay = (empId: string, date: string, absenceTypeId: number) => ({
    emp_id: empId,
    date,
    focus_area_id: 10,
    published_absence_type_id: absenceTypeId,
    published_custom_start_time: null,
    published_custom_end_time: null,
    resolvedAssignmentIds: [],
  });

  it("widens a range to the Sunday-to-Saturday weeks it touches", () => {
    expect(getReportWeeksWindow({ startDate: "2026-12-09", endDate: "2026-12-15" })).toEqual({
      startDate: "2026-12-06",
      endDate: "2026-12-19",
    });
    expect(getReportWeeksWindow({ startDate: "2026-12-06", endDate: "2026-12-12" })).toEqual({
      startDate: "2026-12-06",
      endDate: "2026-12-12",
    });
  });

  it("counts overtime past 40 hours in each week, on the days that went past it", () => {
    const hours = new Map([
      ["2026-12-06", 10],
      ["2026-12-07", 10],
      ["2026-12-08", 10],
      ["2026-12-09", 10],
      ["2026-12-10", 10],
      ["2026-12-14", 10],
    ]);
    const all = new Set([...hours.keys()]);
    expect(overtimeHoursOnDates(hours, all)).toBe(10);
    // From Thursday only: Thursday's 10 hours took the week from 40 to 50.
    expect(overtimeHoursOnDates(hours, new Set(["2026-12-10", "2026-12-14"]))).toBe(10);
    // Wednesday reached exactly 40, so none of its hours are overtime.
    expect(overtimeHoursOnDates(hours, new Set(["2026-12-09"]))).toBe(0);
  });

  it("reports a 50-hour week as 10 overtime hours across a two-week range", () => {
    const rows = ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"].map(
      (date) => tenHourShift(AVERY, date),
    );
    const payload = buildOperationsReportPayload(
      buildSource({ publishedRows: rows, shiftRequests: [], scheduleNotes: [] }),
      { startDate: "2026-12-06", endDate: "2026-12-19" },
    );
    const avery = payload.reports.staffHours.find((row) => row.employeeId === AVERY);
    expect(avery).toMatchObject({ scheduledHours: 50, overtimeHours: 10, overtime: true });
    expect(payload.reports.shiftPeriodSummary.overtimeAlertCount).toBe(1);
  });

  it("counts a week's earlier days toward overtime in a range that starts mid-week", () => {
    const rows = ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"].map(
      (date) => tenHourShift(AVERY, date),
    );
    const payload = buildOperationsReportPayload(
      buildSource({ publishedRows: rows, shiftRequests: [], scheduleNotes: [] }),
      { startDate: "2026-12-10", endDate: "2026-12-16" },
    );
    expect(payload.reports.staffHours.find((row) => row.employeeId === AVERY)).toMatchObject({
      scheduledHours: 10,
      overtimeHours: 10,
    });
  });

  it("counts overtime from all of a person's work, whatever area the report is for", () => {
    const north = ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09"].map((date) =>
      tenHourShift(AVERY, date),
    );
    const payload = buildOperationsReportPayload(
      buildSource({
        focusAreas: [
          { id: 10, name: "North" },
          { id: 11, name: "South" },
        ],
        shiftCategories: [
          { id: 60, name: "Day", focus_area_id: 10 },
          { id: 61, name: "Day", focus_area_id: 11 },
        ],
        publishedRows: [...north, tenHourShift(AVERY, "2026-12-10", 61, 11)],
        shiftRequests: [],
        scheduleNotes: [],
      }),
      { startDate: "2026-12-06", endDate: "2026-12-12" },
      { focusAreaIds: [11] },
    );
    expect(payload.reports.staffHours.find((row) => row.employeeId === AVERY)).toMatchObject({
      scheduledHours: 10,
      overtimeHours: 10,
    });
  });

  it("keeps the regular day off out of every absence count", () => {
    const payload = buildOperationsReportPayload(
      buildSource({
        absenceTypes: [
          { id: 50, label: "Sick", name: "Sick" },
          { id: 51, label: "OFF", name: "Day off" },
        ],
        publishedRows: [
          absenceDay(AVERY, "2026-12-06", 51),
          absenceDay(AVERY, "2026-12-07", 50),
          absenceDay(AVERY, "2026-12-12", 51),
        ],
        shiftRequests: [],
        scheduleNotes: [],
      }),
      { startDate: "2026-12-06", endDate: "2026-12-12" },
    );
    expect(payload.reports.staffHours.find((row) => row.employeeId === AVERY)?.absenceCount).toBe(
      1,
    );
    expect(payload.reports.shiftPeriodSummary.totalAbsences).toBe(1);
    expect(payload.reports.absencesCalloffs.map((row) => row.absenceType)).toEqual(["Sick"]);
    expect(
      payload.reports.staffActivity.summaries.find((row) => row.employeeId === AVERY)
        ?.publishedAbsenceDays,
    ).toBe(1);
    // The schedule itself still shows the day off.
    const matrixRow = payload.reports.scheduleMatrix.rows.find((row) => row.employeeId === AVERY);
    expect(matrixRow?.cells["2026-12-06"]).toBe("Day off");
  });

  it("follows the organization's chosen day off over one detected by name", () => {
    const payload = buildOperationsReportPayload(
      buildSource({
        org: {
          id: ORG_ID,
          name: "Acme Health",
          timezone: "America/Los_Angeles",
          pay_period_start_date: null,
          coverage_rule_config: { dayOffAbsenceTypeId: null },
        },
        absenceTypes: [{ id: 51, label: "OFF", name: "Day off" }],
        publishedRows: [absenceDay(AVERY, "2026-12-06", 51)],
        shiftRequests: [],
        scheduleNotes: [],
      }),
      { startDate: "2026-12-06", endDate: "2026-12-06" },
    );
    // Set to none in Schedule Rules: nothing is the day off, so it counts.
    expect(payload.reports.shiftPeriodSummary.totalAbsences).toBe(1);
  });

  it("keeps someone in an area's report for work they did there outside their home area", () => {
    const southShift = { ...tenHourShift(BLAKE, "2026-12-07", 61, 11) };
    const payload = buildOperationsReportPayload(
      buildSource({
        focusAreas: [
          { id: 10, name: "North" },
          { id: 11, name: "South" },
        ],
        shiftCategories: [
          { id: 60, name: "Day", focus_area_id: 10 },
          { id: 61, name: "Day", focus_area_id: 11 },
        ],
        publishedRows: [southShift, tenHourShift(AVERY, "2026-12-07")],
        shiftRequests: [],
        scheduleNotes: [],
      }),
      { startDate: "2026-12-07", endDate: "2026-12-07" },
      { focusAreaIds: [11] },
    );
    expect(payload.reports.staffHours.map((row) => [row.employeeId, row.scheduledHours])).toEqual([
      [BLAKE, 10],
    ]);
    expect(payload.reports.scheduleMatrix.rows.map((row) => row.employeeId)).toEqual([BLAKE]);
  });

  it("lists only the chosen people's call-offs", () => {
    const calloff = {
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      type: "calloff",
      status: "approved",
      requester_emp_id: AVERY,
      target_emp_id: null,
      requester_shift_date: "2026-05-03",
      target_shift_date: null,
      absence_type_id: 50,
      created_at: "2026-05-02T10:00:00.000Z",
      resolved_at: "2026-05-02T12:30:00.000Z",
      updated_at: "2026-05-02T12:30:00.000Z",
    };
    const source = buildSource({ shiftRequests: [calloff] });
    const range = { startDate: "2026-05-03", endDate: "2026-05-04" };
    const forBlake = buildOperationsReportPayload(source, range, { employeeIds: [BLAKE] });
    expect(forBlake.reports.absencesCalloffs.filter((row) => row.kind === "calloff")).toEqual([]);
    const forAvery = buildOperationsReportPayload(source, range, { employeeIds: [AVERY] });
    expect(forAvery.reports.absencesCalloffs.filter((row) => row.kind === "calloff")).toHaveLength(
      1,
    );
  });
});

describe("coverage is the Staffing check's count", () => {
  const coverageFor = (options: {
    mentoredCoverageCreditPercent?: number;
    neededThatDay?: number;
    preferredShiftId?: number | null;
  }) =>
    coverageCellsFromSnapshots(
      assembleDashboardCoverage({
        focusAreas: [{ id: 10, name: "North" }],
        shiftCategories: [{ id: 60, name: "Day" }],
        assignments: [
          { id: 1, label: "Day", shiftId: 60, jobId: 70, focusAreaId: 10, sortOrder: 0 },
        ],
        requirements: [
          {
            focusAreaId: 10,
            jobId: 70,
            preferredShiftId:
              options.preferredShiftId === undefined ? 60 : options.preferredShiftId,
            dayOfWeek: null,
            minStaff: 1,
          },
        ],
        employees: [{ id: "a", focusAreaIds: [10] }],
        dates: [new Date(2026, 11, 7)],
        segmentsForKey: (empId) => (empId === "a" ? [{ assignmentId: 1, isMentored: true }] : []),
        coverageRuleConfig: {
          mentoredCoverageCreditPercent: options.mentoredCoverageCreditPercent ?? 100,
        },
        datedNeeds:
          options.neededThatDay == null
            ? []
            : [
                {
                  focusAreaId: 10,
                  shiftId: 60,
                  jobId: 70,
                  date: "2026-12-07",
                  needed: options.neededThatDay,
                },
              ],
      }).snapshots,
      new Map([[70, "Caregiver"]]),
    );

  it("names the day, area, shift and job the engine measured", () => {
    expect(coverageFor({})).toEqual([
      {
        date: "2026-12-07",
        focusAreaId: 10,
        shift: "Day",
        job: "Caregiver",
        required: 1,
        scheduled: 1,
      },
    ]);
  });

  it("raises the day's need for an open shift added from Day", () => {
    expect(coverageFor({ neededThatDay: 3 })[0]).toMatchObject({ required: 3, scheduled: 1 });
  });

  it("counts a mentored person at the organization's mentored credit", () => {
    expect(coverageFor({ mentoredCoverageCreditPercent: 50 })[0]).toMatchObject({
      required: 1,
      scheduled: 0.5,
    });
  });

  it("reports the engine's numbers, open slots and percentage included", () => {
    const payload = buildOperationsReportPayload(
      buildSource({
        coverage: coverageFor({ mentoredCoverageCreditPercent: 50, neededThatDay: 2 }),
        publishedRows: [],
        shiftRequests: [],
        scheduleNotes: [],
      }),
      { startDate: "2026-12-07", endDate: "2026-12-07" },
    );
    expect(payload.reports.coverage).toEqual([
      {
        date: "2026-12-07",
        focusArea: "North",
        shift: "Day",
        job: "Caregiver",
        required: 2,
        scheduled: 0.5,
        openSlots: 1.5,
        coveragePct: 25,
      },
    ]);
    expect(payload.reports.shiftPeriodSummary).toMatchObject({
      openSlotCount: 1.5,
      coveragePct: 25,
    });
  });

  it("leaves out days and areas outside the report", () => {
    const cells = coverageFor({});
    const range = { startDate: "2026-12-08", endDate: "2026-12-08" };
    expect(
      buildOperationsReportPayload(buildSource({ coverage: cells }), range).reports.coverage,
    ).toEqual([]);
    expect(
      buildOperationsReportPayload(
        buildSource({ coverage: cells }),
        { startDate: "2026-12-07", endDate: "2026-12-07" },
        { focusAreaIds: [11] },
      ).reports.coverage,
    ).toEqual([]);
  });
});

describe("report PDFs print every name", () => {
  const pdfFor = (firstName: string, lastName: string) => {
    const [employee] = buildSource().employees;
    const payload = buildOperationsReportPayload(
      buildSource({ employees: [{ ...employee, first_name: firstName, last_name: lastName }] }),
      { startDate: "2026-05-03", endDate: "2026-05-03" },
    );
    return Buffer.from(buildOperationsReportPdf(payload, "employee-directory")).toString("latin1");
  };

  it("declares WinAnsi on both fonts", () => {
    const pdf = pdfFor("Avery", "Ng");
    expect(pdf).toContain("/BaseFont /Helvetica /Encoding /WinAnsiEncoding");
    expect(pdf).toContain("/BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding");
  });

  it("prints Latin-1 and WinAnsi letters as themselves", () => {
    expect(pdfFor("José", "Muñoz")).toContain(pdfHex("José Muñoz"));
    expect(pdfFor("Zoë", "Šimić")).toContain(
      Buffer.from([0x5a, 0x6f, 0xeb, 0x20, 0x8a, 0x69, 0x6d, 0x69, 0x63]).toString("hex"),
    );
  });

  it("prints an accent stored as its own character", () => {
    expect(pdfFor("Jose\u0301", "Mun\u0303oz")).toContain(pdfHex("José Muñoz"));
    expect(pdfFor("Thu", "Nguye\u0302\u0303n")).toContain(pdfHex("Thu Nguyen"));
  });

  it("drops the accents WinAnsi can't print, and marks only what's left", () => {
    expect(pdfFor("Thu", "Nguyễn")).toContain(pdfHex("Thu Nguyen"));
    expect(pdfFor("Wei", "李")).toContain(pdfHex("Wei ?"));
  });
});

describe("report follow-ups", () => {
  const range = { startDate: "2026-05-03", endDate: "2026-05-03" };
  const [avery, blake] = buildSource().employees;

  it("names archived areas, shifts, absences and schedule notes, but doesn't offer them", () => {
    const archivedAt = "2026-05-10T00:00:00.000Z";
    const payload = buildOperationsReportPayload(
      buildSource({
        focusAreas: [
          { id: 10, name: "North" },
          { id: 12, name: "East", archived_at: archivedAt },
        ],
        shiftCategories: [
          { id: 60, name: "Day", focus_area_id: 10 },
          { id: 62, name: "Night", focus_area_id: 12, archived_at: archivedAt },
        ],
        absenceTypes: [{ id: 50, label: "Sick", name: "Sick", archived_at: archivedAt }],
        indicatorTypes: [
          { id: 80, name: "Late" },
          { id: 81, name: "Training", archived_at: archivedAt },
        ],
      }),
      range,
    );
    expect(payload.filterOptions.focusAreas.map((option) => option.label)).toEqual(["North"]);
    expect(payload.filterOptions.shiftCategories.map((option) => option.label)).toEqual(["Day"]);
    expect(payload.filterOptions.indicators.map((option) => option.label)).toEqual(["Late"]);
    expect(payload.reports.absencesCalloffs).toEqual([
      expect.objectContaining({ kind: "calloff", absenceType: "Sick" }),
    ]);
    expect(JSON.stringify(payload.reports.shiftNotes)).toContain("Training");
  });

  it("reads Suspended and Away with their dates as the People page does", () => {
    const payload = buildOperationsReportPayload(
      buildSource({
        employees: [
          { ...avery, suspended_at: "2026-05-01T00:00:00.000Z", suspended_until: "2026-05-20" },
          { ...blake, away_until: "2026-06-01" },
        ],
      }),
      range,
    );
    expect(payload.reports.rosterStatus.map((row) => row.status)).toEqual([
      "Suspended until May 20",
      "Away until Jun 1",
    ]);
    expect(payload.filterOptions.employees.map((option) => option.status)).toEqual([
      "active",
      "inactive",
    ]);
  });

  it("leaves out requests from people the viewer can't see", () => {
    const hidden = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const [calloff] = buildSource().shiftRequests;
    const payload = buildOperationsReportPayload(
      buildSource({
        shiftRequests: [
          { ...calloff, id: "r1", type: "pickup", status: "pending_approval" },
          { ...calloff, id: "r2", type: "pickup", requester_emp_id: hidden },
          {
            ...calloff,
            id: "r3",
            type: "swap",
            target_emp_id: hidden,
            target_shift_date: "2026-05-03",
          },
        ],
      }),
      range,
    );
    expect(JSON.stringify(payload.reports)).not.toContain("Unknown employee");
  });

  it("keeps a spreadsheet from running a cell as a formula, and marks the file UTF-8", () => {
    const payload = buildOperationsReportPayload(
      buildSource({
        employees: [
          { ...avery, first_name: '=HYPERLINK("http://x")', last_name: "", email: "@sum(1)" },
        ],
      }),
      range,
    );
    const csv = buildOperationsReportCsv(payload, "employee-directory");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain("'@sum(1)");
    expect(csv).not.toMatch(/,=|,@/);
  });

  it("leaves an empty cell's dash and a negative number as they are", () => {
    const payload = buildOperationsReportPayload(buildSource(), range);
    const csv = buildOperationsReportCsv(payload, "shift-requests");
    expect(csv).toMatch(/,-(,|\r|$)/);
    expect(csv).not.toContain("'-");
  });

  it("counts a suspended person as active staff, by the stored status", () => {
    const payload = buildOperationsReportPayload(
      buildSource({
        employees: [{ ...avery, suspended_at: "2026-05-01T00:00:00.000Z" }, blake],
      }),
      range,
    );
    expect(buildOperationsReportMetrics(payload, "employee-directory")).toContainEqual({
      label: "Active staff",
      value: "1",
    });
  });
});

describe("a report request carries one report", () => {
  const range = { startDate: "2026-05-03", endDate: "2026-05-04" };
  const full = buildOperationsReportPayload(buildSource(), range);

  it("keeps only the asked report's rows, and the period summary its figures read", () => {
    const scoped = scopeReportPayload(full, "staff-hours");
    expect(scoped.reports.staffHours).toEqual(full.reports.staffHours);
    expect(scoped.reports.shiftPeriodSummary).toEqual(full.reports.shiftPeriodSummary);
    expect(scoped.reports.employeeDirectory).toEqual([]);
    expect(scoped.reports.accountAccess).toEqual([]);
    expect(scoped.reports.scheduleMatrix.rows).toEqual([]);
    expect(scoped.filterOptions.employees).toEqual([]);
  });

  it("sends no one's email or phone with a report that doesn't show them", () => {
    const body = JSON.stringify(scopeReportPayload(full, "coverage").reports);
    expect(body).not.toContain("avery@example.com");
    expect(body).not.toContain("555-0101");
  });

  it("builds each report's table and totals from its own scoped payload", () => {
    for (const report of [
      "employee-directory",
      "staff-hours",
      "staff-activity",
      "mentoring-hours",
      "mentoring-detail",
      "coverage",
      "shift-period-summary",
      "shift-requests",
      "absences-calloffs",
      "roster-status",
      "certification-role-matrix",
      "account-access",
      "schedule-matrix",
      "shift-notes",
    ] as const) {
      // Loaded as the route loads it: no coverage or schedule where the report skips them.
      const source = buildSource();
      const loaded = buildOperationsReportPayload(
        {
          ...source,
          coverage: reportNeedsCoverage(report) ? source.coverage : [],
          ...(reportNeedsSchedule(report)
            ? {}
            : { publishedRows: [], shiftRequests: [], scheduleNotes: [] }),
        },
        range,
      );
      const scoped = scopeReportPayload(loaded, report);
      expect(buildOperationsReportTable(scoped, report)).toEqual(
        buildOperationsReportTable(full, report),
      );
      expect(buildOperationsReportMetrics(scoped, report)).toEqual(
        buildOperationsReportMetrics(full, report),
      );
    }
  });

  it("loads coverage only for the reports that show it", () => {
    expect(reportNeedsCoverage("coverage")).toBe(true);
    expect(reportNeedsCoverage("shift-period-summary")).toBe(true);
    expect(reportNeedsCoverage("staff-hours")).toBe(false);
  });
});

describe("shift labels for retired shifts", () => {
  const range = { startDate: "2026-05-03", endDate: "2026-05-04" };
  const worked = (date: string, shiftId: number, focusAreaId: number) => ({
    emp_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    date,
    focus_area_id: focusAreaId,
    published_absence_type_id: null,
    published_custom_start_time: null,
    published_custom_end_time: null,
    resolvedAssignmentIds: [],
    resolvedSegments: [
      {
        shiftId,
        jobId: 70,
        label: "Day Caregiver",
        isMentored: false,
        startTime: "07:00",
        endTime: "15:00",
      },
    ],
  });
  const avery = (source: ReturnType<typeof buildSource>) =>
    buildOperationsReportPayload(source, range).reports.staffHours.find(
      (row) => row.employeeName === "Avery Ng",
    );

  it("tells apart two archived shifts that share a name", () => {
    const source = buildSource({
      focusAreas: [
        { id: 10, name: "North" },
        { id: 11, name: "South" },
      ],
      shiftCategories: [
        { id: 60, name: "Day", focus_area_id: 10, archived_at: "2026-06-01T00:00:00.000Z" },
        { id: 61, name: "Day", focus_area_id: 11, archived_at: "2026-06-01T00:00:00.000Z" },
      ],
      publishedRows: [worked("2026-05-03", 60, 10), worked("2026-05-04", 61, 11)],
      shiftRequests: [],
      scheduleNotes: [],
    });

    expect(avery(source)?.shiftBreakdown).toBe("Day · North (1, 8h); Day · South (1, 8h)");
  });

  it("treats a shift in an archived area as archived", () => {
    const source = buildSource({
      focusAreas: [
        { id: 10, name: "North" },
        { id: 11, name: "South", archived_at: "2026-06-01T00:00:00.000Z" },
      ],
      shiftCategories: [
        { id: 60, name: "Day", focus_area_id: 10 },
        { id: 61, name: "Day", focus_area_id: 11 },
      ],
      publishedRows: [worked("2026-05-03", 60, 10)],
      shiftRequests: [],
      scheduleNotes: [],
    });

    expect(avery(source)?.shiftBreakdown).toBe("Day (1, 8h)");
    expect(
      buildOperationsReportPayload(source, range).filterOptions.shiftCategories.map(
        (option) => option.id,
      ),
    ).toEqual(["60"]);
  });
});

describe("sorting a report by a time column", () => {
  it("orders by time of day, with no time last", () => {
    const payload = buildOperationsReportPayload(buildSource(), {
      startDate: "2026-05-03",
      endDate: "2026-05-03",
    });
    const detail = payload.reports.mentoringDetail[0];
    const sorted = buildOperationsReportTable(
      {
        ...payload,
        reports: {
          ...payload.reports,
          mentoringDetail: ["1:00 PM", "7:00 AM", "", "11:30 PM"].map((startTime) => ({
            ...detail,
            startTime,
          })),
        },
      },
      "mentoring-detail",
      { column: 5, dir: "asc" },
    );
    expect(sorted.headers[5]).toBe("Start time");
    expect(sorted.rows.map((row) => formatReportCellForDisplay(row[5]))).toEqual([
      "7:00 AM",
      "1:00 PM",
      "11:30 PM",
      "Not set",
    ]);
  });
});

describe("reports read each shift as it was worked", () => {
  const AVERY_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const day = { startDate: "2026-05-03", endDate: "2026-05-03" };
  const workedRow = (
    segments: Array<{ shiftId: number; jobId?: number; startTime: string; endTime: string }>,
    extra: Record<string, unknown> = {},
  ) => ({
    ...buildSource().publishedRows[0],
    resolvedSegments: segments.map((segment) => ({
      jobId: 70,
      label: "Shift",
      ...segment,
    })),
    ...extra,
  });

  it("counts a shift's own custom times in its hours, breakdown and filters", () => {
    const source = buildSource({
      publishedRows: [
        workedRow([{ shiftId: 60, startTime: "07:00", endTime: "15:00" }], {
          published_custom_start_time: "07:00",
          published_custom_end_time: "11:00",
        }),
      ],
    });
    for (const filters of [{}, { jobIds: [70] }]) {
      const row = buildOperationsReportPayload(source, day, filters).reports.staffHours[0];
      expect(row).toMatchObject({
        scheduledHours: 4,
        shiftBreakdown: "Day (1, 4h)",
        jobBreakdown: "Caregiver (1, 4h)",
      });
    }
  });

  it("counts an org-wide shift where it was worked under an area filter", () => {
    const source = buildSource({
      shiftCategories: [{ id: 61, name: "Float", focus_area_id: null }],
      publishedRows: [workedRow([{ shiftId: 61, startTime: "07:00", endTime: "15:00" }])],
    });
    const row = buildOperationsReportPayload(source, day, { focusAreaIds: [10] }).reports
      .staffHours[0];
    expect(row).toMatchObject({ scheduledHours: 8, shiftBreakdown: "Float (1, 8h)" });
  });

  it("counts each shift of a double, not the day", () => {
    const source = buildSource({
      shiftCategories: [
        { id: 60, name: "Day", focus_area_id: 10 },
        { id: 62, name: "Evening", focus_area_id: 10 },
      ],
      publishedRows: [
        workedRow([
          { shiftId: 60, startTime: "07:00", endTime: "15:00" },
          { shiftId: 62, startTime: "15:00", endTime: "23:00" },
        ]),
      ],
    });
    const payload = buildOperationsReportPayload(source, day);
    expect(payload.reports.staffHours[0]).toMatchObject({ shiftCount: 2, workedDays: 1 });
    expect(payload.reports.shiftPeriodSummary.totalShifts).toBe(2);
  });

  it("leaves out a day where no single shift matches every filter", () => {
    const source = buildSource({
      shiftCategories: [
        { id: 60, name: "Day", focus_area_id: 10 },
        { id: 62, name: "Evening", focus_area_id: 20 },
      ],
      publishedRows: [
        workedRow([
          { shiftId: 60, jobId: 70, startTime: "07:00", endTime: "15:00" },
          { shiftId: 62, jobId: 71, startTime: "15:00", endTime: "23:00" },
        ]),
      ],
    });
    for (const filters of [
      { focusAreaIds: [10], jobIds: [71] },
      { focusAreaIds: [10], shiftCategoryIds: [62] },
    ]) {
      const { staffHours } = buildOperationsReportPayload(source, day, filters).reports;
      expect(staffHours[0]).toMatchObject({ shiftCount: 0, workedDays: 0, scheduledHours: 0 });
    }
  });

  it("lists an approved call-off once, not again as the absence it wrote", () => {
    const source = buildSource({
      publishedRows: [
        {
          ...buildSource().publishedRows[0],
          published_absence_type_id: 50,
          resolvedSegments: [],
        },
        buildSource().publishedRows[1],
      ],
    });
    const rows = buildOperationsReportPayload(source, {
      startDate: "2026-05-03",
      endDate: "2026-05-04",
    }).reports.absencesCalloffs;
    expect(rows.map((row) => `${row.kind} ${row.date}`).sort()).toEqual([
      "absence 2026-05-04",
      "calloff 2026-05-03",
    ]);
  });

  it("counts overtime alerts only for people the Staff hours table shows", () => {
    const dates = ["2026-05-03", "2026-05-04", "2026-05-05", "2026-05-06", "2026-05-07"];
    const source = buildSource({
      jobs: [
        { id: 70, name: "Caregiver" },
        { id: 71, name: "Supervisor" },
      ],
      shiftRequests: [],
      publishedRows: dates.map((date) =>
        workedRow([{ shiftId: 60, jobId: 71, startTime: "07:00", endTime: "17:00" }], { date }),
      ),
    });
    const week = { startDate: "2026-05-03", endDate: "2026-05-09" };
    expect(buildOperationsReportPayload(source, week).reports.shiftPeriodSummary).toMatchObject({
      overtimeAlertCount: 1,
    });
    expect(
      buildOperationsReportPayload(source, week, { jobIds: [70] }).reports.shiftPeriodSummary,
    ).toMatchObject({ overtimeAlertCount: 0 });
  });

  it("rounds summed hour totals", () => {
    const payload = buildOperationsReportPayload(buildSource(), day);
    const metrics = buildOperationsReportMetrics(
      {
        ...payload,
        reports: {
          ...payload.reports,
          staffActivity: {
            ...payload.reports.staffActivity,
            summaries: [7.33, 8.67].map((scheduledHours) => ({
              ...payload.reports.staffActivity.summaries[0],
              scheduledHours,
            })),
          },
        },
      },
      "staff-activity",
    );
    expect(metrics.find((metric) => metric.label === "Scheduled hours")?.value).toBe("16");
  });

  it("reads a double shift's custom times per shift, and names both days overnight", () => {
    const source = buildSource({
      shiftCategories: [
        { id: 60, name: "Day", focus_area_id: 10, start_time: "07:00", end_time: "15:00" },
        { id: 62, name: "Night", focus_area_id: 10, start_time: "23:00", end_time: "07:00" },
      ],
      shiftRequests: [
        {
          ...buildSource().shiftRequests[0],
          created_at: "2026-05-02T10:00:00.000Z",
          requester_state: {
            kind: "worked",
            segments: [
              { shiftId: 60, jobId: 70, position: 0 },
              { shiftId: 62, jobId: 70, position: 1 },
            ],
            absenceTypeId: 50,
            customStartTime: "09:00|",
            customEndTime: "13:00|",
            seriesId: null,
            fromRecurring: false,
          },
        },
      ],
    });
    const payload = buildOperationsReportPayload(source, day);
    expect(payload.reports.shiftRequests[0].requesterTime).toBe(
      "9:00 AM - 1:00 PM; Sun 11:00 PM - Mon 7:00 AM",
    );
    const calloff = payload.reports.absencesCalloffs.find((row) => row.kind === "calloff");
    expect(calloff?.droppedShiftTime).toBe("9:00 AM - 1:00 PM; Sun 11:00 PM - Mon 7:00 AM");
    // Submitted 3:00 AM Saturday, Pacific; the Day shift began 9:00 AM Sunday.
    expect(calloff?.noticeHours).toBe(30);
  });
});

describe("contact details for a viewer who can't see them", () => {
  it("leaves the email and phone columns out and keeps an invitation pending", () => {
    const range = { startDate: "2026-05-03", endDate: "2026-05-09" };
    const payload = withoutContactDetails(buildOperationsReportPayload(buildSource(), range));

    const directory = buildOperationsReportTable(payload, "employee-directory");
    expect(directory.headers).not.toContain("Email");
    expect(directory.headers).not.toContain("Phone");
    expect(JSON.stringify(directory.rows)).not.toContain("@example.com");
    expect(JSON.stringify(directory.rows)).not.toContain("555-0101");

    const access = buildOperationsReportTable(payload, "account-access");
    expect(access.headers).not.toContain("Email");
    expect(JSON.stringify(access.rows)).not.toContain("@example.com");
    expect(access.rows.flat()).toContain("Pending invitation");
    expect(buildOperationsReportCsv(payload, "account-access")).not.toContain("@example.com");
  });
});

describe("loadOperationsReport", () => {
  const range = { startDate: "2026-05-03", endDate: "2026-05-09" };
  function recordingClient(rowsByTable: Record<string, Array<Record<string, unknown>>> = {}) {
    const tables: string[] = [];
    const client = {
      from(table: string) {
        tables.push(table);
        const chain: Record<string, unknown> = {};
        for (const method of [
          "select",
          "eq",
          "is",
          "not",
          "order",
          "in",
          "or",
          "gte",
          "lte",
          "lt",
          "limit",
        ]) {
          chain[method] = vi.fn(() => chain);
        }
        chain.range = vi.fn(async (from: number, to: number) => ({
          data: (rowsByTable[table] ?? []).slice(from, to + 1),
          error: null,
        }));
        return chain;
      },
    } as unknown as SupabaseClient;
    return { client, tables };
  }
  const organization = {
    id: ORG_ID,
    name: "Acme Health",
    timezone: "America/Los_Angeles",
    pay_period_start_date: null,
  };
  const employee = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    employee_number: 1001,
    first_name: "Avery",
    last_name: "Ng",
    email: "avery@example.com",
    phone: "555-0101",
    status: "active",
    seniority: 1,
    focus_area_ids: [],
    role_ids: [],
    department_ids: [],
    user_id: null,
  };

  it("reads no schedule, requests or notes for a people-only report", async () => {
    const { client, tables } = recordingClient({
      organizations: [organization],
      employees: [employee],
    });
    const payload = await loadOperationsReport(client, {
      orgId: ORG_ID,
      range,
      hiddenUserIds: [],
      report: "employee-directory",
      includeContactDetails: true,
      showAbsenceNames: true,
    });

    expect(tables).not.toContain("schedule_cells");
    expect(tables).not.toContain("shift_requests");
    expect(tables).not.toContain("schedule_notes");
    expect(payload.reports.employeeDirectory).toEqual([
      expect.objectContaining({ employeeName: "Avery Ng", email: "avery@example.com" }),
    ]);
  });

  it("reads the schedule for a report built from it, and strips contact details when asked", async () => {
    const { client, tables } = recordingClient({
      organizations: [organization],
      employees: [employee],
    });
    await loadOperationsReport(client, {
      orgId: ORG_ID,
      range,
      hiddenUserIds: [],
      report: "staff-hours",
      includeContactDetails: true,
      showAbsenceNames: true,
    });
    expect(tables).toEqual(
      expect.arrayContaining(["schedule_cells", "shift_requests", "schedule_notes"]),
    );
    // The schedule read takes the report's own shifts and jobs.
    expect(tables.filter((table) => table === "shift_categories")).toHaveLength(1);
    expect(tables.filter((table) => table === "jobs")).toHaveLength(1);

    const hidden = await loadOperationsReport(
      recordingClient({
        organizations: [organization],
        employees: [employee],
      }).client,
      {
        orgId: ORG_ID,
        range,
        hiddenUserIds: [],
        report: "employee-directory",
        includeContactDetails: false,
        showAbsenceNames: true,
      },
    );
    expect(hidden.contactDetailsHidden).toBe(true);
    expect(hidden.reports.employeeDirectory[0]).toMatchObject({ email: "", phone: "" });
  });

  it("lists only the people-only reports as needing no schedule", () => {
    expect(
      (
        [
          "employee-directory",
          "roster-status",
          "certification-role-matrix",
          "account-access",
          "staff-hours",
          "schedule-matrix",
          "shift-requests",
          "shift-notes",
        ] as OperationsReportType[]
      ).filter((report) => !reportNeedsSchedule(report)),
    ).toEqual([
      "employee-directory",
      "roster-status",
      "certification-role-matrix",
      "account-access",
    ]);
  });
});

describe("report metrics", () => {
  const base = buildOperationsReportPayload(buildSource(), {
    startDate: "2026-05-03",
    endDate: "2026-05-09",
  });
  const metricValues = (payload: typeof base, report: OperationsReportType) =>
    Object.fromEntries(
      buildOperationsReportMetrics(payload, report).map((metric) => [metric.label, metric.value]),
    );

  it("counts request outcomes and averages time to a decision", () => {
    const request = base.reports.shiftRequests[0];
    const rows = (
      [
        ["approved", 2],
        ["rejected", 4.5],
        ["cancelled", null],
        ["expired", null],
        ["open", null],
        ["pending_approval", null],
      ] as const
    ).map(([status, resolutionHours]) => ({ ...request, status, resolutionHours }));
    const values = metricValues(
      { ...base, reports: { ...base.reports, shiftRequests: rows } },
      "shift-requests",
    );
    expect(values).toMatchObject({
      Requests: "6",
      Approved: "1",
      Declined: "1",
      "Canceled or expired": "2",
      "Still open": "2",
      "Average time to resolution": "3.3 hours",
    });
  });

  it("counts short-notice call-offs, one after the shift began included, and averages notice", () => {
    const calloff = base.reports.absencesCalloffs.find((row) => row.kind === "calloff")!;
    const rows = [30, 6, -2, null].map((noticeHours) => ({ ...calloff, noticeHours }));
    const values = metricValues(
      { ...base, reports: { ...base.reports, absencesCalloffs: rows } },
      "absences-calloffs",
    );
    expect(values).toMatchObject({
      "Call-offs": "4",
      "Called off under 24h before": "2",
      "Average notice": "11.3 hours before",
    });
  });

  it("counts pending invitations on Account access", () => {
    expect(metricValues(base, "account-access")).toMatchObject({ "Pending invitations": "1" });
  });
});
