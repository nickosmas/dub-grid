import { getSupabaseClient } from "../../../shared/lib/supabase";
import { queryClient } from "../../../shared/lib/query-client";
import { clearQueryCache, startQueryPersistence } from "../../../shared/lib/query-persistence";
import { preloadThemePreference } from "../../../shared/lib/theme-preference";
import { primeInvitedFirstName } from "../../onboarding/lib/invited-first-name";
import { createBootstrapQueryOptions } from "../hooks/useBootstrap";

let startupBeganAt: number | null = null;

/** When `warmStartup` ran, for the splash's minimum to count from launch; null in tests. */
export function getStartupBeganAt(): number | null {
  return startupBeganAt;
}

/**
 * Called once at module load, before fonts, the theme read and the first render.
 * Restores the persisted queries too.
 * Bootstrap used to wait for all three, then for the session provider to mount
 * and read the session again. Now the stored session (refreshed if it expired)
 * starts the same bootstrap query the splash gate reads, under the same key.
 */
export function warmStartup(): void {
  startupBeganAt = Date.now();
  preloadThemePreference();
  void primeInvitedFirstName().catch(() => undefined);
  // The last session's bootstrap and Home, from the device, while the network
  // answers; a fresher answer always wins over a restored one.
  const restored = startQueryPersistence();
  try {
    void getSupabaseClient()
      .auth.getSession()
      .then(({ data, error }) => {
        const accessToken = data.session?.access_token;
        if (accessToken) {
          void queryClient.prefetchQuery(createBootstrapQueryOptions(accessToken));
          return;
        }
        // A session that ended while the app was closed never reaches the
        // sign-out teardown, so its team data would stay on the device for a
        // day (F-205). A failed refresh keeps the session stored and reports
        // an error, so only a clean "no session" clears it.
        if (!error) void restored.then(clearQueryCache);
      })
      .catch(() => undefined);
  } catch {
    // Invalid configuration: the configuration screen reports it.
  }
}
