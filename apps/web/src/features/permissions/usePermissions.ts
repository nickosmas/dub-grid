"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { decodeJwt } from "jose";
import { toast } from "sonner";
import { platformAccessFromClaims, type PlatformAccess } from "@dubgrid/authz";
import { getOwnOrgRoleChangedMessage } from "@dubgrid/domain";
import { useAuth } from "@/lib/auth-context";
import { fetchAccountPermissions, refreshBrowserSession } from "@/features/account/client";
import { queryKeys } from "@/lib/query-keys";
import { READ_ONLY_PERMS, ROLE_LEVEL } from "./core";
import { catchUpOwnRoleChange } from "./ownRoleChange";
import { acquirePermissionsSubscription } from "./permissionsRealtime";
import { buildPerms, extractJwtClaims } from "./shared";
import type { Permissions } from "./shared";

// Self-employment shape (own employees row), used by web nav (Header.tsx) to
// detect "management-only, non-admin" accounts that should only see
// Schedule + People, never Dashboard. Not part of the shared @dubgrid/authz
// Permissions type — it's a web-only nav concern, resolved alongside
// permissions by /api/account/permissions.
export interface WebPermissions extends Permissions {
  isOnSchedule: boolean;
  isManagementUser: boolean;
  /**
   * What the session says they hold on the DubGrid team, empty for anyone else.
   * It decides what the portal draws; every endpoint reads the live record.
   */
  teamAccess?: PlatformAccess;
  /** What a team member holds while an organization is open, when teamAccess is empty. */
  viewerAccess?: PlatformAccess;
  /** In the sample organization, which has no billing. */
  inSample?: boolean;
  /** Your own stored avatar color in this organization; absent without a staff row. */
  ownAvatarColor?: number | null;
}

const LOADING_PERMS: WebPermissions = {
  ...buildPerms("user", null, true),
  isOnSchedule: false,
  isManagementUser: false,
};
LOADING_PERMS.isLoading = true;

const NO_PERMS: WebPermissions = {
  ...buildPerms("user", null, false),
  isOnSchedule: false,
  isManagementUser: false,
};

const NO_CLAIMS = { effectiveRole: "user", orgId: null as string | null };

const NO_ACCESS: PlatformAccess = [];

function readTeamAccess(accessToken: string | null): PlatformAccess {
  if (!accessToken) return NO_ACCESS;
  try {
    return platformAccessFromClaims(decodeJwt(accessToken));
  } catch {
    return NO_ACCESS;
  }
}

// ── User View toggle ───────────────────────────────────────────────────────
// Client-side-only flag that lets admins preview the UI as a regular user.
// Persisted in sessionStorage so it survives page refreshes and navigations.
// Only cleared on manual exit or sign-out.
// Uses useSyncExternalStore for reliable cross-instance reactivity.

const USER_VIEW_KEY = "dg_user_view";
const userViewListeners = new Set<() => void>();

function readUserView(): boolean {
  if (typeof window === "undefined") return false;
  return sessionStorage.getItem(USER_VIEW_KEY) === "1";
}

function subscribeUserView(callback: () => void): () => void {
  userViewListeners.add(callback);
  return () => {
    userViewListeners.delete(callback);
  };
}

const SERVER_SNAPSHOT = false;
function getServerSnapshot(): boolean {
  return SERVER_SNAPSHOT;
}

export function setUserViewActive(active: boolean): void {
  if (typeof window === "undefined") return;
  // No-op when unchanged (L-1) — avoids a synchronous re-render storm across
  // every mounted usePermissions consumer when nothing actually changed.
  if (readUserView() === active) return;
  if (active) {
    sessionStorage.setItem(USER_VIEW_KEY, "1");
  } else {
    sessionStorage.removeItem(USER_VIEW_KEY);
  }
  userViewListeners.forEach((fn) => fn());
}

export function getUserViewActive(): boolean {
  return readUserView();
}

/**
 * The caller's permissions, resolved once per (user, org) and shared.
 *
 * This used to keep a hand-rolled module-level cache with a 10-second TTL and
 * no in-flight dedupe. Across its 23 call sites — several of which mount
 * simultaneously on one page — a cold or expired cache meant every consumer
 * independently fired GET /api/account/permissions, and the short TTL meant
 * routine navigation almost always missed. React Query gives dedupe and a real
 * staleTime for free.
 *
 * Keying by (userId, orgId) also removes the bug the old cache needed manual
 * clearing for: a same-user org switch now lands on a different key instead of
 * serving the previous org's role for up to 10 seconds.
 */
/** Shared with the sign-in prefetch so both read one cache entry. */
export function accountPermissionsQueryOptions(userId: string | null, orgId: string | null) {
  return queryOptions({
    queryKey: queryKeys.account.permissions(userId, orgId),
    queryFn: fetchAccountPermissions,
    // Realtime below invalidates on the writes that actually move permissions,
    // so this does not need to be short. The old hand-rolled TTL was 10s, which
    // meant routine navigation refetched almost every time.
    staleTime: 60_000,
  });
}

export function usePermissions(): WebPermissions {
  // AuthProvider is the single source of truth for browser auth. usePermissions
  // used to call supabase.auth.getSession() + getUser() itself (up to 4 times
  // per mount), which raced AuthProvider's calls for the Web Locks API auth
  // lock and produced "Lock stolen" errors. Reading from context eliminates
  // that race entirely.
  const { user, session, isLoading: authLoading } = useAuth();
  const queryClient = useQueryClient();

  // Reactively subscribe to user view toggle — reads sessionStorage directly,
  // re-renders all hook instances when setUserViewActive() is called.
  const userViewActive = useSyncExternalStore(subscribeUserView, readUserView, getServerSnapshot);

  const userId = user?.id ?? null;
  const accessToken = session?.access_token ?? null;

  // Both claims come straight off the token — no network. orgId is half the
  // cache identity, and is also what lets orgId-gated queries start while the
  // permissions request is still in flight.
  const claims = useMemo(
    () => (accessToken ? extractJwtClaims(accessToken) : NO_CLAIMS),
    [accessToken],
  );

  const teamAccess = useMemo(() => readTeamAccess(accessToken), [accessToken]);

  const signedOut = !authLoading && (!accessToken || !userId);

  const query = useQuery({
    ...accountPermissionsQueryOptions(userId, claims.orgId),
    enabled: !authLoading && Boolean(accessToken) && Boolean(userId),
  });

  useEffect(() => {
    if (signedOut) setUserViewActive(false);
  }, [signedOut]);

  const perms: WebPermissions = useMemo(() => {
    if (authLoading) return LOADING_PERMS;
    if (!accessToken || !userId) return NO_PERMS;

    if (query.data) {
      return {
        ...query.data.permissions,
        // Impersonating, or in the sample, shows the member's own app, so nothing may draw the portal then.
        teamAccess:
          query.data.permissions.isImpersonating || query.data.inSample ? NO_ACCESS : teamAccess,
        viewerAccess: teamAccess,
        inSample: query.data.inSample ?? false,
        isOnSchedule: query.data.isOnSchedule ?? false,
        isManagementUser: query.data.isManagementUser ?? false,
        ownAvatarColor: query.data.ownAvatarColor ?? null,
      };
    }

    // A failed lookup falls back to what the token alone can prove rather than
    // dropping the user to NO_PERMS on a transient network blip.
    if (query.isError) {
      return {
        ...buildPerms(claims.effectiveRole, claims.orgId, false),
        teamAccess,
        isOnSchedule: false,
        isManagementUser: false,
      };
    }

    // Still loading: surface the JWT-derived orgId now so orgId-gated queries
    // (useEmployees, the org bootstrap) can fetch in parallel rather than
    // waiting on this one. isLoading stays true, so gates that key off it are
    // unaffected.
    return claims.orgId ? { ...LOADING_PERMS, orgId: claims.orgId } : LOADING_PERMS;
  }, [authLoading, accessToken, userId, query.data, query.isError, claims, teamAccess]);

  // Membership and employees changes re-resolve permissions in the open tab.
  // The channels are shared per user (see permissionsRealtime.ts), so a token
  // refresh does not resubscribe them. The org is listed because an org change
  // can remove every realtime channel (AuthenticatedCacheBoundary) while these
  // consumers stay mounted; releasing and re-acquiring opens fresh ones.
  const claimOrgId = claims.orgId;
  useEffect(() => {
    if (!userId) return;
    return acquirePermissionsSubscription(userId, queryClient);
  }, [userId, claimOrgId, queryClient]);

  // The server reads the role from the membership row, so a role change shows
  // here first; the token's claim (and the proxy's Settings gate) follow once
  // the session is refreshed. Realtime brings the change to an open tab, and a
  // tab opened later finds it on its first permissions read.
  const serverPermissions = query.data?.permissions;
  useEffect(() => {
    if (!userId || !serverPermissions || serverPermissions.isImpersonating) return;
    void catchUpOwnRoleChange(
      userId,
      { orgId: serverPermissions.orgId, role: serverPermissions.role },
      { orgId: claims.orgId, role: claims.effectiveRole },
      {
        refreshSession: async () => (await refreshBrowserSession())?.access_token ?? null,
        onCaughtUp: (role) => {
          toast.info(getOwnOrgRoleChangedMessage(role));
          void queryClient.invalidateQueries({ queryKey: queryKeys.org.bootstrap() });
        },
      },
    );
  }, [userId, serverPermissions, claims, queryClient]);
  // ── User View override ──────────────────────────────────────────────
  // When active, return read-only permissions so admins see the user experience.
  // Preserve orgId so data fetching still works (user is still authenticated).
  if (userViewActive && perms.level >= 2) {
    return {
      ...READ_ONLY_PERMS,
      role: "user",
      orgId: perms.orgId,
      level: 0,
      isLoading: false,
      isGridmaster: false,
      isSuperAdmin: false,
      isImpersonating: false,
      isUserViewActive: true,
      isInactive: false,
      actualLevel: perms.level,
      canManageOrg: false,
      canAccessSettings: false,
      canManageUsers: false,
      canConfigureAdminPermissions: false,
      isOnSchedule: perms.isOnSchedule,
      isManagementUser: perms.isManagementUser,
      ownAvatarColor: perms.ownAvatarColor,
      atLeast: (r: string) => 0 >= (ROLE_LEVEL[r] ?? 0),
    };
  }

  // Always reflect the toggle state so the banner renders even while perms load.
  if (userViewActive) {
    return { ...perms, isUserViewActive: true, actualLevel: perms.level };
  }

  return perms;
}
