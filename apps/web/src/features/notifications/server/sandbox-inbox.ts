import { getServiceClient } from "@/lib/supabase-service";

interface SandboxInbox {
  orgId: string;
  userId: string;
}

const DEFAULT_LIMIT = 20;

/** The sandbox a request is working in, or null in a real organization. */
export function sandboxOrgIdOf(claims: { org_id?: unknown; in_sandbox?: unknown }) {
  return claims.in_sandbox === true && typeof claims.org_id === "string" ? claims.org_id : null;
}

/**
 * The inbox inside a test sandbox. The database functions a real inbox uses
 * read the session's own organization, so in a sandbox they would show, and
 * mark read, the real alerts.
 */
export async function countUnreadSandboxNotifications({ orgId, userId }: SandboxInbox) {
  const { count, error } = await getServiceClient()
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("org_id", orgId)
    .eq("user_id", userId)
    .eq("channel", "in_app")
    .is("read_at", null)
    .is("archived_at", null);
  if (error) throw error;
  return count ?? 0;
}

export async function fetchSandboxNotifications(
  { orgId, userId }: SandboxInbox,
  { limit = DEFAULT_LIMIT, offset = 0 }: { limit?: number; offset?: number },
) {
  const { data, error } = await getServiceClient()
    .from("notifications")
    .select("*")
    .eq("org_id", orgId)
    .eq("user_id", userId)
    .eq("channel", "in_app")
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  return (data ?? []) as Record<string, unknown>[];
}

/** Marks one alert read, or every one with a null id. */
export async function markSandboxNotificationsRead(
  { orgId, userId }: SandboxInbox,
  notificationId: string | null,
) {
  const unread = getServiceClient()
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("org_id", orgId)
    .eq("user_id", userId)
    .eq("channel", "in_app")
    .is("read_at", null);
  const { error } = await (notificationId ? unread.eq("id", notificationId) : unread);
  if (error) throw error;
}
