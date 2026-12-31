import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseSecretKey, getSupabaseUrl } from "@/lib/supabase-keys";
import { createServiceReadCache } from "@/lib/service-read-cache";

/**
 * Supabase client authenticated with the service role key, for Route Handlers
 * and Server Actions that need elevated access (bypassing RLS).
 *
 * Memoized into a single module-level instance: the client carries no
 * per-request state (persistSession:false, autoRefreshToken:false) and is only
 * used for stateless service-role queries and `auth.admin` calls, so sharing it
 * across requests is safe and avoids reconstructing the client + its internal
 * fetch/auth machinery on every one of the ~270 call sites.
 */
let cached: SupabaseClient | null = null;

export function getServiceClient(): SupabaseClient {
  if (cached) return cached;
  const url = getSupabaseUrl();
  const key = getSupabaseSecretKey();
  if (!url || !key) throw new Error("Supabase env vars not configured");
  cached = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    // Integration tests write through SQL and other clients, which this
    // instance never sees; under test every read goes to the database.
    ...(process.env.NODE_ENV === "test" ? {} : { global: { fetch: getServiceReadCache().fetch } }),
  });
  return cached;
}

let uncached: SupabaseClient | null = null;

/**
 * Reads settings straight from the database. For a caller that caches the
 * answer itself: through the client above it could store, for its own longer
 * window, what that client's cache still held from before a change.
 */
export function getUncachedServiceClient(): SupabaseClient {
  if (uncached) return uncached;
  const url = getSupabaseUrl();
  const key = getSupabaseSecretKey();
  if (!url || !key) throw new Error("Supabase env vars not configured");
  uncached = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  return uncached;
}

let readCache: ReturnType<typeof createServiceReadCache> | null = null;

function getServiceReadCache(): ReturnType<typeof createServiceReadCache> {
  readCache ??= createServiceReadCache((input, init) => fetch(input, init));
  return readCache;
}

/** Test seam: forgets every cached settings read. */
export function clearServiceReadCache(): void {
  readCache?.clear();
}
