import type { SupabaseClient } from "@supabase/supabase-js";
import {
  storedPreference,
  type StoredNotificationPreferences,
} from "@/features/account/shared/preferences";
import { isTransientDbError, withDeliveryRetries } from "@/lib/delivery-retry";
import logger from "@/lib/logger";
import { chunkIds } from "./contact-eligibility";

export interface AlertPreferences {
  prefsFor: Map<string, StoredNotificationPreferences>;
  /** People whose choices couldn't be read. */
  unread: Set<string>;
}

/** What each person chose under Profile > Alerts, read once for everyone. */
export async function loadAlertPreferences(
  db: SupabaseClient,
  userIds: string[],
): Promise<AlertPreferences> {
  const prefsFor = new Map<string, StoredNotificationPreferences>();
  const unread = new Set<string>();
  await Promise.all(
    chunkIds(userIds).map(async (ids) => {
      const { data, error } = await withDeliveryRetries(
        async () =>
          await db.from("notification_preferences").select("user_id, prefs").in("user_id", ids),
        ({ value, error: thrown }) => thrown !== undefined || isTransientDbError(value?.error),
      );
      if (error) {
        logger.error({ error, people: ids.length }, "Couldn't read alert preferences");
        ids.forEach((id) => unread.add(id));
      }
      for (const row of (data ?? []) as { user_id: string; prefs: unknown }[]) {
        prefsFor.set(row.user_id, row.prefs as StoredNotificationPreferences);
      }
    }),
  );
  return { prefsFor, unread };
}

/** Security alerts always show, and so does one whose reader's choice is unknown. */
export function showsInApp(prefs: AlertPreferences, userId: string, category: string): boolean {
  if (category === "security") return true;
  return storedPreference(prefs.prefsFor.get(userId), category, "in_app") ?? true;
}

/**
 * An alert its reader turned off is still written, since reminders look for
 * the earlier row before they go out again. Read and archived, it never
 * reaches the Alerts page or the bell.
 */
export function hiddenAlertStamp(shown: boolean): { read_at?: string; archived_at?: string } {
  if (shown) return {};
  const now = new Date().toISOString();
  return { read_at: now, archived_at: now };
}
