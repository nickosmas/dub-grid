"use client";

import React from "react";
import { pluralLabelNoun, singularLabelNoun, DEFAULT_ORGANIZATION_LABELS } from "@dubgrid/domain";
import {
  BuildingIcon,
  BillingIcon,
  LabelsIcon,
  DisplayIcon,
  ShieldIcon,
  DepartmentsIcon,
  ShiftsIcon,
  JobsIcon,
  AbsenceIcon,
  CoverageIcon,
  AwardIcon,
  RolesIcon,
  IndicatorIcon,
  ActivityIcon,
  DangerIcon,
  type NavIconProps,
} from "@/components/icons/NavIcons";

// ── Section IDs ──────────────────────────────────────────────────────────────
export type SectionId =
  | "org-general"
  | "org-billing"
  | "org-labels"
  | "org-activity"
  | "org-display"
  | "schedule-rules"
  | "schedule-shifts"
  | "schedule-jobs"
  | "schedule-absence-types"
  | "schedule-coverage"
  | "staff-certifications"
  | "staff-roles"
  | "staff-departments"
  | "staff-indicators"
  | "org-danger";

export const VALID_SECTIONS: SectionId[] = [
  "org-general",
  "org-billing",
  "org-labels",
  "org-activity",
  "org-display",
  "schedule-rules",
  "schedule-shifts",
  "schedule-jobs",
  "schedule-absence-types",
  "schedule-coverage",
  "staff-certifications",
  "staff-roles",
  "staff-departments",
  "staff-indicators",
  "org-danger",
];

// ── Backwards-compatible URL mapping ─────────────────────────────────────────
const OLD_TO_NEW: Record<string, SectionId> = {
  organization: "org-general",
  "display-mode": "org-display",
  "shift-categories": "schedule-shifts",
  "shift-codes": "schedule-jobs",
  coverage: "schedule-coverage",
  indicators: "staff-indicators",
  "staff-config": "staff-certifications",
  impersonation: "org-general",
  "staff-focus-areas": "staff-departments",
};

export function resolveSection(raw: string | null): SectionId | null {
  if (!raw) return null;
  if (VALID_SECTIONS.includes(raw as SectionId)) return raw as SectionId;
  return OLD_TO_NEW[raw] ?? null;
}

// ── Nav Item / Group types ───────────────────────────────────────────────────
export type NavIconComponent = React.ComponentType<NavIconProps>;

export interface NavItem {
  id: SectionId;
  label: string;
  Icon: NavIconComponent;
  description?: string;
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

// ── Permission-based nav builder ─────────────────────────────────────────────
export interface NavPermissions {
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
  canManageCoverageRequirements: boolean;
  canViewCoverageRequirements: boolean;
  /** Billing is off for the whole platform, so there is no Subscription to show. */
  billingOff?: boolean;
}

/** Whether the viewer can change what a section shows, not only see it. */
export function canEditSection(section: SectionId, perms: NavPermissions): boolean {
  if (perms.isSuperAdmin) return true;
  switch (section) {
    case "org-billing":
      return perms.isGridmaster;
    case "org-labels":
    case "staff-certifications":
    case "staff-roles":
      return perms.canManageOrgLabels;
    case "org-display":
      return perms.canManageOrgSettings;
    case "schedule-shifts":
    case "schedule-jobs":
    case "schedule-absence-types":
      return perms.canManageScheduleDefinitions;
    case "schedule-coverage":
      return perms.canManageCoverageRequirements;
    case "staff-departments":
      return perms.canManageFocusAreas;
    case "staff-indicators":
      return perms.canManageIndicatorTypes;
    case "org-activity":
      // A log is read by everyone who can open it; there is nothing to change.
      return true;
    case "org-general":
    case "schedule-rules":
    case "org-danger":
      return false;
  }
}

export function buildNavGroups(
  perms: NavPermissions,
  overrides?: { focusAreaLabel?: string; certificationLabel?: string; roleLabel?: string },
): NavGroup[] {
  const groups: NavGroup[] = [];
  const focusArea = singularLabelNoun(
    overrides?.focusAreaLabel ?? DEFAULT_ORGANIZATION_LABELS.focusArea,
  );
  const role = singularLabelNoun(overrides?.roleLabel ?? "Roles");
  const roles = pluralLabelNoun(overrides?.roleLabel ?? "Roles");
  const certifications = pluralLabelNoun(overrides?.certificationLabel ?? "Certifications");

  // General — basic org identity + terminology
  if (perms.canAccessSettings) {
    const generalItems: NavItem[] = [];
    if (perms.isSuperAdmin)
      generalItems.push({
        id: "org-general",
        label: "Organization Details",
        Icon: BuildingIcon,
        description: "Your organization's name, phone, address and time zone.",
      });
    if (perms.isSuperAdmin || perms.canManageOrgLabels || perms.canViewOrgLabels)
      generalItems.push({
        id: "org-labels",
        label: "Labels",
        Icon: LabelsIcon,
        description: "Your own words for schedule areas, certifications and roles.",
      });
    if (generalItems.length > 0)
      groups.push({ id: "general", label: "General", items: generalItems });
  }

  // Staff designations — taxonomy that classifies who works here. Comes
  // before Scheduling because departments, roles, and certifications are
  // prerequisites for the scheduling config that references them.
  if (perms.canAccessSettings) {
    const staffItems: NavItem[] = [];
    if (
      perms.canManageFocusAreas ||
      perms.canViewFocusAreas ||
      perms.canManageOrgLabels ||
      perms.canViewOrgLabels
    )
      staffItems.push({
        id: "staff-departments",
        label: "Departments",
        Icon: DepartmentsIcon,
        description: "Where your staff work, and the teams that help run it.",
      });
    if (perms.canManageOrgLabels || perms.canViewOrgLabels)
      staffItems.push({
        id: "staff-roles",
        label: overrides?.roleLabel ?? "Roles",
        Icon: RolesIcon,
        description: `What your staff do, and who qualifies for each job.`,
      });
    if (perms.canManageOrgLabels || perms.canViewOrgLabels)
      staffItems.push({
        id: "staff-certifications",
        label: overrides?.certificationLabel ?? "Certifications",
        Icon: AwardIcon,
        description: `Shown beside names on the schedule. They can limit who gets a ${role} or a job.`,
      });
    if (staffItems.length > 0) groups.push({ id: "staff", label: "Staff", items: staffItems });
  }

  // Scheduling — operational config used by anyone running the schedule
  if (perms.canAccessSettings) {
    const schedItems: NavItem[] = [];
    if (perms.canManageOrgSettings)
      schedItems.push({
        id: "org-display",
        label: "Schedule Display",
        Icon: DisplayIcon,
        description: "How the schedule looks, and what staff see on it.",
      });
    if (perms.isSuperAdmin)
      schedItems.push({
        id: "schedule-rules",
        label: "Schedule Rules",
        Icon: ShieldIcon,
        description: "How shifts are scheduled, picked up and swapped.",
      });
    if (perms.canManageScheduleDefinitions || perms.canViewScheduleDefinitions)
      schedItems.push({
        id: "schedule-shifts",
        label: "Shifts",
        Icon: ShiftsIcon,
        description: "The shifts each schedule area works, with their hours and colors.",
      });
    if (perms.canManageScheduleDefinitions || perms.canViewScheduleDefinitions)
      schedItems.push({
        id: "schedule-jobs",
        label: "Jobs",
        Icon: JobsIcon,
        description: "The work staff can be scheduled for, and who can do it.",
      });
    if (perms.canManageScheduleDefinitions || perms.canViewScheduleDefinitions)
      schedItems.push({
        id: "schedule-absence-types",
        label: "Absence Types",
        Icon: AbsenceIcon,
        description: "Reasons someone is off, like sick or vacation.",
      });
    if (perms.canManageCoverageRequirements || perms.canViewCoverageRequirements)
      schedItems.push({
        id: "schedule-coverage",
        label: "Coverage",
        Icon: CoverageIcon,
        description: "The fewest staff each shift needs. 0 means no requirement.",
      });
    if (perms.canManageIndicatorTypes || perms.canViewIndicatorTypes)
      schedItems.push({
        id: "staff-indicators",
        label: "Schedule Notes",
        Icon: IndicatorIcon,
        description: "Details you can add to a shift, like readings or a shower.",
      });
    if (schedItems.length > 0)
      groups.push({ id: "scheduling", label: "Scheduling", items: schedItems });
  }

  // Billing — own group, not buried under Organization
  if ((perms.isSuperAdmin || perms.isGridmaster) && !perms.billingOff) {
    groups.push({
      id: "billing",
      label: "Billing",
      items: [
        {
          id: "org-billing",
          label: "Subscription",
          Icon: BillingIcon,
          description: "Your plan, seats and payments.",
        },
      ],
    });
  }

  // Audit — promoted out of the footer; admin oversight, not a debug tool
  if (perms.isSuperAdmin) {
    groups.push({
      id: "audit",
      label: "Audit",
      items: [
        {
          id: "org-activity",
          label: "Activity Log",
          Icon: ActivityIcon,
          description: "What changed in your organization, and who changed it.",
        },
      ],
    });
  }

  // Danger zone — pinned to the sidebar footer
  if (perms.isSuperAdmin) {
    groups.push({
      id: "danger",
      label: "Danger Zone",
      items: [
        {
          id: "org-danger",
          label: "Delete Organization",
          Icon: DangerIcon,
          description: "Close your organization and delete its data.",
        },
      ],
    });
  }

  return groups;
}

/** Get the first visible section ID based on permissions. */
export function getDefaultSection(perms: NavPermissions): SectionId {
  const groups = buildNavGroups(perms);
  return groups[0]?.items[0]?.id ?? "org-general";
}

/** Get max content width for a section. Dense tables may use the wider canvas. */
export function getMaxWidth(section: SectionId): number {
  return section === "org-activity" ? 1280 : 1120;
}
