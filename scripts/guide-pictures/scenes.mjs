import {
  cell,
  DAY_SHIFT,
  EVENING_SHIFT,
  organization,
  ORG_ID,
  people,
  schedule,
  SKILLED_NURSING,
  STAFF_JOB,
} from "../landing-pictures/web/willow-creek.mjs";
import { VIEWER } from "../landing-pictures/web/session.mjs";

export const NEXT_WEEK = "2026-12-27";
const CREATED = "2026-12-22T18:00:00Z";

/** Next week, two shifts short on Sunday to Thursday and nobody idle by chance. */
const ROWS = {
  "Margaret Sullivan": "X|D|D|D|D||",
  "Thomas Crawford": "D||E|E|||E",
  "Carol Henderson": "E|E||X|E|E|X",
  "Diane Patterson": "D|D|X||D|D|",
  "Laura Marshall": "|E|E|E|X|X|E",
  "Susan Fletcher": "X|V|V|V|E|D|D",
};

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

const addDays = (date, days) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

function side(prefix, name, date, code) {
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

const request = (id, type, sides, extra = {}) => ({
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
  const cells = schedule(NEXT_WEEK, ROWS);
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

const EVERYONE = Object.values(people)
  .sort((left, right) => left.seniority - right.seniority)
  .slice(0, 24)
  .map((person, index) => ({
    ...person,
    userId: `00000000-0000-4000-9000-${String(person.employeeNumber).padStart(12, "0")}`,
    email: `${person.firstName.toLowerCase().replace(/[^a-z]/g, "")}@willowcreek.example`,
    phone: `(415) 555-01${String(index + 10)}`,
    createdAt: "2026-03-02T17:00:00Z",
    joinedAt: "2026-03-02T17:00:00Z",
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
