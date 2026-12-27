"use client";
import { ChevronDown, CircleHelp, Compass, User, LogOut } from "lucide-react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { DubGridLockup, DubGridLogo } from "@/components/Logo";
import { Button } from "@/components/Button";
import { getPendingPath, subscribeTopProgress } from "@/lib/top-progress";
import {
  DashboardIcon,
  ScheduleIcon,
  PeopleIcon,
  ReportsIcon,
  SettingsIcon,
  type NavIconProps,
} from "@/components/icons/NavIcons";
import {
  useClientFeatureFlags,
  useLogout,
  usePermissions,
  setUserViewActive,
  useMediaQuery,
  MOBILE,
  TABLET,
  HEADER_NARROW,
  useSandboxSourceOrgId,
  useCanSeeBilling,
} from "@/hooks";
import { useAuth } from "@/components/AuthProvider";
import { fetchAccountIdentity } from "@/features/account/client";
import { organizationBillingQueryOptions } from "@/features/billing/queries";
import { billingToneColors, describeHeaderBillingNotice } from "@/features/billing/trial-status";
import MobileNavSheet from "@/components/MobileNavSheet";
import { canSeeAllOpenShifts } from "@/lib/open-shift-visibility";
import { isTeamAccount, teamAccessLabel } from "@/features/gridmaster/team";
import { queryKeys } from "@/lib/query-keys";
import { getAvatarInitials } from "@/lib/utils";
import { getAvatarTypography, getAvatarTone } from "@dubgrid/design-tokens";
import * as Sentry from "@/lib/sentry";
import NotificationBell from "@/components/NotificationBell";
import ThemeToggleButton from "@/components/ThemeToggleButton";
import { Hint, MaybeHint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import CreateSandboxDialog from "@/components/test-sandbox/CreateSandboxDialog";
import { LearnDubGridDialog } from "@/features/guides/LearnDubGridDialog";
import { useKnowsSandbox } from "@/features/guides/useKnowsSandbox";
import { guidesFor } from "@/features/guides/guides";
import { preloadPictures } from "@/features/guides/GuidePictures";
import { openGuideList, useGuideState } from "@/features/guides/guide-store";
import ConfirmDialog from "@/components/ConfirmDialog";
import { exitSandbox } from "@/features/account/client";
import {
  getOrganizationBootstrapQueryPolicy,
  type OrganizationBootstrap,
} from "@/features/organization/client/api";

type NavIconComponent = React.ComponentType<NavIconProps>;

const NAV_ITEMS: { id: string; href: string; label: string; Icon: NavIconComponent }[] = [
  { id: "dashboard", href: "/dashboard", label: "Dashboard", Icon: DashboardIcon },
  { id: "schedule", href: "/schedule", label: "Schedule", Icon: ScheduleIcon },
  { id: "people", href: "/people", label: "People", Icon: PeopleIcon },
  { id: "reports", href: "/reports", label: "Reports", Icon: ReportsIcon },
  { id: "settings", href: "/settings", label: "Settings", Icon: SettingsIcon },
];

const ROLE_LABELS: Record<string, string> = {
  gridmaster: "Gridmaster",
  super_admin: "Super Admin",
  admin: "Admin",
  scheduler: "Scheduler",
  supervisor: "Supervisor",
  user: "User",
};

function HeaderBillingNotice({ orgId, compact = false }: { orgId: string; compact?: boolean }) {
  const billingQuery = useQuery(organizationBillingQueryOptions(orgId));
  const notice = billingQuery.data ? describeHeaderBillingNotice(billingQuery.data) : null;

  if (!notice) return null;

  const colors = billingToneColors(notice.tone);

  return (
    <Link
      href="/settings?section=org-billing"
      aria-label={notice.ariaLabel}
      title={notice.ariaLabel}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minHeight: compact ? 28 : 30,
        maxWidth: compact ? 112 : undefined,
        padding: compact ? "0 8px" : "0 10px",
        borderRadius: "9999px",
        border: `1px solid ${colors.border}`,
        background: colors.bg,
        color: colors.text,
        fontSize: "var(--dg-fs-caption)",
        fontWeight: 600,
        lineHeight: 1.3,
        textDecoration: "none",
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
      }}
    >
      {compact ? notice.compactLabel : notice.label}
    </Link>
  );
}

const renderDrawerIcon = (id: string): React.ReactNode => {
  const item = NAV_ITEMS.find((i) => i.id === id);
  if (!item) return <span />;
  const Icon = item.Icon;
  return <Icon size={22} />;
};

/* ── Hamburger Icon ──────────────────────────────────────── */
function HamburgerIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="var(--dg-color-text-primary)"
      strokeWidth="1.8"
      strokeLinecap="round"
      style={{ transition: "transform var(--dg-duration-fast) ease" }}
    >
      {open ? (
        <>
          <line x1="4" y1="4" x2="16" y2="16" />
          <line x1="16" y1="4" x2="4" y2="16" />
        </>
      ) : (
        <>
          <line x1="3" y1="5" x2="17" y2="5" />
          <line x1="3" y1="10" x2="17" y2="10" />
          <line x1="3" y1="15" x2="17" y2="15" />
        </>
      )}
    </svg>
  );
}

/* ── Header ──────────────────────────────────────────────── */
interface HeaderProps {
  orgName?: string;
}

export default function Header({ orgName }: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { signOut } = useLogout();
  const {
    orgId,
    isGridmaster,
    teamAccess,
    inSample,
    role,
    canViewSchedule,
    canEditShifts,
    canApproveShiftRequests,
    canPublishSchedule,
    canViewStaff,
    canViewEmployeeDetails,
    canManageEmployees,
    canAccessSettings,
    canViewReports,
    isSuperAdmin,
    isImpersonating,
    isUserViewActive,
    actualLevel,
    isOnSchedule,
    ownAvatarColor,
    isManagementUser,
    isLoading: permsLoading,
  } = usePermissions();
  const onTeam = isTeamAccount({ isGridmaster, teamAccess });
  const queryClient = useQueryClient();
  // Reaching for the tab starts its grid, so the click usually finds it ready.
  const primeSchedule = () => {
    if (permsLoading || pathname === "/schedule") return;
    void import("@/app/(app)/schedule/_lib/schedule-arrival")
      .then(({ loadScheduleArrival }) =>
        loadScheduleArrival(queryClient, {
          orgId,
          canEditShifts,
          initialDate: null,
          isDay: false,
        }),
      )
      .catch(() => undefined);
  };
  // In a sandbox, permissions name the sandbox copy, whose billing is not real
  // and which /api/billing refuses (it reads the source organization only).
  const sandboxSourceOrgId = useSandboxSourceOrgId();
  const billingOrgId = sandboxSourceOrgId ?? orgId;
  // Management-only, non-admin accounts (management department access, no
  // scheduled focus area) only get Schedule + People — see DashboardPageContent
  // for the matching redirect if they land on /dashboard directly.
  const isManagementOnlyUser = role === "user" && isManagementUser && !isOnSchedule;
  const { listOpen: guideListOpen, missingLessons } = useGuideState();
  const isMobile = useMediaQuery(MOBILE);
  const isTablet = useMediaQuery(TABLET);
  // Wider than the tablet compaction (which the trial badge already survives
  // via its own `compact` prop) but still not enough room for the full row —
  // most visibly at 125%+ browser zoom on an ordinary desktop width. The
  // badge is the one element here that's least costly to drop entirely.
  const isHeaderNarrow = useMediaQuery(HEADER_NARROW);
  const featureFlags = useClientFeatureFlags();

  // The bell opens a preview of the inbox; on the inbox itself it is noise.
  const onAlertsPage = pathname.startsWith("/alerts");

  // Match each top-nav route explicitly. Routes like /profile and
  // /alerts aren't top-nav items and should leave every tab
  // un-highlighted — don't fall through to "schedule".
  // The tab follows the click, not the page: the one being opened is marked
  // while the page before it is still on screen.
  const pendingPath = useSyncExternalStore(subscribeTopProgress, getPendingPath, () => null);
  const activeTab =
    NAV_ITEMS.find((item) => (pendingPath ?? pathname).startsWith(item.href))?.id ?? "";

  const visibleNavItems = NAV_ITEMS.filter((item) => {
    // A team account has no organization of their own: on /profile the org tabs
    // would lead nowhere. They get the portal button instead. Impersonation
    // keeps the tabs, since that is the org view being inspected.
    if (onTeam && !isImpersonating) return false;
    if (item.id === "dashboard") return !isManagementOnlyUser;
    if (item.id === "schedule") return true;
    if (item.id === "people") return canViewStaff;
    if (item.id === "reports") {
      return featureFlags.reports && !isUserViewActive && (isSuperAdmin || canViewReports);
    }
    if (item.id === "settings") {
      return isGridmaster || isSuperAdmin || (role === "admin" && canAccessSettings);
    }
    return false;
  });

  const { user: authUser } = useAuth();
  const { resolvedTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [userName, setUserName] = useState<string | null>(null);
  const [sandboxDialogOpen, setSandboxDialogOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [exitingForLogout, setExitingForLogout] = useState(false);
  useEffect(() => {
    if (menuOpen) preloadPictures();
  }, [menuOpen]);
  const menuRef = useRef<HTMLDivElement>(null);
  const accountTriggerRef = useRef<HTMLButtonElement>(null);

  const sandboxBootstrapQuery = useQuery<OrganizationBootstrap>({
    queryKey: queryKeys.org.bootstrap(),
    ...getOrganizationBootstrapQueryPolicy(),
    enabled: Boolean(authUser),
  });
  const isInSandbox = sandboxBootstrapQuery.data?.org?.workspaceKind === "sandbox";
  // A team account has no organization, so there is nothing of theirs to copy or tour.
  const ownsNoOrganization = onTeam && !isImpersonating && !isInSandbox;
  const canOpenSandbox =
    Boolean(authUser) &&
    !ownsNoOrganization &&
    !isImpersonating &&
    !isUserViewActive &&
    !isInSandbox;
  // Read as the menu opens, so choosing Practice Mode waits for nothing.
  const { knowsSandbox, isLoading: isCheckingSandbox } = useKnowsSandbox(
    orgId,
    canOpenSandbox && (menuOpen || sandboxDialogOpen),
  );
  // Settings can hide the shifts short of staff, which leaves none to pick up.
  const seesShortShifts =
    sandboxBootstrapQuery.data?.org?.openShiftVisibility?.coverageGap !== "hidden" ||
    canSeeAllOpenShifts({ isSuperAdmin, canManageEmployees, canEditShifts });
  const opens = (page: string) => visibleNavItems.some(({ id }) => id === page);
  const learnTopics =
    isImpersonating || ownsNoOrganization
      ? []
      : guidesFor({
          canViewSchedule,
          canEditShifts,
          canApproveShiftRequests,
          canPublishSchedule,
          isOnSchedule,
          canViewStaff,
          canViewEmployeeDetails,
          canManageEmployees,
          canOpenDashboard: opens("dashboard"),
          canOpenReports: opens("reports"),
          canOpenSettings: opens("settings"),
          canOpenSandbox: canOpenSandbox || isInSandbox,
          isInSandbox,
          isPhone: isMobile,
          hiddenLessons: seesShortShifts ? missingLessons : [...missingLessons, "pick-up-shift"],
        });

  // Hydrate cached name from sessionStorage after mount
  useEffect(() => {
    const cached = sessionStorage.getItem("dg_user_name");
    if (cached) setUserName(cached);
  }, []);

  // NOTE: drawer is NOT auto-closed on route change — the drill-down
  // navigation needs the sheet to stay open while switching pages.

  // Keyed on the user id rather than the user object, which every token
  // refresh replaces; the effect used to refetch the identity each time.
  const authUserId = authUser?.id ?? null;
  const emailName = authUser?.email?.split("@")[0] || null;
  const identityQuery = useQuery({
    queryKey: queryKeys.account.identity(authUserId ?? "anon"),
    queryFn: fetchAccountIdentity,
    enabled: Boolean(authUserId),
    staleTime: 5 * 60_000,
  });
  const identity = identityQuery.data;
  const identityFailed = identityQuery.isError;

  useEffect(() => {
    if (identity) {
      const name = identity.displayName || emailName;
      setUserName(name);
      if (name) sessionStorage.setItem("dg_user_name", name);
    } else if (identityFailed) {
      setUserName(emailName);
    }
  }, [identity, identityFailed, emailName]);

  useEffect(() => {
    if (!menuOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [menuOpen]);

  const displayName = userName || "Account";
  const initials = getAvatarInitials(userName, "?");
  // Your stored color in this organization, the one your team sees on People
  // and in presence; the auth user id seeds it when you have no staff row.
  const avatarSeed = authUser?.id ?? "";
  const avatarTone = getAvatarTone(avatarSeed, resolvedTheme === "dark", ownAvatarColor);
  const roleLabel = teamAccess?.length
    ? teamAccessLabel(teamAccess)
    : (ROLE_LABELS[role] ?? "User");
  const canSeeBilling = useCanSeeBilling(isSuperAdmin && !inSample);
  const canShowBillingNotice =
    Boolean(orgId) && !isUserViewActive && !isImpersonating && (canSeeBilling || isGridmaster);

  const handleSignOut = useCallback(() => {
    // Always confirm before signing out — in the test sandbox the confirmation
    // also warns that it permanently discards the sandbox.
    setLogoutConfirmOpen(true);
  }, []);

  const handleConfirmSignOut = useCallback(() => {
    // signOut() hard-navigates to /goodbye?scope=local; the destination owns
    // the actual session teardown. No teardown happens here, so there's no
    // race with ProtectedRoute, no Supabase auth-lock contention, no need to
    // pre-clear view-as-user.
    signOut();
  }, [signOut]);

  const handleExitAndSignOut = useCallback(async () => {
    setExitingForLogout(true);
    try {
      // Destroy the sandbox before tearing down the session — afterwards the
      // request would be unauthenticated. If it fails we still sign out; the
      // next login wipes any leftover sandbox as a backstop.
      await exitSandbox();
    } catch (err) {
      Sentry.captureException(err);
    }
    signOut();
  }, [signOut]);

  const sandboxDialog =
    sandboxDialogOpen && !isCheckingSandbox ? (
      <CreateSandboxDialog
        orgId={orgId}
        enterNow={knowsSandbox}
        onClose={() => setSandboxDialogOpen(false)}
      />
    ) : null;

  const learnDialog =
    guideListOpen && learnTopics.length > 0 ? (
      <LearnDubGridDialog
        topics={learnTopics}
        orgId={orgId}
        isInSandbox={isInSandbox}
        canEdit={canEditShifts}
      />
    ) : null;

  const logoutConfirmDialog = logoutConfirmOpen ? (
    isInSandbox ? (
      <ConfirmDialog
        icon={LogOut}
        returnFocus={accountTriggerRef}
        title="Sign out and exit Practice Mode?"
        message="Your practice changes are deleted."
        confirmLabel="Sign out"
        cancelLabel="Cancel"
        variant="danger"
        isLoading={exitingForLogout}
        onConfirm={handleExitAndSignOut}
        onCancel={() => setLogoutConfirmOpen(false)}
      />
    ) : (
      <ConfirmDialog
        icon={LogOut}
        returnFocus={accountTriggerRef}
        title="Sign out"
        message="You'll be signed out on this device."
        confirmLabel="Sign out"
        cancelLabel="Cancel"
        variant="info"
        onConfirm={handleConfirmSignOut}
        onCancel={() => setLogoutConfirmOpen(false)}
      />
    )
  ) : null;

  /* ── Mobile Header ─────────────────────────────────────── */
  if (isMobile) {
    return (
      <>
        {sandboxDialog}
        {learnDialog}
        {logoutConfirmDialog}
        <div
          style={{
            background: "var(--dg-color-surface)",
            padding: "0 var(--dg-page-gutter)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            height: 56,
            borderBottom: "1px solid var(--dg-color-border)",
          }}
        >
          {/* Logo + Org Name */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
            <DubGridLogo size={36} />
            {orgName && (
              <>
                <span
                  style={{
                    color: "var(--dg-color-border)",
                    fontSize: "var(--dg-fs-body)",
                    userSelect: "none",
                    flexShrink: 0,
                  }}
                >
                  |
                </span>
                <MaybeHint content={orgName} side="bottom">
                  <span
                    style={{
                      color: "var(--dg-color-text-muted)",
                      fontSize: "var(--dg-fs-label)",
                      fontWeight: 500,
                      whiteSpace: "nowrap",
                      overflowX: "clip",
                      textOverflow: "ellipsis",
                      minWidth: 0,
                    }}
                  >
                    {orgName}
                  </span>
                </MaybeHint>
              </>
            )}
          </div>

          {canShowBillingNotice && billingOrgId && (
            <HeaderBillingNotice orgId={billingOrgId} compact />
          )}

          <ThemeToggleButton appearance="header" />

          {/* Hamburger */}
          <Button
            onClick={() => setDrawerOpen((o) => !o)}
            ref={accountTriggerRef}
            aria-label={drawerOpen ? "Close menu" : "Open menu"}
            aria-expanded={drawerOpen}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 40,
              height: 40,
              background: "transparent",
              border: "none",
              borderRadius: "var(--dg-btn-radius)",
              cursor: "pointer",
              padding: 0,
              flexShrink: 0,
            }}
          >
            <HamburgerIcon open={drawerOpen} />
          </Button>
        </div>

        <MobileNavSheet
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          mainNavItems={visibleNavItems.map((item) => ({
            id: item.id,
            href: item.href,
            label: item.label,
            icon: renderDrawerIcon(item.id),
          }))}
          activeTab={activeTab}
          isGridmaster={onTeam}
          displayName={displayName}
          initials={initials}
          avatarTone={avatarTone}
          roleLabel={roleLabel}
          onSignOut={handleSignOut}
          isUserViewActive={isUserViewActive}
          actualLevel={actualLevel}
          isImpersonating={isImpersonating}
          onToggleUserView={() => setUserViewActive(!isUserViewActive)}
        />
      </>
    );
  }

  /* ── Desktop / Tablet Header ───────────────────────────── */
  return (
    <>
      {sandboxDialog}
      {learnDialog}
      {logoutConfirmDialog}
      <div
        className="dg-app-header-desktop"
        style={{
          background: "var(--dg-color-surface)",
          display: "flex",
          height: 56,
          borderBottom: "1px solid var(--dg-color-border)",
        }}
      >
        <div
          style={{
            // The logo sits on the canonical page gutter on every route, with no
            // per-route exceptions — every page's left content edge uses the same
            // token, so the logo never shifts as you navigate.
            paddingLeft: "var(--dg-page-gutter)",
            paddingRight: "var(--dg-page-gutter)",
            display: "flex",
            flex: 1,
            minWidth: 0,
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          {/* Logo + Org Anchor */}
          <div
            style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flexShrink: 0 }}
          >
            {isTablet ? (
              <DubGridLogo size={40} />
            ) : (
              <DubGridLockup fontSize={24} color="var(--dg-color-text-primary)" />
            )}
            {orgName && (
              <>
                <span
                  style={{
                    color: "var(--dg-color-border)",
                    fontSize: "var(--dg-fs-title)",
                    userSelect: "none",
                  }}
                >
                  |
                </span>
                <MaybeHint content={orgName} side="bottom">
                  <span
                    style={{
                      color: "var(--dg-color-text-muted)",
                      fontSize: "var(--dg-fs-label)",
                      fontWeight: 500,
                      whiteSpace: "nowrap",
                      minWidth: 0,
                      overflowX: "clip",
                      textOverflow: "ellipsis",
                      // The width a centered nav leaves on this side, so a long name shows whole.
                      maxWidth: isTablet ? 112 : "clamp(200px, 50vw - 500px, 420px)",
                    }}
                  >
                    {orgName}
                  </span>
                </MaybeHint>
              </>
            )}
          </div>

          {/* Nav Tabs */}
          <div
            style={{
              display: "flex",
              gap: isTablet ? 2 : 4,
              alignItems: "center",
              flex: 1,
              justifyContent: "center",
            }}
          >
            {visibleNavItems.map((item) => {
              const active = activeTab === item.id;
              const Icon = item.Icon;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className={`dg-nav-tab${active ? " active" : ""}`}
                  aria-current={active ? "page" : undefined}
                  style={{ paddingInline: isTablet ? 8 : 14 }}
                  onPointerEnter={item.id === "schedule" ? primeSchedule : undefined}
                  onFocus={item.id === "schedule" ? primeSchedule : undefined}
                >
                  {/* Tablet widths keep the words and drop the icons, so the
                      bar fits without pushing the account button off the edge. */}
                  {isTablet ? null : <Icon size={16} />}
                  {item.label}
                </Link>
              );
            })}

            {onTeam && (
              <Button
                onClick={() => router.push("/gridmaster")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  background: "transparent",
                  border: "1px solid var(--dg-color-border)",
                  color: "var(--dg-type-navigation-color)",
                  borderRadius: "var(--dg-btn-radius)",
                  padding: "5px 14px",
                  fontSize: "var(--dg-type-navigation-size)",
                  cursor: "pointer",
                  fontWeight: "var(--dg-type-navigation-weight)",
                  letterSpacing: "var(--dg-type-navigation-letter-spacing)",
                  marginLeft: 8,
                  fontFamily: "inherit",
                  transition:
                    "background var(--dg-duration-fast) ease, border-color var(--dg-duration-fast) ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "var(--dg-color-bg-secondary)";
                  e.currentTarget.style.borderColor = "var(--dg-color-border)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "transparent";
                  e.currentTarget.style.borderColor = "var(--dg-color-border)";
                }}
              >
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
                Gridmaster
              </Button>
            )}
          </div>

          {/* Billing notice, theme, alerts */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {canShowBillingNotice && billingOrgId && !isHeaderNarrow && (
              <HeaderBillingNotice orgId={billingOrgId} compact={isTablet} />
            )}
            <ThemeToggleButton appearance="header" />
            {!onTeam && <NotificationBell hidden={onAlertsPage} />}
          </div>
          <div ref={menuRef} style={{ position: "relative", flexShrink: 0 }}>
            {/* Narrow headers show only the initials and a long name or role
                cuts off, so the hint always names both. */}
            <Hint content={hint(`${displayName}, ${roleLabel}`)} side="bottom">
              <Button
                onClick={() => setMenuOpen((o) => !o)}
                ref={accountTriggerRef}
                onPointerEnter={preloadPictures}
                aria-label="Account menu"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  background: menuOpen ? "var(--dg-color-bg-secondary)" : "transparent",
                  border: "1px solid " + (menuOpen ? "var(--dg-color-border)" : "transparent"),
                  borderRadius: "var(--dg-btn-radius)",
                  // At 125% zoom a normal desktop becomes the narrow-header
                  // layout. Match the billing-notice compaction above so the
                  // account text cannot force a horizontal page overflow.
                  padding: isTablet || isHeaderNarrow ? 4 : "4px 8px 4px 4px",
                  minHeight: 44,
                  cursor: "pointer",
                  fontFamily: "inherit",
                  transition:
                    "background var(--dg-duration-fast) ease, border-color var(--dg-duration-fast) ease",
                }}
                onMouseEnter={(e) => {
                  if (!menuOpen) {
                    e.currentTarget.style.background = "var(--dg-color-bg-secondary)";
                    e.currentTarget.style.borderColor = "var(--dg-color-border)";
                  }
                }}
                onMouseLeave={(e) => {
                  if (!menuOpen) {
                    e.currentTarget.style.background = "transparent";
                    e.currentTarget.style.borderColor = "transparent";
                  }
                }}
              >
                <div
                  style={{
                    ...getAvatarTypography(28),
                    width: 28,
                    height: 28,
                    boxSizing: "border-box",
                    borderRadius: "50%",
                    background: avatarTone.background,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: avatarTone.textColor,
                    flexShrink: 0,
                  }}
                >
                  {initials}
                </div>
                {!isTablet && (
                  // Hidden by CSS at the narrow-header width, not by the hook, so it
                  // goes in the same frame as a resize instead of a render later.
                  <span className="dg-header-account-detail">
                    <div
                      style={{ textAlign: "left", maxWidth: "clamp(120px, 50vw - 480px, 320px)" }}
                    >
                      <div
                        style={{
                          fontSize: "var(--dg-fs-caption)",
                          fontWeight: 600,
                          color: "var(--dg-color-text-primary)",
                          lineHeight: 1.2,
                          minWidth: 0,
                          overflowX: "clip",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {displayName}
                      </div>
                      <div
                        style={{
                          fontSize: "var(--dg-fs-footnote)",
                          color: "var(--dg-color-text-muted)",
                          lineHeight: 1.2,
                          minWidth: 0,
                          overflowX: "clip",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {roleLabel}
                      </div>
                    </div>
                    <ChevronDown
                      size={12}
                      strokeWidth={2.5}
                      color="var(--dg-color-text-muted)"
                      style={{
                        flexShrink: 0,
                        transition: "transform var(--dg-duration-fast) ease",
                        transform: menuOpen ? "rotate(180deg)" : "rotate(0deg)",
                      }}
                    />
                  </span>
                )}
              </Button>
            </Hint>

            {menuOpen && (
              <div
                className="dg-menu dg-profile-menu"
                style={{
                  position: "absolute",
                  top: "calc(100% + 6px)",
                  right: 0,
                  zIndex: 200,
                }}
              >
                <Button
                  className="dg-menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    router.push("/profile");
                  }}
                >
                  <User size={13} />
                  Profile
                </Button>
                <div className="dg-menu-divider" />
                <Button
                  className="dg-menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    router.push("/help");
                  }}
                >
                  <CircleHelp size={13} />
                  Help
                </Button>
                {learnTopics.length > 0 && (
                  <Button
                    className="dg-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      openGuideList();
                    }}
                  >
                    <Compass size={13} />
                    Learn DubGrid
                  </Button>
                )}
                {canOpenSandbox && (
                  <Button
                    type="button"
                    className="dg-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setSandboxDialogOpen(true);
                    }}
                  >
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <line x1="9" y1="3" x2="15" y2="3" />
                      <path d="M10 3v6.5L4.5 18a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 9.5V3" />
                      <line x1="7" y1="14" x2="17" y2="14" />
                    </svg>
                    Practice Mode
                  </Button>
                )}
                {actualLevel >= 2 && !isImpersonating && (
                  <>
                    <div className="dg-menu-divider" />
                    <Button
                      className="dg-menu-item"
                      onClick={() => {
                        setMenuOpen(false);
                        setUserViewActive(!isUserViewActive);
                      }}
                    >
                      <svg
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                      {isUserViewActive ? "Exit User view" : "View as a User"}
                    </Button>
                  </>
                )}
                <div className="dg-menu-divider" />
                <Button
                  className="dg-menu-item dg-menu-item--danger"
                  onClick={() => {
                    setMenuOpen(false);
                    handleSignOut();
                  }}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                  Sign out
                </Button>
              </div>
            )}
          </div>
        </div>
        <span className="dg-header-gutter" aria-hidden />
      </div>
    </>
  );
}
