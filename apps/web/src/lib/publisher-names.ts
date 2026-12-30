import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchProfileNameRowsByIds, type MobileProfileNameRow } from "@dubgrid/data-access";
import { createBurstReads } from "@/lib/burst-reads";

const share = createBurstReads<MobileProfileNameRow[]>(5_000);

/** Who published, by account; the same few people on every read of a schedule. */
export function fetchPublisherNames(
  serviceClient: SupabaseClient,
  publisherIds: string[],
): Promise<MobileProfileNameRow[]> {
  if (publisherIds.length === 0) return Promise.resolve([]);
  const ids = [...publisherIds].sort();
  return share(ids.join(","), () => fetchProfileNameRowsByIds(serviceClient, ids));
}
