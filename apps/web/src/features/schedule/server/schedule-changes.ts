import type { SupabaseClient } from "@supabase/supabase-js";
import type { MobileScheduleEntry, ScheduleChangesResponse } from "@dubgrid/contracts";
import {
  addDaysToIsoDate,
  getIsoDateInTimeZone,
  selectScheduleChangesSince,
} from "@dubgrid/schedule-core";
import type { ScheduleVisibility } from "@dubgrid/authz";
import { applyScheduleVisibility } from "@dubgrid/mobile-api-core";
import { fetchMobileScheduleEntries } from "@/features/mobile/server";
import { fetchOwnEmployeeForRead } from "@/features/mobile/server/own-employee";

/** How far ahead a change is still news: past every published period. */
const SCHEDULE_CHANGES_DAYS_AHEAD = 62;

interface ScheduleChangesViewer {
  orgId: string;
  userId: string;
  visibility: Pick<ScheduleVisibility, "showChangeDetails" | "showPublisher">;
  /** A DubGrid view of the organization, which leaves no trace on it. */
  readOnly?: boolean;
}

/**
 * When the person last looked at what changed. Someone who has never been
 * asked starts now, so nobody opens the app to old news.
 */
async function fetchSeenAt(serviceClient: SupabaseClient, viewer: ScheduleChangesViewer) {
  const { data, error } = await serviceClient
    .from("schedule_change_views")
    .select("seen_at")
    .eq("org_id", viewer.orgId)
    .eq("user_id", viewer.userId)
    .maybeSingle();
  if (error) throw error;
  if (data?.seen_at) return data.seen_at as string;
  if (viewer.readOnly) return new Date().toISOString();

  const { data: created, error: insertError } = await serviceClient
    .from("schedule_change_views")
    .upsert(
      { org_id: viewer.orgId, user_id: viewer.userId },
      { onConflict: "org_id,user_id", ignoreDuplicates: false },
    )
    .select("seen_at")
    .single();
  if (insertError) throw insertError;
  return created.seen_at as string;
}

async function fetchOrgTimeZone(serviceClient: SupabaseClient, orgId: string) {
  const { data, error } = await serviceClient
    .from("organizations")
    .select("timezone")
    .eq("id", orgId)
    .maybeSingle();
  if (error) throw error;
  return (data?.timezone as string | null | undefined) ?? null;
}

/** Your days from today on whose change was published since you last looked (item 62). */
export async function loadScheduleChanges(
  serviceClient: SupabaseClient,
  viewer: ScheduleChangesViewer,
  now: Date = new Date(),
): Promise<ScheduleChangesResponse> {
  const [seenAt, timeZone, employee] = await Promise.all([
    fetchSeenAt(serviceClient, viewer),
    fetchOrgTimeZone(serviceClient, viewer.orgId),
    fetchOwnEmployeeForRead(serviceClient, viewer.orgId, viewer.userId),
  ]);
  if (!employee) return { seenAt, entries: [] };

  const today = getIsoDateInTimeZone(now, timeZone);
  const entries: MobileScheduleEntry[] = await fetchMobileScheduleEntries(serviceClient, {
    orgId: viewer.orgId,
    employeeId: employee.id,
    startDate: today,
    endDate: addDaysToIsoDate(today, SCHEDULE_CHANGES_DAYS_AHEAD),
    viewerUserId: viewer.userId,
  });
  return {
    seenAt,
    entries: selectScheduleChangesSince(applyScheduleVisibility(entries, viewer.visibility), {
      since: seenAt,
      today,
    }),
  };
}

/**
 * Marks what the person was shown as seen: up to the newest change they saw,
 * never later than now, and never back in time.
 */
export async function markScheduleChangesSeen(
  serviceClient: SupabaseClient,
  viewer: Pick<ScheduleChangesViewer, "orgId" | "userId">,
  through: string,
  now: Date = new Date(),
): Promise<string> {
  const seenAt = new Date(Math.min(Date.parse(through), now.getTime())).toISOString();
  const { data, error } = await serviceClient.rpc("mark_schedule_changes_seen", {
    p_org_id: viewer.orgId,
    p_user_id: viewer.userId,
    p_seen_at: seenAt,
  });
  if (error) throw error;
  return data as string;
}
