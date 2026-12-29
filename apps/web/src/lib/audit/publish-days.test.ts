import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ShiftChangeResolvers } from "@dubgrid/schedule-core";
import { withPublishDays } from "./publish-days";

const resolvers: ShiftChangeResolvers = {
  segment: () => ({
    shiftName: "Day Shift",
    jobName: "Supervisor",
    focusAreaId: 1,
    defaultStart: "07:00",
    defaultEnd: "15:30",
  }),
  absenceType: () => ({ name: "Vacation" }),
  focusArea: () => "Skilled Nursing",
};

const worked = {
  kind: "worked",
  segments: [{ shiftId: 1, jobId: 2, position: 0 }],
  absenceTypeId: null,
  customStartTime: null,
  customEndTime: null,
  seriesId: null,
  fromRecurring: false,
};

/** A query builder that ignores filters and resolves each table's rows. */
function fakeClient(tables: Record<string, unknown[]>): SupabaseClient {
  return {
    from(table: string) {
      const result = { data: tables[table] ?? [], error: null };
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "in", "eq", "gte", "lte", "order", "range"])
        chain[method] = () => chain;
      chain.then = (resolve: (value: unknown) => unknown) => resolve(result);
      return chain;
    },
  } as unknown as SupabaseClient;
}

const publish = (createdAt: string, details: Record<string, unknown> = {}) => ({
  orgId: "org-1",
  action: "schedule.published",
  createdAt,
  details: { startDate: "2026-12-09", endDate: "2026-12-12", ...details },
});

const tables = {
  publish_history: [
    {
      id: "ph-early",
      org_id: "org-1",
      start_date: "2026-12-09",
      end_date: "2026-12-12",
      published_at: "2026-12-09T17:31:58Z",
    },
    {
      id: "ph-late",
      org_id: "org-1",
      start_date: "2026-12-09",
      end_date: "2026-12-12",
      published_at: "2026-12-09T17:33:21Z",
    },
  ],
  schedule_publish_changes: [
    {
      publish_history_id: "ph-late",
      emp_id: "emp-carol",
      date: "2026-12-10",
      from_state: worked,
      to_state: null,
      kind: "deleted",
    },
    {
      publish_history_id: "ph-late",
      emp_id: "emp-carol",
      date: "2026-12-11",
      from_state: worked,
      to_state: null,
      kind: "deleted",
    },
    {
      publish_history_id: "ph-early",
      emp_id: "emp-carol",
      date: "2026-12-10",
      from_state: null,
      to_state: worked,
      kind: "new",
    },
    {
      publish_history_id: "ph-late",
      emp_id: "emp-carol",
      date: "2026-12-11",
      from_state: null,
      to_state: {
        kind: "note",
        indicatorTypeId: 4,
        focusAreaId: 1,
        indicatorName: "Reading",
        indicatorColor: "#000",
      },
      kind: "new",
    },
  ],
  employees: [{ id: "emp-carol", first_name: "Carol", last_name: "Henderson" }],
};

describe("withPublishDays", () => {
  it("matches an older row to the nearest publish of its period and lists its days", async () => {
    const [entry] = await withPublishDays(
      fakeClient(tables),
      [publish("2026-12-09T17:33:22Z")],
      async () => resolvers,
    );
    expect(entry.publishDays?.personNames).toEqual({ "emp-carol": "Carol Henderson" });
    expect(
      entry.publishDays?.shiftCells.map(
        (cell) => `${cell.date} ${cell.before.items.length}→${cell.after.items.length}`,
      ),
    ).toEqual(["2026-12-10 1→0", "2026-12-11 1→0"]);
  });

  it("uses the publish id a newer row records, and leaves a row with no publish alone", async () => {
    const [recorded, unmatched] = await withPublishDays(
      fakeClient(tables),
      [
        publish("2026-12-09T17:33:22Z", { publishHistoryId: "ph-early" }),
        publish("2026-12-09T20:00:00Z"),
      ],
      async () => resolvers,
    );
    expect(recorded.publishDays?.shiftCells.map((cell) => cell.date)).toEqual(["2026-12-10"]);
    expect(unmatched.publishDays).toBeUndefined();
  });

  it("is a no-op when nothing was published", async () => {
    const rows = [
      { orgId: "org-1", action: "shift.created", createdAt: "2026-12-09T17:00:00Z", details: {} },
    ];
    expect(await withPublishDays(fakeClient(tables), rows, async () => resolvers)).toBe(rows);
  });
});
