// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchPublishedShiftRows = vi.fn();

vi.mock("@/lib/published-shifts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/published-shifts")>()),
  fetchPublishedShiftRows: (...args: unknown[]) => fetchPublishedShiftRows(...args),
}));

import { renderPublishedEmployeeCalendar } from "./calendar-feed";

function makeClient(
  absenceTypes: Array<{ id: number; name: string; label: string }> = [],
  tables: Record<string, Array<Record<string, unknown>>> = {},
) {
  const builderFor = (rows: Array<Record<string, unknown>>) => {
    const result = { data: rows, error: null };
    const builder = {
      select: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      is: vi.fn(() => Promise.resolve(result)),
      then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
    };
    return builder;
  };
  return {
    from: vi.fn((table: string) =>
      builderFor(table === "absence_types" ? absenceTypes : (tables[table] ?? [])),
    ),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("TZ", "Africa/Nairobi");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("renderPublishedEmployeeCalendar", () => {
  it("scopes the load to the organization and employee and emits published content only", async () => {
    fetchPublishedShiftRows.mockResolvedValue([
      {
        emp_id: "employee-1",
        date: "2026-09-03",
        resolvedAssignmentIds: [],
        resolvedSegments: [
          {
            shiftId: 1,
            jobId: 2,
            label: "Published day shift",
            startTime: "08:00",
            endTime: "16:00",
          },
        ],
        published_absence_type_id: null,
        published_custom_start_time: null,
        published_custom_end_time: null,
        draft_label: "Private draft shift",
      },
    ]);

    const result = await renderPublishedEmployeeCalendar(
      makeClient() as never,
      {
        id: "employee-1",
        orgId: "org-1",
        userId: "user-1",
        firstName: "Avery",
        lastName: "Stone",
        timeZone: "Pacific/Honolulu",
      },
      12,
      new Date("2026-09-07T01:30:00.000Z"),
    );

    expect(fetchPublishedShiftRows).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        orgId: "org-1",
        employeeId: "employee-1",
        startDate: "2026-09-06",
        endDateExclusive: "2026-11-29",
      }),
    );
    expect(result).toContain("SUMMARY:Published day shift (DubGrid)");
    expect(result).toContain("X-WR-TIMEZONE:Pacific/Honolulu");
    expect(result).toContain("DTSTART;TZID=Pacific/Honolulu:20260903T080000");
    expect(result).toContain("DTEND;TZID=Pacific/Honolulu:20260903T160000");
    expect(result).not.toContain("Private draft shift");
  });

  it("emits absences as calendar dates and advances overnight shifts without UTC conversion", async () => {
    fetchPublishedShiftRows.mockResolvedValue([
      {
        emp_id: "employee-1",
        date: "2026-09-03",
        resolvedAssignmentIds: [],
        resolvedSegments: [],
        published_absence_type_id: 4,
        published_custom_start_time: null,
        published_custom_end_time: null,
      },
      {
        emp_id: "employee-1",
        date: "2026-09-04",
        resolvedAssignmentIds: [],
        resolvedSegments: [
          {
            shiftId: 8,
            jobId: 3,
            label: "Night shift",
            startTime: "20:00",
            endTime: "06:00",
          },
        ],
        published_absence_type_id: null,
        published_custom_start_time: null,
        published_custom_end_time: null,
      },
    ]);
    const result = await renderPublishedEmployeeCalendar(
      makeClient([{ id: 4, name: "Vacation", label: "V" }]) as never,
      {
        id: "employee-1",
        orgId: "org-1",
        userId: "user-1",
        firstName: "Avery",
        lastName: "Stone",
        timeZone: "America/Los_Angeles",
      },
      12,
      new Date("2026-09-01T12:00:00.000Z"),
    );

    expect(result).toContain("SUMMARY:Vacation (DubGrid)");
    expect(result).toContain("DTSTART;VALUE=DATE:20260903");
    expect(result).toContain("DTEND;VALUE=DATE:20260904");
    expect(result).toContain("DTSTART;TZID=America/Los_Angeles:20260904T200000");
    expect(result).toContain("DTEND;TZID=America/Los_Angeles:20260905T060000");
    expect(result).not.toContain("20260905T030000Z");
  });
  it("adds the absence for the rest of the day to the shift's own event", async () => {
    fetchPublishedShiftRows.mockResolvedValue([
      {
        emp_id: "employee-1",
        date: "2026-09-03",
        resolvedAssignmentIds: [],
        resolvedSegments: [
          { shiftId: 1, jobId: 2, label: "D", startTime: "07:00", endTime: "11:00" },
        ],
        published_absence_type_id: null,
        published_rest_of_day_absence_type_id: 4,
        published_custom_start_time: null,
        published_custom_end_time: null,
      },
    ]);

    const result = await renderPublishedEmployeeCalendar(
      makeClient([{ id: 4, name: "Sick", label: "S" }]) as never,
      {
        id: "employee-1",
        orgId: "org-1",
        userId: "user-1",
        firstName: "Avery",
        lastName: "Stone",
        timeZone: "America/Los_Angeles",
      },
      12,
      new Date("2026-09-01T12:00:00.000Z"),
    );

    expect(result).toContain("SUMMARY:D / Sick (DubGrid)");
    expect(result).toContain("DTSTART;TZID=America/Los_Angeles:20260903T070000");
    expect(result).toContain("DTEND;TZID=America/Los_Angeles:20260903T110000");
    expect(result).not.toContain("DTSTART;VALUE=DATE:20260903");
  });

  it("gives a day and a night shift an event each (F-315)", async () => {
    fetchPublishedShiftRows.mockResolvedValue([
      {
        emp_id: "employee-1",
        date: "2026-09-03",
        resolvedAssignmentIds: [],
        resolvedSegments: [
          { shiftId: 1, jobId: 2, label: "D", startTime: "07:00", endTime: "15:00" },
          { shiftId: 3, jobId: 2, label: "N", startTime: "23:00", endTime: "07:00" },
        ],
        published_absence_type_id: null,
        published_rest_of_day_absence_type_id: 4,
        published_rest_of_day_absence_start_time: "06:00",
        published_rest_of_day_absence_end_time: "07:00",
        published_custom_start_time: "06:00|",
        published_custom_end_time: "14:00|06:00",
      },
    ]);

    const result = await renderPublishedEmployeeCalendar(
      makeClient([{ id: 4, name: "Sick", label: "S" }]) as never,
      {
        id: "employee-1",
        orgId: "org-1",
        userId: "user-1",
        firstName: "Avery",
        lastName: "Stone",
        timeZone: "America/Los_Angeles",
      },
      12,
      new Date("2026-09-01T12:00:00.000Z"),
    );

    expect(result.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(result).toContain("SUMMARY:D (DubGrid)");
    expect(result).toContain("DTSTART;TZID=America/Los_Angeles:20260903T060000");
    expect(result).toContain("DTEND;TZID=America/Los_Angeles:20260903T140000");
    expect(result).toContain("SUMMARY:N / Sick 6:00 AM - 7:00 AM (DubGrid)");
    expect(result).toContain("DTSTART;TZID=America/Los_Angeles:20260903T230000");
    expect(result).toContain("DTEND;TZID=America/Los_Angeles:20260904T060000");
  });

  it("names the shift's focus area, since two areas can share a shift's name", async () => {
    fetchPublishedShiftRows.mockResolvedValue([
      {
        emp_id: "employee-1",
        date: "2026-09-03",
        resolvedAssignmentIds: [],
        resolvedSegments: [
          { shiftId: 1, jobId: 2, label: "Day Shift", startTime: "07:00", endTime: "15:00" },
        ],
        published_absence_type_id: null,
        published_custom_start_time: null,
        published_custom_end_time: null,
      },
    ]);

    const result = await renderPublishedEmployeeCalendar(
      makeClient([], {
        shift_categories: [{ id: 1, focus_area_id: 10 }],
        focus_areas: [{ id: 10, name: "East Wing" }],
      }) as never,
      {
        id: "employee-1",
        orgId: "org-1",
        userId: "user-1",
        firstName: "Avery",
        lastName: "Stone",
        timeZone: "America/Los_Angeles",
      },
      12,
      new Date("2026-09-01T12:00:00.000Z"),
    );

    expect(result).toContain("SUMMARY:Day Shift · East Wing (DubGrid)");
    expect(result).toContain("LOCATION:East Wing");
  });

  it("spells out absence names, archived ones included, rather than grid codes", async () => {
    fetchPublishedShiftRows.mockResolvedValue([
      {
        emp_id: "employee-1",
        date: "2026-09-03",
        resolvedAssignmentIds: [],
        resolvedSegments: [],
        published_absence_type_id: 7,
        published_custom_start_time: null,
        published_custom_end_time: null,
      },
    ]);

    const client = makeClient([{ id: 7, name: "Day Off", label: "X" }]);
    const result = await renderPublishedEmployeeCalendar(
      client as never,
      {
        id: "employee-1",
        orgId: "org-1",
        userId: "user-1",
        firstName: "Avery",
        lastName: "Stone",
        timeZone: "America/Los_Angeles",
      },
      12,
      new Date("2026-09-01T12:00:00.000Z"),
    );

    expect(result).toContain("SUMMARY:Day Off (DubGrid)");
    expect(result).toContain("DESCRIPTION:Avery Stone: Day Off");
    expect(result).not.toContain("SUMMARY:X ");
    const absenceQuery = client.from.mock.results.find(
      (_, index) => client.from.mock.calls[index]?.[0] === "absence_types",
    )?.value as { is: ReturnType<typeof vi.fn> };
    expect(absenceQuery.is).not.toHaveBeenCalled();
  });
});
