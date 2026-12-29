import type { SupabaseClient } from "@supabase/supabase-js";
import type { ScheduleChangeRow } from "@/lib/db/publish-history";
import { orgDb } from "@/lib/db/org-db";
import { fetchAllRows } from "@/lib/db/shared";

/** PostgREST stops an embedded list here without saying so, as it does a page. */
const EMBED_LIMIT = 1000;

/**
 * Reads the rest of any publish whose embedded changes were cut short: a large
 * organization's month is over 1,000 days in one publish (F-328).
 */
export async function withEveryPublishChange<
  T extends { id: string; schedule_publish_changes: ScheduleChangeRow[] | null },
>(serviceClient: SupabaseClient, orgId: string, publishes: T[], columns: string): Promise<T[]> {
  return Promise.all(
    publishes.map(async (publish) => {
      if ((publish.schedule_publish_changes?.length ?? 0) < EMBED_LIMIT) return publish;
      const rows = await fetchAllRows<ScheduleChangeRow>(
        (from, to) =>
          orgDb(serviceClient, orgId)
            .query("schedule_publish_changes", (changes) => changes.select(columns))
            .eq("publish_history_id", publish.id)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: ScheduleChangeRow[] | null;
            error: { message: string } | null;
          }>,
      );
      return { ...publish, schedule_publish_changes: rows };
    }),
  );
}
