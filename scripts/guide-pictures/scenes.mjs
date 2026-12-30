import {
  cell,
  DAY_SHIFT,
  EVENING_SHIFT,
  organization as landingOrganization,
  ORG_ID,
  people,
  schedule,
  SKILLED_NURSING,
  STAFF_JOB,
} from "../landing-pictures/web/willow-creek.mjs";
import { VIEWER } from "../landing-pictures/web/session.mjs";

export const NEXT_WEEK = "2026-12-27";
const CREATED = "2026-12-22T18:00:00Z";
const JOINED = "2026-03-02T17:00:00Z";

const listed = (template, rows) =>
  rows.map(([id, name, abbr], index) => ({ ...template, id, name, abbr, sortOrder: index }));

/** A shift with no job of its own can be chosen only where it has been placed. */
const placedEverywhere = (job) =>
  job.id === STAFF_JOB
    ? {
        ...job,
        departmentIds: [
          ...new Set(landingOrganization.focusAreas.map((area) => area.departmentId)),
        ],
        focusAreaIds: landingOrganization.focusAreas.map(({ id }) => id),
        applicableShiftIds: landingOrganization.shiftCategories.map(({ id }) => id),
      }
    : job;

/**
 * The facility on the landing page with everyday qualifications, on the ids its
 * people already hold, so what a person can work reads the same anywhere.
 */
export const organization = {
  ...landingOrganization,
  focusAreas: landingOrganization.focusAreas.map((area) =>
    area.name === "Visiting CSNS" ? { ...area, name: "Home Visits" } : area,
  ),
  jobs: landingOrganization.jobs.map(placedEverywhere),
  certifications: listed(landingOrganization.certifications[0], [
    [59, "Registered Nurse", "RN"],
    [60, "Licensed Practical Nurse", "LPN"],
    [61, "Certified Nursing Assistant", "CNA"],
    [62, "Medication Aide", "MA"],
  ]),
  orgRoles: listed(landingOrganization.orgRoles[0], [
    [59, "Charge Nurse", "CN"],
    [63, "Supervisor", "Supv"],
    [64, "Mentor", "Mentor"],
    [65, "Nurse", "Nurse"],
  ]),
};

/** Next week, two shifts short on Sunday to Thursday and nobody idle by chance. */
const ROWS = {
  "Margaret Sullivan": "X|D|D|D|D||",
  "Thomas Crawford": "D||E|E|||E",
  "Carol Henderson": "E|E||X|E|E|X",
  "Diane Patterson": "D|D|X||D|D|",
  "Laura Marshall": "|E|E|E|X|X|E",
  "Susan Fletcher": "X|V|V|V|E|D|D",
};

/** The weeks before it too, for the month and for a day that has passed. */
const WEEKS = ["2026-11-29", "2026-12-06", "2026-12-13", "2026-12-20", NEXT_WEEK];

const minimumStaff = (id, preferredShiftId, minStaff) => ({
  id,
  orgId: ORG_ID,
  focusAreaId: SKILLED_NURSING,
  jobId: STAFF_JOB,
  preferredShiftId,
  dayOfWeek: null,
  minStaff,
  maxStaff: minStaff,
});

export const addDays = (date, days) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export function side(prefix, name, date, code) {
  const { effective } = cell(code);
  return {
    [`${prefix}EmpId`]: people[name].id,
    [`${prefix}Name`]: name,
    [`${prefix}ShiftDate`]: date,
    [`${prefix}State`]: { ...effective, focusAreaId: SKILLED_NURSING },
    [`${prefix}ShiftIds`]: effective.segments.map(({ shiftId }) => shiftId),
    [`${prefix}JobIds`]: effective.segments.map(({ jobId }) => jobId),
    [`${prefix}Segments`]: effective.segments,
    [`${prefix}AssignmentDefinitionIds`]: effective.assignmentIds,
    [`${prefix}ShiftLabel`]: effective.label,
    [`${prefix}FocusAreaId`]: SKILLED_NURSING,
    [`${prefix}CustomStartTime`]: null,
    [`${prefix}CustomEndTime`]: null,
  };
}

const NO_TARGET = {
  targetEmpId: null,
  targetName: null,
  targetShiftDate: null,
  targetState: null,
  targetShiftIds: null,
  targetJobIds: null,
  targetSegments: null,
  targetAssignmentDefinitionIds: null,
  targetShiftLabel: null,
  targetFocusAreaId: null,
  targetCustomStartTime: null,
  targetCustomEndTime: null,
};

export const request = (id, type, sides, extra = {}) => ({
  id: `00000000-0000-4000-a000-00000000000${id}`,
  orgId: ORG_ID,
  type,
  status: "pending_approval",
  ...NO_TARGET,
  ...sides,
  absenceTypeId: null,
  parentRequestId: null,
  adminUserId: null,
  adminNote: null,
  expiresAt: "2026-12-30T07:00:00Z",
  resolvedAt: null,
  createdAt: CREATED,
  updatedAt: CREATED,
  ...extra,
});

/** Three requests waiting for a manager: a pickup, a swap and a call-off. */
const requests = () => [
  request(1, "pickup", {
    ...side("requester", "Thomas Crawford", addDays(NEXT_WEEK, 2), "E"),
    ...side("target", "Carol Henderson", addDays(NEXT_WEEK, 2), "E"),
    targetShiftDate: null,
  }),
  request(2, "swap", {
    ...side("requester", "Diane Patterson", addDays(NEXT_WEEK, 4), "D"),
    ...side("target", "Carol Henderson", addDays(NEXT_WEEK, 5), "E"),
  }),
  request(3, "calloff", side("requester", "Laura Marshall", addDays(NEXT_WEEK, 6), "E"), {
    absenceTypeId: 135,
  }),
];

/** What the Schedule Builder saves, as the draft the page then reads back. */
function saveDraft(cells, sent) {
  for (const { employeeId, date, input } of JSON.parse(sent.postData()).shifts) {
    let code = "X";
    if (input.absenceTypeId == null) {
      code = input.segments[0].shiftId === DAY_SHIFT ? "D" : "E";
    }
    cells[`${employeeId}_${date}`] = cell(code, { isDraft: true });
  }
  return { success: true };
}

const COVERAGE = [minimumStaff(1, DAY_SHIFT, 2), minimumStaff(2, EVENING_SHIFT, 2)];

/** A manager's Schedule, next week. */
export function managerScene({ shiftDisplayMode = "code" } = {}) {
  const cells = Object.assign({}, ...WEEKS.map((week) => schedule(week, ROWS)));
  return {
    staff: Object.keys(ROWS),
    shifts: () => cells,
    answers: {
      "/organization/bootstrap": {
        ...organization,
        org: { ...organization.org, shiftDisplayMode },
        coverageRequirements: COVERAGE,
      },
      // The first match answers, from the last one here up.
      ":fetchShiftRequests": { requests: requests() },
      ":fetchShiftRequestHistory": { requests: [], nextCursor: null, counts: null },
      ":fetchShiftRequestDraftCells": { cells: [] },
      ":fetchShiftRequestWorkLimits": { people: [], limits: [] },
      "manage:upsertShifts": (sent) => saveDraft(cells, sent),
    },
  };
}

/** One week's Staff hours report: shifts, absences and hours past 40. */
const HOURS = {
  "Margaret Sullivan": [32, 4, 1, 0],
  "Thomas Crawford": [40, 5, 0, 0],
  "Carol Henderson": [48, 6, 0, 8],
  "Diane Patterson": [40, 5, 0, 0],
  "Laura Marshall": [24, 3, 2, 0],
  "Susan Fletcher": [32, 4, 1, 0],
};

const REPORT = {
  orgId: ORG_ID,
  orgName: organization.org.name,
  orgTimezone: "America/Los_Angeles",
  generatedAt: CREATED,
  range: { startDate: "2026-12-20", endDate: "2026-12-26" },
  payPeriodStartDate: null,
  filters: {
    employeeIds: [],
    focusAreaIds: [],
    shiftCategoryIds: [],
    jobIds: [],
    indicatorTypeIds: [],
    dates: [],
  },
  filterOptions: {
    employees: [],
    focusAreas: [{ id: String(SKILLED_NURSING), label: "Skilled Nursing" }],
    shiftCategories: [],
    jobs: [],
    indicators: [],
    dates: [],
  },
  reports: {
    shiftPeriodSummary: { totalScheduledHours: 216, totalShifts: 27, overtimeAlertCount: 1 },
    staffHours: Object.entries(HOURS).map(([name, [hours, shifts, absences, overtime]]) => ({
      employeeId: people[name].id,
      employeeName: name,
      status: "Active",
      focusAreas: "Skilled Nursing",
      scheduledHours: hours,
      shiftCount: shifts,
      workedDays: shifts,
      absenceCount: absences,
      overtimeHours: overtime,
      overtime: overtime > 0,
      shiftBreakdown: `Day Shift (${shifts}, ${hours}h)`,
      jobBreakdown: `Staff (${shifts}, ${hours}h)`,
      indicatorBreakdown: "",
    })),
  },
};

/** The pages a manager runs reports and changes settings on. */
export const managedScene = () => {
  const scene = managerScene();
  return { ...scene, answers: { ...scene.answers, "/reports/operations": REPORT } };
};

/** The same week where the organization shows shifts by name instead of code. */
export const namesScene = () => managerScene({ shiftDisplayMode: "name" });

/** The same week for a regular user, with no request of theirs waiting. */
export function staffScene(userId) {
  const scene = managerScene();
  const employees = scene.staff.map((name) =>
    name === VIEWER ? { ...people[name], userId } : people[name],
  );
  return {
    ...scene,
    answers: {
      ...scene.answers,
      ":fetchShiftRequests": { requests: [] },
      "manage:fetchEmployees": { employees },
    },
  };
}

/** The regular user's requests, with a teammate's swap waiting for their answer. */
export function askedScene(userId) {
  const scene = staffScene(userId);
  const asked = request(
    4,
    "swap",
    {
      ...side("requester", "Diane Patterson", addDays(NEXT_WEEK, 5), "D"),
      ...side("target", VIEWER, addDays(NEXT_WEEK, 4), "D"),
    },
    { status: "open" },
  );
  return {
    ...scene,
    answers: { ...scene.answers, ":fetchShiftRequests": { requests: [asked] } },
  };
}

/** This week's shifts, for the regular user's own Home and Profile. */
export function ownScene(userId) {
  const scene = staffScene(userId);
  return {
    ...scene,
    answers: {
      ...scene.answers,
      "/api/account/self": {
        profile: { id: userId, first_name: "Margaret", last_name: "Sullivan" },
        isOrgMember: true,
        employee: {
          ...people[VIEWER],
          userId,
          email: "margaret@willowcreek.example",
          phone: "(415) 555-0110",
          createdAt: JOINED,
          joinedAt: JOINED,
          statusChangedAt: JOINED,
        },
        managementDepartmentIds: [],
        recurringShifts: [],
      },
    },
  };
}

const EVERYONE = Object.values(people)
  .sort((left, right) => left.seniority - right.seniority)
  .slice(0, 24)
  .map((person, index) => ({
    ...person,
    userId: `00000000-0000-4000-9000-${String(person.employeeNumber).padStart(12, "0")}`,
    email: `${person.firstName.toLowerCase().replace(/[^a-z]/g, "")}@willowcreek.example`,
    phone: `(415) 555-01${String(index + 10)}`,
    createdAt: JOINED,
    joinedAt: JOINED,
    statusChangedAt: JOINED,
  }));

const inDirectory = ({ id, employeeNumber, ...person }) => ({
  ...person,
  personKey: id,
  source: "employee",
  employeeId: id,
  employeeNumber,
  employeeStatus: "active",
  orgRole: "user",
  hasAppAccess: true,
  lastSignInAt: "2026-12-22T01:00:00Z",
  invitationStatus: null,
  scheduledDepartmentIds: person.departmentIds,
  scheduledDeptAdminIds: person.deptAdminIds,
  managementDepartmentIds: [],
  managementDeptAdminIds: [],
  isManagementUser: false,
  membershipUpdatedAt: "2026-12-20T20:00:00Z",
  adminPermissions: null,
});

/** Whose page the pictures open. */
export const PERSON = EVERYONE.find(({ lastName }) => lastName === "Patterson");

/** The People list, and one person on it. */
export const peopleScene = () => ({
  answers: {
    "/organization/bootstrap": organization,
    "manage:fetchEmployees": { employees: EVERYONE },
    fetchEmployeeById: { employee: PERSON },
    fetchEmployeeInvitations: { invitations: [] },
    fetchEmployeeActivity: { entries: [], nextOffset: null },
    "organization/directory": {
      directory: EVERYONE.map(inDirectory),
      hasMore: false,
      nextOffset: null,
    },
  },
});
