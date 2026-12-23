import {
  cell,
  DAY_SHIFT,
  EVENING_SHIFT,
  ORG_ID,
  organization,
  people,
  publish,
  schedule,
  SKILLED_NURSING,
  STAFF_JOB,
} from "./willow-creek.mjs";

const THIS_PERIOD = "2026-12-20";
const NEXT_WEEK = "2026-12-27";

const openEvening = (date, needed) => ({
  focusAreaId: SKILLED_NURSING,
  shiftId: EVENING_SHIFT,
  jobId: STAFF_JOB,
  date,
  needed,
  draftNeeded: null,
});

async function pickView(page, view) {
  await page
    .locator("button:visible,[role=combobox]:visible")
    .filter({ hasText: /^(2 Weeks|1 Week|Day|Month)$/ })
    .first()
    .click({ timeout: 5_000 });
  const option = page.getByRole("option", { name: view, exact: true });
  await option
    .or(page.getByRole("menuitem", { name: view }))
    .first()
    .click({ timeout: 3_000 });
  await page.waitForTimeout(700);
}

/** How far down the page the first text matching `pattern` starts. */
const topOfText = (page, pattern) =>
  page.evaluate((source) => {
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      if (!new RegExp(source).test(texts.currentNode.nodeValue)) continue;
      const box = texts.currentNode.parentElement.getBoundingClientRect();
      if (box.width && box.height) return box.top;
    }
    throw new Error(`Nothing on the page reads ${source}`);
  }, pattern.source);

/** Marks the closest bordered box around the element holding `text`. */
const markCard = (page, text) =>
  page
    .getByText(text)
    .first()
    .evaluate((element) => {
      const isCard = (candidate) => {
        const style = getComputedStyle(candidate);
        return (
          parseFloat(style.borderTopWidth) >= 1 &&
          parseFloat(style.borderTopLeftRadius) >= 6 &&
          candidate.getBoundingClientRect().height > 200
        );
      };
      let card = element;
      while (card && !isCard(card)) card = card.parentElement;
      if (!card) throw new Error("No card holds the text");
      card.dataset.captureRoot = "";
    });

const HERO_ROWS = {
  "Margaret Sullivan": "X|Ofc|Ofc|Ofc|Ofc|H|X|X|Ofc|Ofc|Ofc|Ofc|H|X",
  "Thomas Crawford": "Ds|Ofc|Ofc+E|X|X|Ds|Ofc|D+VN|Ofc|X|X|Ds|Ds|Ofc",
  "Carol Henderson": "X|X|V|V|V|V|V|E|E|Ds|Ds|Es|X|X",
  "Diane Patterson": "E|E|Ds|sE|X|X|Es|D|D|X|X|sD|D|D+E",
  "Laura Marshall": "Es|X|E|sE|E|Es|E|X|X|sE|E|Es|E|Es",
  "Susan Fletcher": "D|X|X|VN|VN|D|Ds|Ds|X|X|VN|VN|D|D",
  "Kevin Donovan": "X|E|D|E|E|X|X|E|D+E|E|E|X|X|E",
  "Nathan Callahan": "D|D|E|X|X|D+E|D|D|E|E|X|X|E|D",
  "Janet Morrison": "sE|D|D|D|X|X|E|X|sD|D|D|E|sE|X",
};
const hero = {
  path: "/schedule",
  waitFor: "Thomas Crawford",
  widths: { wide: [1606, 904], narrow: [390, 1500] },
  data: () => ({
    staff: Object.keys(HERO_ROWS),
    shifts: () => schedule(THIS_PERIOD, HERO_ROWS),
    needs: [openEvening("2026-12-25", 3)],
  }),
  async run({ page, isNarrow, take }) {
    // Phones remember their own view and may open on it already.
    if (isNarrow) await pickView(page, "2 Weeks").catch(() => {});
    await take({ top: isNarrow ? (await topOfText(page, /^Skilled Nursing$/)) - 12 : 0 });
  },
};

const DAY_ROWS = {
  "Diane Patterson": "|D|Ds|D",
  "Kevin Donovan": "|D|D|X",
  "Laura Marshall": "|Es|Es|E",
  "Nathan Callahan": "|E|E|E",
  "Janet Morrison": "|sD|sD|sD",
  "Timothy Walsh": "|sD|sD|X",
  "Hannah Stratton": "|N|N|N",
  "Vincent Gallagher": "|X|N|N",
};
const day = {
  path: "/schedule",
  waitFor: "Diane Patterson",
  widths: { wide: [1280, 1000], narrow: [390, 1400] },
  data: () => ({
    staff: Object.keys(DAY_ROWS),
    shifts: () => schedule(THIS_PERIOD, DAY_ROWS),
    needs: [openEvening("2026-12-22", 2)],
  }),
  async run({ page, isNarrow, take }) {
    if (!isNarrow || !(await page.getByText("on duty now").count())) await pickView(page, "Day");
    await page.waitForTimeout(600);
    if (!isNarrow) return take({ height: 880 });
    // Afternoon is where the open shift is.
    await page.evaluate(() => {
      for (const element of document.querySelectorAll("*")) {
        const scrolls = /auto|scroll/.test(getComputedStyle(element).overflowX);
        if (scrolls && element.scrollWidth > element.clientWidth + 100) element.scrollLeft = 285;
      }
    });
    await page.waitForTimeout(300);
    return take({ top: (await topOfText(page, /working/)) - 10, height: 620 });
  },
};

const HOURS_ROWS = {
  "Kenneth Crawford": "D|X|D|D|D|D|D|X|D|D|X|D|D|X",
  "Diane Patterson": "X|D|D|Ds|X|D|D|X|D|D|D|D|X|X",
  "Nathan Callahan": "E|E|E|X|X|E|E|X|X|E|E|E|E|X",
  "Janet Morrison": "X|D|D|D|D|X|X|D|D|D|X|X|D|X",
  "Timothy Walsh": "X|X|E|E|E|X|X|E|E|X|X|E|X|X",
};
const hours = {
  path: "/dashboard",
  waitFor: "Hours these 2 weeks",
  widths: { wide: [1280, 1600], narrow: [390, 1600] },
  data: () => ({
    staff: Object.keys(HOURS_ROWS),
    shifts: () => schedule(THIS_PERIOD, HOURS_ROWS),
  }),
  async run({ page, take }) {
    await markCard(page, "Hours these 2 weeks");
    await take({ marked: true });
  },
};

const SUPPORTING_STAFF = ["Marcus Owens", "Barbara Trent", "Timothy Walsh", "Janet Morrison"];

function logEntry(id, createdAt, actor, action, resourceType, target, details, extra = {}) {
  return {
    id,
    orgId: ORG_ID,
    orgName: organization.org.name,
    actorId: people[actor].id,
    actorEmail: null,
    actorName: actor,
    actorAvatarColor: people[actor].avatarColor,
    action,
    resourceType,
    resourceId: target ? people[target].id : ORG_ID,
    targetLabel: target,
    targetEmail: null,
    targetUserId: null,
    details,
    createdAt,
    ...extra,
  };
}

function changeSide(shift, start, end, isChanged = false) {
  const mark = isChanged ? { changed: true } : {};
  return {
    items: [
      {
        kind: "shift",
        title: [{ text: shift, ...mark }],
        detail: [
          { text: "Skilled Nursing" },
          { text: " · " },
          { text: start, ...mark },
          { text: " - " },
          { text: end, ...mark },
          { text: " " },
          { text: "(8 hrs)" },
        ],
        plain: `${shift} · Skilled Nursing · ${start} - ${end} (8 hrs)`,
        minutes: 480,
        label: null,
        status: isChanged ? "changed" : "same",
        bar: null,
      },
    ],
    totalMinutes: null,
  };
}

const workedState = (shiftId) => ({
  kind: "worked",
  segments: [{ jobId: STAFF_JOB, shiftId, position: 0, isMentored: false }],
  seriesId: null,
  absenceTypeId: null,
  customEndTime: null,
  fromRecurring: false,
  customStartTime: null,
});

function logEntries() {
  const swap = {
    type: "swap",
    cover: false,
    first_name: "Barbara",
    last_name: "Trent",
    target_first_name: "Timothy",
    target_last_name: "Walsh",
    shift_date: "2026-12-28",
    target_shift_date: "2026-12-29",
    requester_emp_id: people["Barbara Trent"].id,
    target_emp_id: people["Timothy Walsh"].id,
  };
  return [
    logEntry(
      9,
      "2026-12-22T17:12:00Z",
      "Margaret Sullivan",
      "schedule.published",
      "schedule",
      null,
      {
        startDate: THIS_PERIOD,
        endDate: "2027-01-02",
        summary: {
          newNotes: 0,
          newShifts: 14,
          newAbsences: 0,
          deletedNotes: 0,
          totalChanges: 17,
          deletedShifts: 0,
          modifiedShifts: 3,
        },
      },
    ),
    logEntry(
      8,
      "2026-12-22T16:55:00Z",
      "Marcus Owens",
      "shift.updated",
      "shift",
      "Janet Morrison",
      { input: workedState(EVENING_SHIFT), before: workedState(DAY_SHIFT) },
      {
        resourceId: `${people["Janet Morrison"].id}:2026-12-26`,
        shiftChange: {
          kind: "changed",
          date: "2026-12-26",
          before: changeSide("Day Shift", "7:00 AM", "3:00 PM"),
          after: changeSide("Evening Shift", "3:00 PM", "11:00 PM", true),
        },
      },
    ),
    logEntry(
      7,
      "2026-12-22T00:30:00Z",
      "Marcus Owens",
      "shift_request.resolved",
      "shift_request",
      "Barbara Trent",
      { ...swap, status: "approved", approved: true, automatic: false },
    ),
    logEntry(
      6,
      "2026-12-21T19:30:00Z",
      "Barbara Trent",
      "shift_request.created",
      "shift_request",
      "Barbara Trent",
      { ...swap, status: "pending" },
    ),
  ];
}

const log = {
  path: "/settings?section=org-activity",
  waitFor: "Published",
  widths: { wide: [1280, 1200], narrow: [390, 1200] },
  data: () => ({
    staff: SUPPORTING_STAFF,
    answers: {
      "audit-log/full": { entries: logEntries(), nextOffset: null },
      "audit-log/day-counts": {
        counts: { "2026-12-22": 2, "2026-12-21": 2 },
        total: 4,
        truncated: false,
      },
    },
  }),
  async run({ page, take }) {
    await markCard(page, /^Published/);
    await take({ marked: true });
  },
};

const PERMISSIONS = {
  canViewSchedule: true,
  canEditShifts: true,
  canPublishSchedule: false,
  canApplyRecurringSchedule: false,
  canEditNotes: true,
  canViewStaff: true,
  canViewEmployeeDetails: true,
  canManageEmployees: false,
  canViewReports: true,
  canViewDashboardAnalytics: true,
  canApproveShiftRequests: true,
  canViewRecurringShifts: false,
  canManageRecurringShifts: false,
  canManageShiftSeries: false,
  canViewFocusAreas: false,
  canManageFocusAreas: false,
  canViewScheduleDefinitions: false,
  canManageScheduleDefinitions: false,
  canViewCoverageRequirements: false,
  canManageCoverageRequirements: false,
  canViewIndicatorTypes: false,
  canManageIndicatorTypes: false,
  canViewOrgLabels: false,
  canManageOrgLabels: false,
  canManageOrgSettings: false,
};

function directoryEntry(person) {
  const { id, employeeNumber, avatarColor, firstName, lastName, seniority } = person;
  return {
    personId: id,
    source: "employee",
    employeeId: id,
    employeeNumber,
    avatarColor,
    userId: "00000000-0000-4000-9000-000000001042",
    firstName,
    lastName,
    email: "marcus@willowcreek.example",
    phone: "",
    employeeStatus: "active",
    orgRole: "admin",
    hasAppAccess: true,
    focusAreaIds: person.focusAreaIds,
    certificationId: null,
    roleIds: [],
    seniority,
    lastSignInAt: "2026-12-22T01:00:00Z",
    invitationStatus: null,
    scheduledDepartmentIds: [77],
    scheduledDeptAdminIds: [],
    managementDepartmentIds: [77],
    managementDeptAdminIds: [],
    departmentIds: [77],
    deptAdminIds: [],
    isManagementUser: true,
    membershipUpdatedAt: "2026-12-20T20:00:00Z",
    adminPermissions: PERMISSIONS,
  };
}

const PUBLISH_SWITCH = "[data-capture-action=permission]";

/** Finds the one switch in the row that says Publish schedule. */
const markPublishSwitch = (page) =>
  page.evaluate(() => {
    for (const control of document.querySelectorAll("[role=switch]")) {
      let row = control;
      while (row && !row.textContent.includes("Publish schedule")) row = row.parentElement;
      if (row && row.textContent.length < 140) control.dataset.captureAction = "permission";
    }
  });

const perm = {
  path: `/people/${people["Marcus Owens"].id}`,
  waitFor: "Marcus Owens",
  widths: { wide: [1280, 740], narrow: [390, 720] },
  data: () => {
    const marcus = {
      ...people["Marcus Owens"],
      userId: directoryEntry(people["Marcus Owens"]).userId,
      email: "marcus@willowcreek.example",
      createdAt: "2026-03-02T17:00:00Z",
      joinedAt: "2026-03-02T17:00:00Z",
    };
    return {
      staff: SUPPORTING_STAFF,
      answers: {
        fetchEmployeeById: { employee: marcus },
        fetchEmployeeInvitations: { invitations: [] },
        fetchEmployeeActivity: { entries: [], nextOffset: null },
        "organization/directory": {
          directory: [directoryEntry(marcus)],
          hasMore: false,
          nextOffset: null,
        },
      },
    };
  },
  async run({ page, take }) {
    const editAccess = page.getByRole("button", { name: "Edit admin access" });
    if (!(await editAccess.isVisible())) {
      await page
        .getByRole("button", { name: /access/i })
        .first()
        .click();
    }
    await editAccess.click({ timeout: 10_000 });
    await page.waitForTimeout(900);
    const takeDialog = async (stage) => {
      await markPublishSwitch(page);
      await page
        .getByRole("dialog")
        .last()
        .evaluate((dialog) => {
          dialog.dataset.captureRoot = "";
        });
      await take({ stage, marked: true });
    };
    await takeDialog("off");
    await page.locator(PUBLISH_SWITCH).first().click();
    await page.waitForTimeout(400);
    await takeDialog("on");
  },
};

const BUILDER_ROWS = {
  "Diane Patterson": "D|D|X|X|D||",
  "Laura Marshall": "E||E|X|X||E",
  "Susan Fletcher": "X|V|V|V|D|D|X",
  "Kevin Donovan": "D|D||D|X|X|D",
  "Nathan Callahan": "X|X|D||X|X|X",
  "Janet Morrison": "X|X|X|E||X|X",
};
const minimumStaff = (id, preferredShiftId, staff) => ({
  id,
  orgId: ORG_ID,
  focusAreaId: SKILLED_NURSING,
  jobId: STAFF_JOB,
  preferredShiftId,
  dayOfWeek: null,
  minStaff: staff,
  maxStaff: staff,
});

/** What the Schedule Builder saves, as the draft the page then reads back. */
function saveDraft(cells, request) {
  for (const { employeeId, date, input } of JSON.parse(request.postData()).shifts) {
    let code = "X";
    if (input.absenceTypeId == null) {
      code = input.segments[0].shiftId === DAY_SHIFT ? "D" : "E";
    }
    cells[`${employeeId}_${date}`] = cell(code, { isDraft: true });
  }
  return { success: true };
}

const build = {
  path: "/schedule",
  waitFor: "Diane Patterson",
  widths: { wide: [1440, 800], narrow: [390, 800] },
  data: () => {
    const cells = schedule(NEXT_WEEK, BUILDER_ROWS);
    return {
      staff: Object.keys(BUILDER_ROWS),
      shifts: () => cells,
      coverage: [minimumStaff(1, DAY_SHIFT, 2), minimumStaff(2, EVENING_SHIFT, 1)],
      answers: { "manage:upsertShifts": (request) => saveDraft(cells, request) },
    };
  },
  async run({ page, isNarrow, scene, take }) {
    const button = (name) => page.getByRole("button", { name }).first();
    const showNextWeek = async () => {
      await pickView(page, "1 Week");
      await button(/next/i).click();
      await page.waitForTimeout(900);
    };
    const reload = async () => {
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.getByText("Diane Patterson").first().waitFor({ timeout: 40_000 });
      await page.waitForTimeout(800);
      await showNextWeek();
    };

    await showNextWeek();
    // The builder has no button of its own on a phone, but stays open on one.
    const { width, height } = page.viewportSize();
    if (isNarrow) await page.setViewportSize({ width: 1100, height });
    await page.waitForTimeout(300);
    await button(/Schedule Builder/).click();
    await page.waitForTimeout(500);
    if (isNarrow) await page.setViewportSize({ width, height });
    await page.waitForTimeout(900);
    await take({ stage: "idle", actions: { "Build schedule": "build" } });

    await button(/^Build schedule/).click();
    await page
      .getByText(/changes for/)
      .first()
      .waitFor({ timeout: 20_000 });
    await page.waitForTimeout(500);
    await take({ stage: "ready", actions: { Apply: "apply", Discard: "reset" } });

    await button(/^Apply/).click();
    await page.waitForTimeout(1_200);
    await reload();
    await take({
      stage: "draft",
      actions: { Publish: "publish", Discard: "reset", "Schedule Builder": "reset" },
    });

    const cells = scene.shifts();
    for (const [key, saved] of Object.entries(cells)) {
      if (saved.isDraft) cells[key] = publish(saved);
    }
    await reload();
    await take({ stage: "pub", actions: { "Schedule Builder": "reset" } });
  },
};

/** The web app's pictures, by the name the landing page shows them under. */
export const SCENES = { hero, day, hours, log, perm, build };
