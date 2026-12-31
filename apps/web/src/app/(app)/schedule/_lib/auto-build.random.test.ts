import { describe, expect, it } from "vitest";
import {
  buildAssignmentDefinitionIdsByFocusArea,
  buildCoverageMatrix,
  computeCoverageCategorySnapshots,
  hasShiftStartedAtTimeRanges,
  measureCoverageChange,
  onlyPreferenceBreaks,
  previewCoverageBuild,
  type CoverageDayOverride,
  type CoverageJobPreference,
  type CoverageShiftPreference,
} from "@dubgrid/schedule-core";
import type {
  AssignmentDefinition,
  Employee,
  JobDefinition,
  ScheduleCellInput,
  ScheduleCellStateEntry,
  ShiftCategory,
  ShiftMap,
  ShiftRequest,
} from "@/types";
import { buildCellTimeRanges } from "@/lib/schedule-cell-times";
import { checkCrossDateOverlaps } from "@/lib/schedule-logic";
import { startedShiftsAt } from "@/lib/started-shifts-key";
import { addDays, formatDateKey } from "@/lib/utils";
import { parseLocalDateKey } from "@dubgrid/schedule-core";
import {
  availabilityWithPlanned,
  buildCoverageSuggestionInput,
  draftDayFromShifts,
  fairnessStandingWithPlanned,
  fitRecurringFills,
  hasOpenRequest,
  planDaysOff,
  publishedDayFromShifts,
  rememberedAvailability,
  weekDaysWithPlanned,
  weekHoursWithPlanned,
  workLimitWith,
} from "./coverage-suggestions";

const TIME_ZONE = "America/Los_Angeles";
// Wednesday 4:00 PM: Day has begun and Evening has not (it starts at 4:30 PM).
const NOW = Date.parse("2026-12-30T16:00:00-08:00");
const TODAY = "2026-12-30";
const OFF = 9;
const VACATION = 8;
const keysFrom = (start: string, count: number) =>
  Array.from({ length: count }, (_, index) =>
    formatDateKey(addDays(parseLocalDateKey(start), index)),
  );
const LOADED = keysFrom("2026-12-20", 28);
const PERIOD = keysFrom("2026-12-27", 14);

const shiftCategories: ShiftCategory[] = [
  { id: 1, orgId: "org", name: "Day", startTime: "07:00", endTime: "15:30", sortOrder: 0 },
  { id: 2, orgId: "org", name: "Evening", startTime: "16:30", endTime: "00:30", sortOrder: 1 },
  { id: 3, orgId: "org", name: "Night", startTime: "23:00", endTime: "07:30", sortOrder: 2 },
];
const jobs = [
  { id: 10, name: "Nurse" },
  { id: 11, name: "Supervisor" },
] as unknown as JobDefinition[];
const NURSING = 7;
const MEMORY_CARE = 8;
// Nurses on every shift, a Supervisor by day, and a second area by day and evening.
const WORK = [
  { id: 101, shiftId: 1, jobId: 10, focusAreaId: NURSING },
  { id: 102, shiftId: 2, jobId: 10, focusAreaId: NURSING },
  { id: 103, shiftId: 3, jobId: 10, focusAreaId: NURSING },
  { id: 104, shiftId: 1, jobId: 11, focusAreaId: NURSING },
  { id: 105, shiftId: 1, jobId: 10, focusAreaId: MEMORY_CARE },
  { id: 106, shiftId: 2, jobId: 10, focusAreaId: MEMORY_CARE },
];
const shiftOf = (assignmentId: number) =>
  shiftCategories[WORK.find(({ id }) => id === assignmentId)!.shiftId - 1];
const assignments = WORK.map(({ id, shiftId, jobId, focusAreaId }) => {
  const shift = shiftCategories[shiftId - 1];
  return {
    id,
    orgId: "org",
    label: shift.name,
    name: shift.name,
    shiftId: shift.id,
    categoryId: shift.id,
    jobId,
    focusAreaId,
    sortOrder: id,
    color: "#fff",
    border: "#ddd",
    text: "#111",
  } as AssignmentDefinition;
});

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const workInput = (assignmentId: number): ScheduleCellInput => ({
  kind: "worked",
  segments: [
    {
      shiftId: shiftOf(assignmentId).id,
      jobId: WORK.find(({ id }) => id === assignmentId)!.jobId,
      position: 0,
      isMentored: false,
    },
  ],
  absenceTypeId: null,
  customStartTime: null,
  customEndTime: null,
  seriesId: null,
  fromRecurring: false,
});

/** A cell with its draft and what is published, either of which may be empty. */
function cell(draft: number | null, published: number | null, absence?: number) {
  const segment = (id: number) => ({
    ...workInput(id).segments[0],
    label: "",
    assignmentId: id,
  });
  const snapshot = (id: number | null) =>
    id == null
      ? null
      : { ...workInput(id), label: "", assignmentIds: [id], segments: [segment(id)] };
  const effective =
    absence != null
      ? {
          ...workInput(101),
          kind: "absence",
          segments: [],
          assignmentIds: [],
          label: "",
          absenceTypeId: absence,
        }
      : snapshot(draft);
  return {
    label: "",
    assignmentIds: draft == null ? [] : [draft],
    segments: draft == null ? [] : [segment(draft)],
    isDraft: draft !== published,
    isDelete: draft == null && absence == null,
    draftKind: null,
    absenceTypeId: absence ?? null,
    publishedAbsenceTypeId: absence ?? null,
    publishedAssignmentDefinitionIds: published == null ? [] : [published],
    publishedSegments: published == null ? [] : [segment(published)],
    publishedLabel: "",
    published: snapshot(published),
    effective,
  } as unknown as ScheduleCellStateEntry;
}

function build(seed: number) {
  const random = seeded(seed);
  const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];
  const employees = Array.from(
    { length: 10 },
    (_, index) =>
      ({
        id: `p${index}`,
        firstName: `P${index}`,
        lastName: "",
        status: "active",
        focusAreaIds: index < 6 ? [NURSING] : index < 8 ? [MEMORY_CARE] : [NURSING, MEMORY_CARE],
        certificationIds: [],
        roleIds: [],
      }) as unknown as Employee,
  );
  const areasOf = new Map(employees.map(({ id, focusAreaIds }) => [id, focusAreaIds]));
  const idsFor = (employeeId: string) =>
    WORK.filter((work) => areasOf.get(employeeId)!.includes(work.focusAreaId)).map(({ id }) => id);
  const choose = (items: number[]) => {
    const chosen = items.filter(() => random() < 0.4);
    return chosen.length > 0 ? chosen : [pick(items)];
  };
  const mode = () => (random() < 0.4 ? ("only" as const) : ("prefers" as const));
  const preferences = new Map<string, CoverageShiftPreference>();
  const jobPreferences = new Map<string, CoverageJobPreference>();
  for (const { id } of employees) {
    if (random() < 0.5) preferences.set(id, { mode: mode(), shiftIds: choose([1, 2, 3]) });
    if (random() < 0.3) jobPreferences.set(id, { mode: mode(), jobIds: choose([10, 11]) });
  }
  const shifts: ShiftMap = {};
  const requests: ShiftRequest[] = [];
  for (const { id } of employees) {
    const own = idsFor(id);
    for (const dateKey of LOADED) {
      const roll = random();
      if (roll < 0.12) shifts[`${id}_${dateKey}`] = cell(pick(own), null);
      else if (roll < 0.2) shifts[`${id}_${dateKey}`] = cell(null, pick(own));
      else if (roll < 0.26) {
        const same = pick(own);
        shifts[`${id}_${dateKey}`] = cell(same, same);
      } else if (roll < 0.31) shifts[`${id}_${dateKey}`] = cell(null, null, VACATION);
      else if (roll < 0.34) {
        requests.push({
          id: `${id}${dateKey}`,
          type: "swap",
          status: "open",
          requesterEmpId: id,
          requesterShiftDate: dateKey,
        } as unknown as ShiftRequest);
      }
    }
  }
  const dates = PERIOD.map(parseLocalDateKey);
  const focusAreas = [
    { id: NURSING, name: "Nursing" },
    { id: MEMORY_CARE, name: "Memory Care" },
  ];
  const coverage = {
    focusAreas,
    shiftCategories,
    assignments,
    requirements: WORK.map((work) => ({
      focusAreaId: work.focusAreaId,
      jobId: work.jobId,
      preferredShiftId: work.shiftId,
      assignmentId: null,
      dayOfWeek: null,
      minStaff: 1 + Math.floor(random() * 2),
      maxStaff: random() < 0.5 ? 3 : null,
    })),
    employeesByFocusArea: new Map(
      focusAreas.map((area) => [
        area.id,
        employees.filter((employee) => employee.focusAreaIds.includes(area.id)),
      ]),
    ),
    assignmentIdsByFocusArea: buildAssignmentDefinitionIdsByFocusArea(focusAreas, assignments),
  } as unknown as Parameters<typeof buildCoverageSuggestionInput>[0]["coverage"];
  const hasStarted = startedShiftsAt({
    now: NOW,
    timeZone: TIME_ZONE,
    rangesByShift: assignments.map((assignment) => [
      assignment.id,
      [{ start: shiftOf(assignment.id).startTime! }],
    ]),
  });
  const snapshots = (day: typeof draftDayFromShifts) =>
    computeCoverageCategorySnapshots({
      ...coverage,
      dates,
      assignmentIdsForKey: (employeeId, date) =>
        day(shifts, employeeId, formatDateKey(date)).assignmentIds,
      includeContributors: true,
    });
  const matrix = buildCoverageMatrix({
    draft: snapshots(draftDayFromShifts),
    published: snapshots(publishedDayFromShifts),
    dates,
    publishedDateKeys: new Set(PERIOD),
    isStarted: (snapshot) =>
      snapshot.eligibleAssignmentDefinitionIds.every((id) =>
        hasStarted(formatDateKey(snapshot.date), id),
      ),
  });
  const adapter = {
    matrix,
    coverage,
    mentoredCredit: 0.5,
    shifts,
    employees,
    assignments,
    shiftCategories,
    jobs,
    requests,
    focusAreaNames: new Map(),
    assignmentNames: new Map(),
    absenceNames: new Map(),
    loadedDateKeys: LOADED,
    hasStarted,
    maxDaysInARow: 5,
    maxDaysInAWeek: 5,
    noDoubleShifts: true,
    preferences,
    jobPreferences,
  };
  const { engine } = buildCoverageSuggestionInput(adapter);

  const recurring = employees.flatMap(({ id }) => {
    const weekdays = new Map(
      [0, 1, 2, 3, 4, 5, 6].flatMap((day) =>
        random() < 0.3 ? [[day, pick(idsFor(id))] as const] : [],
      ),
    );
    return PERIOD.filter((dateKey) => dateKey >= TODAY && !shifts[`${id}_${dateKey}`]).flatMap(
      (dateKey) => {
        const assignmentId = weekdays.get(parseLocalDateKey(dateKey).getDay());
        return assignmentId
          ? [{ employeeId: id, dateKey, assignmentId, input: workInput(assignmentId) }]
          : [];
      },
    );
  });
  const rangesOf = buildCellTimeRanges(assignments, shiftCategories);
  const { kept } = fitRecurringFills(recurring, shifts, {
    maxDaysInARow: 5,
    maxDaysInAWeek: 5,
    times: {
      rangesOf,
      hasStarted: (shiftDate, timeRanges) =>
        hasShiftStartedAtTimeRanges({
          shiftDate,
          timeRanges,
          now: new Date(NOW),
          timeZone: TIME_ZONE,
        }),
    },
  });
  const base: CoverageDayOverride[] = kept.map(({ employeeId, dateKey, assignmentId }) => ({
    employeeId,
    dateKey,
    side: "draft",
    day: {
      assignmentIds: [assignmentId],
      mentoredAssignmentIds: [],
      absenceTypeId: null,
      restOfDayAbsenceTypeId: null,
    },
  }));
  const ownAvailability = rememberedAvailability(adapter);
  const options = {
    baseOverrides: base,
    availabilityWith: (planned: ReadonlyArray<CoverageDayOverride>) =>
      availabilityWithPlanned(adapter, planned, ownAvailability),
    overtime: { thresholdHours: 40, weekHours: weekHoursWithPlanned(adapter) },
    fairness: { standing: fairnessStandingWithPlanned(adapter, PERIOD) },
    topUp: {
      employeeIds: employees.map(({ id }) => id),
      target: () => 5,
      weekDays: weekDaysWithPlanned(adapter, OFF),
    },
  };
  const preview = previewCoverageBuild(
    {
      ...engine,
      availability: ownAvailability,
      workLimit: workLimitWith(adapter),
    },
    options,
  );
  const planned = [...base, ...preview.fixes.flatMap((fix) => fix.overrides)];
  const daysOff = planDaysOff({
    shifts,
    planned,
    employeeIds: employees.map(({ id }) => id),
    dateKeys: PERIOD.filter((dateKey) => dateKey >= TODAY),
    absenceTypeId: OFF,
    todayKey: TODAY,
    holdsBlank: (employeeId, dateKey) => hasOpenRequest(requests, employeeId, dateKey),
  });
  return {
    engine,
    adapter,
    preview,
    planned,
    daysOff,
    shifts,
    requests,
    employees,
    hasStarted,
    rangesOf,
    base,
  };
}

/** Every rule a build broke, so a failure names them all at once. */
function brokenRules(seed: number): string[] {
  const world = build(seed);
  const { planned, shifts, requests, hasStarted, rangesOf } = world;
  const broken: string[] = [];
  const written = new Map(planned.map((day) => [`${day.employeeId}_${day.dateKey}`, day.day]));
  const dayOf = (id: string, dateKey: string) =>
    written.get(`${id}_${dateKey}`) ?? draftDayFromShifts(shifts, id, dateKey);
  const rangesOn = (id: string, dateKey: string) =>
    dayOf(id, dateKey).assignmentIds.flatMap((assignmentId) => rangesOf(workInput(assignmentId)));
  const say = (rule: string, id: string, dateKey: string) =>
    broken.push(`seed ${seed}: ${rule} ${id} ${dateKey}`);

  if (written.size !== planned.length) broken.push(`seed ${seed}: a day was written twice`);
  for (const { employeeId: id, dateKey, day } of planned) {
    const before = draftDayFromShifts(shifts, id, dateKey);
    const changed = [
      ...before.assignmentIds.filter((item) => !day.assignmentIds.includes(item)),
      ...day.assignmentIds.filter((item) => !before.assignmentIds.includes(item)),
    ];
    if (changed.some((assignmentId) => hasStarted(dateKey, assignmentId))) {
      say("changed started work", id, dateKey);
    }
    if (dateKey < TODAY) say("wrote a past day", id, dateKey);
    if (before.absenceTypeId != null) say("wrote over an absence", id, dateKey);
    if (day.assignmentIds.length > 1) say("gave a double shift", id, dateKey);
    if (day.assignmentIds.length === 0) continue;
    const date = parseLocalDateKey(dateKey);
    const beside = {
      prev: rangesOn(id, formatDateKey(addDays(date, -1))),
      next: rangesOn(id, formatDateKey(addDays(date, 1))),
    };
    if (checkCrossDateOverlaps(rangesOn(id, dateKey), beside).length > 0) {
      say("overlapped the day beside", id, dateKey);
    }
    const works = (offset: number) =>
      dayOf(id, formatDateKey(addDays(date, offset))).assignmentIds.length > 0;
    let run = 1;
    for (let offset = -1; works(offset); offset -= 1) run += 1;
    for (let offset = 1; works(offset); offset += 1) run += 1;
    if (run > 5) say(`made ${run} days in a row`, id, dateKey);
    const week = [0, 1, 2, 3, 4, 5, 6].filter((day) => works(day - date.getDay())).length;
    if (week > 5) say(`made ${week} days in a week`, id, dateKey);
  }
  for (const fix of world.preview.fixes) {
    const { dateKey } = fix.subject;
    if (fix.kind === "assign" && hasOpenRequest(requests, fix.employeeId!, dateKey)) {
      say("planned a day with a request", fix.employeeId!, dateKey);
    }
  }
  for (const { employeeId, dateKey } of world.daysOff.writes) {
    if (dayOf(employeeId, dateKey).assignmentIds.length > 0)
      say("day off on work", employeeId, dateKey);
    if (hasOpenRequest(requests, employeeId, dateKey))
      say("day off on a request", employeeId, dateKey);
  }
  // Counts carried from step to step match a count from nothing.
  const shortNow = world.preview
    .matrix!.rows.flatMap((row) =>
      row.cells.flatMap((cell) =>
        cell && !cell.past && cell.kind === "short"
          ? [`${row.rowKey} ${cell.dateKey} ${cell.draft.required - cell.draft.actual}`]
          : [],
      ),
    )
    .sort();
  const shortListed = world.preview.shortCells
    .map((cell) => `${cell.rowKey} ${cell.dateKey} ${cell.staffShort}`)
    .sort();
  if (shortNow.join() !== shortListed.join()) broken.push(`seed ${seed}: miscounted short shifts`);
  // One person's day is measured by a shortcut; a second person, unchanged, counts it in full.
  for (const override of planned) {
    const other = world.employees.find(({ id }) => id !== override.employeeId)!.id;
    const same: CoverageDayOverride = {
      ...override,
      employeeId: other,
      day: draftDayFromShifts(shifts, other, override.dateKey),
    };
    const quick = measureCoverageChange(world.engine, [override]);
    const full = measureCoverageChange(world.engine, [override, same]);
    if (JSON.stringify(quick) !== JSON.stringify(full)) {
      say("mismeasured", override.employeeId, override.dateKey);
    }
  }
  const assignmentOfRow = new Map(
    world.preview.matrix!.rows.map((row) => [
      row.rowKey,
      row.cells.find((cell) => cell)!.preferredOpenAssignmentDefinitionId,
    ]),
  );
  // An Only preference holds for every shift the build chose, and nobody gets work they
  // like less while the work they prefer that day stays short of them.
  const likes = fairnessStandingWithPlanned(world.adapter, PERIOD);
  const LIKING = ["match", "none", "part", "other"];
  type Fix = (typeof world.preview.fixes)[number];
  // Coverage and 40 hours come before a preference.
  const leavesMoreShort = (fix: Fix, short: { staffShort: number }) => {
    const left = world.preview
      .matrix!.rows.find((row) => row.rowKey === fix.subject.rowKey)!
      .cells.find((cell) => cell?.dateKey === fix.subject.dateKey)!.draft;
    return short.staffShort > 1 && left.actual === left.required;
  };
  const weekHours = weekHoursWithPlanned(world.adapter);
  const goesOverForty = (fix: Fix, other: number) => {
    const swapped = planned.map((day) =>
      fix.overrides.includes(day) ? { ...day, day: { ...day.day, assignmentIds: [other] } } : day,
    );
    const hours = (days: CoverageDayOverride[]) =>
      weekHours(fix.employeeId!, fix.subject.dateKey, days);
    return hours(swapped) > 40 && hours(planned) <= 40;
  };
  for (const fix of world.preview.fixes) {
    const id = fix.employeeId!;
    const { dateKey, assignmentId } = fix.subject;
    const work = WORK.find((item) => item.id === assignmentId)!;
    const breaks = onlyPreferenceBreaks(
      work.shiftId,
      work.jobId,
      world.adapter.preferences.get(id),
      world.adapter.jobPreferences.get(id),
    );
    if (breaks.shift || breaks.job) say("broke an Only preference", id, dateKey);
    if (fix.kind !== "assign") continue;
    const without = availabilityWithPlanned(
      world.adapter,
      planned.filter((day) => !fix.overrides.includes(day)),
    );
    const liking = (item: number) =>
      LIKING.indexOf(likes(id, dateKey, item, []).preference ?? "none");
    for (const short of world.preview.shortCells) {
      const other = assignmentOfRow.get(short.rowKey)!;
      const area = WORK.find((item) => item.id === other)!.focusAreaId;
      if (
        short.dateKey === dateKey &&
        world.employees.find((person) => person.id === id)!.focusAreaIds.includes(area) &&
        liking(other) < liking(assignmentId) &&
        without(id, dateKey, other).kind === "free" &&
        !leavesMoreShort(fix, short) &&
        !goesOverForty(fix, other)
      ) {
        say(`got ${assignmentId} though ${other}, which they prefer, stayed short`, id, dateKey);
      }
    }
  }
  // Whoever could still take a shift left short, by the page's own rules.
  const free = availabilityWithPlanned(world.adapter, planned);
  for (const { rowKey, dateKey } of world.preview.shortCells) {
    const assignmentId = assignmentOfRow.get(rowKey)!;
    const reasons = new Map(
      world.preview.skipped
        .filter((entry) => entry.rowKey === rowKey && entry.dateKey === dateKey)
        .map((entry) => [entry.employeeId, entry.reason.kind]),
    );
    for (const { id, focusAreaIds } of world.employees) {
      const area = WORK.find((work) => work.id === assignmentId)!.focusAreaId;
      if (!focusAreaIds.includes(area)) continue;
      const now = free(id, dateKey, assignmentId);
      const waiting = hasOpenRequest(requests, id, dateKey);
      const holdsIt = dayOf(id, dateKey).assignmentIds.includes(assignmentId);
      if (now.kind === "free" && !waiting) say(`left ${rowKey} short though free`, id, dateKey);
      if (!holdsIt && !waiting && reasons.has(id) && reasons.get(id) !== now.kind) {
        say(`said ${reasons.get(id)}, is ${now.kind}`, id, dateKey);
      }
    }
  }
  return broken;
}

describe("Auto-build on random schedules", () => {
  it("keeps every rule it states, partway through today", () => {
    const seeds = Array.from(
      { length: Number(process.env.AUTO_BUILD_SEEDS ?? 200) },
      (_, i) => i + 1,
    );
    expect(seeds.flatMap(brokenRules)).toEqual([]);
  }, 60_000);
});
