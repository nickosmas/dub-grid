// What the Schedule marks: requests that wait, drafts, and what a publish changed.
// The grid Learn DubGrid shows has few of them, so Help has weeks of its own.
import { cell, people, schedule } from "../landing-pictures/web/willow-creek.mjs";
import { addDays, managerScene, NEXT_WEEK, request, side } from "./scenes.mjs";
import { boxOf, nameRows, openNextWeek, scheduleCrop, WEEK_WIDTH } from "./screens.mjs";

const COLLEAGUE = "00000000-0000-4000-9000-000000000077";
const PUBLISHED_AT = "2026-12-22T22:20:00Z";
const APPROVED_AT = "2026-12-22T22:10:00Z";

const dateOf = (day) => addDays(NEXT_WEEK, day);
const keyOf = (name, day) => `${people[name].id}_${dateOf(day)}`;

/** One week of codes a person, under the marks a scene adds. */
function marked(rows, answers, change = () => {}) {
  const cells = schedule(NEXT_WEEK, rows);
  change(cells);
  const own = answers instanceof Function ? answers(cells) : answers;
  return (options) => {
    const scene = managerScene(options);
    return {
      ...scene,
      staff: Object.keys(rows),
      shifts: () => cells,
      answers: {
        ...scene.answers,
        // What is short would stand between the marks.
        "/organization/bootstrap": {
          ...scene.answers["/organization/bootstrap"],
          coverageRequirements: [],
        },
        ":fetchShiftRequests": { requests: [] },
        ...own,
      },
    };
  };
}

/** A teammate's turn, a manager's turn, a shift someone would get and a claimed open shift. */
const requestMarks = marked(
  {
    "Margaret Sullivan": "D|D|E|D|D|X|X",
    "Thomas Crawford": "E|X|E|E|X|E|E",
    "Carol Henderson": "E|||X|E|E|X",
    "Diane Patterson": "D|X|D|D|D|D|X",
  },
  {
    ":fetchShiftRequests": {
      requests: [
        request(
          1,
          "swap",
          {
            ...side("requester", "Margaret Sullivan", dateOf(0), "D"),
            ...side("target", "Thomas Crawford", dateOf(0), "E"),
          },
          { status: "open" },
        ),
        request(2, "pickup", {
          ...side("requester", "Margaret Sullivan", dateOf(2), "E"),
          ...side("target", "Carol Henderson", dateOf(2), "E"),
          targetShiftDate: null,
        }),
        request(
          3,
          "pickup",
          {
            ...side("requester", "Laura Marshall", dateOf(1), "E"),
            ...side("target", "Carol Henderson", dateOf(1), "E"),
            targetShiftDate: null,
          },
          { parentRequestId: "00000000-0000-4000-a000-000000000009" },
        ),
      ],
    },
  },
);

const DRAFTED = { createdBy: COLLEAGUE, updatedBy: COLLEAGUE };

/** A shift on its way from one code to another; its key says it is the same shift. */
function changed(from, to) {
  const before = cell(from);
  const after = cell(to, { isDraft: true });
  const { shiftKey } = before.segments[0];
  for (const segments of [after.segments, after.effective.segments]) {
    segments[0].shiftKey = shiftKey;
  }
  const { draft: _draft, isDraft: _isDraft, draftKind: _kind, ...published } = before;
  return {
    ...after,
    draftKind: "modified",
    ...Object.fromEntries(Object.entries(published).filter(([key]) => key.startsWith("published"))),
  };
}

function removed(code) {
  const before = cell(code);
  const none = {
    ...before.effective,
    kind: "deleted",
    segments: [],
    assignmentIds: [],
    absenceTypeId: null,
    label: "",
  };
  return {
    ...before,
    draft: none,
    effective: none,
    segments: [],
    assignmentIds: [],
    absenceTypeId: null,
    label: "",
    isDraft: true,
    isDelete: true,
    draftKind: "deleted",
  };
}

const draftMarks = marked(
  {
    "Margaret Sullivan": "D|D||D|D|X|X",
    "Thomas Crawford": "X|E|E|E|X|E|E",
    "Carol Henderson": "E|E|E|X|E|E|X",
  },
  {
    "/schedule/actor-names": { names: { [COLLEAGUE]: "Marcus Owens" } },
  },
  (cells) => {
    cells[keyOf("Margaret Sullivan", 0)] = changed("D", "E");
    cells[keyOf("Margaret Sullivan", 2)] = cell("D", { isDraft: true });
    cells[keyOf("Carol Henderson", 0)] = removed("E");
    cells[keyOf("Thomas Crawford", 1)] = { ...changed("E", "D"), ...DRAFTED };
  },
);

const OWN_KEY = "00000000-0000-4000-e000-00000000000";

/** A shift by its code, wearing the lasting key that says which shift it is. */
function shiftOf(code, shiftKey) {
  const { effective } = cell(code);
  effective.segments[0].shiftKey = shiftKey;
  return effective;
}
const record = (kind, from, to, requestRole = null) => {
  const [item] = (to ?? from).segments;
  const read = (state) =>
    state && { shiftId: state.segments[0].shiftId, jobId: item.jobId, start: null, end: null };
  return {
    item: "shift",
    shiftKey: item.shiftKey,
    kind,
    from: read(from),
    to: read(to),
    requestRole,
  };
};

/** One day in a publish or an approval, as it was and as it is. */
const dayChange = (name, day, before, after, shiftChanges, approvedRequest = null) => ({
  empId: people[name].id,
  date: dateOf(day),
  kind: !before ? "new" : after ? "modified" : "deleted",
  isNewAddition: !before,
  approvedRequest,
  from: before?.assignmentIds ?? [],
  to: after?.assignmentIds ?? [],
  fromState: before,
  toState: after,
  fromSegments: before?.segments ?? [],
  toSegments: after?.segments ?? [],
  fromAbsenceTypeId: null,
  toAbsenceTypeId: after?.absenceTypeId ?? null,
  updatedBy: COLLEAGUE,
  shiftChanges,
});

const PUBLISHED_ROWS = {
  "Margaret Sullivan": "E|D|D|D|D|X|X",
  "Thomas Crawford": "X||E|E|X|E|E",
  "Carol Henderson": "|D|S|E|E|X|X",
  "Diane Patterson": "X|E|D|D|D|D|X",
  "Laura Marshall": "E|D|X|E|E|X|E",
};

function publishedEntries(cells) {
  const now = (name, day) => cells[keyOf(name, day)].effective;
  const keyNow = (name, day) => now(name, day).segments[0].shiftKey;
  const entry = (id, publishedAt, changes, requestId = null) => ({
    id: `00000000-0000-4000-d000-00000000000${id}`,
    publishedBy: COLLEAGUE,
    publishedByName: "Marcus Owens",
    startDate: NEXT_WEEK,
    endDate: dateOf(6),
    changeCount: changes.length,
    changes,
    noteChanges: [],
    publishedAt,
    requestId,
  });
  const approval = (id, type, requester, target) => ({
    requestId: `00000000-0000-4000-a000-00000000000${id}`,
    type,
    requesterEmpId: people[requester].id,
    targetEmpId: target ? people[target].id : null,
    fromCallOff: false,
  });
  const pickup = approval(4, "pickup", "Carol Henderson", "Laura Marshall");
  const swap = approval(5, "swap", "Diane Patterson", "Laura Marshall");
  const callOff = approval(6, "calloff", "Carol Henderson");

  const wasDay = shiftOf("D", keyNow("Margaret Sullivan", 0));
  const wasEvening = shiftOf("E", `${OWN_KEY}1`);
  const offered = shiftOf("E", keyNow("Laura Marshall", 0));
  const dianes = shiftOf("D", keyNow("Laura Marshall", 1));
  const lauras = shiftOf("E", keyNow("Diane Patterson", 1));
  const calledOff = shiftOf("E", `${OWN_KEY}2`);
  return [
    entry(1, PUBLISHED_AT, [
      dayChange("Margaret Sullivan", 0, wasDay, now("Margaret Sullivan", 0), [
        record("changed", wasDay, now("Margaret Sullivan", 0)),
      ]),
      dayChange("Margaret Sullivan", 2, null, now("Margaret Sullivan", 2), [
        record("added", null, now("Margaret Sullivan", 2)),
      ]),
      dayChange("Thomas Crawford", 1, wasEvening, null, [record("removed", wasEvening, null)]),
    ]),
    entry(
      2,
      APPROVED_AT,
      [
        dayChange(
          "Carol Henderson",
          0,
          offered,
          null,
          [record("removed", offered, null, "given")],
          pickup,
        ),
        dayChange(
          "Laura Marshall",
          0,
          null,
          now("Laura Marshall", 0),
          [record("added", null, now("Laura Marshall", 0), "taken")],
          pickup,
        ),
      ],
      pickup.requestId,
    ),
    entry(
      3,
      APPROVED_AT,
      [
        dayChange(
          "Diane Patterson",
          1,
          dianes,
          now("Diane Patterson", 1),
          [
            record("removed", dianes, null, "given"),
            record("added", null, now("Diane Patterson", 1), "taken"),
          ],
          swap,
        ),
        dayChange(
          "Laura Marshall",
          1,
          lauras,
          now("Laura Marshall", 1),
          [
            record("removed", lauras, null, "given"),
            record("added", null, now("Laura Marshall", 1), "taken"),
          ],
          swap,
        ),
      ],
      swap.requestId,
    ),
    entry(
      4,
      APPROVED_AT,
      [
        dayChange(
          "Carol Henderson",
          2,
          calledOff,
          now("Carol Henderson", 2),
          [record("removed", calledOff, null, "called_off")],
          callOff,
        ),
      ],
      callOff.requestId,
    ),
  ];
}

const publishedMarks = marked(PUBLISHED_ROWS, (cells) => {
  const entries = publishedEntries(cells);
  return {
    "/schedule/publish-history": { entries },
    "/schedule/publish-history/recent": { entries },
    "/schedule/actor-names": { names: { [COLLEAGUE]: "Marcus Owens" } },
  };
});

/** A week with nobody missing, so its Open Shifts row holds none. */
const nothingOpen = marked(
  {
    "Margaret Sullivan": "D|D|D|D|D|X|X",
    "Thomas Crawford": "E|E|E|E|X|E|E",
  },
  {},
);

/** The Open Shifts row under the pointer, which is when its add buttons show. */
async function takeOpenRow(page, take, screen, pointAt) {
  const { crop } = await scheduleCrop(page);
  const [left, top, width] = crop;
  await page.locator(pointAt).first().hover();
  await page.waitForTimeout(600);
  // The row grows under the pointer and moves the people below it down.
  const [, rowTop, , rowHeight] = await boxOf(page, '[data-piece="row-1"]');
  await take(screen, { crop: [left, top, width, rowTop + rowHeight - top], pointAt });
}
const OPEN_ROW = ".dg-open-shifts-row";

const codes = (scene) => () => scene();
const names = (scene) => () => scene({ shiftDisplayMode: "name" });

const WEEKS = {
  requestMarks,
  draftMarks,
  publishedMarks,
  openRow: managerScene,
  openRowEmpty: nothingOpen,
};

/** Each week of marks, by code and by full name. */
export const MARK_SCREENS = Object.fromEntries(
  Object.entries(WEEKS).flatMap(([name, scene]) =>
    [
      // Only days as wide as a computer shows them have room for "Add open shift".
      [name, codes(scene), WEEK_WIDTH[name === "openRowEmpty" ? "names" : "codes"]],
      [`${name}Names`, names(scene), WEEK_WIDTH.names],
    ].map(([screen, ofScene, width]) => [
      screen,
      {
        scene: ofScene,
        size: [width, 900],
        async run({ page, origin, take }) {
          await page.goto(`${origin}/schedule`, { waitUntil: "domcontentloaded" });
          await openNextWeek(page, "Margaret Sullivan");
          if (name === "publishedMarks") {
            await page.getByRole("button", { name: "Highlight changes" }).first().click();
            await page.waitForTimeout(900);
          }
          await nameRows(page);
          // Pointing at a button would open its hint over the row.
          if (name === "openRow") return takeOpenRow(page, take, screen, `${OPEN_ROW} > *`);
          if (name === "openRowEmpty") {
            return takeOpenRow(page, take, screen, `${OPEN_ROW} > :nth-child(3)`);
          }
          await take(screen, await scheduleCrop(page));
        },
      },
    ]),
  ),
);
