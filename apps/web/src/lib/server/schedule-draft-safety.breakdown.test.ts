import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchScheduleDraftBreakdown } from "./schedule-draft-safety";

/** A query builder that records its filters and serves `rows` a page at a time. */
function fakeClient(rowsByTable: Record<string, unknown[]>) {
  const filters: Record<string, Array<[string, ...unknown[]]>> = {};
  const client = {
    from(table: string) {
      const seen: Array<[string, ...unknown[]]> = (filters[table] = filters[table] ?? []);
      const builder = {
        select: (...args: unknown[]) => (seen.push(["select", ...args]), builder),
        eq: (...args: unknown[]) => (seen.push(["eq", ...args]), builder),
        in: (...args: unknown[]) => (seen.push(["in", ...args]), builder),
        gte: (...args: unknown[]) => (seen.push(["gte", ...args]), builder),
        lte: (...args: unknown[]) => (seen.push(["lte", ...args]), builder),
        order: (...args: unknown[]) => (seen.push(["order", ...args]), builder),
        range: (from: number, to: number) =>
          Promise.resolve({ data: (rowsByTable[table] ?? []).slice(from, to + 1), error: null }),
      };
      return builder;
    },
  };
  return { client: client as unknown as SupabaseClient, filters };
}

describe("fetchScheduleDraftBreakdown (F-171)", () => {
  it("counts past PostgREST's 1,000 rows by reading every page", async () => {
    const notes = Array.from({ length: 1_200 }, (_, index) => ({
      id: index,
      status: index < 1_150 ? "draft" : "draft_deleted",
    }));
    const { client } = fakeClient({ schedule_cells: [], schedule_notes: notes });

    const breakdown = await fetchScheduleDraftBreakdown({
      orgId: "org-1",
      startDate: "2026-11-01",
      endDate: "2026-11-30",
      serviceClient: client,
    });

    expect(breakdown.newNotes).toBe(1_150);
    expect(breakdown.deletedNotes).toBe(50);
    expect(breakdown.totalChanges).toBe(1_200);
  });

  it("reads only cells with a draft and only draft notes", async () => {
    const { client, filters } = fakeClient({});

    await fetchScheduleDraftBreakdown({ orgId: "org-1", serviceClient: client });

    expect(filters.schedule_cells).toContainEqual(["eq", "drafts.snapshot_kind", "draft"]);
    expect(String(filters.schedule_cells?.[0]?.[1])).toContain(
      "drafts:schedule_cell_snapshots!inner",
    );
    expect(filters.schedule_notes).toContainEqual(["in", "status", ["draft", "draft_deleted"]]);
  });
});
