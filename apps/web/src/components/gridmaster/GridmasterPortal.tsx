"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useQueryClient } from "@tanstack/react-query";
import { isGridmasterAccess, platformRoleCan, type PlatformAccess } from "@dubgrid/authz";
import { InboxView } from "@/app/(app)/alerts/AlertsInboxPage";
import { useAuth } from "@/components/AuthProvider";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { useConfirmLeave } from "@/components/NavigationGuardProvider";
import ProgressBar from "@/components/ProgressBar";
import { LazyProgressFallback } from "@/components/ui/lazy-fallback";
import type { GridmasterDashboardData } from "@/features/gridmaster/client";
import { canOpenArea, portalAreaGroups, type PortalArea } from "@/features/gridmaster/portal-areas";
import { useGridmasterRealtimeInvalidation, useLogout, usePermissions } from "@/hooks";
import { useIsMobile } from "@/hooks/use-mobile";
import { useClipTrailingWhitespace } from "@/hooks/useClipTrailingWhitespace";
import { useRememberedFold } from "@/hooks/useRememberedFold";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import type { Organization } from "@/types";
import {
  PortalNavigationProvider,
  areaOf,
  type PortalNavigation,
  type PortalPlace,
} from "./portal/navigation";
import { ByOrganization } from "./portal/ByOrganization";
import { PortalHeading } from "./portal/PortalCard";
import { FindBox, FindResults, MIN_FIND_LENGTH } from "./portal/PortalFind";
import { PortalSidebar, PortalTopBar } from "./portal/PortalSidebar";
import { canOpenPlace } from "./portal/portal-address";
import { usePortalAddress } from "./portal/usePortalAddress";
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
const PastOrganization = dynamic(() => import("./portal/PastOrganization"), {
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
const PortalEmails = dynamic(() => import("./portal/PortalEmails"), {
  ssr: false,
  loading: LazyProgressFallback,
});
const PortalMessages = dynamic(() => import("./portal/PortalMessages"), {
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

const HOME: PortalPlace = { page: "home" };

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
  switchTo,
  onOrganizationCreated,
}: {
  place: PortalPlace;
  back: () => void;
  switchTo: (place: PortalPlace) => void;
  onOrganizationCreated: (organization: Organization) => void;
}) {
  const [handledAlert, setHandledAlert] = useState<string | null>(null);
  switch (place.page) {
    case "home":
      return <PortalHome />;
    case "organizations":
      return <PortalOrganizations view={place.view} />;
    case "organization":
      return (
        <ByOrganization
          all={false}
          orgId={place.orgId}
          onChange={(orgId) => orgId && switchTo({ ...place, orgId })}
        >
          <PortalOrganization key={place.orgId} orgId={place.orgId} tab={place.tab} />
        </ByOrganization>
      );
    case "past-organization":
      return <PastOrganization key={place.orgId} orgId={place.orgId} />;
    case "new-organization":
      return <OrganizationSetupWizard onCreated={onOrganizationCreated} onCancel={back} />;
    case "people":
      return <PortalPeople view={place.view} orgId={place.orgId} group={place.group} />;
    case "person":
      return (
        <GridmasterPersonView
          key={place.target.kind === "user" ? place.target.userId : place.target.employeeId}
          target={place.target}
          tab={place.tab}
          orgId={place.orgId}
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
    case "emails":
      return <PortalEmails place={place} />;
    case "messages":
      return <PortalMessages />;
    case "activity":
    case "sessions":
    case "access":
    case "compliance":
      return <PortalSecurity place={place} />;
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

/** A list fills the window; a page read top to bottom keeps a readable width. */
const WIDE_PAGES = new Set<PortalPlace["page"]>([
  "home",
  "organizations",
  "people",
  "billing",
  "emails",
  "messages",
  "activity",
  "sessions",
  "access",
  "compliance",
  "platform",
  "team",
  "organization",
  "person",
]);

/** The menu item to light. Billing opens organizations from its own list. */
function menuAreaOf(place: PortalPlace, access: PlatformAccess): PortalArea | null {
  const area = areaOf(place);
  if (area === null || canOpenArea(access, area)) return area;
  return place.page === "organization" && canOpenArea(access, "billing") ? "billing" : null;
}

function Portal({ access, onSignOut }: { access: PlatformAccess; onSignOut: () => void }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const confirmLeave = useConfirmLeave();
  const address = usePortalAddress();
  const { push, replace, back } = address;
  const place = address.place ?? HOME;
  const found = address.place !== null && canOpenPlace(access, address.place);
  const [term, setTerm] = useState("");
  const [folded, setFolded] = useRememberedFold("gridmaster-menu");
  const phone = useIsMobile();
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

  useGridmasterRealtimeInvalidation({ enabled: isGridmasterAccess(access), queryClient });

  // A page opens at its top; a tab, a view or an organization inside it stays where it is.
  const opened = JSON.stringify({
    ...place,
    tab: undefined,
    view: undefined,
    group: undefined,
    orgId: place.page === "organization" ? place.orgId : undefined,
  });
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
    setTerm("");
  }, [opened]);

  const navigation = useMemo<PortalNavigation>(
    () => ({
      access,
      currentUserId: user?.id ?? null,
      can: (permission) => platformRoleCan(access, permission),
      go: (next) =>
        confirmLeave(() => {
          setTerm("");
          if (!samePlace(place, next)) push(next);
        }),
      switchTo: (next) => confirmLeave(() => replace(next)),
      back: () => confirmLeave(() => back({ page: menuAreaOf(place, access) ?? "home" })),
    }),
    [access, user?.id, confirmLeave, place, push, replace, back],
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
    replace({ page: "organization", orgId: organization.id });
  }

  const canSearch = navigation.can("organizations.lookup") || navigation.can("people.lookup");
  const searching = canSearch && term.trim().length >= MIN_FIND_LENGTH;
  const menu = {
    place,
    area: searching || !found ? null : menuAreaOf(place, access),
    onSignOut,
    search: canSearch ? <FindBox value={term} onChange={setTerm} label="Search" /> : undefined,
  };

  return (
    <PortalNavigationProvider value={navigation}>
      <div className="flex h-[calc(100dvh-var(--dg-app-shell-header-height,0px))] overflow-hidden bg-[var(--dg-color-bg)] max-md:flex-col">
        {phone ? (
          <PortalTopBar {...menu} />
        ) : (
          <PortalSidebar {...menu} folded={folded} onFold={setFolded} />
        )}
        <main
          ref={mainRef}
          aria-label="Gridmaster content"
          className="dg-own-scroll min-h-0 min-w-0 flex-1 overflow-y-auto px-[var(--dg-page-gutter)] py-4 md:px-6 md:py-5"
        >
          <div
            className={cn(
              "w-full",
              WIDE_PAGES.has(place.page) || searching ? "max-w-[1600px]" : "max-w-[960px]",
            )}
          >
            {searching ? (
              <div className="flex flex-col gap-[18px]">
                <PortalHeading title="Results" />
                <FindResults term={term} />
              </div>
            ) : null}
            {/* Kept mounted under the results, so nothing typed there is lost. */}
            <div hidden={searching}>
              {found ? (
                <Page
                  place={place}
                  back={navigation.back}
                  switchTo={navigation.switchTo}
                  onOrganizationCreated={handleOrganizationCreated}
                />
              ) : (
                <EmptyState
                  title="This page isn't available"
                  description="The address is wrong, or your role doesn't include this page."
                  action={
                    <Button className="dg-btn dg-btn-secondary" onClick={() => navigation.go(HOME)}>
                      Go to Home
                    </Button>
                  }
                />
              )}
            </div>
          </div>
        </main>
      </div>
    </PortalNavigationProvider>
  );
}

/** The portal, drawn for the roles the signed-in person holds. */
export default function GridmasterPortal() {
  const { teamAccess, isLoading } = usePermissions();
  const { signOut } = useLogout();
  const [signingOut, setSigningOut] = useState(false);

  if (isLoading || signingOut) {
    return (
      <div className="min-h-[calc(100dvh-var(--dg-app-shell-header-height,0px))] bg-[var(--dg-color-bg)]">
        <ProgressBar loading />
      </div>
    );
  }
  if (!teamAccess || portalAreaGroups(teamAccess).length === 0) {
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
      key={teamAccess.join()}
      access={teamAccess}
      onSignOut={() => {
        // /goodbye does the teardown, so this stays until the page leaves.
        setSigningOut(true);
        signOut();
      }}
    />
  );
}
