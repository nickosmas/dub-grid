"use client";
import type { DepartedShiftEntry } from "@/lib/departed-shifts";
import type { ShiftRequestResultLines } from "@dubgrid/domain";
import type { AbsencePillLayout } from "@/lib/absence-pill";

import type React from "react";

import { formatDateKey } from "@/lib/utils";
import { orderAwayAllPeriod } from "./awayAllPeriod";
import type { PublishStateRun } from "@/lib/publish-day-states";
import { isOnScheduleGrid, type AwayRange } from "./awayRuns";
import type { ScheduleNoteMark } from "./noteDots";
import type {
  AbsenceType,
  ActiveShiftRequestSummary,
  CoverageRequirement,
  Department,
  DraftKind,
  Employee,
  FocusArea,
  GridCellId,
  GridColumnMeta,
  GridOpenShift,
  IndicatorType,
  JobDefinition,
  NamedItem,
  PublishChange,
  HighlightedPublishChange,
  ScheduleCellInput,
  ScheduleCellState,
  ShiftCategory,
  AssignmentDefinition,
  ShiftDisplayMode,
  ShiftJobSegment,
  ScheduleNoteShift,
} from "@/types";

/** A corrected past day's latest correction (53c), with its typed reason if any. */
export interface CorrectionMark {
  reason: string | null;
  correctedBy?: string | null;
  correctedAt?: string;
  /** The day as published before its first correction, and as corrected now. */
  before?: ScheduleCellState | null;
  after?: ScheduleCellState | null;
}

export interface ScheduleGridAccessors {
  shiftForKey: (empId: string, date: Date) => string | null;
  assignmentIdsForKey?: (empId: string, date: Date) => number[];
  segmentsForKey?: (empId: string, date: Date) => ScheduleCellInput["segments"];
  publishedSegmentsForKey?: (
    empId: string,
    date: Date,
  ) => Array<Pick<ShiftJobSegment, "shiftId" | "jobId" | "position" | "isMentored" | "shiftKey">>;
  getShiftStyle: (type: string, focusAreaName?: string) => AssignmentDefinition;
  noteMarksForKey?: (
    empId: string,
    date: Date,
    focusAreaId?: number,
    shift?: ScheduleNoteShift,
  ) => ScheduleNoteMark[];
  getCustomShiftTimes?: (
    empId: string,
    date: Date,
  ) => {
    start: string;
    end: string;
    perPill?: { start: string; end: string }[];
  } | null;
  getPublishedCustomShiftTimes?: (
    empId: string,
    date: Date,
  ) => {
    start: string;
    end: string;
    perPill?: { start: string; end: string }[];
  } | null;
  draftKindForKey?: (empId: string, date: Date) => DraftKind;
  publishedLabelForKey?: (empId: string, date: Date) => string | null;
  publishedAssignmentIdsForKey?: (empId: string, date: Date) => number[];
  publishedAbsenceTypeIdForKey?: (empId: string, date: Date) => number | null;
  publishedCellStateForKey?: (empId: string, date: Date) => ScheduleCellState | null;
  restOfDayAbsenceTypeIdForKey?: (empId: string, date: Date) => number | null;
  /** Where that absence sits and the time it covers (item 50d). */
  restOfDayAbsenceLayoutForKey?: (empId: string, date: Date) => AbsencePillLayout | null;
  publishedRestOfDayAbsenceTypeIdForKey?: (empId: string, date: Date) => number | null;
  publishDiffForKey?: (empId: string, date: Date) => HighlightedPublishChange | null;
  publishedMetadataForKey?: (
    empId: string,
    date: Date,
  ) => { publishedAt: string; publishedBy: string | null; timeZone?: string | null } | null;
  /** How a shift came to its person through an approved request, worded; shown whatever the toggle. */
  requestResultForShift?: (
    empId: string,
    shiftKey: string | null | undefined,
  ) => ShiftRequestResultLines | null;
  departedShiftsFor?: (empId: string, dateKey: string) => DepartedShiftEntry[];
  /** Whether the highlighted publish was the day's first: its shifts are ringed, not tagged. */
  firstPublishedForKey?: (empId: string, date: Date) => boolean;
  createdByNameForKey?: (empId: string, date: Date) => string | null;
  absenceTypeIdForKey?: (empId: string, date: Date) => number | null;
  activeRequestForKey?: (empId: string, date: Date) => ActiveShiftRequestSummary | null;
  /** Narrows which cells open for a viewer who can't edit; every cell opens when omitted. */
  canOpenCell?: (empId: string, date: Date) => boolean;
}

export interface ScheduleGridOptions {
  highlightEmpIds?: Set<string>;
  highlightScrollKey?: string;
  changesScrollKey?: string;
  isCellInteractive: boolean;
  canDragShifts: boolean;
  shiftDisplayMode: ShiftDisplayMode;
  showShiftDetailHoverCards: boolean;
  showPublishDiffOverlay: boolean;
  unpublishedDateKeys: readonly string[];
  publishStateRuns: readonly PublishStateRun[];
}

export interface ScheduleGridSectionModel {
  sectionId: number;
  sectionName: string;
  departmentId: number;
  exclusiveCodeIds: Set<number>;
  /** The section's people, anyone away for the whole period last (item 54). */
  employees: Employee[];
  /** Why each person away for the whole period is, by employee id (item 54). */
  awayAllPeriod?: ReadonlyMap<string, string>;
  openShifts: GridOpenShift[];
}

export interface ScheduleGridDepartmentModel {
  department: Department;
  sections: ScheduleGridSectionModel[];
}

export interface ScheduleGridModel {
  spanWeeks: 1 | 2;
  activeFocusArea: number | null;
  todayKey: string;
  /** The organization's zone: a shift across a DST change shows its real hours and a note. */
  timeZone?: string | null;
  /** Each away person's range, dated in the organization's timezone. */
  awayRanges?: ReadonlyMap<string, AwayRange>;
  /** Corrected past days by `${empId}_${dateKey}` (53c). */
  corrections?: ReadonlyMap<string, CorrectionMark>;
  /** The organization's day off absence (item 54). */
  dayOffAbsenceTypeId?: number | null;
  columns: GridColumnMeta[];
  week1: Date[];
  week2: Date[];
  filteredEmployees: Employee[];
  allEmployees: Employee[];
  departments: ScheduleGridDepartmentModel[];
  focusAreas: FocusArea[];
  departmentsById: Map<number, Department>;
  /** The departments exactly as given, so identity survives a model rebuild. */
  departmentList: Department[];
  focusAreasById: Map<number, FocusArea>;
  assignments: AssignmentDefinition[];
  historicalAssignments: AssignmentDefinition[];
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  indicatorTypes: IndicatorType[];
  certifications: NamedItem[];
  orgRoles: NamedItem[];
  useCompactRoleCertificationLabels: boolean;
  openShifts: GridOpenShift[];
  coverageRequirements?: CoverageRequirement[];
  absenceTypeMap?: Map<number, AbsenceType>;
  /** Purely informational: who else currently has each cell open. Never blocks. */
  cellEditors?: Map<string, { userId: string; userName: string; avatarColor?: number | null }>;
  /** Each cell editor's stored avatar color by account id. */
  avatarColorByUserId?: ReadonlyMap<string, number>;
  resolvePublisherName?: (userId: string) => string | null;
  accessors: ScheduleGridAccessors;
  options: ScheduleGridOptions;
  hasOpenShifts: boolean;
  hasStackedCellContent: boolean;
}

export interface ScheduleGridInteractionState {
  activeCellId: GridCellId | null;
  contextMenuCellId: GridCellId | null;
  hasClipboard: boolean;
  bulkDeleteMode?: boolean;
  bulkSelectedCellKeys?: Set<string>;
  bulkSelectableCellKeys?: Set<string>;
  /** Work just copied: everyone who can't take it fades until the copy is done with. */
  copiedEntry?: ScheduleCellInput | null;
}

/** What a drop on a day would do, in a few words beside the pointer. */
export interface ScheduleGridDropPreview {
  lines: string[];
  blocked: boolean;
}

export interface ScheduleGridActivateArgs {
  cellId: GridCellId;
  emp: Employee;
  date: Date;
  trigger: "click" | "keyboard";
}

export interface ScheduleGridOpenMenuArgs {
  event: React.MouseEvent | React.KeyboardEvent;
  anchorEl: HTMLElement;
  cellId: GridCellId;
  emp: Employee;
  date: Date;
  trigger: "contextmenu" | "keyboard";
}

export interface ScheduleGridMoveEntryArgs {
  sourceCellId: GridCellId;
  targetCellId: GridCellId;
  payload: ScheduleCellInput;
  mode: "move" | "copy";
}

export interface ScheduleGridHandlers {
  onActivateCell: (args: ScheduleGridActivateArgs) => void;
  onOpenCellMenu?: (args: ScheduleGridOpenMenuArgs) => void;
  /** False when the drop is refused, so the shift glides back. */
  onMoveEntry?: (args: ScheduleGridMoveEntryArgs) => boolean;
  /** Whether someone can take this work; those who can't fade while it's dragged or copied. */
  canTakeEntry?: (empId: string, payload: ScheduleCellInput) => boolean;
  describeDrop?: (cellId: GridCellId, payload: ScheduleCellInput) => ScheduleGridDropPreview;
  onCopyCell?: (cellId: GridCellId) => void;
  onPasteCell?: (cellId: GridCellId) => void;
  onClearCell?: (cellId: GridCellId) => void;
  onToggleBulkDeleteCell?: (cellId: GridCellId) => void;
  onClaimOpenShift?: (openShift: GridOpenShift) => void;
  /** Adds open shifts to an area's day; offered on days from today on. */
  onAddOpenShift?: (focusAreaId: number, dateKey: string) => void;
}

export interface BuildScheduleGridModelInput {
  filteredEmployees: Employee[];
  allEmployees: Employee[];
  week1: Date[];
  week2: Date[];
  spanWeeks: 1 | 2;
  /** Calendar-day key ("YYYY-MM-DD") for "today", already resolved in the
   * organization's timezone by the caller — never derive it from a raw Date
   * here, since a device-local Date passed through UTC formatting can land
   * on the wrong side of midnight (see schedule-core's dates.ts comment). */
  todayKey: string;
  /** The organization's zone: a shift across a DST change shows its real hours and a note. */
  timeZone?: string | null;
  /** Each away person's range, as the page counts coverage with it. */
  awayRanges?: ReadonlyMap<string, AwayRange>;
  /** Corrected past days by `${empId}_${dateKey}` (53c). */
  corrections?: ReadonlyMap<string, CorrectionMark>;
  /** The organization's day off absence, which alone never makes someone away (54). */
  dayOffAbsenceTypeId?: number | null;
  focusAreas: FocusArea[];
  departments: Department[];
  assignments: AssignmentDefinition[];
  historicalAssignments?: AssignmentDefinition[];
  shiftCategories: ShiftCategory[];
  jobs?: JobDefinition[];
  indicatorTypes?: IndicatorType[];
  certifications?: NamedItem[];
  orgRoles?: NamedItem[];
  coverageRequirements?: CoverageRequirement[];
  absenceTypeMap?: Map<number, AbsenceType>;
  /** Purely informational: who else currently has each cell open. Never blocks. */
  cellEditors?: Map<string, { userId: string; userName: string; avatarColor?: number | null }>;
  /** Each cell editor's stored avatar color by account id. */
  avatarColorByUserId?: ReadonlyMap<string, number>;
  resolvePublisherName?: (userId: string) => string | null;
  openShifts?: GridOpenShift[];
  activeFocusArea?: number | null;
  highlightEmpIds?: Set<string>;
  highlightScrollKey?: string;
  /** Changes when highlighted changes should be scrolled to again. */
  changesScrollKey?: string;
  isCellInteractive?: boolean;
  canDragShifts?: boolean;
  shiftDisplayMode?: ShiftDisplayMode;
  showShiftDetailHoverCards?: boolean;
  useCompactRoleCertificationLabels?: boolean;
  showPublishDiffOverlay?: boolean;
  /** Days on screen no publish has covered (see `publish-day-states`). */
  unpublishedDateKeys?: readonly string[];
  publishStateRuns?: readonly PublishStateRun[];
  accessors: ScheduleGridAccessors;
}

// Mirrors cellShowsDraftDiffBadge: a draft cell always carries its badge, so
// it always needs the room for one.
function cellNeedsLayoutStack(args: { draftKind: DraftKind }): boolean {
  return !!args.draftKind && args.draftKind !== "deleted";
}

const NO_DATE_KEYS: readonly string[] = [];
const NO_RUNS: readonly PublishStateRun[] = [];

export function buildScheduleGridModel({
  filteredEmployees: filteredEmployeesInput,
  allEmployees: allEmployeesInput,
  week1,
  week2,
  spanWeeks,
  todayKey,
  timeZone = null,
  awayRanges,
  corrections,
  dayOffAbsenceTypeId = null,
  focusAreas,
  departments,
  assignments,
  shiftCategories,
  jobs = [],
  historicalAssignments = [],
  indicatorTypes = [],
  certifications = [],
  orgRoles = [],
  coverageRequirements,
  absenceTypeMap,
  cellEditors,
  avatarColorByUserId,
  resolvePublisherName,
  openShifts = [],
  activeFocusArea = null,
  highlightEmpIds,
  highlightScrollKey,
  changesScrollKey,
  isCellInteractive = true,
  canDragShifts = isCellInteractive,
  shiftDisplayMode = "code",
  showShiftDetailHoverCards = true,
  useCompactRoleCertificationLabels = false,
  showPublishDiffOverlay,
  unpublishedDateKeys = NO_DATE_KEYS,
  publishStateRuns = NO_RUNS,
  accessors,
}: BuildScheduleGridModelInput): ScheduleGridModel {
  const allDates = spanWeeks === 2 ? [...week1, ...week2] : week1;
  // Month view draws its own calendar and passes no days; today stands in for
  // the period's end so the model still builds.
  const lastDate = allDates.at(-1);
  const period = { lastDateKey: lastDate ? formatDateKey(lastDate) : todayKey, todayKey };
  const onGrid = (employee: Employee) =>
    isOnScheduleGrid(employee, period, awayRanges?.get(employee.id)?.since);
  const filteredEmployees = filteredEmployeesInput.filter(onGrid);
  const allEmployees = allEmployeesInput.filter(onGrid);
  const columns = allDates.map((date, columnIndex): GridColumnMeta => ({
    columnIndex,
    date,
    dateKey: formatDateKey(date),
    isToday: formatDateKey(date) === todayKey,
    isWeekSplitStart: spanWeeks === 2 && columnIndex === 7,
  }));

  const departmentsById = new Map(departments.map((dept) => [dept.id, dept]));
  const focusAreasById = new Map(focusAreas.map((fa) => [fa.id, fa]));
  const openShiftSectionIds = new Set(openShifts.map((shift) => shift.focusAreaId));
  const assignmentLookupById = new Map<number, AssignmentDefinition>();
  for (const assignment of historicalAssignments) {
    assignmentLookupById.set(assignment.id, assignment);
  }
  for (const assignment of assignments) {
    assignmentLookupById.set(assignment.id, assignment);
  }

  const scheduledDepartments = departments
    .filter((dept) => dept.type === "scheduled")
    .sort((left, right) => left.sortOrder - right.sortOrder);

  const departmentGroups = scheduledDepartments.map((department) => ({
    department,
    focusAreas: focusAreas
      .filter((focusArea) => focusArea.departmentId === department.id)
      .sort((left, right) => left.sortOrder - right.sortOrder),
  }));

  const orphanedFocusAreas = focusAreas.filter((focusArea) => !focusArea.departmentId);
  if (orphanedFocusAreas.length > 0) {
    departmentGroups.push({
      department: {
        id: -1,
        orgId: "",
        name: "Ungrouped",
        abbr: "",
        type: "scheduled",
        sortOrder: 999,
      },
      focusAreas: orphanedFocusAreas.sort((left, right) => left.sortOrder - right.sortOrder),
    });
  }

  const filteredDepartmentGroups =
    activeFocusArea == null
      ? departmentGroups
      : departmentGroups
          .map(({ department, focusAreas: departmentFocusAreas }) => ({
            department,
            focusAreas: departmentFocusAreas.filter(
              (focusArea) => focusArea.id === activeFocusArea,
            ),
          }))
          .filter(({ focusAreas: departmentFocusAreas }) => departmentFocusAreas.length > 0);

  const exclusiveCodeIdsBySection = new Map<number, Set<number>>();
  for (const focusArea of focusAreas) {
    exclusiveCodeIdsBySection.set(
      focusArea.id,
      new Set(
        assignments
          .filter((assignment) => assignment.focusAreaId === focusArea.id)
          .map((assignment) => assignment.id),
      ),
    );
  }

  const sectionHasVisibleContent = (focusArea: FocusArea, exclusiveCodeIds: Set<number>) => {
    if (openShiftSectionIds.has(focusArea.id)) {
      return true;
    }

    const rawHomeEmployees = filteredEmployees.filter((employee) =>
      employee.focusAreaIds.includes(focusArea.id),
    );
    const homeEmployees = isCellInteractive
      ? rawHomeEmployees
      : rawHomeEmployees.filter((employee) =>
          allDates.some((date) => {
            const codeIds = accessors.assignmentIdsForKey?.(employee.id, date) ?? [];
            return codeIds.some((codeId) => {
              if (exclusiveCodeIds.has(codeId)) return true;
              return assignmentLookupById.get(codeId)?.focusAreaId == null;
            });
          }),
        );

    const guestEmployees = allEmployees.filter(
      (employee) =>
        employee.focusAreaIds.length > 0 &&
        !employee.focusAreaIds.includes(focusArea.id) &&
        allDates.some((date) => {
          const codeIds = accessors.assignmentIdsForKey?.(employee.id, date) ?? [];
          return codeIds.some((codeId) => exclusiveCodeIds.has(codeId));
        }),
    );

    return homeEmployees.length > 0 || guestEmployees.length > 0;
  };

  const departmentsModel: ScheduleGridDepartmentModel[] = filteredDepartmentGroups
    .map(({ department, focusAreas: departmentFocusAreas }) => ({
      department,
      sections: departmentFocusAreas
        .filter((focusArea) =>
          sectionHasVisibleContent(
            focusArea,
            exclusiveCodeIdsBySection.get(focusArea.id) ?? new Set<number>(),
          ),
        )
        .map((focusArea) => {
          const exclusiveCodeIds = exclusiveCodeIdsBySection.get(focusArea.id) ?? new Set<number>();
          const rawHomeEmployees = filteredEmployees.filter((employee) =>
            employee.focusAreaIds.includes(focusArea.id),
          );
          const homeEmployees = isCellInteractive
            ? rawHomeEmployees
            : rawHomeEmployees.filter((employee) =>
                allDates.some((date) => {
                  const codeIds = accessors.assignmentIdsForKey?.(employee.id, date) ?? [];
                  return codeIds.some((codeId) => {
                    if (exclusiveCodeIds.has(codeId)) return true;
                    return assignmentLookupById.get(codeId)?.focusAreaId == null;
                  });
                }),
              );
          const guestEmployees = allEmployees.filter(
            (employee) =>
              employee.focusAreaIds.length > 0 &&
              !employee.focusAreaIds.includes(focusArea.id) &&
              allDates.some((date) => {
                const codeIds = accessors.assignmentIdsForKey?.(employee.id, date) ?? [];
                return codeIds.some((codeId) => exclusiveCodeIds.has(codeId));
              }),
          );

          const { employees, awayAllPeriod } = orderAwayAllPeriod(
            [...homeEmployees, ...guestEmployees],
            {
              dates: allDates,
              awayRanges,
              absenceTypeIdForKey: accessors.absenceTypeIdForKey,
              assignmentIdsForKey: accessors.assignmentIdsForKey,
              dayOffAbsenceTypeId,
              absenceName: (id) => absenceTypeMap?.get(id)?.name || "Absence",
            },
          );

          return {
            sectionId: focusArea.id,
            sectionName: focusArea.name,
            departmentId: department.id,
            exclusiveCodeIds,
            // Anyone away for the whole period sits last (item 54).
            employees,
            awayAllPeriod,
            openShifts: openShifts.filter((openShift) => openShift.focusAreaId === focusArea.id),
          };
        }),
    }))
    .filter(({ sections }) => sections.length > 0);

  const hasStackedCellContent =
    spanWeeks === 2 &&
    departmentsModel.some(({ sections }) =>
      sections.some(({ employees }) =>
        employees.some((employee) =>
          allDates.some((date) =>
            cellNeedsLayoutStack({
              draftKind: accessors.draftKindForKey?.(employee.id, date) ?? null,
            }),
          ),
        ),
      ),
    );

  return {
    spanWeeks,
    activeFocusArea,
    todayKey,
    timeZone,
    awayRanges,
    corrections,
    dayOffAbsenceTypeId,
    columns,
    week1,
    week2,
    filteredEmployees,
    allEmployees,
    departments: departmentsModel,
    focusAreas,
    departmentsById,
    departmentList: departments,
    focusAreasById,
    assignments,
    historicalAssignments,
    shiftCategories,
    jobs,
    indicatorTypes,
    certifications,
    orgRoles,
    useCompactRoleCertificationLabels,
    openShifts,
    coverageRequirements,
    absenceTypeMap,
    cellEditors,
    avatarColorByUserId,
    resolvePublisherName,
    accessors,
    options: {
      highlightEmpIds,
      highlightScrollKey,
      changesScrollKey,
      isCellInteractive,
      canDragShifts,
      shiftDisplayMode,
      showShiftDetailHoverCards,
      showPublishDiffOverlay: showPublishDiffOverlay ?? false,
      unpublishedDateKeys,
      publishStateRuns,
    },
    hasOpenShifts: openShifts.length > 0,
    hasStackedCellContent,
  };
}
