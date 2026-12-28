import {
  cell,
  DAY_SHIFT,
  EVENING_SHIFT,
  organization,
  ORG_ID,
  people,
  SKILLED_NURSING,
  STAFF_JOB,
} from "../landing-pictures/web/willow-creek.mjs";
import { changeSide, logEntries, saveDraft } from "../landing-pictures/web/scenes.mjs";
import { managerScene, ownScene, peopleScene, PERSON } from "./scenes.mjs";

const CREATED = "2026-12-01T18:00:00Z";

const listed = (template, rows) =>
  rows.map(([id, name, abbr], index) => ({ ...template, id, name, abbr, sortOrder: index }));

/** Everyday qualifications, on the ids the invented people already hold. */
const QUALIFICATIONS = {
  certifications: listed(organization.certifications[0], [
    [59, "Registered Nurse", "RN"],
    [60, "Licensed Practical Nurse", "LPN"],
    [61, "Certified Nursing Assistant", "CNA"],
    [62, "Medication Aide", "MA"],
  ]),
  orgRoles: listed(organization.orgRoles[0], [
    [59, "Charge Nurse", "CN"],
    [63, "Supervisor", "Supv"],
    [64, "Mentor", "Mentor"],
    [65, "Nurse", "Nurse"],
  ]),
};
const indicatorTypes = [
  ["New admission", "#2563EB"],
  ["Training", "#16A34A"],
  ["Doctor visit", "#D97706"],
].map(([name, color], index) => ({
  id: index + 1,
  orgId: ORG_ID,
  name,
  color,
  sortOrder: index,
  archivedAt: null,
}));
const coverageRequirements = [
  [DAY_SHIFT, 3, 4],
  [EVENING_SHIFT, 2, 3],
].map(([preferredShiftId, minStaff, maxStaff], index) => ({
  id: index + 1,
  orgId: ORG_ID,
  focusAreaId: SKILLED_NURSING,
  jobId: STAFF_JOB,
  preferredShiftId,
  dayOfWeek: null,
  minStaff,
  maxStaff,
}));

const alert = (index, type, title, message, createdAt, extra = {}) => ({
  id: `00000000-0000-4000-b000-00000000000${index}`,
  type,
  channel: "in_app",
  category: null,
  priority: "normal",
  title,
  message,
  metadata: {},
  readAt: index > 2 ? createdAt : null,
  archivedAt: null,
  createdAt,
  ...extra,
});

/** Opens in place to the day as it was and as it is. */
const CHANGED_DAY = {
  date: "2026-12-31",
  change: {
    kind: "single",
    date: "2026-12-31",
    before: changeSide("Day Shift", "7:00 AM", "3:00 PM"),
    after: changeSide("Evening Shift", "3:00 PM", "11:00 PM", true),
    barScale: null,
  },
};

const ALERTS = [
  alert(
    1,
    "shift_request_approved",
    "Your swap was approved",
    "You now work Thursday, Dec 31. Diane Patterson works Friday, Jan 1.",
    "2026-12-22T21:55:00Z",
  ),
  alert(
    2,
    "shift_change",
    "Your shifts changed on Thu, Dec 31",
    "Now Evening Shift, 3:00 PM - 11:00 PM",
    "2026-12-22T17:12:00Z",
    { metadata: { date: CHANGED_DAY.date, dates: [CHANGED_DAY.date], changes: [CHANGED_DAY] } },
  ),
  alert(
    3,
    "shift_request_new",
    "Diane Patterson asked to swap",
    "Their Friday, Jan 1 for your Thursday, Dec 31.",
    "2026-12-21T19:30:00Z",
  ),
  alert(
    4,
    "shift_request_approved",
    "Your pickup was approved",
    "Day Shift on Tuesday, Dec 29.",
    "2026-12-18T20:05:00Z",
  ),
];

const session = (id, deviceLabel, extra) => ({
  id,
  supabaseSessionId: null,
  platform: "web",
  appVersion: null,
  deviceLabel,
  browserName: null,
  browserVersion: null,
  ipAddress: "203.0.113.24",
  locationCity: "Willow Creek",
  locationCountry: "US",
  lastActiveAt: "2026-12-22T22:38:00Z",
  refreshTokenHash: id,
  isCurrent: false,
  ...extra,
});

const SESSIONS = {
  active: [
    session("one", "Mac", { browserName: "Safari", browserVersion: "26", isCurrent: true }),
    session("two", "iPhone 17", {
      platform: "ios",
      appVersion: "1.0.0",
      lastActiveAt: "2026-12-22T15:10:00Z",
    }),
  ],
  stale: [],
};

/** A regular user's Alerts, and the settings they keep in their profile. */
export function accountScene(userId) {
  const scene = ownScene(userId);
  return {
    ...scene,
    answers: {
      ...scene.answers,
      "/notifications/search": { notifications: ALERTS, nextCursor: null, facets: null },
      "/account/sessions": SESSIONS,
      "/account/notification-preferences": { prefs: null },
      "/account/calendar-subscription": { active: false, createdAt: null, lastAccessedAt: null },
    },
  };
}

const RECURRING = {
  "Margaret Sullivan": "X|D|D|D|D|D|X",
  "Thomas Crawford": "E|X|X|E|E|E|E",
  "Carol Henderson": "E|E|E|X|X|E|E",
  "Diane Patterson": "D|D|X|X|D|D|D",
  "Laura Marshall": "X|E|E|E|E|E|X",
};

function recurringState(code) {
  const { effective } = cell(code);
  const { segments, absenceTypeId, label } = effective;
  return {
    state: effective,
    input: { kind: effective.kind, segments, absenceTypeId },
    absenceTypeId,
    shiftLabel: label,
  };
}

const recurringRows = () =>
  Object.entries(RECURRING).flatMap(([name, week]) =>
    week.split("|").map((code, dayOfWeek) => ({
      id: `${people[name].id}-${dayOfWeek}`,
      empId: people[name].id,
      orgId: ORG_ID,
      dayOfWeek,
      ...recurringState(code),
      effectiveFrom: "2026-12-01",
      effectiveUntil: null,
      createdAt: CREATED,
      updatedAt: CREATED,
      archivedAt: null,
    })),
  );

/** The pages a manager sets the organization up on. */
export function setupScene() {
  const scene = managerScene();
  return {
    ...scene,
    answers: {
      ...scene.answers,
      "/organization/bootstrap": {
        ...organization,
        focusAreas: organization.focusAreas.slice(0, 3),
        shiftCategories: organization.shiftCategories.filter(
          ({ focusAreaId }) => focusAreaId !== 52,
        ),
        ...QUALIFICATIONS,
        indicatorTypes,
        coverageRequirements,
      },
      "/schedule/recurring:fetchRecurringShifts": { rows: recurringRows() },
    },
  };
}

/** Next week for someone who builds it: schedule notes to turn on, and drafts of their own. */
export function schedulingScene(userId) {
  const scene = managerScene();
  const cells = scene.shifts();
  return {
    ...scene,
    answers: {
      ...scene.answers,
      "/organization/bootstrap": {
        ...scene.answers["/organization/bootstrap"],
        ...QUALIFICATIONS,
        indicatorTypes,
      },
      "manage:upsertShifts": (sent) => saveDraft(cells, userId, sent),
    },
  };
}

/** What the page an invitation opens asks about it. */
export const invitationScene = () => ({
  answers: {
    "/invitations/lookup": {
      firstName: "Jamie",
      orgName: organization.org.name,
      orgSlug: "willowcreek",
      expiresAt: "2026-12-25T18:00:00Z",
    },
  },
});

const qualified = (scene) => ({
  ...scene,
  answers: {
    ...scene.answers,
    "/organization/bootstrap": { ...organization, ...QUALIFICATIONS },
  },
});

/** The People list, where the person the pictures open is an Admin. */
export function directoryScene() {
  const scene = qualified(peopleScene());
  const { directory } = scene.answers["organization/directory"];
  const asAdmin = (person) =>
    person.employeeId === PERSON.id
      ? { ...person, orgRole: "admin", adminPermissions: ADMIN_PERMISSIONS }
      : person;
  return {
    ...scene,
    answers: {
      ...scene.answers,
      "organization/directory": {
        directory: directory.map(asAdmin),
        hasMore: false,
        nextOffset: null,
      },
    },
  };
}

/** Someone who has been invited and hasn't joined yet. */
export function invitedScene() {
  const scene = qualified(peopleScene());
  const { directory } = scene.answers["organization/directory"];
  const asInvited = (person) =>
    person.employeeId === PERSON.id
      ? { ...person, userId: null, hasAppAccess: false, invitationStatus: "pending" }
      : person;
  return {
    ...scene,
    answers: {
      ...scene.answers,
      fetchEmployeeById: { employee: { ...PERSON, userId: null, joinedAt: null } },
      fetchEmployeeInvitations: { invitations: [INVITATION] },
      "/organizations/invitations": { invitations: [INVITATION] },
      "organization/directory": {
        directory: directory.map(asInvited),
        hasMore: false,
        nextOffset: null,
      },
    },
  };
}
const INVITATION = {
  id: "00000000-0000-4000-c000-000000000001",
  orgId: ORG_ID,
  invitedBy: null,
  email: PERSON.email,
  roleToAssign: "user",
  expiresAt: "2026-12-25T18:00:00Z",
  acceptedAt: null,
  revokedAt: null,
  createdAt: "2026-12-22T18:00:00Z",
  updatedAt: null,
  employeeId: PERSON.id,
};
const ADMIN_PERMISSIONS = {
  canViewSchedule: true,
  canEditShifts: true,
  canPublishSchedule: true,
  canApproveShiftRequests: true,
  canViewStaff: true,
};

const BILLING = {
  orgId: ORG_ID,
  orgName: organization.org.name,
  orgSlug: "willowcreek",
  status: "trialing",
  trialEndsAt: "2027-01-02T08:00:00Z",
  currentPeriodEnd: null,
  currentPeriodStart: null,
  cancelAt: null,
  canceledAt: null,
  subscriptionSeats: null,
  appUserCount: 42,
  seatBreakdown: {
    activeStaff: 40,
    suspended: 0,
    awayManaging: 0,
    managementOnly: 2,
    awayNotBilled: 1,
    archived: 3,
    total: 42,
  },
  seatDelta: null,
  hasStripeCustomer: false,
  hasStripeSubscription: false,
  stripeConfigured: true,
  canManageBilling: true,
  billingAccess: {
    state: "trialing",
    reason: "active_trial",
    isLocked: false,
    shouldNotifyAdmins: false,
    daysUntilTrialEnd: 11,
    trialGraceEndsAt: "2027-01-05T08:00:00Z",
  },
  recentOperations: [],
};

/** What only a Super Admin opens: billing and the activity log. */
export function ownerScene() {
  const scene = setupScene();
  return {
    ...scene,
    answers: {
      ...scene.answers,
      "/api/billing": BILLING,
      "audit-log/full": { entries: logEntries(), nextOffset: null },
      "audit-log/day-counts": {
        counts: { "2026-12-22": 2, "2026-12-21": 3 },
        total: 5,
        truncated: false,
      },
    },
  };
}
