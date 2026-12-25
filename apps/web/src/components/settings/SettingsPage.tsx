"use client";

import React, { useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { organizationBillingQueryOptions } from "@/features/billing/queries";

import {
  Organization,
  FocusArea,
  ShiftCategory,
  IndicatorType,
  NamedItem,
  Department,
  CoverageRequirement,
  AbsenceType,
  JobDefinition,
} from "@/types";
import {
  checkCertificationDependencies,
  checkRoleDependencies,
  saveCertifications,
  saveOrganizationRoles,
} from "@/features/settings/client";
import { toast } from "sonner";
import {
  canEditSection,
  type SectionId,
  resolveSection,
  buildNavGroups,
  getDefaultSection,
  getMaxWidth,
  type NavPermissions,
} from "./nav-config";
import dynamic from "next/dynamic";
import { PageTour } from "@/features/guides/PageTour";
import { settingsTourSteps } from "@/features/guides/settings-tour";
import type { PageView } from "@/features/guides/coach-steps";
import { SettingsShell } from "./SettingsShell";
import { Banner } from "@/components/ui/Banner";
import { Lock } from "lucide-react";
import { DEFAULT_ORGANIZATION_LABELS, pluralLabelNoun } from "@dubgrid/domain";

function SettingsSectionSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading settings section"
      data-settings-section-loading
      style={{
        border: "1px solid var(--dg-color-border-light)",
        borderRadius: "var(--dg-radius-lg)",
        background: "var(--dg-color-surface)",
        padding: 20,
        display: "flex",
        flexDirection: "column",
        gap: 16,
      }}
    >
      <div
        className="dg-skeleton"
        style={{ width: 150, height: 14, borderRadius: "var(--dg-radius-xs)" }}
      />
      <div
        className="dg-skeleton"
        style={{ width: "100%", height: 36, borderRadius: "var(--dg-radius-sm)" }}
      />
      <div
        className="dg-skeleton"
        style={{ width: "72%", height: 14, borderRadius: "var(--dg-radius-xs)" }}
      />
      <div
        className="dg-skeleton"
        style={{ width: "100%", height: 36, borderRadius: "var(--dg-radius-sm)" }}
      />
    </div>
  );
}

const settingsSectionLoading = () => <SettingsSectionSkeleton />;

// Each section is loaded when its tab is opened, not when Settings mounts.
//
// Exactly one of these renders at a time — the JSX below is a chain of
// `activeSection === "..."` guards — but importing them statically meant
// opening any single section downloaded all fourteen, over 11k lines, most of
// which the reader never looks at in that visit.
//
// ssr: false matches the treatment ShiftEditPanel and the print views already
// get: these are authenticated, force-dynamic screens, so nothing is gained by
// rendering them on the server first.
const OrganizationGeneral = dynamic(() => import("./OrganizationGeneral"), {
  ssr: false,
  loading: settingsSectionLoading,
});
const OrganizationLabels = dynamic(() => import("./OrganizationLabels"), {
  ssr: false,
  loading: settingsSectionLoading,
});
const BillingSettings = dynamic(() => import("./BillingSettings"), {
  ssr: false,
  loading: settingsSectionLoading,
});
const DisplayMode = dynamic(() => import("./DisplayMode"), {
  ssr: false,
  loading: settingsSectionLoading,
});
const ScheduleRules = dynamic(() => import("./ScheduleRules"), {
  ssr: false,
  loading: settingsSectionLoading,
});
const ShiftCategories = dynamic(() => import("./ShiftCategories"), {
  ssr: false,
  loading: settingsSectionLoading,
});
const Jobs = dynamic(() => import("./Jobs"), { ssr: false, loading: settingsSectionLoading });
const AbsenceTypes = dynamic(() => import("./AbsenceTypes"), {
  ssr: false,
  loading: settingsSectionLoading,
});
const Coverage = dynamic(() => import("./Coverage"), {
  ssr: false,
  loading: settingsSectionLoading,
});
const StringListSettings = dynamic(() => import("./StringListSettings"), {
  ssr: false,
  loading: settingsSectionLoading,
});
const DepartmentsSettings = dynamic(() => import("./DepartmentsSettings"), {
  ssr: false,
  loading: settingsSectionLoading,
});
const Indicators = dynamic(() => import("./Indicators"), {
  ssr: false,
  loading: settingsSectionLoading,
});
const OrgActivityLog = dynamic(() => import("./ActivityLog"), {
  ssr: false,
  loading: settingsSectionLoading,
});
const DangerZone = dynamic(() => import("./DangerZone"), {
  ssr: false,
  loading: settingsSectionLoading,
});

// ── Props ────────────────────────────────────────────────────────────────────
export interface SettingsPageProps {
  organization: Organization;
  focusAreas: FocusArea[];
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  indicatorTypes: IndicatorType[];
  certifications: NamedItem[];
  orgRoles: NamedItem[];
  departments: Department[];
  onOrganizationSave: (organization: Organization) => void;
  onFocusAreasChange: (focusAreas: FocusArea[]) => void;
  onShiftCategoriesChange: (categories: ShiftCategory[]) => void;
  onJobsChange: (jobs: JobDefinition[]) => void;
  onIndicatorTypesChange: (types: IndicatorType[]) => void;
  onCertificationsChange: (items: NamedItem[]) => void;
  onOrgRolesChange: (items: NamedItem[]) => void;
  onDepartmentsChange: (items: Department[]) => void;
  canManageOrg: boolean;
  canAccessSettings: boolean;
  isSuperAdmin: boolean;
  isGridmaster: boolean;
  canManageOrgLabels: boolean;
  canViewOrgLabels: boolean;
  canManageFocusAreas: boolean;
  canViewFocusAreas: boolean;
  canManageScheduleDefinitions: boolean;
  canViewScheduleDefinitions: boolean;
  canManageIndicatorTypes: boolean;
  canViewIndicatorTypes: boolean;
  canManageOrgSettings: boolean;
  coverageRequirements: CoverageRequirement[];
  onCoverageRequirementsChange: (reqs: CoverageRequirement[]) => void;
  canManageCoverageRequirements: boolean;
  canViewCoverageRequirements: boolean;
  absenceTypes: AbsenceType[];
  onAbsenceTypesChange: (types: AbsenceType[]) => void;
}

// "danger" pins to the sidebar footer (above the collapse button)
// rather than scrolling with the rest of the nav.
const FOOTER_GROUP_IDS = ["danger"];

// ── Main Component ───────────────────────────────────────────────────────────
export default function SettingsPage({
  organization,
  focusAreas,
  shiftCategories,
  jobs,
  indicatorTypes,
  certifications,
  orgRoles,
  departments,
  onOrganizationSave,
  onFocusAreasChange,
  onShiftCategoriesChange,
  onJobsChange,
  onIndicatorTypesChange,
  onCertificationsChange,
  onOrgRolesChange,
  onDepartmentsChange,
  canManageOrg,
  canAccessSettings,
  isSuperAdmin,
  isGridmaster,
  canManageOrgLabels,
  canViewOrgLabels,
  canManageFocusAreas,
  canViewFocusAreas,
  canManageScheduleDefinitions,
  canViewScheduleDefinitions,
  canManageIndicatorTypes,
  canViewIndicatorTypes,
  canManageOrgSettings,
  coverageRequirements,
  onCoverageRequirementsChange,
  canManageCoverageRequirements,
  canViewCoverageRequirements,
  absenceTypes,
  onAbsenceTypesChange,
}: SettingsPageProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const billingQuery = useQuery({
    ...organizationBillingQueryOptions(organization.id),
    enabled: isSuperAdmin || isGridmaster,
  });
  const billingOff = billingQuery.data?.billingAccess.state === "billing_off";

  const perms: NavPermissions = useMemo(
    () => ({
      billingOff,
      canManageOrg,
      canAccessSettings,
      isSuperAdmin,
      isGridmaster,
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
    }),
    [
      billingOff,
      canManageOrg,
      canAccessSettings,
      isSuperAdmin,
      isGridmaster,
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
    ],
  );

  const focusAreaLabel = organization.focusAreaLabel || DEFAULT_ORGANIZATION_LABELS.focusArea;
  const certificationLabel = organization.certificationLabel || "Certifications";
  const roleLabel = organization.roleLabel || "Roles";
  const scheduledDepartmentLabel =
    organization.departmentLabel || DEFAULT_ORGANIZATION_LABELS.department;
  const navGroups = useMemo(
    () =>
      buildNavGroups(perms, {
        focusAreaLabel,
        certificationLabel,
        roleLabel,
      }),
    [perms, focusAreaLabel, certificationLabel, roleLabel],
  );

  const allItems = useMemo(() => navGroups.flatMap((g) => g.items), [navGroups]);
  const defaultSection = getDefaultSection(perms);
  const sectionFromPath = resolveSection(searchParams.get("section"));
  const billingReturnSection =
    !sectionFromPath && searchParams.get("billing") ? "org-billing" : null;
  const requestedSection = sectionFromPath ?? billingReturnSection;
  const activeSection: SectionId =
    requestedSection && allItems.some((i) => i.id === requestedSection)
      ? requestedSection
      : defaultSection;
  const maxWidth = getMaxWidth(activeSection);
  /** A tour goes from section to section, then back to the first. */
  const showSection = (view: PageView | null) => {
    const section = allItems.find(({ id }) => view === `settings-${id}`)?.id;
    router.replace(section ? `/settings?section=${section}` : "/settings", { scroll: false });
  };

  const banner =
    canAccessSettings && !isGridmaster && !canEditSection(activeSection, perms) ? (
      <Banner tone="info" icon={Lock}>
        You can view this section but not change it.
      </Banner>
    ) : null;

  return (
    <SettingsShell
      basePath="/settings"
      navGroups={navGroups}
      footerGroupIds={FOOTER_GROUP_IDS}
      defaultSection={defaultSection}
      activeSection={activeSection}
      maxWidth={maxWidth}
      banner={banner}
    >
      <PageTour
        orgId={organization.id}
        tours={{
          "settings-tour": () =>
            settingsTourSteps({
              sections: allItems.map(({ id }) => id),
              areasLabel: pluralLabelNoun(focusAreaLabel),
              rolesLabel: pluralLabelNoun(roleLabel),
              certificationsLabel: pluralLabelNoun(certificationLabel),
            }),
        }}
        onView={showSection}
      />

      {/* ── General group ─────────────────────────────────────── */}

      {activeSection === "org-general" && isSuperAdmin && (
        <OrganizationGeneral organization={organization} onSave={onOrganizationSave} />
      )}

      {activeSection === "org-billing" && (isSuperAdmin || isGridmaster) && !billingOff && (
        <BillingSettings organization={organization} />
      )}

      {activeSection === "org-labels" &&
        (isSuperAdmin || canManageOrgLabels || canViewOrgLabels) && (
          <OrganizationLabels
            organization={organization}
            onSave={onOrganizationSave}
            readOnly={!isSuperAdmin && !canManageOrgLabels}
          />
        )}

      {activeSection === "org-activity" && isSuperAdmin && (
        <OrgActivityLog orgId={organization.id} timeZone={organization.timezone ?? null} />
      )}

      {activeSection === "org-display" && canManageOrgSettings && (
        <DisplayMode
          organization={organization}
          shiftCategories={shiftCategories}
          jobs={jobs}
          onSave={onOrganizationSave}
        />
      )}

      {/* ── Scheduling group ─────────────────────────────────── */}

      {activeSection === "schedule-rules" && isSuperAdmin && (
        <ScheduleRules
          organization={organization}
          absenceTypes={absenceTypes}
          onOrganizationSave={onOrganizationSave}
        />
      )}

      {activeSection === "schedule-shifts" &&
        (canManageScheduleDefinitions || canViewScheduleDefinitions) && (
          <ShiftCategories
            shiftCategories={shiftCategories}
            focusAreas={focusAreas}
            orgId={organization.id}
            onChange={onShiftCategoriesChange}
            canManageScheduleDefinitions={canManageScheduleDefinitions}
            shiftDisplayMode={organization.shiftDisplayMode}
            focusAreaLabel={focusAreaLabel}
          />
        )}

      {activeSection === "schedule-jobs" &&
        (canManageScheduleDefinitions || canViewScheduleDefinitions) && (
          <Jobs
            jobs={jobs}
            orgId={organization.id}
            orgRoles={orgRoles}
            certifications={certifications}
            departments={departments}
            focusAreas={focusAreas}
            shiftCategories={shiftCategories}
            roleLabel={roleLabel}
            certificationLabel={certificationLabel}
            onChange={onJobsChange}
            canManageScheduleDefinitions={canManageScheduleDefinitions}
            organization={organization}
            onOrganizationSave={onOrganizationSave}
          />
        )}

      {activeSection === "schedule-absence-types" &&
        (canManageScheduleDefinitions || canViewScheduleDefinitions) && (
          <AbsenceTypes
            absenceTypes={absenceTypes}
            orgId={organization.id}
            onChange={onAbsenceTypesChange}
            canManageScheduleDefinitions={canManageScheduleDefinitions}
            shiftDisplayMode={organization.shiftDisplayMode}
          />
        )}

      {activeSection === "schedule-coverage" &&
        (canManageCoverageRequirements || canViewCoverageRequirements) && (
          <Coverage
            orgId={organization.id}
            focusAreaLabel={focusAreaLabel}
            focusAreas={focusAreas}
            shiftCategories={shiftCategories}
            jobs={jobs}
            orgRoles={orgRoles}
            certifications={certifications}
            coverageRequirements={coverageRequirements}
            onCoverageRequirementsChange={onCoverageRequirementsChange}
            canEdit={canManageCoverageRequirements}
            defaultShiftEnabled={organization.defaultShiftEnabled}
          />
        )}

      {/* ── Staff designations group ─────────────────────────── */}

      {activeSection === "staff-certifications" && (canManageOrgLabels || canViewOrgLabels) && (
        <StringListSettings
          label={certificationLabel}
          sectionTitle={certificationLabel}
          maxWidth={maxWidth}
          items={certifications}
          placeholder="e.g. Registered Nurse"
          hideAbbr
          onSave={async (updated, hardDeleteIds) => {
            try {
              const saved = await saveCertifications(
                organization.id,
                updated,
                certifications,
                hardDeleteIds,
              );
              onCertificationsChange(saved);
              toast.success("Certifications saved");
            } catch (err) {
              toast.error("We couldn't save the certifications. Try again.");
              throw err;
            }
          }}
          canEdit={canManageOrgLabels}
          departments={departments}
          onCheckDependencies={(id) => checkCertificationDependencies(id, organization.id)}
        />
      )}

      {activeSection === "staff-roles" && (canManageOrgLabels || canViewOrgLabels) && (
        <StringListSettings
          label={roleLabel}
          sectionTitle={roleLabel}
          maxWidth={maxWidth}
          items={orgRoles}
          placeholder="e.g. Charge Nurse"
          hideAbbr
          onSave={async (updated, hardDeleteIds) => {
            try {
              const saved = await saveOrganizationRoles(
                organization.id,
                updated,
                orgRoles,
                hardDeleteIds,
              );
              onOrgRolesChange(saved);
              toast.success("Roles saved");
            } catch (err) {
              toast.error("We couldn't save the roles. Try again.");
              throw err;
            }
          }}
          canEdit={canManageOrgLabels}
          departments={departments}
          showScheduleRoleToggle
          scheduleEligibilityHelpText="Only schedule-eligible roles can limit jobs."
          certifications={certifications}
          showRequiredCertifications
          onCheckDependencies={(id) => checkRoleDependencies(id, organization.id)}
        />
      )}

      {activeSection === "staff-departments" &&
        (canManageFocusAreas || canViewFocusAreas || canManageOrgLabels || canViewOrgLabels) && (
          <DepartmentsSettings
            departments={departments}
            focusAreas={focusAreas}
            orgId={organization.id}
            focusAreaLabel={focusAreaLabel}
            departmentLabel={scheduledDepartmentLabel}
            canManageFocusAreas={canManageFocusAreas}
            onDepartmentsChange={onDepartmentsChange}
            onFocusAreasChange={onFocusAreasChange}
          />
        )}

      {activeSection === "staff-indicators" &&
        (canManageIndicatorTypes || canViewIndicatorTypes) && (
          <Indicators
            indicatorTypes={indicatorTypes}
            orgId={organization.id}
            onChange={onIndicatorTypesChange}
            canManageIndicatorTypes={canManageIndicatorTypes}
          />
        )}

      {/* ── Danger Zone group ───────────────────────────────── */}

      {activeSection === "org-danger" && isSuperAdmin && <DangerZone organization={organization} />}
    </SettingsShell>
  );
}
