import { useQuery } from "@tanstack/react-query";
import { getAuthRecoveryRetryDelay, shouldRetryAuthRecovery } from "@dubgrid/client-errors";
import {
  getOrgIdFromAccessToken,
  getUserIdFromAccessToken,
} from "../../../shared/lib/access-token";
import { getBootstrap } from "../../../shared/lib/api";
import { isAppOutageError } from "../../../shared/lib/app-outage";

/**
 * Every bootstrap cache entry lives under this prefix, so invalidators can
 * match on it without knowing whose entry they are matching.
 */
export const BOOTSTRAP_QUERY_KEY_PREFIX = ["mobile", "bootstrap"] as const;

/**
 * Realtime invalidates bootstrap whenever a table it reads changes, and the
 * reconnect catch-up invalidates it after a dropped channel, so a foreground
 * refetch only needs to catch what both missed. Five minutes keeps a quick
 * return to the app from refetching it.
 */
export const BOOTSTRAP_STALE_TIME_MS = 5 * 60_000;

/**
 * The cache identity of one bootstrap payload: who the token is for, and which
 * organization it is scoped to.
 *
 * Keyed by the claims, NOT by the token string. Supabase runs with
 * `autoRefreshToken`, so that string rotates on its own every session lifetime
 * and on some foregrounds. With it in the key, each rotation pointed the query
 * at a brand-new empty cache entry, which put `useTabsGate` back into
 * `isLoading` and threw the launch splash over a running app.
 *
 * Both claims are needed, and the org one is a tenancy boundary, not a nicety.
 * Bootstrap carries `currentOrg`, `permissions`, `memberships`, `linkedEmployee`,
 * the org's labels and its feature flags. `sub` is invariant across an org
 * switch, so a user-only key is byte-identical either side of one: the switch
 * clears the cache, but observers mounted above the router (the realtime
 * provider, the terms gate, the tabs gate) refetch the instant it is cleared,
 * using whatever token their last render captured — the OLD one, if the new
 * session has not yet propagated through `AuthSessionProvider`. That response
 * landed on the exact key the new org then read, and `staleTime` served it as
 * fresh. With the org in the key it lands somewhere the new org never looks.
 */
export function buildBootstrapQueryKey(accessToken: string | null) {
  return [
    ...BOOTSTRAP_QUERY_KEY_PREFIX,
    getUserIdFromAccessToken(accessToken),
    getOrgIdFromAccessToken(accessToken),
  ] as const;
}

export function createBootstrapQueryOptions(accessToken: string | null) {
  return {
    queryKey: buildBootstrapQueryKey(accessToken),
    // Consume React Query's cancellation signal so a switch/logout cannot let
    // an in-flight bootstrap request complete into a stale cache entry.
    queryFn: (context: { signal?: AbortSignal } | undefined) =>
      context?.signal ? getBootstrap(accessToken!, context.signal) : getBootstrap(accessToken!),
    enabled: Boolean(accessToken),
    retry: (failureCount: number, error: unknown) =>
      !isAppOutageError(error) && shouldRetryAuthRecovery(failureCount, error),
    retryDelay: (failureCount: number, error: unknown) =>
      getAuthRecoveryRetryDelay(error, failureCount),
    refetchOnReconnect: true,
    staleTime: BOOTSTRAP_STALE_TIME_MS,
  };
}

export function useBootstrap(accessToken: string | null) {
  return useQuery(createBootstrapQueryOptions(accessToken));
}
