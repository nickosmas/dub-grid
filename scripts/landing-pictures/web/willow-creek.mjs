// The invented care facility in the web pictures: the answers its API gives.
import fs from "node:fs";

const readJson = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), "utf8"));

export const organization = readJson("./organization.json");
export const ORG_ID = organization.org.id;
export const SKILLED_NURSING = 49;
export const STAFF_JOB = 43;
export const DAY_SHIFT = 79;
export const EVENING_SHIFT = 80;

const CREATED = "2026-10-20T20:00:00Z";

/** Everyone in the pictures, by name. */
export const people = Object.fromEntries(
  readJson("./people.json").map((person) => [
    `${person.firstName} ${person.lastName}`,
    {
      employmentType: "full_time",
      status: "active",
      statusChangedAt: null,
      statusNote: "",
      awayUntil: null,
      awayAbsenceTypeId: null,
      suspendedAt: null,
      suspendedUntil: null,
      plannedStatus: null,
      plannedFrom: null,
      plannedUntil: null,
      plannedAbsenceTypeId: null,
      firstDay: null,
      phone: "",
      email: "",
      contactNotes: "",
      archivedAt: null,
      userId: null,
      version: 1,
      createdAt: CREATED,
      joinedAt: null,
      ...person,
    },
  ]),
);

/** Shift and job behind each code the schedules below are written in. */
const SHIFT_CODES = {
  D: [DAY_SHIFT, STAFF_JOB],
  Ds: [DAY_SHIFT, 44],
  E: [EVENING_SHIFT, STAFF_JOB],
  Es: [EVENING_SHIFT, 44],
  N: [83, STAFF_JOB],
  VN: [84, STAFF_JOB],
  // Sheltered Care's own day and evening shifts.
  sD: [81, STAFF_JOB],
  sE: [82, STAFF_JOB],
  // The office is work without a shift.
  Ofc: [null, 41],
};
const ABSENCE_CODES = { X: 133, V: 134, S: 135, H: 140 };

let shiftKeys = 0;
const nextShiftKey = () => `00000000-0000-4000-8000-${String(++shiftKeys).padStart(12, "0")}`;

function segment(code, position) {
  const [shiftId, jobId] = SHIFT_CODES[code];
  const definition = organization.allAssignmentDefinitions.find(
    (candidate) => candidate.shiftId === shiftId && candidate.jobId === jobId,
  );
  return {
    assignmentId: definition.id,
    label: definition.label,
    shiftId,
    jobId,
    position,
    shiftName: null,
    shiftAbbr: null,
    jobName: null,
    jobAbbr: null,
    focusAreaId: shiftId == null ? SKILLED_NURSING : null,
    showJobOnGrid: false,
    isShiftless: shiftId == null,
    isShiftOnly: false,
    isMentored: false,
    shiftKey: nextShiftKey(),
    startTime: null,
    endTime: null,
  };
}

const publishedSide = (state) => ({
  draft: null,
  isDraft: false,
  draftKind: null,
  published: state,
  publishedAssignmentDefinitionIds: state.assignmentIds,
  publishedSegments: state.segments,
  publishedLabel: state.label,
  publishedAbsenceTypeId: state.absenceTypeId,
});
const draftSide = (state) => ({
  draft: state,
  isDraft: true,
  draftKind: "new",
  published: null,
  publishedAssignmentDefinitionIds: [],
  publishedSegments: [],
  publishedLabel: "",
  publishedAbsenceTypeId: null,
});

/** One day of one person, from a code such as "D", "X" or "Ofc+E". */
export function cell(code, { isDraft = false } = {}) {
  const absenceTypeId = ABSENCE_CODES[code] ?? null;
  const segments = absenceTypeId ? [] : code.split("+").map(segment);
  const state = {
    kind: absenceTypeId ? "absence" : "worked",
    segments,
    absenceTypeId,
    customStartTime: null,
    customEndTime: null,
    seriesId: null,
    fromRecurring: false,
    label: absenceTypeId ? code : segments.map(({ label }) => label).join("/"),
    assignmentIds: segments.map(({ assignmentId }) => assignmentId),
    restOfDayAbsenceTypeId: null,
    restOfDayAbsenceStartTime: null,
    restOfDayAbsenceEndTime: null,
  };
  return {
    effective: state,
    label: state.label,
    segments,
    assignmentIds: state.assignmentIds,
    isDelete: false,
    seriesId: null,
    fromRecurring: false,
    customStartTime: null,
    customEndTime: null,
    publishedCustomStartTime: null,
    publishedCustomEndTime: null,
    absenceTypeId,
    restOfDayAbsenceTypeId: null,
    publishedRestOfDayAbsenceTypeId: null,
    restOfDayAbsenceStartTime: null,
    restOfDayAbsenceEndTime: null,
    publishedRestOfDayAbsenceStartTime: null,
    publishedRestOfDayAbsenceEndTime: null,
    version: 1,
    createdBy: null,
    updatedBy: null,
    createdAt: CREATED,
    updatedAt: CREATED,
    ...(isDraft ? draftSide(state) : publishedSide(state)),
  };
}

export const publish = (draftCell) => ({ ...draftCell, ...publishedSide(draftCell.effective) });

const addDays = (date, days) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** A published schedule from one line of codes a person, starting on `start`. */
export function schedule(start, rows) {
  const cells = {};
  for (const [name, codes] of Object.entries(rows)) {
    codes.split("|").forEach((code, day) => {
      if (code) cells[`${people[name].id}_${addDays(start, day)}`] = cell(code);
    });
  }
  return cells;
}
