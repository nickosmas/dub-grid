import { orgDb } from "@/lib/db/org-db";
import { getServiceClient } from "@/lib/supabase-service";

export type HistoryItem = "shift" | "job" | "absence" | "area";

/** Every record of what a day held before and after, which keeps ids and never names. */
const RECORDS = [
  ["schedule_publish_changes", "from_state", "to_state"],
  ["shift_request_changes", "from_state", "to_state"],
  ["schedule_cell_corrections", "before", "after"],
  ["shift_requests", "requester_state", "target_state"],
] as const;

/** The two shapes those records have been written in. */
const HOLDS: Record<HistoryItem, (id: number) => object[]> = {
  shift: (id) => [{ segments: [{ shiftId: id }] }, { shift_ids: [id] }],
  job: (id) => [{ segments: [{ jobId: id }] }, { job_ids: [id] }],
  absence: (id) => [{ absenceTypeId: id }, { absence_type_id: id }],
  area: (id) => [{ focusAreaId: id }, { focus_area_id: id }],
};

const quoted = (value: object) => `"${JSON.stringify(value).replaceAll('"', '\\"')}"`;

/**
 * Whether any past publish, correction or request names this item. Deleting it
 * would leave that history saying "Unknown shift", so it is archived instead.
 */
export async function isNamedInHistory(
  orgId: string,
  item: HistoryItem,
  id: number,
): Promise<boolean> {
  const found = await Promise.all(
    RECORDS.map(async ([table, ...columns]) => {
      const { data, error } = await orgDb(getServiceClient(), orgId)
        .query(table, (rows) => rows.select("id"))
        .or(
          columns
            .flatMap((column) => HOLDS[item](id).map((held) => `${column}.cs.${quoted(held)}`))
            .join(","),
        )
        .limit(1);
      if (error) throw error;
      return (data ?? []).length > 0;
    }),
  );
  return found.some(Boolean);
}
