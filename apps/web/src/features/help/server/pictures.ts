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
 * The pictures on each help page, by the section they follow: its anchor, or
 * `step-` and its number, or "" for the top of the page. A picture of one
 * passage names it after the anchor, by how it starts. The first choice a
 * person may see is the one they get, so nobody is shown a button that isn't
 * on their own screen.
 */
export const SECTION_PICTURES: Record<string, Record<string, Option[]>> = {
  introduction: { "the-schedule": show("schedule"), "web-and-mobile": show("home", "phoneHome") },
  quickstart: { "step-6": show("addStaff"), "step-7": show("schedule") },
  onboarding: { "step-6": show("home") },
  "features/schedule-grid": {
    "reading-the-grid": show("gridParts"),
    "reading-the-grid/Shift requests": show("requestMarks"),
    "choosing-what-you-see": [showIf(schedulers, "toolbarDates", "toolbarTools")],
    "choosing-what-you-see/Day shows": [showIf(schedulers, "dayParts"), ...show("memberDay")],
    "choosing-what-you-see/Weeks start": [showIf(schedulers, "month")],
    "editing-shifts/Add a shift": show("dayChoices"),
    "editing-shifts/Change a shift": show("shiftParts"),
    "editing-shifts/Past days": [
      showIf((person) => person.canEditShifts && person.canPublishSchedule, "pastDayParts"),
    ],
    "editing-shifts/Right-click": show("cellMenu"),
    "filling-open-shifts/People who": show("claim"),
    "more-tools": show("tools"),
  },
  "features/schedule-tools": { "": show("tools") },
  "features/coverage-and-open-shifts": {
    "reading-coverage": show("openShifts"),
    "schedule-builder": show("schedule"),
    "filling-an-open-shift": show("claim"),
  },
  "features/draft-publish": {
    drafts: [showIf(schedulers, "schedule")],
    publishing: [showIf((person) => person.canPublishSchedule, "draft")],
  },
  "features/recurring-shifts": {
    "recurring-schedules": [showIf((person) => person.canManageRecurringShifts, "recurring")],
  },
  "features/shift-requests": {
    "making-a-request/On the web": show("offerParts", "tradeParts"),
    "where-requests-live/On the web": [showIf(approvers, "requestParts"), ...show("asked")],
    "requests-on-the-schedule/On the web": show("requestMarks"),
  },
  "features/dashboard": { "for-users": show("home"), "in-the-dubgrid-app": show("phoneHome") },
  "features/alerts": {
    "on-the-web": show("alerts"),
    "choosing-what-you-get": show("alertSettings"),
  },
  "features/reports": { "": show("reports") },
  "features/mobile-navigation": { "the-tabs": show("phoneHome") },
  "features/mobile-schedule": { "": show("phoneHome", "phoneChanges") },
  "staff/roster": {
    "the-directory": DIRECTORY,
    "adding-people": show("addStaff"),
    "changing-someones-access": show("access"),
    "active-away-suspended-and-offboarded": show("status"),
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
  "reference/admin-permissions": { "changing-an-admins-permissions": show("permissions") },
  "reference/billing": { "your-free-trial": show("billing") },
  "reference/integrations-and-exports": { "your-shifts-in-your-calendar": show("calendar") },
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

/** Whether a place such as `editing-shifts/Add a shift` names this passage. */
export function isPassage(place: string, section: string, block: HelpBlock): boolean {
  if (block.type !== "item" && block.type !== "paragraph") return false;
  const start = place.startsWith(`${section}/`) && place.slice(section.length + 1);
  return (
    !!start &&
    block.runs
      .map(({ text }) => text)
      .join("")
      .startsWith(start)
  );
}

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
  let section = "";
  return [
    ...picturesAt(""),
    ...blocks.flatMap((block) => {
      if (block.type === "section") {
        section = block.id;
        return [block, ...picturesAt(section)];
      }
      if (block.type === "item" || block.type === "paragraph") {
        const place = Object.keys(placed).find((key) => isPassage(key, section, block));
        return place ? [block, ...picturesAt(place)] : [block];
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
