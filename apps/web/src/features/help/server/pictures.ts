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
const publishers: HelpAccess = (person) => person.canEditShifts && person.canPublishSchedule;
const recurringManagers: HelpAccess = (person) => person.canManageRecurringShifts;
const noteWriters: HelpAccess = (person) => person.canEditNotes;
const superAdmins: HelpAccess = (person) => person.isSuperAdmin;

const DIRECTORY = [showIf(staffManagers, "people"), ...show("memberPeople")];

/**
 * The pictures on each help page, by the heading they follow: its anchor, or
 * `step-` and its number, or "" for the top of the page. A picture of one
 * passage names it after the anchor, by how it starts. The first choice a
 * person may see is the one they get, so nobody is shown a button that isn't
 * on their own screen.
 */
export const SECTION_PICTURES: Record<string, Record<string, Option[]>> = {
  introduction: {
    "the-schedule": show("gridParts"),
    "the-schedule/Requests": show("requestMarks"),
    "web-and-mobile": show("home", "phoneHome"),
  },
  quickstart: {
    "step-2": show("acceptInvitation"),
    "step-3": show("login"),
    "step-6": show("addStaff"),
    "step-7": show("dayChoices", "publishWindow"),
  },
  onboarding: {
    "step-2": show("acceptInvitation"),
    "step-3": show("login"),
    "step-6": show("home"),
  },
  "features/schedule-grid": {
    "reading-the-grid": show("gridParts"),
    "what-a-day-shows/You see folds": show("requestMarks"),
    "choosing-what-you-see": [
      showIf(schedulers, "toolbarDates", "toolbarTools"),
      ...show("toolbarDates"),
    ],
    "day-view/See who": [showIf(schedulers, "dayParts"), ...show("memberDay")],
    "month-view/See how many": [showIf(schedulers, "month")],
    "add-a-shift/Select Save": show("dayChoices"),
    "change-a-shift/A repeating shift": show("shiftParts"),
    "move-or-copy-a-shift/A shift you drop": show("cellMenu"),
    "add-an-absence-beside-a-shift/The absence covers": show("absenceBeside"),
    "add-a-note-or-repeat-a-shift/Schedule notes": [showIf(noteWriters, "shiftNotes")],
    "correct-a-past-day/Admins can correct": [showIf(publishers, "pastDayParts")],
    "filling-open-shifts/Choose someone": [showIf(schedulers, "assignOpen")],
    "filling-open-shifts/To add an": [showIf(schedulers, "addButton")],
    "filling-open-shifts/If you can't edit": show("claim"),
    "more-tools": [showIf(schedulers, "tools")],
  },
  "features/schedule-tools": {
    "": [showIf(schedulers, "tools")],
    "reviewing-a-larger-deletion/Review them": [showIf(schedulers, "bulkDelete")],
    "print-the-schedule/Select Preview": [showIf(schedulers, "print")],
  },
  "features/coverage-and-open-shifts": {
    "reading-coverage": show("openShifts"),
    "schedule-builder/On the button": [showIf(schedulers, "builder")],
    "review-a-build/People who couldn't": [showIf(schedulers, "plan")],
    "suggestions/Apply all": [showIf(schedulers, "suggestions")],
    "if-you-can-edit-shifts/Publish when": [showIf(schedulers, "assignOpen")],
    "if-you-cant-edit-shifts/A manager approves": show("claim"),
    "adding-open-shifts/In 1 Week": [showIf(schedulers, "addButton")],
    "adding-open-shifts/Select Add": [showIf(schedulers, "addOpen")],
  },
  "features/draft-publish": {
    "how-a-draft-looks": [showIf(schedulers, "draftMarks")],
    "the-draft-banner/A Draft changes": [showIf(publishers, "draft")],
    "publish-the-schedule/Publishing covers": [showIf(publishers, "publishWindow")],
    "see-what-changed-after-a-publish/Hover over": [showIf(publishers, "publishedMarks")],
    "discarding-drafts/Select Discard my": [showIf(publishers, "discardWindow")],
  },
  "features/recurring-shifts": {
    "recurring-schedules/Open People": [showIf(recurringManagers, "recurring")],
    "change-a-recurring-schedule/A shift that would": [showIf(recurringManagers, "recurringDay")],
    "set-someones-preferences/Select Save": [showIf(recurringManagers, "preferences")],
    "create-a-repeating-shift/Select Create": [showIf(schedulers, "repeating")],
  },
  "features/shift-requests": {
    "offer-a-shift-or-call-off/Choose Offer": show("offerParts"),
    "swap-a-shift/Pick the teammate": show("tradeParts"),
    "requests-on-the-web/Open Schedule": [showIf(approvers, "requestParts"), ...show("asked")],
    "requests-in-the-app/Approve and": [
      showIf(approvers, "phoneApprove", "phonePast", "phoneReceipt"),
      ...show("phoneRequests", "phoneRequest", "phoneReceipt"),
    ],
    "requests-on-the-schedule/The mark goes": show("requestMarks"),
  },
  "features/dashboard": { "your-period": show("home"), "in-the-dubgrid-app": show("phoneHome") },
  "features/alerts": {
    "on-the-web/A dot": show("alerts"),
    "alerts-about-your-shifts/When your": show("alertOpen"),
    "choosing-what-you-get": show("alertSettings"),
  },
  "features/reports": { "": show("reports") },
  "features/mobile-navigation": {
    "the-tabs": show("phoneHome", "phoneRequests"),
  },
  "features/mobile-schedule": {
    "your-week-on-home": show("phoneHome"),
    "when-your-schedule-changes": show("phoneChanges"),
    "open-shifts-and-request-feedback/To take": show("phoneRequests", "phoneClaim"),
    "open-shifts-and-request-feedback/To approve": [showIf(approvers, "phoneApprove")],
  },
  "staff/roster": {
    "the-directory": DIRECTORY,
    "add-staff-members/Select the add": show("addStaff"),
    "importing-a-list/Import adds": show("importStaff"),
    "changing-someones-access": show("access"),
    "change-someones-status/Read what": show("status"),
  },
  "staff/detail-page": {
    "": [showIf(staffManagers, "person")],
    "their-invitation/If you manage": [showIf(staffManagers, "invited")],
  },
  "staff/invitations": {
    "sending-an-invitation": show("invite"),
    "what-the-invitee-gets": show("acceptInvitation"),
    "reissuing-and-revoking": show("invited"),
  },
  "account/profile": {
    "on-the-web": show("profile"),
    "your-calendar/Calendar subscription": show("calendar"),
    "if-youre-a-user-or-an-admin/You can cancel": show("privacy"),
  },
  "account/security-and-sessions": {
    "": show("security"),
    "reset-it-on-the-web/Enter your authenticator": show("loginForgot", "forgotPassword"),
  },
  "account/notification-privacy-and-data-controls": {
    "alerts-on-the-web/Email limit": show("alertSettings"),
    "cookies-and-analytics": show("privacy"),
  },
  "configuration/organization": { "the-details": show("settings") },
  "configuration/shifts-jobs-and-absences": {
    shifts: [showIf(definers, "shifts")],
    jobs: [showIf(definers, "jobs")],
    absences: [showIf(definers, "absences")],
  },
  "configuration/schedule-rules-and-display": {
    "schedule-rules": show("rules"),
    "short-codes-or-full-names/Your choice": show("display"),
    "what-staff-see-after-a-publish/Who published": show("displayStaff"),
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
    "where-coverage-shows": show("openShifts"),
  },
  "configuration/terminology": { "": [showIf(labelers, "labels")] },
  "configuration/organization-activity-and-controls": {
    "activity-log/Settings > Activity Log is": show("activity"),
    "reading-an-entry/Select an entry": show("activityEntry"),
    "delete-organization": show("deleteOrganization"),
  },
  "reference/roles": { "changing-someones-role": show("access") },
  "reference/admin-permissions": { "on-the-web/Select Save": show("permissions") },
  "reference/billing": { "subscribing/Complete checkout": show("billing") },
  "reference/integrations-and-exports": {
    "add-it-on-the-web/Select Apple": show("calendarLinks"),
    "printing-the-schedule/Select Preview": [showIf(schedulers, "print")],
  },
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

/** Whether a place such as `add-a-shift/Select Save` names this passage. */
export function isPassage(place: string, heading: string, block: HelpBlock): boolean {
  if (block.type !== "item" && block.type !== "paragraph") return false;
  const start = place.startsWith(`${heading}/`) && place.slice(heading.length + 1);
  return (
    !!start &&
    block.runs
      .map(({ text }) => text)
      .join("")
      .startsWith(start)
  );
}

/** The page with each heading's pictures under it and each passage's after it. */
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
  let heading = "";
  return [
    ...picturesAt(""),
    ...blocks.flatMap((block) => {
      if (block.type === "section" || block.type === "subsection") {
        heading = block.id;
        return [block, ...picturesAt(heading)];
      }
      if (block.type === "item" || block.type === "paragraph") {
        const place = Object.keys(placed).find((key) => isPassage(key, heading, block));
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
