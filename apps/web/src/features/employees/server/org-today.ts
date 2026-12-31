import type { SupabaseClient } from "@supabase/supabase-js";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";

/** The organization's timezone, and today (YYYY-MM-DD) in it. */
export async function fetchOrgClock(
  serviceClient: SupabaseClient,
  orgId: string,
): Promise<{ timeZone: string | null; todayKey: string }> {
  const { data, error } = await serviceClient
    .from("organizations")
    .select("timezone")
    .eq("id", orgId)
    .single();
  if (error) throw error;
  const timeZone = (data as { timezone: string | null }).timezone;
  return { timeZone, todayKey: getIsoDateInTimeZone(new Date(), timeZone) };
}

/** Today (YYYY-MM-DD) in the organization's timezone. */
export async function fetchOrgToday(serviceClient: SupabaseClient, orgId: string): Promise<string> {
  return (await fetchOrgClock(serviceClient, orgId)).todayKey;
}
