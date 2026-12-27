"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useQueryClient } from "@tanstack/react-query";
import { platformRoleCan, type PlatformTeamRole } from "@dubgrid/authz";
import { InboxView } from "@/app/(app)/alerts/AlertsInboxPage";
import { useAuth } from "@/components/AuthProvider";
import { Button } from "@/components/Button";
import { useConfirmLeave } from "@/components/NavigationGuardProvider";
import ProgressBar from "@/components/ProgressBar";
import { LazyProgressFallback } from "@/components/ui/lazy-fallback";
import type { GridmasterDashboardData } from "@/features/gridmaster/client";
import { portalAreas, startArea } from "@/features/gridmaster/portal-areas";
import { useGridmasterRealtimeInvalidation, useLogout, usePermissions } from "@/hooks";
import { useClipTrailingWhitespace } from "@/hooks/useClipTrailingWhitespace";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import type { Organization } from "@/types";
import {
  PortalNavigationProvider,
  areaOf,
  type PortalNavigation,
  type PortalPlace,
} from "./portal/navigation";
import { PortalHeading } from "./portal/PortalCard";
import { FindBox, FindResults, MIN_FIND_LENGTH } from "./portal/PortalFind";
import { PortalHeader } from "./portal/PortalHeader";
import { useOwnerDashboard } from "./portal/usePortalData";

// Each page is fetched when it is opened, since nobody opens them all.
const PortalHome = dynamic(() => import("./portal/PortalHome"), {
  ssr: false,
  loading: LazyProgressFallback,
});
const PortalOrganizations = dynamic(() => import("./portal/PortalOrganizations"), {
  ssr: false,
  loading: LazyProgressFallback,
});
const PortalOrganization = dynamic(() => import("./portal/PortalOrganization"), {
  ssr: false,
  loading: LazyProgressFallback,
});
const PortalPeople = dynamic(() => import("./portal/PortalPeople"), {
  ssr: false,
  loading: LazyProgressFallback,
});
const GridmasterPersonView = dynamic(() => import("./person/GridmasterPersonView"), {
  ssr: false,
  loading: LazyProgressFallback,
});
const PortalBilling = dynamic(() => import("./portal/PortalBilling"), {
  ssr: false,
  loading: LazyProgressFallback,
});
const PortalSecurity = dynamic(() => import("./portal/PortalSecurity"), {
  ssr: false,
  loading: LazyProgressFallback,
});
const PlatformFeatureFlagsView = dynamic(() => import("./PlatformFeatureFlagsView"), {
  ssr: false,
  loading: LazyProgressFallback,
});
const PortalTeam = dynamic(() => import("./portal/PortalTeam"), {
  ssr: false,
  loading: LazyProgressFallback,
});
const OrganizationSetupWizard = dynamic(() => import("./OrganizationSetupWizard"), {
  ssr: false,
  loading: LazyProgressFallback,
});
const EnhancedImpersonation = dynamic(() => import("./EnhancedImpersonation"), {
  ssr: false,
  loading: LazyProgressFallback,
});

function samePlace(left: PortalPlace, right: PortalPlace): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function ImpersonatePage({ place }: { place: Extract<PortalPlace, { page: "impersonate" }> }) {
  const { query } = useOwnerDashboard();
  if (query.isLoading) return <LazyProgressFallback />;
  return (
    <EnhancedImpersonation
      organizations={query.data?.organizations ?? []}
      targetOrgIds={place.orgIds}
      initialTargetId={place.userId}
    />
  );
}

function Page({
  place,
  back,
  onOrganizationCreated,
}: {
  place: PortalPlace;
  back: () => void;
  onOrganizationCreated: (organization: Organization) => void;
}) {
  const [handledAlert, setHandledAlert] = useState<string | null>(null);
  switch (place.page) {
    case "home":
      return <PortalHome tab={place.tab} />;
    case "organizations":
      return <PortalOrganizations />;
    case "organization":
      return <PortalOrganization key={place.orgId} orgId={place.orgId} tab={place.tab} />;
    case "new-organization":
      return <OrganizationSetupWizard onCreated={onOrganizationCreated} onCancel={back} />;
    case "people":
      return <PortalPeople />;
    case "person":
      return (
        <GridmasterPersonView
          key={place.target.kind === "user" ? place.target.userId : place.target.employeeId}
          target={place.target}
          tab={place.tab}
        />
      );
    case "impersonate":
      return (
        <div className="flex flex-col gap-[18px]">
          <PortalHeading
            title="Impersonate"
            subtitle="A session lasts 30 minutes and is recorded."
            onBack={back}
          />
          <ImpersonatePage place={place} />
        </div>
      );
    case "billing":
      return <PortalBilling tab={place.tab} />;
    case "security":
      return <PortalSecurity tab={place.tab} />;
    case "platform":
      return <PlatformFeatureFlagsView />;
    case "team":
      return <PortalTeam memberId={place.memberId} />;
    case "alerts":
      return (
        <InboxView
          openNotificationId={place.alertId === handledAlert ? null : (place.alertId ?? null)}
          onOpenHandled={() => setHandledAlert(place.alertId ?? null)}
        />
      );
  }
}

function Portal({ role, onSignOut }: { role: PlatformTeamRole; onSignOut: () => void }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const confirmLeave = useConfirmLeave();
  const start = useMemo<PortalPlace>(() => ({ page: startArea(role) }), [role]);
  const [trail, setTrail] = useState<PortalPlace[]>([start]);
  const [term, setTerm] = useState("");
  const place = trail[trail.length - 1]!;
  const clipRef = useClipTrailingWhitespace();
  const scroller = useRef<HTMLElement | null>(null);
  const mainRef = useCallback(
    (node: HTMLElement | null) => {
      scroller.current = node;
      if (typeof clipRef === "function") clipRef(node);
      else if (clipRef) (clipRef as { current: HTMLElement | null }).current = node;
    },
    [clipRef],
  );

  useGridmasterRealtimeInvalidation({ enabled: role === "owner", queryClient });

  // A page opens at its top; switching a tab inside it stays where it is.
  const step = trail.length;
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [step, place.page]);

  const navigation = useMemo<PortalNavigation>(
    () => ({
      role,
      currentUserId: user?.id ?? null,
      can: (permission) => platformRoleCan(role, permission),
      go: (next) =>
        confirmLeave(() => {
          setTerm("");
          setTrail((current) =>
            samePlace(current[current.length - 1]!, next) ? current : [...current, next],
          );
        }),
      switchTo: (next) =>
        confirmLeave(() => setTrail((current) => [...current.slice(0, -1), next])),
      back: () =>
        confirmLeave(() =>
          setTrail((current) => (current.length > 1 ? current.slice(0, -1) : [start])),
        ),
    }),
    [role, user?.id, confirmLeave, start],
  );

  function handleOrganizationCreated(organization: Organization) {
    queryClient.setQueryData<GridmasterDashboardData>(
      queryKeys.gridmaster.dashboard(),
      (current) =>
        current && {
          ...current,
          organizations: [...current.organizations, organization].sort((left, right) =>
            left.name.localeCompare(right.name),
          ),
        },
    );
    for (const queryKey of [
      queryKeys.gridmaster.dashboard(),
      queryKeys.gridmaster.allOrganizations(),
      queryKeys.gridmaster.overview(),
      queryKeys.gridmaster.auditAll(),
    ]) {
      void queryClient.invalidateQueries({ queryKey });
    }
    // Back from the new organization skips the finished form.
    setTrail((current) => [
      ...current.slice(0, -1),
      { page: "organization", orgId: organization.id },
    ]);
  }

  const areas = portalAreas(role);
  const area = areaOf(place);
  const searching = areas.length > 0 && term.trim().length >= MIN_FIND_LENGTH;

  return (
    <PortalNavigationProvider value={navigation}>
      <div className="flex h-[calc(100dvh-var(--dg-app-shell-header-height,0px))] flex-col overflow-hidden bg-[var(--dg-color-bg)]">
        <PortalHeader
          start={start}
          place={place}
          onSignOut={onSignOut}
          search={
            areas.length > 0 ? (
              <FindBox value={term} onChange={setTerm} label="Name or email" />
            ) : undefined
          }
        />
        <div className="flex min-h-0 flex-1 max-md:flex-col">
          {areas.length > 0 ? (
            <nav
              aria-label="Gridmaster"
              className="flex shrink-0 gap-0.5 border-[var(--dg-color-border)] bg-[var(--dg-color-surface)] max-md:flex-wrap max-md:border-b max-md:px-[var(--dg-page-gutter)] max-md:py-2 md:w-[208px] md:flex-col md:border-r md:p-3"
            >
              {areas.map((item) => {
                const current = !searching && item.value === area;
                return (
                  <Button
                    key={item.value}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex min-h-9 items-center rounded-[var(--dg-radius-md)] px-3 text-left text-[14px] font-medium",
                      current
                        ? "bg-[var(--dg-color-nav-active-bg)] text-[var(--dg-type-attention-primary-color)]"
                        : "text-[var(--dg-type-navigation-color)] hover:bg-[var(--dg-color-bg-secondary)]",
                    )}
                    onClick={() => navigation.go({ page: item.value })}
                  >
                    {item.label}
                  </Button>
                );
              })}
            </nav>
          ) : null}
          <main
            ref={mainRef}
            aria-label="Gridmaster content"
            className="dg-own-scroll min-h-0 min-w-0 flex-1 overflow-y-auto px-[var(--dg-page-gutter)] py-4 md:py-6"
          >
            <div className="mx-auto w-full max-w-[880px]">
              {searching ? (
                <div className="flex flex-col gap-[18px]">
                  <PortalHeading title="Results" />
                  <FindResults term={term} />
                </div>
              ) : null}
              {/* Kept mounted under the results, so nothing typed there is lost. */}
              <div hidden={searching}>
                <Page
                  place={place}
                  back={navigation.back}
                  onOrganizationCreated={handleOrganizationCreated}
                />
              </div>
            </div>
          </main>
        </div>
      </div>
    </PortalNavigationProvider>
  );
}

/** The portal, drawn for the one role the signed-in person has. */
export default function GridmasterPortal() {
  const { isGridmaster, teamRole, isLoading } = usePermissions();
  const { signOut } = useLogout();
  const [signingOut, setSigningOut] = useState(false);
  const role: PlatformTeamRole | null = isGridmaster ? "owner" : (teamRole ?? null);

  if (isLoading || signingOut) {
    return (
      <div className="min-h-[calc(100dvh-var(--dg-app-shell-header-height,0px))] bg-[var(--dg-color-bg)]">
        <ProgressBar loading />
      </div>
    );
  }
  if (!role) {
    return (
      <div className="grid min-h-[calc(100dvh-var(--dg-app-shell-header-height,0px))] place-items-center bg-[var(--dg-color-bg)] p-6 text-center">
        <div className="max-w-[520px]">
          <h1 className="dg-type-page-title mb-2">Access denied</h1>
          <p className="m-0 text-[var(--dg-color-text-muted)]">
            The Gridmaster portal is only for the DubGrid team.
          </p>
        </div>
      </div>
    );
  }
  return (
    <Portal
      key={role}
      role={role}
      onSignOut={() => {
        // /goodbye does the teardown, so this stays until the page leaves.
        setSigningOut(true);
        signOut();
      }}
    />
  );
}
