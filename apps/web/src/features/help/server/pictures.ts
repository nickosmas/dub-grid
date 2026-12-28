import type { PermissionContext } from "@dubgrid/authz";
import type { HelpPictureName } from "../pictures/crops";
import type { HelpBlock } from "../types";
import type { HelpAccess } from "./access";

interface Option {
  names: HelpPictureName[];
  /** Who sees every button in the picture; everyone, when left out. */
  allows?: HelpAccess;
}

const show = (...names: HelpPictureName[]): Option[] => [{ names }];
const showIf = (allows: HelpAccess, ...names: HelpPictureName[]): Option => ({ names, allows });

const schedulers: HelpAccess = (person) => person.canEditShifts;
const approvers: HelpAccess = (person) => person.canApproveShiftRequests;
const staffManagers: HelpAccess = (person) => person.canManageEmployees;
const definers: HelpAccess = (person) => person.canManageScheduleDefinitions;
const labelers: HelpAccess = (person) => person.canManageOrgLabels;
const areaManagers: HelpAccess = (person) => person.canManageFocusAreas;
const coverageManagers: HelpAccess = (person) => person.canManageCoverageRequirements;
const superAdmins: HelpAccess = (person) => person.isSuperAdmin;

const DIRECTORY = [showIf(staffManagers, "people"), ...show("memberPeople")];

/**
 * The pictures on each help page, by the heading they follow: its anchor, or
 * `step-` and its number, or "" for the top of the page. The first choice a
 * person may see is the one they get, so nobody is shown a button that isn't
 * on their own screen.
 */
export const SECTION_PICTURES: Record<string, Record<string, Option[]>> = {
  introduction: { "the-schedule": show("schedule"), "web-and-mobile": show("home", "phoneHome") },
  quickstart: { "step-6": show("addStaff"), "step-7": show("schedule") },
  onboarding: { "step-6": show("home") },
  "features/schedule-grid": {
    "": show("openShifts"),
    "day-view": [showIf(schedulers, "day"), ...show("memberDay")],
    "month-view": [showIf(schedulers, "month")],
    "add-a-shift": show("assign"),
    "change-a-shift": show("shift"),
  },
  "features/schedule-tools": { "": show("tools") },
  "features/coverage-and-open-shifts": {
    "reading-coverage": show("openShifts"),
    "schedule-builder": show("schedule"),
    "if-you-cant-edit-shifts": show("claim"),
  },
  "features/draft-publish": {
    drafts: [showIf(schedulers, "schedule")],
    "publish-the-schedule": [showIf((person) => person.canPublishSchedule, "draft")],
  },
  "features/recurring-shifts": {
    "recurring-schedules": [showIf((person) => person.canManageRecurringShifts, "recurring")],
  },
  "features/shift-requests": {
    "offer-a-shift-or-call-off": show("offer"),
    "swap-a-shift": show("trade"),
    "requests-on-the-web": [showIf(approvers, "requests"), ...show("asked")],
  },
  "features/dashboard": { "your-period": show("home"), "in-the-dubgrid-app": show("phoneHome") },
  "features/alerts": {
    "on-the-web": show("alerts"),
    "choosing-what-you-get": show("alertSettings"),
  },
  "features/reports": { "": show("reports") },
  "features/mobile-navigation": { "the-tabs": show("phoneHome") },
  "features/mobile-schedule": {
    "your-week-on-home": show("phoneHome"),
    "when-your-schedule-changes": show("phoneChanges"),
  },
  "staff/roster": {
    "the-directory": DIRECTORY,
    "add-staff-members": show("addStaff"),
    "changing-someones-access": show("access"),
    "change-someones-status": show("status"),
  },
  "staff/detail-page": { "": [showIf(staffManagers, "person")] },
  "staff/invitations": { "sending-an-invitation": show("invite") },
  "account/profile": { "on-the-web": show("profile") },
  "account/security-and-sessions": { "": show("security") },
  "account/notification-privacy-and-data-controls": { notifications: show("alertSettings") },
  "configuration/organization": { "the-details": show("settings") },
  "configuration/shifts-jobs-and-absences": {
    shifts: [showIf(definers, "shifts")],
    jobs: [showIf(definers, "jobs")],
    absences: [showIf(definers, "absences")],
  },
  "configuration/schedule-rules-and-display": {
    "schedule-rules": show("rules"),
    "schedule-display": show("display"),
  },
  "configuration/departments-and-areas": {
    "setting-them-up": [showIf(areaManagers, "departments")],
  },
  "configuration/roles-certifications-and-indicators": {
    roles: [showIf(labelers, "roles")],
    certifications: [showIf(labelers, "certifications")],
    "schedule-notes": [showIf((person) => person.canManageIndicatorTypes, "notes")],
  },
  "configuration/coverage-requirements": {
    "setting-requirements": [showIf(coverageManagers, "coverage")],
  },
  "configuration/terminology": { "": [showIf(labelers, "labels")] },
  "configuration/organization-activity-and-controls": { "activity-log": show("activity") },
  "reference/roles": { "changing-someones-role": show("access") },
  "reference/admin-permissions": { "on-the-web": show("permissions") },
  "reference/billing": { "your-free-trial": show("billing") },
  "reference/integrations-and-exports": { "add-it-on-the-web": show("calendar") },
};

/** Each group's card on the Help home, by the group's title. */
export const GROUP_PICTURES: Record<string, (Option & { summary: string })[]> = {
  "Get started": [{ names: ["home"], summary: "Join, sign in and find your way around." }],
  "Schedule and staffing": [
    { ...showIf(schedulers, "schedule"), summary: "Read the schedule, fill it and publish it." },
    { names: ["openShifts"], summary: "See who works and ask for changes." },
  ],
  "Stay informed": [
    {
      ...showIf((person) => person.canViewReports, "reports"),
      summary: "Your Dashboard, alerts and reports.",
    },
    { names: ["alerts"], summary: "Your Dashboard, alerts and the app." },
  ],
  People: [
    { ...showIf(staffManagers, "people"), summary: "Your staff list and each person on it." },
    { names: ["memberPeople"], summary: "Find a teammate." },
  ],
  "Your account": [{ names: ["profile"], summary: "Your profile, password and alerts." }],
  Settings: [
    { ...showIf(superAdmins, "settings"), summary: "Shifts, areas, rules and labels." },
    { ...showIf(definers, "shifts"), summary: "Shifts, areas, rules and labels." },
    { names: [], summary: "How your organization is set up." },
  ],
  "Roles and billing": [
    { ...showIf(superAdmins, "access"), summary: "Who can do what, and your plan." },
    { names: ["calendar"], summary: "What your role lets you do." },
  ],
};

const pick = <T extends Option>(options: readonly T[] | undefined, person: PermissionContext) =>
  options?.find(({ allows }) => !allows || allows(person));

/** The page with each section's pictures under its heading. */
export function withPictures(
  file: string,
  blocks: HelpBlock[],
  person: PermissionContext,
): HelpBlock[] {
  const placed = SECTION_PICTURES[file];
  if (!placed) return blocks;
  const picturesAt = (place: string, inStep?: true): HelpBlock[] => {
    const names = pick(placed[place], person)?.names;
    return names ? [{ type: "pictures", names, ...(inStep && { inStep }) }] : [];
  };
  return [
    ...picturesAt(""),
    ...blocks.flatMap((block) => {
      if (block.type === "section" || block.type === "subsection") {
        return [block, ...picturesAt(block.id)];
      }
      if (block.type === "step") return [block, ...picturesAt(`step-${block.number}`, true)];
      return [block];
    }),
  ];
}

export function groupCard(title: string, person: PermissionContext) {
  const card = pick(GROUP_PICTURES[title], person);
  if (!card) throw new Error(`The ${title} help pages have no card`);
  return { summary: card.summary, picture: card.names[0] };
}
