import fs from "node:fs";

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
import { VIEWER } from "./session.mjs";

const THIS_PERIOD = "2026-12-20";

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

/** The landing page's spreadsheet is drawn from the same schedule. */
const HERO_ROWS = JSON.parse(
  fs.readFileSync(
    new URL("../../../apps/web/src/components/landing/hero-schedule.json", import.meta.url),
    "utf8",
  ),
);
const hero = {
  path: "/schedule",
  waitFor: "Thomas Crawford",
  widths: { wide: [1606, 944], narrow: [390, 1500] },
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

/** Who the People list shows, and how each of them gets in. */
const ACCESS_ROLES = {
  "Margaret Sullivan": "super_admin",
  "Marcus Owens": "admin",
  "Carol Henderson": "admin",
  "Diane Patterson": "user",
  "Laura Marshall": "user",
  "Susan Fletcher": "user",
  "Kevin Donovan": "user",
  "Timothy Walsh": "user",
  "Nathan Callahan": "user",
  "Janet Morrison": "user",
};
/** What the demo turns on for a new Admin, who starts with the schedule itself. */
const GRANTS = ["Shift requests edit", "Staff edit"];
const CERTIFICATION_NAMES = { 59: "Registered Nurse", 60: "Nursing Assistant" };
const ROLE_NAMES = { 59: "Director of Nursing" };
const FOCUS_AREA_NAMES = { 52: "Visiting Nursing" };

const renamed = (items, names) =>
  items.map((item) => (names[item.id] ? { ...item, name: names[item.id] } : item));

/** Everyone listed, with an account of their own. */
const listedPeople = (viewerId) =>
  Object.keys(ACCESS_ROLES).map((name, index) => ({
    ...people[name],
    userId:
      name === VIEWER ? viewerId : `00000000-0000-4000-9000-${String(index + 1).padStart(12, "0")}`,
    email: `${name.split(" ")[0].toLowerCase()}@willowcreek.example`,
    joinedAt: "2026-03-02T17:00:00Z",
  }));

const directoryEntry = (person, { orgRole, adminPermissions = null }) => ({
  personId: person.id,
  source: "employee",
  employeeId: person.id,
  employeeNumber: person.employeeNumber,
  avatarColor: person.avatarColor,
  userId: person.userId,
  firstName: person.firstName,
  lastName: person.lastName,
  email: person.email,
  phone: "",
  employeeStatus: "active",
  orgRole,
  hasAppAccess: true,
  focusAreaIds: person.focusAreaIds,
  certificationId: person.certificationId,
  roleIds: person.roleIds,
  seniority: person.seniority,
  lastSignInAt: "2026-12-22T01:00:00Z",
  invitationStatus: null,
  scheduledDepartmentIds: person.departmentIds,
  scheduledDeptAdminIds: [],
  managementDepartmentIds: [],
  managementDeptAdminIds: [],
  departmentIds: person.departmentIds,
  deptAdminIds: [],
  isManagementUser: false,
  membershipUpdatedAt: "2026-12-20T20:00:00Z",
  adminPermissions,
});

/** A Super Admin makes one nurse an Admin, then chooses what they can do. */
const perm = {
  path: "/people",
  waitFor: "Diane Patterson",
  widths: { wide: [1660, 930], narrow: [390, 760] },
  data: ({ viewerId }) => {
    const listed = listedPeople(viewerId);
    const access = Object.fromEntries(
      listed.map(({ userId, firstName, lastName }) => [
        userId,
        { orgRole: ACCESS_ROLES[`${firstName} ${lastName}`] },
      ]),
    );
    return {
      answers: {
        "/organization/bootstrap": {
          ...organization,
          focusAreas: renamed(organization.focusAreas, FOCUS_AREA_NAMES),
          certifications: renamed(organization.certifications, CERTIFICATION_NAMES),
          orgRoles: renamed(organization.orgRoles, ROLE_NAMES),
        },
        "/employees/manage:fetchEmployees": { employees: listed },
        "/organizations/invitations": { invitations: [] },
        "organization/directory": () => ({
          directory: listed.map((person) => directoryEntry(person, access[person.userId])),
          hasMore: false,
          nextOffset: null,
        }),
        "/organizations/access": (request) => {
          const { userId, orgRole, adminPermissions } = JSON.parse(request.postData());
          if (orgRole) access[userId].orgRole = orgRole;
          if (adminPermissions) access[userId].adminPermissions = adminPermissions;
          return {
            user: { id: userId, updatedAt: "2026-12-22T22:40:00Z", ...access[userId] },
          };
        },
      },
    };
  },
  async run({ page, isNarrow, take }) {
    const button = (name) => page.getByRole("button", { name, exact: true }).last();
    const grant = (name) => page.getByRole("switch", { name, exact: true });
    /** Pictures the page with only these buttons working, then presses the first. */
    const show = async (stage, presses, options) => {
      await page.waitForTimeout(700);
      if (!isNarrow) {
        await page.evaluate(() => {
          for (const marked of document.querySelectorAll("[data-capture-action]")) {
            delete marked.dataset.captureAction;
          }
        });
        for (const [control, action] of presses) {
          await control.evaluate(
            (element, name) => {
              element.dataset.captureAction = name;
            },
            `access-${action}`,
            { timeout: 5_000 },
          );
        }
        await take({ stage, ...options });
      }
      await presses[0]?.[0].click({ timeout: 5_000 });
    };

    const toolbar = page.getByPlaceholder(/^Search by name/);
    await toolbar.evaluate((field) => {
      scrollBy({ top: field.getBoundingClientRect().top - 134, behavior: "instant" });
    });
    const row = page.getByRole("row", { name: /Diane Patterson/ });
    await row.evaluate((element) => (element.dataset.captureLabel = "Open Diane Patterson"));
    await show("list", [[row, "panel"]]);
    await show("panel", [
      [button("User"), "roles"],
      [button("Close"), "list"],
    ]);
    await show("roles", [[page.getByRole("option", { name: "Admin", exact: true }), "confirm"]]);
    await show("confirm", [
      [button("Change access role"), "admin"],
      [button("Cancel"), "panel"],
    ]);
    await show("admin", [[button("Edit admin access"), "edit-0"]], { keepsToast: true });
    await show("edit-0", [[grant(GRANTS[0]), "edit-1"]]);
    await show("edit-1", [
      [grant(GRANTS[1]), "edit-2"],
      [grant(GRANTS[0]), "edit-0"],
    ]);
    if (isNarrow) {
      await page.waitForTimeout(700);
      // From the top of a permission, so none is cut under the heading.
      await grant(GRANTS[0]).evaluate((control) => {
        let row = control;
        while (row.parentElement.scrollHeight <= row.parentElement.clientHeight + 100) {
          row = row.parentElement;
        }
        const scroller = row.parentElement;
        for (row = control; row.clientWidth < scroller.clientWidth - 60;) row = row.parentElement;
        const gap = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
        scroller.scrollBy({ top: gap, behavior: "instant" });
      });
      await take({ stage: "edit-2" });
      return;
    }
    await show("edit-2", [
      [button("Save"), "review"],
      [grant(GRANTS[1]), "edit-1"],
    ]);
    await show("review", [[button("Save"), "saved"]]);
    await show("saved", [[button("Close"), "done"]]);
    await show("done", [[row, "saved"]]);
  },
};

const BUILDER_STAFF = [
  "Diane Patterson",
  "Laura Marshall",
  "Susan Fletcher",
  "Kenneth Crawford",
  "Kevin Donovan",
  "Nathan Callahan",
  "Janet Morrison",
];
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

/** What the Schedule Builder saves, answered as the server does. */
function saveDraft(cells, viewerId, request) {
  const results = JSON.parse(request.postData()).shifts.map(({ employeeId, date, input }) => {
    let code = "X";
    if (input.absenceTypeId == null) {
      code = input.segments[0].shiftId === DAY_SHIFT ? "D" : "E";
    }
    const saved = { ...cell(code, { isDraft: true }), createdBy: viewerId, updatedBy: viewerId };
    cells[`${employeeId}_${date}`] = saved;
    return { employeeId, date, status: "saved", cell: saved };
  });
  return { success: true, results };
}

/**
 * Auto-build finishes in a blink here, so this holds it at its own pauses, one
 * after each shift it places, and has it show every step it reports.
 */
function holdPlanning() {
  const startTimer = window.setTimeout;
  const readClock = performance.now.bind(performance);
  const held = [];
  let reads = 0;
  performance.now = () => readClock() + 1_000 * ++reads;
  window.setTimeout = (run, delay, ...rest) =>
    delay ? startTimer(run, delay, ...rest) : held.push(run);
  window.placeNextShift = () => held.splice(0).forEach((run) => run());
  window.letPlanningRun = () => {
    window.setTimeout = startTimer;
    window.placeNextShift();
  };
}
const SHIFTS_A_FRAME = 5;

const build = {
  path: "/schedule",
  waitFor: "Diane Patterson",
  widths: { wide: [1606, 900], narrow: [1606, 800] },
  data: ({ viewerId }) => {
    const cells = {};
    const publishedRanges = [{ startDate: "2026-11-01", endDate: "2027-01-02" }];
    return {
      staff: BUILDER_STAFF,
      shifts: () => cells,
      coverage: [minimumStaff(1, DAY_SHIFT, 3), minimumStaff(2, EVENING_SHIFT, 2)],
      answers: {
        "manage:upsertShifts": (request) => saveDraft(cells, viewerId, request),
        "/schedule/published-ranges": () => ({ ranges: publishedRanges }),
        "/shifts/publish": () => {
          for (const [key, saved] of Object.entries(cells)) cells[key] = publish(saved);
          publishedRanges[0].endDate = "2027-01-16";
          return { summary: {}, discardedPastChanges: 0 };
        },
      },
    };
  },
  async run({ page, isNarrow, take }) {
    // A phone's picture never plays, so it shows only the schedule at the end.
    const show = (stage, actions) => (isNarrow ? undefined : take({ stage, actions }));
    const button = (name) => page.getByRole("button", { name }).first();

    await pickView(page, "2 Weeks");
    await button(/next/i).click();
    await page.waitForTimeout(900);
    await button(/Schedule Builder/).click();
    await page.waitForTimeout(900);
    await show("idle", { "Build schedule": "build" });

    if (!isNarrow) await page.evaluate(holdPlanning);
    await button(/^Build schedule/).click();
    const apply = button("Apply");
    for (let frame = 1; !isNarrow && !(await apply.isVisible()); frame++) {
      if (frame > 40) throw new Error("Auto-build never finished planning");
      await page.waitForTimeout(150);
      await show(`plan-${String(frame).padStart(2, "0")}`, { Stop: "reset" });
      for (let placed = 0; placed < SHIFTS_A_FRAME; placed++) {
        await page.evaluate(() => window.placeNextShift());
        await page.waitForTimeout(20);
      }
    }
    if (!isNarrow) await page.evaluate(() => window.letPlanningRun());
    await apply.waitFor({ timeout: 20_000 });
    await page.waitForTimeout(500);
    await show("ready", { Apply: "apply", Discard: "reset" });

    await apply.click();
    await button("Done").waitFor({ timeout: 20_000 });
    await page.waitForTimeout(500);
    await show("built", { Done: "close", Undo: "reset" });

    await button("Close Schedule Builder").click();
    await page.waitForTimeout(700);
    await show("draft", { Publish: "review", Discard: "reset", "Schedule Builder": "reset" });

    await button(/^Publish/).click();
    const dialog = page.locator("[role=alertdialog]");
    await dialog.waitFor();
    await page.waitForTimeout(900);
    await show("review", { Cancel: "keepDraft", Publish: "publish" });

    await dialog.getByRole("button", { name: /^Publish/ }).click();
    await dialog.waitFor({ state: "detached", timeout: 20_000 });
    await page.waitForTimeout(1_200);
    if (isNarrow) await page.setViewportSize({ width: 390, height: 800 });
    await page.waitForTimeout(900);
    await take({ stage: "pub", actions: isNarrow ? undefined : { "Schedule Builder": "reset" } });
  },
};

/** The web app's pictures, by the name the landing page shows them under. */
export const SCENES = { hero, day, hours, log, perm, build };
