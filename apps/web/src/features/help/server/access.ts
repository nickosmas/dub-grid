import type { PermissionContext } from "@dubgrid/authz";

export type HelpAccess = (person: PermissionContext) => boolean;

export interface HelpPageRule {
  /** The page's file under `docs/`, without `.mdx`. */
  file: string;
  allows: HelpAccess;
  /** Sections, by anchor, that need more than the page does. */
  sections?: Record<string, HelpAccess>;
}

export interface HelpGroupRule {
  title: string;
  pages: HelpPageRule[];
}

const everyone: HelpAccess = () => true;
const superAdmins: HelpAccess = (person) => person.isSuperAdmin;
const admins: HelpAccess = (person) => person.isSuperAdmin || person.role === "admin";
const schedulers: HelpAccess = (person) => person.canEditShifts;
const staffManagers: HelpAccess = (person) => person.canManageEmployees;
const labelViewers: HelpAccess = (person) => person.canViewOrgLabels;

/**
 * Every help page in reading order, with who may read it. Each rule follows
 * the permission that opens the part of the app the page is about, and a page
 * missing from this list is shown to nobody.
 */
export const HELP_GROUPS: readonly HelpGroupRule[] = [
  {
    title: "Get started",
    pages: [
      { file: "introduction", allows: everyone },
      { file: "quickstart", allows: superAdmins },
      { file: "onboarding", allows: everyone },
      { file: "features/learn-dubgrid", allows: everyone },
    ],
  },
  {
    title: "Schedule and staffing",
    pages: [
      {
        file: "features/schedule-grid",
        allows: everyone,
        sections: { "editing-shifts": schedulers, "more-tools": schedulers },
      },
      { file: "features/schedule-tools", allows: schedulers },
      {
        file: "features/coverage-and-open-shifts",
        allows: everyone,
        sections: {
          "schedule-builder": (person) => person.canViewDashboardAnalytics,
          "adding-open-shifts": schedulers,
          "what-affects-eligibility": schedulers,
        },
      },
      {
        file: "features/draft-publish",
        allows: (person) => person.canEditShifts || person.canPublishSchedule,
      },
      { file: "features/recurring-shifts", allows: (person) => person.canViewRecurringShifts },
      { file: "features/real-time-collaboration", allows: schedulers },
      { file: "features/shift-requests", allows: everyone },
    ],
  },
  {
    title: "Stay informed",
    pages: [
      {
        file: "features/dashboard",
        allows: everyone,
        sections: { "for-super-admins-and-admins": admins },
      },
      { file: "features/alerts", allows: everyone },
      { file: "features/reports", allows: (person) => person.canViewReports },
      { file: "features/mobile-navigation", allows: everyone },
      { file: "features/mobile-schedule", allows: everyone },
    ],
  },
  {
    title: "People",
    pages: [
      {
        file: "staff/roster",
        allows: everyone,
        sections: {
          "adding-people": staffManagers,
          "taking-someone-off-a-schedule-area": staffManagers,
          "changing-someones-access": superAdmins,
          "active-away-suspended-and-offboarded": staffManagers,
          "who-can-do-what": (person) => person.canViewEmployeeDetails,
        },
      },
      { file: "staff/detail-page", allows: (person) => person.canViewEmployeeDetails },
      { file: "staff/invitations", allows: staffManagers },
    ],
  },
  {
    title: "Your account",
    pages: [
      { file: "account/profile", allows: everyone },
      { file: "account/security-and-sessions", allows: everyone },
      { file: "account/notification-privacy-and-data-controls", allows: everyone },
    ],
  },
  {
    title: "Settings",
    pages: [
      {
        file: "configuration/organization",
        allows: (person) => person.canAccessSettings,
        sections: { "the-details": superAdmins, "saving-changes": superAdmins },
      },
      {
        file: "configuration/shifts-jobs-and-absences",
        allows: (person) => person.canViewScheduleDefinitions,
      },
      { file: "configuration/schedule-rules-and-display", allows: superAdmins },
      {
        file: "configuration/departments-and-areas",
        allows: (person) => person.canViewFocusAreas || person.canViewOrgLabels,
      },
      {
        file: "configuration/roles-certifications-and-indicators",
        allows: (person) => person.canViewOrgLabels || person.canViewIndicatorTypes,
        sections: {
          roles: labelViewers,
          certifications: labelViewers,
          "schedule-notes": (person) => person.canViewIndicatorTypes,
        },
      },
      {
        file: "configuration/coverage-requirements",
        allows: (person) => person.canViewCoverageRequirements,
      },
      { file: "configuration/terminology", allows: labelViewers },
      { file: "configuration/organization-activity-and-controls", allows: superAdmins },
    ],
  },
  {
    title: "Roles and billing",
    pages: [
      {
        file: "reference/roles",
        allows: everyone,
        sections: {
          "changing-someones-role": superAdmins,
          settings: (person) => person.canAccessSettings,
        },
      },
      {
        file: "reference/admin-permissions",
        allows: admins,
        sections: { "changing-an-admins-permissions": superAdmins },
      },
      { file: "reference/billing", allows: superAdmins },
      {
        file: "reference/integrations-and-exports",
        allows: everyone,
        sections: {
          "exporting-to-a-spreadsheet": (person) =>
            person.canEditShifts || person.canManageEmployees || person.canViewReports,
        },
      },
    ],
  },
];
