"use client";

import { opensPortal } from "@/features/gridmaster/team";
import { useCallback, useEffect, useMemo } from "react";
import { useOrganizationConfigGuard } from "@/hooks/useOrganizationConfigGuard";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import ProgressBar from "@/components/ProgressBar";
import { ProtectedRoute } from "@/components/RouteGuards";
import SetupGuard from "@/components/SetupGuard";
import { useOrganizationData, useEmployees, usePermissions } from "@/hooks";
import OrganizationBootstrapRecovery from "@/components/onboarding/OrganizationBootstrapRecovery";
import { DashboardLoadingScreen } from "@/components/dashboard/DashboardLoading";
import { awayReturnDate } from "@/components/schedule-grid/awayRuns";
import { queryKeys } from "@/lib/query-keys";

// Loaded apart from the page so its download can start during sign-in (see
// preloadDashboardView) instead of after this route's payload arrives.
const DashboardView = dynamic(() => import("@/components/dashboard/DashboardView"), {
  loading: () => <DashboardLoadingScreen />,
});

const GridmasterPortal = dynamic(() => import("@/components/gridmaster/GridmasterPortal"), {
  loading: () => null,
});

function DashboardContent() {
  const router = useRouter();
  const perms = usePermissions();
  // Management-only, non-admin accounts (management department access, no
  // scheduled focus area) only get Schedule + People — mirrors the nav
  // gating in Header.tsx. Bounce them off Dashboard entirely rather than
  // just hiding the nav link.
  const isManagementOnlyUser =
    !perms.isLoading && perms.role === "user" && perms.isManagementUser && !perms.isOnSchedule;

  useEffect(() => {
    if (isManagementOnlyUser) {
      router.replace("/schedule");
    }
  }, [isManagementOnlyUser, router]);

  const {
    org,
    focusAreas,
    assignments: assignments,
    allAssignmentDefinitions,
    shiftCategories,
    jobs,
    coverageRequirements,
    assignmentLabelMap: assignmentLabelMap,
    assignmentNameMap,
    absenceTypeMap,
    absenceTypes,
    certifications,
    orgRoles,
    departments,
    indicatorTypes,
    loading: refLoading,
    loadError,
    bootstrapRetryable,
    activeEmployeeCount,
  } = useOrganizationData();
  const queryClient = useQueryClient();
  const retryOrganizationBootstrap = useCallback(async () => {
    await queryClient.resetQueries({ queryKey: queryKeys.org.bootstrap() });
  }, [queryClient]);
  const {
    employees: activeEmployees,
    inactiveEmployees,
    loading: empLoading,
  } = useEmployees(perms.orgId ?? org?.id ?? null);
  // Someone Away with a return date is on the schedule again from it.
  const employees = useMemo(
    () => [
      ...activeEmployees,
      ...inactiveEmployees.filter((employee) => awayReturnDate(employee) !== null),
    ],
    [activeEmployees, inactiveEmployees],
  );

  const isLoading = refLoading || empLoading || perms.isLoading;
  // Settings that leave staff with no section reload once, then show the
  // recovery screen rather than a dashboard of unnamed shifts.
  const configGuardInput = useMemo(
    () =>
      isLoading || !org
        ? null
        : {
            employees,
            focusAreas,
            departments,
            assignments: allAssignmentDefinitions,
            serverActiveStaffCount: activeEmployeeCount,
          },
    [
      isLoading,
      org,
      employees,
      focusAreas,
      departments,
      allAssignmentDefinitions,
      activeEmployeeCount,
    ],
  );
  const configGuard = useOrganizationConfigGuard(configGuardInput);

  const assignmentById = useMemo(() => {
    const map = new Map<number, (typeof assignments)[number]>();
    for (const preset of assignments) map.set(preset.id, preset);
    return map;
  }, [assignments]);

  if (isManagementOnlyUser) {
    return <ProgressBar loading />;
  }

  if (loadError && !org) {
    return (
      <OrganizationBootstrapRecovery
        automaticallyRetry={bootstrapRetryable}
        onRetry={retryOrganizationBootstrap}
      />
    );
  }
  if (configGuard.failed) {
    return <OrganizationBootstrapRecovery automaticallyRetry={false} onRetry={configGuard.retry} />;
  }

  return (
    <>
      <ProgressBar loading={isLoading} />
      {isLoading ? <DashboardLoadingScreen /> : null}

      {!isLoading && org && (
        <DashboardView
          org={org}
          focusAreas={focusAreas}
          assignments={assignments}
          allAssignmentDefinitions={allAssignmentDefinitions}
          shiftCategories={shiftCategories}
          jobs={jobs}
          coverageRequirements={coverageRequirements}
          assignmentLabelMap={assignmentLabelMap}
          assignmentNameMap={assignmentNameMap}
          assignmentById={assignmentById}
          absenceTypeMap={absenceTypeMap}
          absenceTypes={absenceTypes}
          certifications={certifications}
          orgRoles={orgRoles}
          departments={departments}
          employees={employees}
          permissions={perms}
          indicatorTypes={indicatorTypes}
        />
      )}
    </>
  );
}

export default function DashboardPageContent() {
  const { isGridmaster, teamAccess, isImpersonating, isLoading } = usePermissions();

  if (isLoading) {
    return <ProgressBar loading />;
  }

  // The team also sees its portal from the default post-login route, unless it
  // has an organization open.
  if (opensPortal({ isGridmaster, isImpersonating, teamAccess })) {
    return <GridmasterPortal />;
  }

  return (
    <ProtectedRoute>
      <SetupGuard>
        <DashboardContent />
      </SetupGuard>
    </ProtectedRoute>
  );
}
