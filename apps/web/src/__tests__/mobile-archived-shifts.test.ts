// @vitest-environment node

import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import {
  buildMobileScheduleEntrySegments,
  fetchAssignmentDetailsMap,
  fetchMobileOpenShiftContext,
} from "@/features/mobile/server/data";
import { buildShiftJobPairKey } from "@/lib/shift-job-segments";

const ARCHIVED_AT = "2026-11-01T00:00:00Z";

type Row = Record<string, unknown>;

/** Answers reads from these rows, applying the filters the queries ask for. */
function clientWith(tables: Record<string, Row[]>): SupabaseClient {
  const from = (table: string) => {
    let rows = tables[table] ?? [];
    const result = () => ({ data: rows, error: null, count: rows.length });
    const query: Record<string, unknown> = {
      is: (column: string, value: unknown) => {
        rows = rows.filter((row) => (row[column] ?? null) === value);
        return query;
      },
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    };
    for (const method of ["select", "eq", "order", "range", "not", "in", "or", "neq", "limit"]) {
      query[method] = () => query;
    }
    return query;
  };
  return { from } as unknown as SupabaseClient;
}

function shift(id: number, name: string, focusAreaId: number, archivedAt: string | null): Row {
  return {
    id,
    org_id: "org-1",
    name,
    abbr: name[0],
    start_time: "07:00:00",
    end_time: "15:00:00",
    color: "#fff",
    sort_order: id,
    focus_area_id: focusAreaId,
    break_minutes: 0,
    archived_at: archivedAt,
  };
}

const client = clientWith({
  focus_areas: [
    { id: 1, org_id: "org-1", department_id: 5, name: "North", sort_order: 0, archived_at: null },
    {
      id: 2,
      org_id: "org-1",
      department_id: 5,
      name: "South",
      sort_order: 1,
      archived_at: ARCHIVED_AT,
    },
  ],
  shift_categories: [
    shift(10, "Day", 1, null),
    shift(11, "Late", 1, ARCHIVED_AT),
    shift(12, "South Day", 2, null),
    shift(13, "Night", 1, null),
  ],
  jobs: [
    {
      id: 30,
      org_id: "org-1",
      name: "Aide",
      abbr: "A",
      show_on_grid: true,
      assignment_mode: "with_shift",
      focus_area_ids: [1],
      department_ids: [5],
      applicable_shift_ids: [10],
      eligible_role_ids: [],
      required_certification_ids: [],
      sort_order: 0,
      archived_at: null,
    },
  ],
});

describe("the phone's names and times for days already scheduled", () => {
  it.each([
    ["a shift archived since", 11, "Late"],
    ["a shift in an area archived since", 12, "South Day"],
    ["a shift the job is no longer placed on", 13, "Night"],
  ])("keeps %s", async (_case, shiftId, name) => {
    const details = await fetchAssignmentDetailsMap(client, "org-1");
    expect(details.get(buildShiftJobPairKey(shiftId, 30))).toMatchObject({
      shiftName: name,
      defaultStartTime: "07:00",
      defaultEndTime: "15:00",
    });
  });

  it("offers none of them as new work, while hours count them all", async () => {
    const context = await fetchMobileOpenShiftContext(client, "org-1");
    expect(context.assignments.map((assignment) => assignment.shiftId)).toEqual([10]);
    expect(context.shiftCategories.map((item) => item.id)).toEqual([10, 12, 13]);
    expect(context.focusAreas.map((item) => item.id)).toEqual([1]);
    for (const shiftId of [10, 11, 12, 13]) {
      expect(context.assignmentIdByPair.has(buildShiftJobPairKey(shiftId, 30))).toBe(true);
    }
    expect(context.hoursShiftCategories).toHaveLength(4);
  });
});

describe("the phone's times for a day with two shifts", () => {
  it.each([
    ["only the second", "|18:15", "|20:45", ["07:00", "15:00"], ["18:15", "20:45"]],
    ["only the first", "08:00|", "12:00|", ["08:00", "12:00"], ["07:00", "15:00"]],
    ["both", "08:00|18:15", "12:00|20:45", ["08:00", "12:00"], ["18:15", "20:45"]],
  ])("reads each shift's own time when %s has one", async (_case, start, end, first, second) => {
    const segments = buildMobileScheduleEntrySegments({
      absenceTypeId: null,
      customStartTime: start,
      customEndTime: end,
      focusAreaNameMap: new Map(),
      jobNameMap: new Map([[30, "Aide"]]),
      rowFocusAreaId: 1,
      shiftIds: [10, 13],
      jobIds: [30, 30],
      assignmentDetailsByPair: await fetchAssignmentDetailsMap(client, "org-1"),
      shiftName: "Day / Night",
      startTime: null,
      endTime: null,
    });
    expect(segments.map((segment) => [segment.startTime, segment.endTime])).toEqual([
      first,
      second,
    ]);
  });
});
