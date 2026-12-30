import type { SupabaseClient } from "@supabase/supabase-js";
import type { Employee } from "@dubgrid/domain";
import { createBurstReads } from "@/lib/burst-reads";
import { fetchLinkedEmployeeForUser } from "@/features/mobile/server";

const share = createBurstReads<Employee | null>(1_000);

/**
 * The reader's own staff record, for screens that only show something. A save
 * calls `fetchLinkedEmployeeForUser`, which always asks the database.
 */
export function fetchOwnEmployeeForRead(
  serviceClient: SupabaseClient,
  orgId: string,
  userId: string,
): Promise<Employee | null> {
  return share(`${orgId}:${userId}`, () =>
    fetchLinkedEmployeeForUser(serviceClient, orgId, userId),
  );
}
