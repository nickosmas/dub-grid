"use client";

import { useCallback, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import SettingsPage from "@/components/settings/SettingsPage";
import dynamic from "next/dynamic";
import { SettingsPageSkeleton } from "@/components/LoadingSkeletons";
import { useSkeletonGate } from "@/hooks/useSkeletonGate";
import { MOBILE, useMediaQuery } from "@/hooks/useMediaQuery";
import ProgressBar from "@/components/ProgressBar";
import { ProtectedRoute } from "@/components/RouteGuards";
import { fetchOrganizationBilling } from "@/features/billing/client";
import { queryKeys } from "@/lib/query-keys";
import { useOrganizationData, usePermissions } from "@/hooks";
import { hidesBilling } from "@/features/gridmaster/team";
import OrganizationBootstrapRecovery from "@/components/onboarding/OrganizationBootstrapRecovery";

// Shown only on the billing-locked screen. A static import here also put it in
// every Settings load, defeating SettingsPage's own lazy load (F-140).
const BillingSettings = dynamic(() => import("@/components/settings/BillingSettings"));
const DangerZone = dynamic(() => import("@/components/settings/DangerZone"));

function BillingRecoverySettings({ orgId, orgName }: { orgId: string; orgName: string }) {
  return (
    <div
      style={{
        fontFamily: "var(--font-sans)",
        background: "var(--dg-color-bg)",
        minHeight:
          "calc(100dvh - var(--dg-app-shell-header-height) - var(--dg-app-shell-notice-height))",
        color: "var(--dg-color-text-primary)",
      }}
    >
      <ProgressBar loading={false} />
      <main
        style={{
          width: "100%",
          maxWidth: 980,
          margin: "0 auto",
          padding: "32px var(--dg-page-gutter)",
        }}
      >
        <BillingSettings organization={{ id: orgId }} />
        {/* Leaving with your data is the way out of a locked organization (F-353). */}
        <div className="mt-6">
          <DangerZone organization={{ id: orgId, name: orgName }} />
        </div>
      </main>
    </div>
  );
}

function SettingsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    role,
    orgId,
    canManageOrg,
    canAccessSettings,
    isSuperAdmin,
    isGridmaster,
    isLoading: permissionsLoading,
    canManageOrgLabels,
    canViewOrgLabels,
    canManageFocusAreas,
    canViewFocusAreas,
    canManageScheduleDefinitions,
    canViewScheduleDefinitions,
    canManageIndicatorTypes,
    canViewIndicatorTypes,
    canManageOrgSettings,
    canManageCoverageRequirements,
    canViewCoverageRequirements,
    isImpersonating,
    viewerAccess,
    inSample,
  } = usePermissions();
  const billingHidden = inSample || hidesBilling({ isImpersonating, viewerAccess });
  const canViewSettingsPage =
    isGridmaster || isSuperAdmin || (role === "admin" && canAccessSettings);
  const isBillingRecoverySection = searchParams.get("section") === "org-billing";
  const shouldCheckBillingRecovery =
    !permissionsLoading &&
    !billingHidden &&
    isBillingRecoverySection &&
    isSuperAdmin &&
    !isGridmaster &&
    Boolean(orgId);
  const billingRecoveryQuery = useQuery({
    queryKey: queryKeys.org.billing(orgId!),
    queryFn: () => fetchOrganizationBilling(orgId!),
    enabled: shouldCheckBillingRecovery,
    staleTime: 30_000,
  });
  const isCheckingBillingRecovery = shouldCheckBillingRecovery && billingRecoveryQuery.isLoading;
  const billingRecoveryOrgId =
    billingRecoveryQuery.data?.billingAccess.isLocked === true ? orgId : null;
  const {
    org,
    focusAreas,
    absenceTypes,
    shiftCategories,
    jobs,
    indicatorTypes,
    certifications,
    orgRoles,
    departments,
    coverageRequirements,
    loading,
    loadError,
    bootstrapRetryable,
    setOrg,
    setFocusAreas,
    handleAbsenceTypesChange,
    setShiftCategories,
    setJobs,
    setIndicatorTypes,
    handleCertificationsChange,
    setOrgRoles,
    setDepartments,
    setCoverageRequirements,
  } = useOrganizationData({
    includeAssignmentDefinitionCompatibility: false,
    enabled: canViewSettingsPage && !isCheckingBillingRecovery && !billingRecoveryOrgId,
  });
  const isLoading = permissionsLoading || isCheckingBillingRecovery || loading || !org;
  const showSkeleton = useSkeletonGate(isLoading);
  const isMobile = useMediaQuery(MOBILE);
  const queryClient = useQueryClient();
  const retryOrganizationBootstrap = useCallback(async () => {
    await queryClient.resetQueries({ queryKey: queryKeys.org.bootstrap() });
  }, [queryClient]);

  useEffect(() => {
    if (!permissionsLoading && !canViewSettingsPage) {
      // Users without org-settings access get sent to their profile, where
      // account settings live.
      router.replace("/profile");
    }
  }, [canViewSettingsPage, permissionsLoading, router]);

  if (!permissionsLoading && !canViewSettingsPage) {
    return <ProgressBar loading />;
  }

  if (billingRecoveryOrgId) {
    return (
      <BillingRecoverySettings
        orgId={billingRecoveryOrgId}
        orgName={billingRecoveryQuery.data?.orgName ?? ""}
      />
    );
  }

  if (loadError && !org) {
    return (
      <OrganizationBootstrapRecovery
        automaticallyRetry={bootstrapRetryable}
        onRetry={retryOrganizationBootstrap}
      />
    );
  }

  return (
    <div
      style={{
        fontFamily: "var(--font-sans)",
        background: "var(--dg-color-bg)",
        minHeight:
          "calc(100dvh - var(--dg-app-shell-header-height) - var(--dg-app-shell-notice-height))",
        color: "var(--dg-color-text-primary)",
      }}
    >
      <ProgressBar loading={isLoading} />

      {isLoading || showSkeleton ? (
        <main aria-busy="true" aria-label="Loading settings">
          {showSkeleton ? <SettingsPageSkeleton withSidebar={!isMobile} /> : null}
        </main>
      ) : (
        <SettingsPage
          billingHidden={billingHidden}
          organization={org}
          focusAreas={focusAreas}
          shiftCategories={shiftCategories}
          jobs={jobs}
          indicatorTypes={indicatorTypes}
          certifications={certifications}
          orgRoles={orgRoles}
          departments={departments}
          onOrganizationSave={setOrg}
          onFocusAreasChange={setFocusAreas}
          onShiftCategoriesChange={setShiftCategories}
          onJobsChange={setJobs}
          onIndicatorTypesChange={setIndicatorTypes}
          onCertificationsChange={handleCertificationsChange}
          onOrgRolesChange={setOrgRoles}
          onDepartmentsChange={setDepartments}
          canManageOrg={canManageOrg}
          canAccessSettings={canAccessSettings}
          isSuperAdmin={isSuperAdmin}
          isGridmaster={isGridmaster}
          canManageOrgLabels={canManageOrgLabels}
          canViewOrgLabels={canViewOrgLabels}
          canManageFocusAreas={canManageFocusAreas}
          canViewFocusAreas={canViewFocusAreas}
          canManageScheduleDefinitions={canManageScheduleDefinitions}
          canViewScheduleDefinitions={canViewScheduleDefinitions}
          canManageIndicatorTypes={canManageIndicatorTypes}
          canViewIndicatorTypes={canViewIndicatorTypes}
          canManageOrgSettings={canManageOrgSettings}
          coverageRequirements={coverageRequirements}
          onCoverageRequirementsChange={setCoverageRequirements}
          canManageCoverageRequirements={canManageCoverageRequirements}
          canViewCoverageRequirements={canViewCoverageRequirements}
          absenceTypes={absenceTypes}
          onAbsenceTypesChange={handleAbsenceTypesChange}
        />
      )}
    </div>
  );
}

export default function SettingsRoute() {
  return (
    <ProtectedRoute>
      <SettingsPageContent />
    </ProtectedRoute>
  );
}
