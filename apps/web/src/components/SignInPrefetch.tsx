"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { decodeJwt } from "jose";
import { extractJwtClaims, platformAccessFromClaims, platformRoleCan } from "@dubgrid/authz";
import { useAuth } from "@/components/AuthProvider";
import { isSignInRoute } from "@/components/onboarding/public-routes";
import { primeDashboardQueries } from "@/components/dashboard/dashboardQueries";
import { organizationBillingQueryOptions } from "@/features/billing/queries";
import { gridmasterDashboardQueryOptions } from "@/features/gridmaster/queries";
import { getOrganizationBootstrapQueryPolicy } from "@/features/organization/client/api";
import { accountPermissionsQueryOptions, getUserViewActive } from "@/features/permissions/client";
import { employeesQueryOptions } from "@/hooks/useEmployees";
import { orgContextQueryOptions } from "@/hooks/useOrganizationData";
import { termsAcceptanceQueryOptions } from "@/hooks/useTermsAcceptanceStatus";
import { useAuthTransitionPending } from "@/lib/auth-transition";
import { POST_LOGIN_DESTINATION } from "@/lib/auth/integrity-contract";
import { queryKeys } from "@/lib/query-keys";

interface SignInTarget {
  userId: string;
  orgId: string;
  isSuperAdmin: boolean;
}

/** The organization member a token signs in, or null for anyone the app shell does not load for. */
function signInTarget(accessToken: string): SignInTarget | null {
  let userId: string | undefined;
  try {
    userId = decodeJwt(accessToken).sub;
  } catch {
    return null;
  }
  const { effectiveRole, orgId } = extractJwtClaims(accessToken);
  if (!userId || !orgId || effectiveRole === "gridmaster") return null;
  return { userId, orgId, isSuperAdmin: effectiveRole === "super_admin" };
}

function bootstrapQueryOptions() {
  return { queryKey: queryKeys.org.bootstrap(), ...getOrganizationBootstrapQueryPolicy() };
}

function teamAccessFromToken(accessToken: string) {
  try {
    return platformAccessFromClaims(decodeJwt(accessToken));
  } catch {
    return [];
  }
}

/**
 * Starts what the first app screen reads the moment a sign-in's session
 * exists, under the same keys its components use. Without it each piece waited
 * for the one before: OnboardingGate holds the shell until permissions and
 * organization data resolve, the header holds a Super Admin's employees behind
 * billing, and the dashboard holds its own data behind employees.
 *
 * Employees are asked for only with the dashboard, the first screen that
 * reads the list; a locked organization answers with an error nothing here
 * displays, and its members are sent to billing recovery before any screen
 * reads it.
 */
export function primeSignInQueries(
  queryClient: QueryClient,
  accessToken: string,
  // Off when the sign-in lands somewhere else first (accept-terms), where
  // the dashboard's data would only be thrown away.
  { dashboard = true }: { dashboard?: boolean } = {},
): void {
  const teamAccess = teamAccessFromToken(accessToken);
  if (teamAccess.length > 0) {
    primeGridmasterPortal(queryClient, platformRoleCan(teamAccess, "numbers.read"));
    return;
  }
  const target = signInTarget(accessToken);
  if (!target) return;

  void queryClient.prefetchQuery(accountPermissionsQueryOptions(target.userId, target.orgId));
  void queryClient.prefetchQuery(bootstrapQueryOptions());
  void queryClient.prefetchQuery(orgContextQueryOptions());
  void queryClient.prefetchQuery(termsAcceptanceQueryOptions(target.userId));
  if (target.isSuperAdmin) {
    void queryClient.prefetchQuery(organizationBillingQueryOptions(target.orgId));
  }
  if (dashboard) {
    void queryClient.prefetchQuery(employeesQueryOptions(target.orgId));
    void primeDefaultDashboard(queryClient, target);
  }
}

/**
 * The dashboard's own data depends on the organization (its id, labels and
 * entry gate) and the caller's permissions, so it starts as soon as those two
 * answer rather than once the view has mounted behind them and employees.
 */
async function primeDefaultDashboard(queryClient: QueryClient, target: SignInTarget) {
  try {
    const [bootstrap, access] = await Promise.all([
      queryClient.fetchQuery(bootstrapQueryOptions()),
      queryClient.fetchQuery(accountPermissionsQueryOptions(target.userId, target.orgId)),
    ]);
    primeDashboardQueries(queryClient, {
      bootstrap,
      access,
      userViewActive: getUserViewActive(),
      now: new Date(),
    });
  } catch {
    // The screens that read these ask for them, and report the failure, themselves.
  }
}

/** The portal's code, and the Owner's dashboard data, which nobody else may read. */
function primeGridmasterPortal(queryClient: QueryClient, isOwner: boolean): void {
  if (isOwner) void queryClient.prefetchQuery(gridmasterDashboardQueryOptions());
  void import("@/components/gridmaster/GridmasterPortal").catch(() => {});
}

/**
 * Keeps the sign-in queries observed until the handoff ends. OnboardingGate
 * swaps its tree as permissions and organization data resolve, which unmounts
 * the shell; the bootstrap request consumes its abort signal, so losing its
 * last observer mid-request cancelled it and it was asked again. Mounted above
 * the gate, this stays put. It also primes the queries on a hard navigation
 * after an organization switch, where the sign-in form is no longer running.
 */
export default function SignInPrefetch() {
  const pending = useAuthTransitionPending();
  const { session } = useAuth();
  const sessionToken = session?.access_token ?? null;
  const accessToken = pending ? sessionToken : null;
  usePrimeHardLoad(pending, sessionToken);
  return accessToken && signInTarget(accessToken) ? (
    <HoldSignInQueries accessToken={accessToken} />
  ) : null;
}

/**
 * A page opened cold (a reopened tab, a bookmark) primes the same queries once,
 * from the session the server vouched for, so the dashboard's data no longer
 * waits for the roster, and the roster for permissions, before it is asked for.
 */
function usePrimeHardLoad(pending: boolean, accessToken: string | null) {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const primed = useRef(false);
  useEffect(() => {
    if (primed.current || !accessToken) return;
    primed.current = true;
    // A sign-in primes through HoldSignInQueries instead. The sign-out page
    // revokes this session as it loads, so anything asked there answers 401.
    if (pending || isSignInRoute(pathname)) return;
    if (!signInTarget(accessToken)) return;
    primeSignInQueries(queryClient, accessToken, {
      dashboard: pathname === POST_LOGIN_DESTINATION,
    });
  }, [queryClient, pathname, pending, accessToken]);
}

function HoldSignInQueries({ accessToken }: { accessToken: string }) {
  const queryClient = useQueryClient();
  const onDashboard = usePathname() === POST_LOGIN_DESTINATION;
  useEffect(() => {
    primeSignInQueries(queryClient, accessToken, { dashboard: onDashboard });
  }, [queryClient, accessToken, onDashboard]);
  useQuery(bootstrapQueryOptions());
  return null;
}
