"use client";

import { useLayoutEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePlatformChanges } from "@/hooks/usePlatformChanges";
import { useClipPageTrailingWhitespace } from "@/hooks/useClipTrailingWhitespace";
import Header from "@/components/Header";
import ImpersonationBanner from "@/components/ImpersonationBanner";
import OrganizationViewBanner from "@/components/OrganizationViewBanner";
import UserViewBanner from "@/components/UserViewBanner";
import InactiveAccountBanner from "@/components/InactiveAccountBanner";
import SandboxBanner from "@/components/test-sandbox/SandboxBanner";
import OutageBanner from "@/components/OutageBanner";
import PlatformMessages from "@/components/PlatformMessages";
import InactivityGuard from "@/components/InactivityGuard";
import { organizationBillingQueryOptions } from "@/features/billing/queries";
import {
  getOrganizationBootstrapQueryPolicy,
  type OrganizationBootstrap,
} from "@/features/organization/client/api";
import {
  useCanSeeBilling,
  useIsInSandbox,
  useOrgRealtimeInvalidation,
  useOrganizationData,
  usePermissions,
  useSandboxSourceOrgId,
} from "@/hooks";
import { isTeamAccount, opensPortal } from "@/features/gridmaster/team";
import { queryKeys } from "@/lib/query-keys";
import { useAuth } from "@/components/AuthProvider";

// Renders nothing until its own query says to, and then only once per trial.
const TrialWelcomeModal = dynamic(() => import("@/components/TrialWelcomeModal"), { ssr: false });

const APP_ROUTES = [
  "/dashboard",
  "/schedule",
  "/people",
  "/reports",
  "/settings",
  "/alerts",
  "/profile",
  "/help",
];

function isAppRoute(pathname: string): boolean {
  return APP_ROUTES.some((r) => pathname === r || pathname.startsWith(r + "/"));
}

/** Whether the header shows, is on its way, or is held back by setup or billing. */
function useHeaderState(): { state: "shown" | "loading" | "locked"; orgName: string | undefined } {
  const perms = usePermissions();
  const onTeam = isTeamAccount(perms);
  // A sandbox's permissions name the sandbox copy, which /api/billing refuses:
  // billing is the source organization's, as Billing settings already shows.
  // Asking for the copy's id held the header (and everything in it) behind a
  // refused request on every sandbox page load.
  const billingOrgId = useSandboxSourceOrgId() ?? perms.orgId;
  // Billing is the source organization's, so inside a sandbox it follows the
  // role there: an Admin's request would only be refused.
  const canSeeBilling = useCanSeeBilling(perms.isSuperAdmin && !perms.inSample);
  const { data: billing, isLoading: billingLoading } = useQuery({
    ...organizationBillingQueryOptions(billingOrgId!),
    enabled: Boolean(billingOrgId) && canSeeBilling && !onTeam && !perms.isImpersonating,
  });
  const shouldLoadOrgHeader =
    !canSeeBilling ||
    onTeam ||
    perms.isImpersonating ||
    (!billingLoading && billing?.billingAccess.isLocked !== true);
  const {
    org,
    setupStatus,
    entryGate,
    activeEmployeeCount,
    loading: orgLoading,
  } = useOrganizationData({
    includeAssignmentDefinitionCompatibility: false,
    enabled: shouldLoadOrgHeader,
  });
  // The bootstrap's count, as SetupGuard reads it: loading the whole roster on
  // every page for this one check kept it observed, and refetched, everywhere.
  const isOrgSetupComplete = setupStatus.isComplete && activeEmployeeCount > 0;
  const setupLoading = perms.isLoading || orgLoading;
  const billingLocked = billing?.billingAccess.isLocked === true;
  // The setup lock hides navigation for members OnboardingGate is holding
  // behind the wizard or the pending screen. It must release on the same
  // condition the gate does, or a member who has finished onboarding is left
  // in the app with no header whenever the org config is mid-edit.
  const hideForSetupLock =
    !onTeam &&
    !perms.isImpersonating &&
    entryGate?.onboardingCompleted !== true &&
    (setupLoading || !isOrgSetupComplete);
  // In a sandbox the billing read is the source organization's, which a
  // person in it may not be allowed to see. Don't hold the header on it: a
  // confirmed lock still hides it, a pending or refused read does not.
  const inSandbox = useIsInSandbox();
  const hideForBillingLock =
    !onTeam && !perms.isImpersonating && ((billingLoading && !inSandbox) || billingLocked);

  if (hideForSetupLock || hideForBillingLock) {
    // Still loading: hold the header's height so the page does not jump down
    // when it arrives. A lock that keeps it hidden leaves no space.
    const locked = (hideForSetupLock && !setupLoading) || (hideForBillingLock && !billingLoading);
    return { state: locked ? "locked" : "loading", orgName: org?.name };
  }
  return { state: "shown", orgName: org?.name };
}

function AppHeader() {
  const perms = usePermissions();
  // Draft cells, snapshots and notes arrive on their own topic, which only
  // someone who edits the schedule may join (migration 140).
  useOrgRealtimeInvalidation({
    orgId: perms.orgId,
    queryClient: useQueryClient(),
    includeDrafts:
      perms.isSuperAdmin || perms.isGridmaster || perms.canEditShifts || perms.canEditNotes,
  });
  const { state, orgName } = useHeaderState();

  if (state === "locked") return null;
  if (state === "loading") {
    return (
      <div className="dg-app-shell-header-surface dg-app-shell-header-placeholder" aria-hidden />
    );
  }
  return (
    <div className="dg-app-shell-header-surface">
      <Header orgName={orgName} />
    </div>
  );
}

/** Only under a header that shows: a locked or unfinished organization explains itself. */
function HeaderOutageBanner() {
  const shown = useHeaderState().state === "shown";
  const ref = useRef<HTMLDivElement>(null);

  // It scrolls away with the page, while sidebars and full-height pages hold
  // still beneath the header: tell them how much of it is left in view.
  useLayoutEffect(() => {
    const strip = ref.current;
    const shell = strip?.parentElement;
    const header = strip?.previousElementSibling;
    if (!strip || !shell || !header) return;
    let last = 0;
    const publish = () => {
      const left = strip.getBoundingClientRect().bottom - header.getBoundingClientRect().bottom;
      const height = strip.offsetHeight === 0 ? 0 : Math.max(0, Math.min(left, strip.offsetHeight));
      if (height === last) return;
      last = height;
      shell.style.setProperty("--dg-app-shell-notice-height", `${height}px`);
    };
    publish();
    window.addEventListener("scroll", publish, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(publish);
    observer?.observe(strip);
    return () => {
      window.removeEventListener("scroll", publish);
      observer?.disconnect();
      shell.style.removeProperty("--dg-app-shell-notice-height");
    };
  }, [shown]);

  return shown ? (
    <div ref={ref}>
      <OutageBanner />
      <PlatformMessages />
    </div>
  ) : null;
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const perms = usePermissions();
  const { isLoading, orgId } = perms;
  const onTeam = isTeamAccount(perms);
  const shellRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  useClipPageTrailingWhitespace();
  usePlatformChanges(user?.id ?? null, useQueryClient());

  // The first page paints whole at once; every page opened after it fades in.
  const [firstPathname] = useState(pathname);
  const [hasNavigated, setHasNavigated] = useState(false);
  if (!hasNavigated && pathname !== firstPathname) setHasNavigated(true);

  // Banners are conditional, so a fixed 56px offset is wrong whenever one is
  // visible. Measure the sticky shell itself and publish its real height for
  // page-level toolbars and section bars that stick beneath it. Set on this
  // component's own wrapper rather than the root `<html>` element — page
  // content sits inside that wrapper too, so the property still inherits
  // down to every consumer without reaching outside application markup.
  useLayoutEffect(() => {
    const header = headerRef.current;
    const shell = shellRef.current;
    if (!header || !shell) return;

    const setHeaderHeight = () => {
      shell.style.setProperty(
        "--dg-app-shell-header-height",
        `${header.getBoundingClientRect().height}px`,
      );
    };

    setHeaderHeight();
    if (typeof ResizeObserver === "undefined") {
      return () => {
        shell.style.removeProperty("--dg-app-shell-header-height");
      };
    }
    const observer = new ResizeObserver(setHeaderHeight);
    observer.observe(header);
    return () => {
      observer.disconnect();
      shell.style.removeProperty("--dg-app-shell-header-height");
    };
  }, []);

  // Subscribe to the bootstrap query so we can detect sandbox-mode org
  // switches without forcing an extra fetch — the query is already
  // mounted by AppHeader. The effective org id flips when the user
  // enters or exits a sandbox; using it as a key on the page subtree
  // forces React to unmount + remount, which resets every form's
  // local state. Without this, stale sandbox values linger in form
  // inputs after exit (and vice versa on enter) until manual refresh.
  const bootstrapQuery = useQuery<OrganizationBootstrap>({
    queryKey: queryKeys.org.bootstrap(),
    ...getOrganizationBootstrapQueryPolicy(),
    enabled: Boolean(user) && !onTeam && Boolean(orgId),
  });
  // Keyed remount of the page subtree resets form state on sandbox org switches.
  // Only apply it on app routes: on public routes (e.g. /login) the org id
  // resolving from null -> real id during the post-login settle would otherwise
  // remount the login page mid-sign-in and blank its fields before navigation.
  const effectiveOrgKey = isAppRoute(pathname)
    ? (bootstrapQuery.data?.org?.id ?? orgId ?? "bootstrap-pending")
    : "public";

  // Show the org header on app routes, but not over the Gridmaster portal at
  // /dashboard, which renders its own.
  // Skip while permissions are loading to prevent mounting AppHeader (and its
  // useOrganizationData hook) before we know the user's role — gridmaster users
  // have no org and the unnecessary fetches add significant latency.
  const showHeader =
    !isLoading && isAppRoute(pathname) && !(opensPortal(perms) && pathname === "/dashboard");

  return (
    <div ref={shellRef} className="contents">
      <div ref={headerRef} data-app-top="" className="dg-app-shell-header no-print">
        {isAppRoute(pathname) && (
          <>
            <ImpersonationBanner />
            <OrganizationViewBanner />
            {!onTeam && <SandboxBanner />}
            <UserViewBanner />
            <InactiveAccountBanner />
          </>
        )}
        {showHeader && <AppHeader />}
      </div>
      {showHeader && <HeaderOutageBanner />}
      <div
        key={effectiveOrgKey}
        className="contents dg-page-stage"
        data-navigated={hasNavigated ? "" : undefined}
      >
        {children}
      </div>
      {/* Authenticated app routes only: the modal reads organization data,
          which the sign-in page has none of. */}
      {isAppRoute(pathname) && Boolean(user) && !onTeam && <TrialWelcomeModal />}
      <InactivityGuard />
    </div>
  );
}
