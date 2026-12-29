import type { SupabaseClient } from "@supabase/supabase-js";
import { orgDb } from "@/lib/db/org-db";

/** One person's day, as the schedule keys its cells. */
export function personDayKey(employeeId: string, date: string): string {
  return `${employeeId}_${date}`;
}

/**
 * Every person's day a waiting request already involves, whoever asked it. The
 * database refuses a second request for one, so no list may offer it.
 */
export async function fetchWaitingRequestDays(
  serviceClient: SupabaseClient,
  orgId: string,
): Promise<Set<string>> {
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("shift_requests", (rows) =>
      rows.select("requester_emp_id, requester_shift_date, target_emp_id, target_shift_date"),
    )
    .in("status", ["open", "pending_approval"])
    .gt("expires_at", new Date().toISOString());
  if (error) throw error;
  const days = new Set<string>();
  for (const row of data ?? []) {
    days.add(personDayKey(row.requester_emp_id, row.requester_shift_date));
    if (row.target_emp_id && row.target_shift_date) {
      days.add(personDayKey(row.target_emp_id, row.target_shift_date));
    }
  }
  return days;
}
