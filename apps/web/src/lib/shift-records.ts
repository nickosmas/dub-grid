// One person's shift records for a period (the staff page's Shifts tab, item
// 55d): one row per day they work, spelled out, newest first.

import {
  addDaysToIsoDate,
  cellStateToChangeDay,
  describeShiftChange,
  describeShiftChangeFields,
  formatScheduleTimeRange,
  splitSegmentTimes,
  type ShiftChangeResolvers,
} from "@dubgrid/schedule-core";
import { computeShiftDurationHours } from "@/lib/dashboard-stats";
import { buildCsv } from "@/lib/csv";
import { buildShiftChangeResolvers, cellStateFromParts } from "@/lib/shift-change-web";
import type {
  AbsenceType,
  AssignmentDefinition,
  FocusArea,
  JobDefinition,
  ScheduleCellStateEntry,
  ShiftCategory,
  ShiftMap,
} from "@/types";

export type ShiftRecordState = "draft" | "published" | "corrected";

export interface ShiftRecord {
  date: string;
  /** Each worked shift that day, spelled out: "Day Shift". */
  shifts: Array<{ name: string; jobName: string | null; time: string | null }>;
  focusArea: string | null;
  hours: number;
  state: ShiftRecordState;
  /** What a draft does to the published day. */
  draftKind: "new" | "modified" | "deleted" | null;
  /** What a draft changed, as it was published: "7:00 AM - 3:00 PM" when only the time moved. */
  was: string | null;
  correctionReason: string | null;
  /** What a corrected day was before its first correction, such as "Was Day Shift 7:00 AM - 3:00 PM". */
  correctedFrom: string | null;
  /** An absence beside the shifts, such as "Sick". */
  absenceName: string | null;
  noteCount: number;
}

export interface ShiftRecordCorrection {
  reason: string | null;
  correctedFrom: string | null;
}

export interface ShiftRecordLookups {
  assignmentById: Map<number, AssignmentDefinition>;
  shiftById: Map<number, ShiftCategory>;
  jobById: Map<number, JobDefinition>;
  focusAreaById: Map<number, FocusArea>;
  absenceById: Map<number, AbsenceType>;
}

function describeAssignments(ids: number[], lookups: ShiftRecordLookups) {
  return ids
    .map((id) => lookups.assignmentById.get(id))
    .filter((item): item is AssignmentDefinition => Boolean(item))
    .map((assignment) => {
      const shift =
        assignment.shiftId != null ? lookups.shiftById.get(assignment.shiftId) : undefined;
      return {
        assignment,
        name: shift?.name ?? assignment.name,
        jobName:
          assignment.jobId != null ? (lookups.jobById.get(assignment.jobId)?.name ?? null) : null,
        startTime: shift?.startTime ?? assignment.defaultStartTime ?? null,
        endTime: shift?.endTime ?? assignment.defaultEndTime ?? null,
      };
    });
}

function timesOf(start: string | null | undefined, end: string | null | undefined) {
  return start && end ? { start, end } : null;
}

/** Only what the draft moved, since the row already shows the day as it is now. */
function describeWas(
  entry: ScheduleCellStateEntry,
  date: string,
  resolvers: ShiftChangeResolvers,
  timeZone?: string | null,
): string | null {
  const before = cellStateToChangeDay(
    {
      ...cellStateFromParts({
        segments: entry.publishedSegments ?? [],
        absenceTypeId: entry.publishedAbsenceTypeId ?? null,
        restOfDayAbsenceTypeId: entry.publishedRestOfDayAbsenceTypeId ?? null,
        restOfDayAbsenceTimes: timesOf(
          entry.publishedRestOfDayAbsenceStartTime,
          entry.publishedRestOfDayAbsenceEndTime,
        ),
        customTimes: null,
      }),
      customStartTime: entry.publishedCustomStartTime ?? null,
      customEndTime: entry.publishedCustomEndTime ?? null,
    },
    resolvers,
  );
  const after = cellStateToChangeDay(
    {
      ...cellStateFromParts({
        segments: entry.segments ?? [],
        absenceTypeId: entry.absenceTypeId ?? null,
        restOfDayAbsenceTypeId: entry.restOfDayAbsenceTypeId ?? null,
        restOfDayAbsenceTimes: timesOf(
          entry.restOfDayAbsenceStartTime,
          entry.restOfDayAbsenceEndTime,
        ),
        customTimes: null,
      }),
      customStartTime: entry.customStartTime ?? null,
      customEndTime: entry.customEndTime ?? null,
    },
    resolvers,
  );
  const change = describeShiftChange(before, after, { date, timeZone });
  const described = describeShiftChangeFields(before, after, change);
  if (!described) return null;
  // The row parts its details with " · ", so what it was reads with commas.
  return described.fields.length > 0
    ? described.fields.map((field) => field.was).join(", ")
    : (described.wasSummary?.replaceAll(" · ", ", ") ?? null);
}

export function buildShiftRecords(
  empId: string,
  shifts: ShiftMap,
  range: { startDate: string; endDate: string },
  lookups: ShiftRecordLookups,
  extras: {
    /** Corrected days, by date. */
    corrections?: ReadonlyMap<string, ShiftRecordCorrection>;
    /** Schedule notes per date. */
    noteCounts?: ReadonlyMap<string, number>;
    /** The organization's zone, so a night across a DST change counts real time. */
    timeZone?: string | null;
  } = {},
): ShiftRecord[] {
  const records: ShiftRecord[] = [];
  const resolvers = buildShiftChangeResolvers({
    assignments: [...lookups.assignmentById.values()],
    shiftCategories: [...lookups.shiftById.values()],
    jobs: [...lookups.jobById.values()],
    absenceTypes: [...lookups.absenceById.values()],
    focusAreas: [...lookups.focusAreaById.values()],
  });
  for (let date = range.endDate; date >= range.startDate; date = addDaysToIsoDate(date, -1)) {
    const entry = shifts[`${empId}_${date}`];
    if (!entry) continue;
    const removed = Boolean(entry.isDelete) || entry.draftKind === "deleted";
    const ids = removed ? entry.publishedAssignmentDefinitionIds : entry.assignmentIds;
    if (ids.length === 0) continue;
    const described = describeAssignments(ids, lookups);
    if (described.length === 0) continue;

    // Two shifts keep their own times in one field, "08:00|16:00" (F-367).
    const customStarts = splitSegmentTimes(
      removed ? entry.publishedCustomStartTime : entry.customStartTime,
    );
    const customEnds = splitSegmentTimes(
      removed ? entry.publishedCustomEndTime : entry.customEndTime,
    );
    const focusAreaId = described.find((item) => item.assignment.focusAreaId != null)?.assignment
      .focusAreaId;
    const absenceId =
      (removed ? entry.publishedRestOfDayAbsenceTypeId : entry.restOfDayAbsenceTypeId) ?? null;
    const draftKind = entry.isDraft
      ? removed
        ? "deleted"
        : (entry.draftKind ?? "modified")
      : null;
    const was =
      draftKind === "modified" ? describeWas(entry, date, resolvers, extras.timeZone) : null;
    const correction = extras.corrections?.get(date);

    records.push({
      date,
      shifts: described.map((item, index) => ({
        name: item.name,
        jobName: item.jobName,
        time: formatScheduleTimeRange(
          customStarts[index] ?? item.startTime,
          customEnds[index] ?? item.endTime,
        ),
      })),
      focusArea:
        focusAreaId != null ? (lookups.focusAreaById.get(focusAreaId)?.name ?? null) : null,
      hours: removed
        ? 0
        : computeShiftDurationHours(
            entry.assignmentIds,
            lookups.assignmentById,
            entry.customStartTime,
            entry.customEndTime,
            lookups.shiftById,
            { date, timeZone: extras.timeZone },
          ),
      state: draftKind ? "draft" : correction ? "corrected" : "published",
      draftKind,
      was,
      correctionReason: correction?.reason ?? null,
      correctedFrom: correction?.correctedFrom ?? null,
      absenceName:
        absenceId != null
          ? (lookups.absenceById.get(absenceId)?.name ??
            lookups.absenceById.get(absenceId)?.label ??
            null)
          : null,
      noteCount: extras.noteCounts?.get(date) ?? 0,
    });
  }
  return records;
}

const STATE_LABELS: Record<ShiftRecordState, string> = {
  draft: "Draft",
  published: "Published",
  corrected: "Corrected",
};

export function shiftRecordStateLabel(record: ShiftRecord): string {
  if (record.state !== "draft") return STATE_LABELS[record.state];
  return record.draftKind === "deleted"
    ? "Draft: removed"
    : record.draftKind === "new"
      ? "Draft: new"
      : "Draft: changed";
}

/** The same rows as a CSV file's text, with a header row. */
export function shiftRecordsToCsv(records: readonly ShiftRecord[]): string {
  const header = [
    "Date",
    "Shift",
    "Job",
    "Time",
    "Schedule area",
    "Hours",
    "State",
    "Was",
    "Absence",
  ];
  const rows = records.map((record) => [
    record.date,
    record.shifts.map((shift) => shift.name).join(" / "),
    record.shifts.map((shift) => shift.jobName ?? "").join(" / "),
    record.shifts.map((shift) => shift.time ?? "").join(" / "),
    record.focusArea ?? "",
    String(Math.round(record.hours * 100) / 100),
    shiftRecordStateLabel(record),
    record.was ?? "",
    record.absenceName ?? "",
  ]);
  return buildCsv(header, rows);
}
