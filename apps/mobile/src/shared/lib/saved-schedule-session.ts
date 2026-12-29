import type { Session } from "@supabase/supabase-js";
import { buildBootstrapQueryKey } from "../../features/auth/hooks/useBootstrap";
import { queryClient } from "./query-client";
import { PERSISTED_CACHE_MAX_AGE_MS, whenQueryCacheRestored } from "./query-persistence";
import { loadStoredSession } from "./stored-session";

/**
 * The stored session when Supabase can't be reached to renew it, but only with
 * this same person's and organization's data still on the phone, so the app
 * opens on the saved schedule (F-335). Its token has expired: the server
 * accepts nothing sent with it, so nothing can be changed until it is renewed.
 *
 * The age is the bootstrap's own, since every offline launch saves the cache
 * again with a new date.
 */
export async function loadSessionWithSavedSchedule(): Promise<Session | null> {
  const session = await loadStoredSession();
  if (!session) return null;
  await whenQueryCacheRestored();
  const savedAt = queryClient.getQueryState(
    buildBootstrapQueryKey(session.access_token),
  )?.dataUpdatedAt;
  if (!savedAt) return null;
  const age = Date.now() - savedAt;
  return age >= 0 && age < PERSISTED_CACHE_MAX_AGE_MS ? session : null;
}
