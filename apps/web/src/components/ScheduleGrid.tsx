"use client";

import { YouLabel } from "@/components/ui/you-label";
import { staffColumnLimits, useStaffColumnWidth } from "@/lib/staff-column-width";
import type { AbsencePillLayout } from "@/lib/absence-pill";
import React, {
  Fragment,
  memo,
  useMemo,
  useRef,
  useLayoutEffect,
  useState,
  useEffect,
  useCallback,
} from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { DragCancelEvent, DragEndEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  History,
  Plus,
  UserPen,
  Users,
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/Button";
import { useRememberedFold } from "@/hooks/useRememberedFold";
import { DAY_LABELS, BOX_SHADOW_CARD } from "@/lib/constants";
import { Hint, MaybeHint } from "@/components/ui/hint";
import { TruncationHint } from "@/components/ui/truncation-hint";
import { hint } from "@/components/ui/hint.types";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { NumericBadge } from "@/components/ui/numeric-badge";
import { Popover, PopoverContent } from "@/components/ui/popover";
import {
  formatReturnDate,
  type ShiftRequestResultLines,
  type StatusMarkKind,
} from "@dubgrid/domain";
import { StatusMarkIcon } from "@/components/staff-detail/StatusMarkIcon";
import {
  formatShiftChangeHours,
  formatShiftClockChange,
  getShiftClockChange,
  isPastDateKey,
  shiftChangeItemMinutes,
  type ShiftChange,
} from "@dubgrid/schedule-core";
import {
  buildShiftChangeResolvers,
  cellStateFromParts,
  type CellStateParts,
  describeCellStateChange,
  describeMentoringChanges,
  formatShiftChangeWasText,
  publishChangeHasStates,
} from "@/lib/shift-change-web";
import { formatDateKey } from "@/lib/utils";
import {} from "@/lib/schedule-logic";
import { getScheduleGridLayout } from "@/lib/schedule-grid-layout";
import {
  CHIP_OVERHANG_PX,
  STICKY_RELEASE_ROWS,
  computeStickyReleaseInset,
  createStickyLayoutObserver,
  type LayoutTask,
  type StickyLayoutObserver,
} from "@/lib/schedule-grid-sticky";
import {
  Employee,
  GridCellId,
  ShiftCategory,
  AssignmentDefinition,
  FocusArea,
  Department,
  IndicatorType,
  JobDefinition,
  NamedItem,
  DraftKind,
  PublishChange,
  HighlightedPublishChange,
  CoverageRequirement,
  AbsenceType,
  ActiveShiftRequestSummary,
  RequestWaitingOn,
  ShiftDisplayMode,
  GridOpenShift,
  ScheduleCellState,
  ShiftJobSegment,
  ScheduleNoteShift,
} from "@/types";
import {
  CannotTakeContext,
  DraggedShift,
  DropPreviewContext,
  StaffRow,
} from "./schedule-grid/drag-fit";
import { buildScheduleGridModel } from "./schedule-grid/model";
import { ShiftDetailHoverCard, type ShiftDetailEntry } from "./schedule-grid/ShiftDetailHoverCard";
import { orderAwayAllPeriod } from "./schedule-grid/awayAllPeriod";
import {
  buildSectionRequirements,
  buildSectionTotalRows,
  withOpenShiftNeeds,
} from "./schedule-grid/sectionTotals";
import { sameSearchHighlight } from "./schedule-grid/searchHighlight";
import type {
  CorrectionMark,
  ScheduleGridHandlers,
  ScheduleGridInteractionState,
  ScheduleGridModel,
  ScheduleGridDropPreview,
} from "./schedule-grid/model";
import {
  getCertAbbr,
  getCertName,
  getRoleAbbrs,
  getEmployeeDisplayName,
  getAvatarInitials,
  fmt12h,
  fmt12hShort,
} from "@/lib/utils";
import {
  borderColor,
  DRAFT_BORDER_COLORS,
  FILLED_PILL_BORDER,
  getReadableTextOnSurface,
  resolveShiftPillColors,
  toDarkPillColors,
} from "@/lib/colors";
import { useTheme } from "next-themes";
import {
  getAvatarTypography,
  lightColorTokens,
  darkColorTokens,
  getAvatarTone,
  absenceStripeCss,
  resolveAbsenceStripes,
} from "@dubgrid/design-tokens";
import { buildShiftDisplayParts } from "@/lib/assignable-shifts";
import {
  attachedPillSeams,
  seamBorders,
  gapBefore,
  seamRadius,
  timesMeet,
} from "@/lib/attached-pill";
import { tintStripeCss } from "@/lib/absence-stripes";
import {
  buildShiftJobPairKey,
  createAssignmentDefinitionIdByPairMap,
  deriveAssignmentDefinitionIdsFromAssignments,
} from "@/lib/shift-job-segments";
import DroppableCell from "./DroppableCell";
import DraggableShift from "./DraggableShift";
import { PublishDiffPill } from "./schedule-grid/publishDiffPill";
import {
  shouldUseShiftColorForDiffState,
  GridDiffBadge,
  MentoredShiftBadge,
  CORRECTION_MARK_GUTTER,
  CORRECTION_MARK_INSET,
  CORRECTION_MARK_SIZE,
  LOCK_CORNER_CLEARANCE,
  MENTORED_CORNER_CLEARANCE,
  RequestCornerFold,
  RequestWouldGetOutline,
  noteMarksWidth,
  NOTE_LANE_INSET,
  AuthorBadge,
  type GridDiffBadgeConfig,
} from "./schedule-grid/badges";
import { NoteDots, type ScheduleNoteMark } from "./schedule-grid/noteDots";
import {
  departedShiftsToShow,
  describeDepartedShiftView,
  type DepartedShiftEntry,
} from "@/lib/departed-shifts";
import { fitGridText, gridFitLine, gridFitSize } from "./schedule-grid/gridFit";
import { AbsenceRunBar, AwayRunBar, setAbsenceRunHover } from "./schedule-grid/absenceRunBar";
import { buildRowAbsenceRuns } from "./schedule-grid/absenceRuns";
import type { AwayRunChanges, AwayRunDayChange } from "./schedule-grid/awayRunChanges";
import {
  awayLockedHint,
  awayRangeOf,
  buildRowAwayDays,
  isBeforeRangeFirstDay,
  LEAVING_RUN_LABEL,
  startsRunLabel,
  type AwayRange,
} from "./schedule-grid/awayRuns";
import {
  initialGridMount,
  nextGridMount,
  sectionMount,
  type GridMount,
} from "./schedule-grid/progressiveMount";
import {
  getFocusAreaInitials,
  getCrossFocusBadgePalette,
  isOvernightTimes,
  openShiftsCountHint,
  openShiftPillHint,
  requestWouldGetHint,
  getDraftBorder,
  getPublishDiffRing,
  joinBoxShadows,
  getGridCellKey,
  getBulkSelectionRingStyle,
  cellShowsDraftDiffBadge,
  formatActiveRequestLabel,
  buildPublishTooltip,
  formatPublishedMetadata,
  timeRangesFromCustomTimes,
  splitShiftLabelParts,
  assignmentIdsFromPublishState,
  absenceTypeIdFromPublishState,
  restOfDayAbsenceTypeIdFromPublishState,
  joinedCustomTimes,
  mentoredFlagsFromPublishState,
  shiftKeysFromPublishState,
  timeRangesFromPublishState,
  formatCorrectionLabel,
  SINGLE_SHIFT_PILL_RADIUS,
  SINGLE_CROSS_FOCUS_CONTENT_LEFT_PADDING,
  GRID_CELL_HEIGHT,
  ROW_CELL_HEIGHT_VAR,
  SIDE_BY_SIDE_SHIFT_GAP,
  STACKED_SHIFT_CHIP_GAP,
  STACKED_SHIFT_GAP,
  shiftCellHeight,
  singleShiftNeedsRoom,
  RAISED_CHIP_RESERVE,
  stacksShifts,
} from "./schedule-grid/gridHelpers";

import type { ShiftDragData } from "./DraggableShift";
import type { CellDropData } from "./DroppableCell";
import { selfUserId } from "@/lib/organization-view-cookie";
import { useAuth } from "@/components/AuthProvider";
import { useLatestRef } from "@/hooks/useLatestRef";
import { isDeepEqual } from "@/lib/deep-equal";
import {
  buildShiftDiffDescriptors,
  expandDelimitedTimeRanges,
  type ShiftDiffBorderKind,
  type ShiftDiffTimeRange,
} from "@/lib/shift-diff-badges";
import {
  cellMarksPublishChange,
  publishedNewIsStale,
  resolveShiftChangeTags,
  shiftTagDetail as tagDetail,
  withPublishStates,
  type ShiftChangeTags,
  type ShiftTag,
  type ShiftTagGhost,
} from "@/lib/shift-change-tags";
import { formatDayRun, type PublishStateRun } from "@/lib/publish-day-states";
import { PublishStateBracket } from "@/components/schedule-grid/PublishStateBracket";

const SECTION_LABEL_STYLE = {
  fontSize: "var(--dg-fs-section-title)",
  fontWeight: 600,
  color: "var(--dg-color-text-primary)",
  padding: "2px 0 12px",
} as const;

interface LegacyScheduleGridProps {
  /** The width the page will give the grid; measured when unknown. */
  expectedWidth?: number;
  filteredEmployees: Employee[];
  allEmployees: Employee[];
  week1: Date[];
  week2: Date[];
  spanWeeks: 1 | 2;
  shiftForKey: (empId: string, date: Date) => string | null;
  assignmentIdsForKey?: (empId: string, date: Date) => number[];
  segmentsForKey?: (empId: string, date: Date) => ScheduleCellState["segments"];
  publishedSegmentsForKey?: (
    empId: string,
    date: Date,
  ) => Array<Pick<ShiftJobSegment, "shiftId" | "jobId" | "position" | "isMentored" | "shiftKey">>;
  /** Pass focusAreaId for context-aware label resolution */
  getShiftStyle: (type: string, focusAreaName?: string) => AssignmentDefinition;
  handleCellClick: (
    emp: Employee,
    date: Date,
    focusAreaName?: string,
    trigger?: "click" | "keyboard",
  ) => void;
  todayKey: string;
  /** The organization's zone: a shift across a DST change shows its real hours and a note. */
  timeZone?: string | null;
  awayRanges?: ReadonlyMap<string, AwayRange>;
  corrections?: ReadonlyMap<string, CorrectionMark>;
  /** The organization's day off absence, which alone never makes someone away (54). */
  dayOffAbsenceTypeId?: number | null;
  highlightEmpIds?: Set<string>;
  highlightScrollKey?: string;
  /** A new value scrolls the first cell Highlight changes marks into view. */
  changesScrollKey?: string;
  focusAreas: FocusArea[];
  departments: Department[];
  assignments: AssignmentDefinition[];
  historicalAssignments?: AssignmentDefinition[];
  shiftCategories: ShiftCategory[];
  jobs?: JobDefinition[];
  indicatorTypes?: IndicatorType[];
  isCellInteractive?: boolean;
  /** Whether shifts can be dragged (editor-only). Defaults to isCellInteractive. */
  canDragShifts?: boolean;
  noteMarksForKey?: (
    empId: string,
    date: Date,
    focusAreaId?: number,
    shift?: ScheduleNoteShift,
  ) => ScheduleNoteMark[];
  activeFocusArea?: number | null;
  certifications?: NamedItem[];
  orgRoles?: NamedItem[];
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
  showPublishDiffOverlay?: boolean;
  /** Days on screen no publish has covered: their drafts have nothing to compare with. */
  unpublishedDateKeys?: readonly string[];
  /** Runs of days in one publish state, bracketed over the day columns. */
  publishStateRuns?: readonly PublishStateRun[];
  publishedLabelForKey?: (empId: string, date: Date) => string | null;
  publishedAssignmentIdsForKey?: (empId: string, date: Date) => number[];
  publishedAbsenceTypeIdForKey?: (empId: string, date: Date) => number | null;
  /** The day's whole published cell, null when it has none; a removal's Before. */
  publishedCellStateForKey?: (empId: string, date: Date) => ScheduleCellState | null;
  /** A worked cell's absence for the rest of the day (item 45), drawn as its last pill. */
  restOfDayAbsenceTypeIdForKey?: (empId: string, date: Date) => number | null;
  restOfDayAbsenceLayoutForKey?: (empId: string, date: Date) => AbsencePillLayout | null;
  publishedRestOfDayAbsenceTypeIdForKey?: (empId: string, date: Date) => number | null;
  /** Returns true if the cell's custom times differ from published times. */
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
  /** Shifts that left this person on this day, given away or called off. */
  departedShiftsFor?: (empId: string, dateKey: string) => DepartedShiftEntry[];
  firstPublishedForKey?: (empId: string, date: Date) => boolean;
  /** Set of cell keys (empId_date) that were recently published since user's last view */
  /** Purely informational: who else currently has each cell open. Never blocks. */
  cellEditors?: Map<string, { userId: string; userName: string; avatarColor?: number | null }>;
  /** Each cell editor's stored avatar color by account id. */
  avatarColorByUserId?: ReadonlyMap<string, number>;
  /** Names who made a cell's draft, or null when it's the viewer's own or no draft. */
  createdByNameForKey?: (empId: string, date: Date) => string | null;
  /** Called when mouse enters a cell (for copy-paste hover tracking) */
  onCellHover?: (cellId: GridCellId) => void;
  /** Called on right-click or Shift+F10 of a cell */
  onCellContextMenu?: (
    e: React.MouseEvent | React.KeyboardEvent,
    anchorEl: HTMLElement,
    cellId: GridCellId,
    emp: Employee,
    date: Date,
  ) => void;
  /** Retained for compatibility; detailed coverage remains in the separate coverage panel. */
  coverageRequirements?: CoverageRequirement[];
  /** Map from absence type ID to AbsenceType for color resolution */
  absenceTypeMap?: Map<number, AbsenceType>;
  /** Returns the absence type ID for a given cell, or null/undefined if not an absence */
  absenceTypeIdForKey?: (empId: string, date: Date) => number | null;
  activeRequestForKey?: (empId: string, date: Date) => ActiveShiftRequestSummary | null;
  /** Narrows which cells open; every cell opens when omitted. */
  canOpenCell?: (empId: string, date: Date) => boolean;
  /** Controls shift display: 'code' shows short labels, 'name' shows full names. */
  shiftDisplayMode?: ShiftDisplayMode;
  /** Whether roles and certifications use their saved compact labels. */
  useCompactRoleCertificationLabels?: boolean;
  /** Whether shift pills reveal full cell details on hover. */
  showShiftDetailHoverCards?: boolean;
  /** Resolves a user UUID to a display name for publish tooltips */
  resolvePublisherName?: (userId: string) => string | null;
  /** Open shifts grouped by focus area, displayed above employee rows */
  openShifts?: GridOpenShift[];
  /** Callback when a user clicks to claim an open shift */
  onClaimOpenShift?: (openShift: GridOpenShift) => void;
  onAddOpenShift?: (focusAreaId: number, dateKey: string) => void;
  onCellFocus?: (cellId: GridCellId) => void;
  bulkDeleteMode?: boolean;
  bulkSelectedCellKeys?: Set<string>;
  bulkSelectableCellKeys?: Set<string>;
  onToggleBulkDeleteCell?: (cellId: GridCellId) => void;
}

interface SectionBlockProps {
  sectionId: number;
  /** The organization's day off absence: replaced, it draws no Removed ghost. */
  dayOffAbsenceTypeId?: number | null;
  sectionName: string;
  exclusiveCodeIds: Set<number>;
  employees: Employee[];
  /** Renders only the first rows, holding the rest's space, until the grid mounts them. */
  renderedRows?: number;
  weekDates: Date[];
  todayKey: string;
  /** The organization's zone: a shift across a DST change shows its real hours and a note. */
  timeZone?: string | null;
  awayRanges?: ReadonlyMap<string, AwayRange>;
  corrections?: ReadonlyMap<string, CorrectionMark>;
  /** Why each person away for the whole period is, by employee id (item 54). */
  awayAllPeriod?: ReadonlyMap<string, string>;
  shiftForKey: (empId: string, date: Date) => string | null;
  assignmentIdsForKey?: (empId: string, date: Date) => number[];
  segmentsForKey?: (empId: string, date: Date) => ScheduleCellState["segments"];
  publishedSegmentsForKey?: (
    empId: string,
    date: Date,
  ) => Array<Pick<ShiftJobSegment, "shiftId" | "jobId" | "position" | "isMentored" | "shiftKey">>;
  /** Pass focusAreaId for context-aware label resolution */
  getShiftStyle: (type: string, focusAreaName?: string) => AssignmentDefinition;
  handleCellClick: (
    emp: Employee,
    date: Date,
    focusAreaName?: string,
    trigger?: "click" | "keyboard",
  ) => void;
  nameColWidth: number;
  colWidth: number;
  /** A day column's laid-out width: `colWidth` is its minimum, and columns share any spare room. */
  dayColumnWidth: number;
  fitToContainer?: boolean;
  highlightEmpIds?: Set<string>;
  focusAreas: FocusArea[];
  assignments: AssignmentDefinition[];
  historicalAssignments?: AssignmentDefinition[];
  shiftCategories: ShiftCategory[];
  jobs?: JobDefinition[];
  indicatorTypes: IndicatorType[];
  isCellInteractive: boolean;
  canDragShifts?: boolean;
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
  showPublishDiffOverlay?: boolean;
  /** Days on screen no publish has covered: their drafts have nothing to compare with. */
  unpublishedDateKeys?: readonly string[];
  /** Runs of days in one publish state, bracketed over the day columns. */
  publishStateRuns?: readonly PublishStateRun[];
  publishedLabelForKey?: (empId: string, date: Date) => string | null;
  publishedAssignmentIdsForKey?: (empId: string, date: Date) => number[];
  publishedAbsenceTypeIdForKey?: (empId: string, date: Date) => number | null;
  /** The day's whole published cell, null when it has none; a removal's Before. */
  publishedCellStateForKey?: (empId: string, date: Date) => ScheduleCellState | null;
  /** A worked cell's absence for the rest of the day (item 45), drawn as its last pill. */
  restOfDayAbsenceTypeIdForKey?: (empId: string, date: Date) => number | null;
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
  /** Shifts that left this person on this day, given away or called off. */
  departedShiftsFor?: (empId: string, dateKey: string) => DepartedShiftEntry[];
  firstPublishedForKey?: (empId: string, date: Date) => boolean;
  certifications: NamedItem[];
  orgRoles: NamedItem[];
  /** Purely informational: who else currently has each cell open. Never blocks. */
  cellEditors?: Map<string, { userId: string; userName: string; avatarColor?: number | null }>;
  /** Each cell editor's stored avatar color by account id. */
  avatarColorByUserId?: ReadonlyMap<string, number>;
  createdByNameForKey?: (empId: string, date: Date) => string | null;
  onCellHover?: (cellId: GridCellId) => void;
  onCellContextMenu?: (
    e: React.MouseEvent | React.KeyboardEvent,
    anchorEl: HTMLElement,
    cellId: GridCellId,
    emp: Employee,
    date: Date,
  ) => void;
  onCellFocus?: (cellId: GridCellId) => void;
  coverageRequirements?: CoverageRequirement[];
  absenceTypeMap?: Map<number, AbsenceType>;
  absenceTypeIdForKey?: (empId: string, date: Date) => number | null;
  activeRequestForKey?: (empId: string, date: Date) => ActiveShiftRequestSummary | null;
  canOpenCell?: (empId: string, date: Date) => boolean;
  shiftDisplayMode?: ShiftDisplayMode;
  useCompactRoleCertificationLabels?: boolean;
  showShiftDetailHoverCards?: boolean;
  resolvePublisherName?: (userId: string) => string | null;
  openShifts?: GridOpenShift[];
  onClaimOpenShift?: (openShift: GridOpenShift) => void;
  onAddOpenShift?: (focusAreaId: number, dateKey: string) => void;
  bulkDeleteMode?: boolean;
  bulkSelectedCellKeys?: Set<string>;
  bulkSelectableCellKeys?: Set<string>;
  onToggleBulkDeleteCell?: (cellId: GridCellId) => void;
}

interface ActiveOutlineRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Away days already draw as a bar in the row, so the row header marks only a suspension. */
const GRID_STATUS_MARKS: readonly StatusMarkKind[] = ["suspended"];
/** How a shift that can't be dropped returns to its day. */
const GLIDE_BACK = { duration: 320, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)", sideEffects: null };
const ActiveCellContext = React.createContext<GridCellId | null>(null);

/**
 * The active-cell outline reads the active cell from context rather than
 * SectionBlock props, so opening a panel or moving the active cell re-renders
 * this overlay alone instead of every row in the section. It also marks the
 * cell with `data-active` for the cell's own styling.
 */
function ActiveCellOutline({
  sectionId,
  gridRef,
  remeasureKey,
}: {
  sectionId: number;
  gridRef: React.RefObject<HTMLDivElement | null>;
  remeasureKey: string;
}) {
  const activeCellId = React.useContext(ActiveCellContext);
  const [rect, setRect] = useState<ActiveOutlineRect | null>(null);

  useLayoutEffect(() => {
    if (!activeCellId || activeCellId.sectionId !== sectionId) {
      setRect(null);
      return;
    }

    const selector =
      `[data-slot="cell"]` +
      `[data-emp-id="${activeCellId.empId}"]` +
      `[data-date-key="${activeCellId.dateKey}"]` +
      `[data-section-id="${activeCellId.sectionId}"]`;

    let frame = 0;
    let resizeObserver: ResizeObserver | null = null;
    let markedEl: HTMLElement | null = null;

    // Read the grid ref inside the frame callback: this component sits inside
    // the grid element, so on a mount with an active cell already set the
    // ancestor's ref is not attached yet when this layout effect runs.
    const measure = () => {
      const gridEl = gridRef.current;
      if (!gridEl) {
        setRect(null);
        return;
      }
      const cellEl = gridEl.querySelector<HTMLElement>(selector);
      if (!cellEl) {
        setRect(null);
        return;
      }
      if (markedEl !== cellEl) {
        markedEl?.removeAttribute("data-active");
        cellEl.setAttribute("data-active", "true");
        markedEl = cellEl;
      }

      const gridRect = gridEl.getBoundingClientRect();
      const cellRect = cellEl.getBoundingClientRect();
      const nextRect = {
        left: cellRect.left - gridRect.left,
        top: cellRect.top - gridRect.top,
        width: cellRect.width + 1,
        height: cellRect.height + 1,
      };

      setRect((prev) => {
        if (
          prev &&
          prev.left === nextRect.left &&
          prev.top === nextRect.top &&
          prev.width === nextRect.width &&
          prev.height === nextRect.height
        ) {
          return prev;
        }
        return nextRect;
      });

      if (!resizeObserver) {
        resizeObserver = new ResizeObserver(() => {
          window.requestAnimationFrame(measure);
        });
        resizeObserver.observe(gridEl);
        resizeObserver.observe(cellEl);
      }
    };

    frame = window.requestAnimationFrame(measure);
    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      markedEl?.removeAttribute("data-active");
    };
  }, [activeCellId, sectionId, gridRef, remeasureKey]);

  if (!rect) return null;
  return (
    <div
      className="dg-grid-active-outline"
      aria-hidden="true"
      style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
    />
  );
}

const EMPTY_ID_SET = new Set<number>();

/** The grid rings a published New in green and draws it no chip (owner, 2026-12-14). */
function gridDrawsChip(tag: ShiftTag | null | undefined): tag is ShiftTag {
  return !!tag && !(tag.source === "publish" && tag.word === "New");
}

const ESTIMATED_SECTION_CHROME_PX = 120;
const ESTIMATED_ROW_PX = 52;
/** Rows mounted at a time below the first screen. */
const ROWS_PER_STEP = 8;

/**
 * Runs `callback` once the main thread is idle, and within 300 ms regardless, so
 * a scroll down soon after the first screen does not find the rest still
 * missing. Returns a cancel.
 */
const CHANGES_SCROLL_WAIT_MS = 4000;

/** A removed shift in the hover card: crossed out, with its tag, never described twice. */
function removedHoverEntries(
  ghosts: readonly ShiftTagGhost[],
  wasMentored: (ghost: ShiftTagGhost) => boolean = () => false,
): ShiftDetailEntry[] {
  return ghosts.map((ghost) => ({
    label: ghost.item.title.map((part) => part.text).join(""),
    jobName: null,
    focusAreaName: null,
    timeLabel: ghost.item.detail.map((part) => part.text).join("") || null,
    isCustomTime: false,
    isMentored: wasMentored(ghost),
    departed: true,
    change: { tag: ghost.tag, changedFrom: null },
  }));
}

/**
 * Scrolls a grid row or cell into view clear of the page header, the toolbar,
 * its section's sticky label and date row, and the sticky name column. The
 * margins are set only on the element scrolled to: on every row they took a
 * section-wide custom property to feed. A target already in full view stays
 * put when asked, rather than being pulled to the middle.
 */
function scrollGridTargetIntoView(
  target: HTMLElement,
  { centerOnlyWhenHidden = false }: { centerOnlyWhenHidden?: boolean } = {},
): void {
  const stickyGroup = target
    .closest('[role="grid"]')
    ?.querySelector<HTMLElement>(".dg-grid-sticky-group");
  const stickyRect = stickyGroup?.getBoundingClientRect();
  target.style.scrollMarginTop = `calc(var(--dg-app-shell-header-height, 56px) + var(--dg-schedule-chrome-height, 0px) + ${stickyRect ? stickyRect.height : 80}px)`;
  target.style.scrollMarginLeft = "var(--dg-grid-name-col-current, 0px)";
  const rect = target.getBoundingClientRect();
  const inView = rect.top >= (stickyRect?.bottom ?? 0) && rect.bottom <= window.innerHeight;
  target.scrollIntoView({
    block: centerOnlyWhenHidden && inView ? "nearest" : "center",
    inline: "nearest",
    behavior: "smooth",
  });
}

function whenIdle(callback: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(callback, { timeout: 300 });
    return () => window.cancelIdleCallback(handle);
  }
  // Safari has no idle callback.
  const handle = window.setTimeout(callback, 50);
  return () => window.clearTimeout(handle);
}

function estimateGridHeight(
  sections: ReadonlyMap<number, { employees: readonly Employee[] }>,
): number {
  let height = 0;
  for (const { employees } of sections.values()) {
    height += ESTIMATED_SECTION_CHROME_PX + employees.length * ESTIMATED_ROW_PX;
  }
  return height;
}

// Shared by every section on the page, so they measure in one pass.
let stickyLayoutObserver: StickyLayoutObserver | null = null;

function EmployeeDetailHoverCard({
  employeeName,
  certificationName,
  roleNames,
  children,
}: {
  employeeName: string;
  certificationName: string;
  roleNames: string[];
  children: React.ReactElement<
    React.HTMLAttributes<HTMLDivElement> & React.RefAttributes<HTMLDivElement>
  >;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement | null>(null);

  const trigger = React.cloneElement(children, {
    ref: (node: HTMLDivElement | null) => {
      triggerRef.current = node;
    },
    onMouseEnter: (event: React.MouseEvent<HTMLDivElement>) => {
      children.props.onMouseEnter?.(event);
      setIsOpen(true);
    },
    onMouseLeave: (event: React.MouseEvent<HTMLDivElement>) => {
      children.props.onMouseLeave?.(event);
      setIsOpen(false);
    },
  });

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      {trigger}
      {isOpen && triggerRef.current ? (
        <PopoverContent
          anchor={triggerRef}
          collisionPadding={12}
          positionMethod="fixed"
          side="right"
          card
          // A hover card is read, never used: opening it must not take focus
          // from whatever the person was typing in or tabbing through.
          initialFocus={false}
          finalFocus={false}
          data-employee-detail-card
          style={{
            display: "block",
            width: 300,
            maxWidth: "calc(100vw - 32px)",
            padding: 0,
            borderRadius: "var(--dg-radius-md)",
            color: "var(--dg-color-text-primary)",
          }}
        >
          <div
            style={{
              overflow: "hidden",
              borderRadius: "var(--dg-radius-md)",
            }}
          >
            <div
              data-employee-detail-header
              style={{
                margin: "2px 2px 0",
                padding: "10px 12px",
                background: "var(--dg-color-bg-secondary)",
                borderRadius: "var(--dg-radius-sm)",
              }}
            >
              <div style={{ fontSize: "var(--dg-fs-label)", fontWeight: 700 }}>{employeeName}</div>
            </div>
            <dl style={{ display: "grid", gap: 10, margin: 0, padding: 12 }}>
              <div>
                <dt
                  style={{ fontSize: "var(--dg-fs-caption)", color: "var(--dg-color-text-muted)" }}
                >
                  Certification
                </dt>
                <dd style={{ margin: "2px 0 0", fontSize: "var(--dg-fs-label)" }}>
                  {certificationName || "None"}
                </dd>
              </div>
              <div>
                <dt
                  style={{ fontSize: "var(--dg-fs-caption)", color: "var(--dg-color-text-muted)" }}
                >
                  Roles
                </dt>
                <dd style={{ margin: "2px 0 0", fontSize: "var(--dg-fs-label)" }}>
                  {roleNames.length > 0 ? roleNames.join(", ") : "None"}
                </dd>
              </div>
            </dl>
          </div>
        </PopoverContent>
      ) : null}
    </Popover>
  );
}

// Read once per visible cell. A widen of the loaded window, or an edit in
// another section, hands every section new functions and sets; a section
// re-renders only when one of its own cells would read differently.
const CELL_READ_KEYS = new Set<keyof SectionBlockProps>([
  "shiftForKey",
  "assignmentIdsForKey",
  "segmentsForKey",
  "publishedSegmentsForKey",
  "noteMarksForKey",
  "getCustomShiftTimes",
  "getPublishedCustomShiftTimes",
  "draftKindForKey",
  "publishedLabelForKey",
  "publishedAssignmentIdsForKey",
  "publishedAbsenceTypeIdForKey",
  "publishedCellStateForKey",
  "restOfDayAbsenceTypeIdForKey",
  "restOfDayAbsenceLayoutForKey",
  "publishedRestOfDayAbsenceTypeIdForKey",
  "publishDiffForKey",
  "publishedMetadataForKey",
  "requestResultForShift",
  "departedShiftsFor",
  "firstPublishedForKey",
  "createdByNameForKey",
  "absenceTypeIdForKey",
  "activeRequestForKey",
  "canOpenCell",
  "resolvePublisherName",
  "bulkSelectableCellKeys",
  "bulkSelectedCellKeys",
]);

// Rebuilt by the grid's derivations on every data change, with the same contents.
const CONTENT_COMPARED_KEYS = new Set<keyof SectionBlockProps>([
  "employees",
  "exclusiveCodeIds",
  "openShifts",
  "awayAllPeriod",
  "unpublishedDateKeys",
  "publishStateRuns",
]);

/** Everything a section's cell reads from those props, in the arguments it reads it with. */
function readSectionCell(props: SectionBlockProps, empId: string, date: Date): unknown[] {
  const focusAreaId = (
    props.focusAreas.find((fa) => fa.id === props.sectionId) ??
    props.focusAreas.find((fa) => fa.name === props.sectionName)
  )?.id;
  const segments = props.segmentsForKey?.(empId, date) ?? [];
  const publishDiff = props.publishDiffForKey?.(empId, date);
  const publishedMetadata = props.publishedMetadataForKey?.(empId, date);
  // A cell names its publisher from these two, and only from these.
  const publisherName = (userId: string | null | undefined) =>
    userId ? props.resolvePublisherName?.(userId) : undefined;
  const bulkCellKey = getGridCellKey({ empId, dateKey: formatDateKey(date) });
  return [
    props.shiftForKey(empId, date),
    props.assignmentIdsForKey?.(empId, date),
    segments,
    props.publishedSegmentsForKey?.(empId, date),
    props.noteMarksForKey?.(empId, date, focusAreaId),
    segments.map((segment) =>
      props.noteMarksForKey?.(empId, date, focusAreaId, {
        shiftId: segment.shiftId,
        jobId: segment.jobId,
      }),
    ),
    props.getCustomShiftTimes?.(empId, date),
    props.getPublishedCustomShiftTimes?.(empId, date),
    props.draftKindForKey?.(empId, date),
    props.publishedLabelForKey?.(empId, date),
    props.publishedAssignmentIdsForKey?.(empId, date),
    props.publishedAbsenceTypeIdForKey?.(empId, date),
    props.restOfDayAbsenceTypeIdForKey?.(empId, date),
    JSON.stringify(props.restOfDayAbsenceLayoutForKey?.(empId, date) ?? null),
    props.publishedRestOfDayAbsenceTypeIdForKey?.(empId, date),
    publishDiff,
    publishedMetadata,
    publisherName(publishDiff?.publishedBy),
    publisherName(publishedMetadata?.publishedBy),
    segments.map((segment) => props.requestResultForShift?.(empId, segment.shiftKey)),
    props.departedShiftsFor?.(empId, formatDateKey(date)),
    props.firstPublishedForKey?.(empId, date),
    props.createdByNameForKey?.(empId, date),
    props.absenceTypeIdForKey?.(empId, date),
    props.activeRequestForKey?.(empId, date),
    props.canOpenCell?.(empId, date),
    !!props.bulkSelectableCellKeys?.has(bulkCellKey),
    !!props.bulkSelectedCellKeys?.has(bulkCellKey),
  ];
}

function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

/**
 * SectionBlock's memo comparison. Props compare by identity, as React's default
 * does, except the per-cell accessors and sets, which compare by what each of
 * the section's cells reads from them, the arrays the grid rebuilds with the
 * same contents, and the search highlight, by its own people's matches. A section only ever calls its accessors for its own employees
 * and dates (and the note marks for its own focus area and its cells' shifts),
 * so equal reads mean an identical render.
 */
function sectionBlockPropsAreEqual(prev: SectionBlockProps, next: SectionBlockProps): boolean {
  let accessorsChanged = false;
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]) as Set<
    keyof SectionBlockProps
  >;
  for (const key of keys) {
    if (Object.is(prev[key], next[key])) continue;
    if (CELL_READ_KEYS.has(key)) {
      accessorsChanged = true;
    } else if (key === "employees") {
      if (!sameItems(prev.employees, next.employees)) return false;
    } else if (key === "highlightEmpIds") {
      const ids = next.employees.map((emp) => emp.id);
      if (!sameSearchHighlight(prev.highlightEmpIds, next.highlightEmpIds, ids)) return false;
    } else if (!CONTENT_COMPARED_KEYS.has(key) || !isDeepEqual(prev[key], next[key])) {
      return false;
    }
  }
  if (!accessorsChanged) return true;
  for (const emp of next.employees) {
    for (const date of next.weekDates) {
      if (!isDeepEqual(readSectionCell(prev, emp.id, date), readSectionCell(next, emp.id, date))) {
        return false;
      }
    }
  }
  return true;
}

const SectionBlock = memo(function SectionBlock({
  sectionId,
  dayOffAbsenceTypeId = null,
  sectionName,
  employees,
  renderedRows,
  weekDates,
  todayKey,
  timeZone = null,
  awayRanges,
  corrections,
  awayAllPeriod,
  shiftForKey,
  assignmentIdsForKey,
  segmentsForKey,
  publishedSegmentsForKey,
  getShiftStyle,
  handleCellClick,
  nameColWidth,
  colWidth,
  dayColumnWidth,
  fitToContainer = false,
  highlightEmpIds,
  focusAreas,
  assignments,
  historicalAssignments = [],
  shiftCategories,
  jobs = [],
  indicatorTypes,
  isCellInteractive,
  canDragShifts = isCellInteractive,
  noteMarksForKey,
  getCustomShiftTimes,
  getPublishedCustomShiftTimes,
  draftKindForKey,
  showPublishDiffOverlay,
  unpublishedDateKeys,
  publishStateRuns,
  publishedLabelForKey,
  publishedAssignmentIdsForKey,
  publishedAbsenceTypeIdForKey,
  publishedCellStateForKey,
  restOfDayAbsenceTypeIdForKey,
  restOfDayAbsenceLayoutForKey,
  publishedRestOfDayAbsenceTypeIdForKey,
  publishDiffForKey,
  publishedMetadataForKey,
  requestResultForShift,
  departedShiftsFor,
  firstPublishedForKey,
  certifications,
  orgRoles,
  cellEditors,
  avatarColorByUserId,
  createdByNameForKey,
  onCellHover,
  onCellContextMenu,
  onCellFocus,
  coverageRequirements,
  absenceTypeMap,
  absenceTypeIdForKey,
  activeRequestForKey,
  canOpenCell,
  shiftDisplayMode = "code",
  useCompactRoleCertificationLabels = false,
  showShiftDetailHoverCards = true,
  resolvePublisherName,
  openShifts,
  onClaimOpenShift,
  onAddOpenShift,
  bulkDeleteMode = false,
  bulkSelectedCellKeys,
  bulkSelectableCellKeys,
  onToggleBulkDeleteCell,
}: SectionBlockProps) {
  // People away for the whole period sit last under one row that folds them
  // (item 54); each viewer's browser remembers the fold per section.
  const [awayAllPeriodFolded, setAwayAllPeriodFolded] = useRememberedFold(
    `away-all-period:${sectionId}`,
  );
  const isNameMode = shiftDisplayMode === "name";
  const { user: currentUser } = useAuth();
  const { resolvedTheme } = useTheme();
  const isDarkTheme = resolvedTheme === "dark";
  const themeSurface = isDarkTheme ? darkColorTokens.surface : lightColorTokens.surface;
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLDivElement>(null);
  const stickySentinelRef = useRef<HTMLDivElement>(null);
  const stickyGroupRef = useRef<HTMLDivElement>(null);
  const headerScrollerRef = useRef<HTMLDivElement>(null);
  const bracketScrollerRef = useRef<HTMLDivElement>(null);
  const cardBodyRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollButtons = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el || fitToContainer) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(maxScrollLeft - el.scrollLeft > 8);
  }, [fitToContainer]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      updateScrollButtons();
    });
    const el = scrollContainerRef.current;
    if (!el || fitToContainer) {
      return () => {
        window.cancelAnimationFrame(frame);
      };
    }

    el.addEventListener("scroll", updateScrollButtons, { passive: true });
    const ro = new ResizeObserver(() => updateScrollButtons());
    ro.observe(el);
    return () => {
      window.cancelAnimationFrame(frame);
      el.removeEventListener("scroll", updateScrollButtons);
      ro.disconnect();
    };
  }, [fitToContainer, updateScrollButtons, weekDates.length, employees.length]);

  // The date row sits in its own scroller above the card body so the sticky
  // group can pin against the page; mirror the body's horizontal position.
  useEffect(() => {
    const body = scrollContainerRef.current;
    const header = headerScrollerRef.current;
    if (!body || !header || fitToContainer) return;
    const sync = () => {
      header.scrollLeft = body.scrollLeft;
      if (bracketScrollerRef.current) bracketScrollerRef.current.scrollLeft = body.scrollLeft;
    };
    // Reading scrollLeft lays the page out. In a frame callback that is the
    // layout the frame does anyway, not an extra one forced during the commit.
    const frame = window.requestAnimationFrame(sync);
    body.addEventListener("scroll", sync, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      body.removeEventListener("scroll", sync);
    };
  }, [fitToContainer, weekDates.length, publishStateRuns?.length]);

  // Pill text shrinks to fit its pill rather than being cut. Every render
  // refits, so newly mounted rows, a resized day column and new data are
  // covered; the fonts arriving late is the one change no render follows.
  useLayoutEffect(() => {
    if (gridRef.current) fitGridText(gridRef.current);
  });
  useEffect(() => {
    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled && gridRef.current) fitGridText(gridRef.current);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Everything the sticky group needs beyond CSS is discrete state measured when
  // layout changes, never per scroll frame: the header grid's width, the early
  // release inset, and whether the group is currently stuck (it must layer above
  // the rows only then, so the first row's chip can still hang over it at rest).
  useLayoutEffect(() => {
    const section = sectionRef.current;
    const group = stickyGroupRef.current;
    const sentinel = stickySentinelRef.current;
    const cardBody = cardBodyRef.current;
    const gridEl = gridRef.current;
    if (!section || !group || !sentinel || !cardBody || !gridEl) return;
    if (typeof ResizeObserver === "undefined" || typeof IntersectionObserver === "undefined") {
      return;
    }

    const readPx = (styles: CSSStyleDeclaration, name: string) => {
      const value = Number.parseFloat(styles.getPropertyValue(name));
      return Number.isFinite(value) ? value : 0;
    };

    // A value that has not changed is not written, so it restyles nothing.
    const setStyle = (el: HTMLElement, name: string, value: string) => {
      if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
    };

    let stickyTop = -1;
    let stuckObserver: IntersectionObserver | null = null;
    const watchStuck = () => {
      const styles = window.getComputedStyle(group);
      const next =
        readPx(styles, "--dg-app-shell-header-height") +
        readPx(styles, "--dg-schedule-chrome-height");
      if (next === stickyTop) return;
      stickyTop = next;
      stuckObserver?.disconnect();
      // The sentinel marks the group's resting position. The observed root
      // runs from the sticky line down without limit, so the sentinel counts
      // as intersecting anywhere below the line, including off-screen. That
      // makes every crossing of the line a state change; with a viewport-sized
      // root, a fast fling or a jump could carry the sentinel from below to
      // above the root in one frame and never fire at all.
      stuckObserver = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) delete group.dataset.stuck;
          else group.dataset.stuck = "true";
        },
        { rootMargin: `-${stickyTop}px 0px 100000px 0px`, threshold: 0 },
      );
      stuckObserver.observe(sentinel);
    };

    // Measured alongside every other section, after the browser has laid the
    // frame out: all sections read, then all write. Measuring here in the effect
    // forced a style and layout pass of the whole grid per section, before the
    // page had even set the chrome height it reads. The inset goes straight
    // onto the two elements that use it: as an inherited custom property on the
    // section, every write restyled every cell below it. The header width is
    // written before the card is read, since the header sits above it.
    const measure: LayoutTask = () => {
      let bodyWidth = 0;
      let inset = 0;
      return [
        () => {
          watchStuck();
          bodyWidth = gridEl.getBoundingClientRect().width;
        },
        () => setStyle(group, "--dg-grid-body-width", `${bodyWidth}px`),
        () => {
          const releaseRow = gridEl.querySelector<HTMLElement>('[data-sticky-release="true"]');
          inset = computeStickyReleaseInset({
            cardBottom: cardBody.getBoundingClientRect().bottom,
            releaseRowTop: releaseRow ? releaseRow.getBoundingClientRect().top : null,
          });
        },
        () => {
          setStyle(section, "padding-bottom", `${inset}px`);
          setStyle(cardBody, "margin-bottom", `${-inset}px`);
        },
      ];
    };

    stickyLayoutObserver ??= createStickyLayoutObserver(ResizeObserver);
    const stopGrid = stickyLayoutObserver.observe(gridEl, measure);
    // A banner opening above the grid changes the sticky line without touching
    // the grid itself.
    const stopChrome = stickyLayoutObserver.observe(document.body, measure);
    return () => {
      stopGrid();
      stopChrome();
      stuckObserver?.disconnect();
      group.style.removeProperty("--dg-grid-body-width");
      section.style.removeProperty("padding-bottom");
      cardBody.style.removeProperty("margin-bottom");
      delete group.dataset.stuck;
    };
  }, [employees.length, weekDates.length, fitToContainer]);

  const scrollDays = useCallback(
    (direction: "left" | "right") => {
      const el = scrollContainerRef.current;
      if (!el) return;
      el.scrollBy({
        left: (direction === "right" ? 1 : -1) * Math.max(colWidth * 4, 280),
        behavior: "smooth",
      });
    },
    [colWidth],
  );

  // Bind focus-area context so all label lookups within this section
  // resolve the focus-area-specific shift definition first, falling back
  // to the general definition.
  const contextualGetShiftStyle = useMemo(
    () => (label: string) => getShiftStyle(label, sectionName),
    [getShiftStyle, sectionName],
  );

  // Look up assignments by ID so cross-focus-area shifts render in their own color
  const assignmentById = useMemo(() => {
    const map = new Map<number, AssignmentDefinition>();
    for (const sc of historicalAssignments) map.set(sc.id, sc);
    for (const sc of assignments) map.set(sc.id, sc);
    return map;
  }, [historicalAssignments, assignments]);
  // Archived assignments included: a cell or a published snapshot that still
  // holds one has to name it.
  const assignmentIdByPair = useMemo(
    () => createAssignmentDefinitionIdByPairMap([...historicalAssignments, ...assignments]),
    [historicalAssignments, assignments],
  );
  const publishedAssignmentIdByPair = assignmentIdByPair;

  const categoryById = useMemo(() => {
    const map = new Map<number, ShiftCategory>();
    for (const cat of shiftCategories) map.set(cat.id, cat);
    return map;
  }, [shiftCategories]);
  const jobById = useMemo(() => {
    const map = new Map<number, JobDefinition>();
    for (const job of jobs) map.set(job.id, job);
    return map;
  }, [jobs]);
  const shiftChangeResolvers = useMemo(
    () =>
      buildShiftChangeResolvers({
        assignments: [...historicalAssignments, ...assignments],
        shiftCategories,
        jobs,
        absenceTypes: absenceTypeMap ? [...absenceTypeMap.values()] : [],
        focusAreas,
      }),
    [historicalAssignments, assignments, shiftCategories, jobs, absenceTypeMap, focusAreas],
  );

  const getStyleByIdOrLabel = useMemo(
    () =>
      (label: string, codeId?: number): AssignmentDefinition => {
        if (codeId != null) {
          const byId = assignmentById.get(codeId);
          if (byId) return byId;
        }
        return contextualGetShiftStyle(label);
      },
    [assignmentById, contextualGetShiftStyle],
  );

  const getDisplayPartsByIdOrLabel = useCallback(
    (label: string, codeId?: number, mode: ShiftDisplayMode = shiftDisplayMode) => {
      const assignment = getStyleByIdOrLabel(label, codeId);
      const shiftId = assignment.shiftId ?? assignment.categoryId ?? null;
      const shift = shiftId != null ? (categoryById.get(shiftId) ?? null) : null;
      const job = assignment.jobId != null ? (jobById.get(assignment.jobId) ?? null) : null;

      return buildShiftDisplayParts({
        shift,
        job,
        assignment: assignment,
        shiftDisplayMode: mode,
      });
    },
    [categoryById, getStyleByIdOrLabel, jobById, shiftDisplayMode],
  );

  const sectionFocusArea =
    focusAreas.find((fa) => fa.id === sectionId) ??
    focusAreas.find((fa) => fa.name === sectionName);

  const countableAssignmentDefinitions = useMemo(() => {
    if (!sectionFocusArea) return [];
    return assignments.filter(
      (sc) => sc.focusAreaId === sectionFocusArea.id || sc.focusAreaId == null,
    );
  }, [assignments, sectionFocusArea]);

  const countableSectionCodeIds = useMemo(
    () => new Set(countableAssignmentDefinitions.map((sc) => sc.id)),
    [countableAssignmentDefinitions],
  );

  const totalRows = useMemo(
    () =>
      buildSectionTotalRows({
        dates: weekDates,
        employees,
        assignmentIdsForKey,
        assignmentById,
        countableCodeIds: countableSectionCodeIds,
        shiftCategories,
        focusAreas,
        sectionAreaId: sectionFocusArea?.id,
        openShifts,
      }),
    [
      weekDates,
      employees,
      assignmentIdsForKey,
      assignmentById,
      countableSectionCodeIds,
      shiftCategories,
      focusAreas,
      sectionFocusArea?.id,
      openShifts,
    ],
  );

  const hasAnyTotals = totalRows.length > 0;

  const categoryRequirementsByDay = useMemo(
    () =>
      withOpenShiftNeeds({
        requirements: buildSectionRequirements({
          dates: weekDates,
          coverageRequirements,
          sectionAreaId: sectionFocusArea?.id,
          countable: countableAssignmentDefinitions,
        }),
        totalRows,
        dates: weekDates,
        openShifts,
        assignmentById,
      }),
    [
      coverageRequirements,
      sectionFocusArea?.id,
      weekDates,
      countableAssignmentDefinitions,
      totalRows,
      openShifts,
      assignmentById,
    ],
  );

  // For cross-focus-area pill detection: map label → home focus area name for
  // labels that belong to another area but NOT this one (or globally).
  const foreignLabelHomeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const st of assignments) {
      if (st.focusAreaId == null) continue; // global — never foreign
      const sectionWing = focusAreas.find((w) => w.name === sectionName);
      if (sectionWing && st.focusAreaId === sectionWing.id) continue; // belongs here
      // Belongs to another area — check if there's a local or global definition
      const hasLocalOrGeneral = assignments.some((s) => {
        if (s.label !== st.label) return false;
        return s.focusAreaId == null || (sectionWing != null && s.focusAreaId === sectionWing.id);
      });
      if (!hasLocalOrGeneral) {
        const homeWing = focusAreas.find((w) => st.focusAreaId === w.id);
        const displayKey = isNameMode ? st.name || st.label : st.label;
        if (homeWing) map.set(displayKey, homeWing.name);
      }
    }
    return map;
  }, [assignments, sectionName, focusAreas, isNameMode]);

  const buildCellId = useCallback(
    (empId: string, dateKey: string): GridCellId => ({
      empId,
      dateKey,
      sectionId,
    }),
    [sectionId],
  );

  const triggerCellActivation = useCallback(
    (emp: Employee, date: Date, trigger: "click" | "keyboard") => {
      const dateKey = formatDateKey(date);
      const cellId = buildCellId(emp.id, dateKey);
      const cellKey = getGridCellKey(cellId);
      if (bulkDeleteMode) {
        if (bulkSelectableCellKeys?.has(cellKey) && onToggleBulkDeleteCell) {
          onToggleBulkDeleteCell(cellId);
        }
        return;
      }

      if (isCellInteractive && (!canOpenCell || canOpenCell(emp.id, date))) {
        handleCellClick(emp, date, sectionName, trigger);
      }
    },
    [
      buildCellId,
      bulkDeleteMode,
      bulkSelectableCellKeys,
      canOpenCell,
      handleCellClick,
      isCellInteractive,
      onToggleBulkDeleteCell,
      sectionName,
    ],
  );

  const triggerCellContextMenu = useCallback(
    (
      event: React.MouseEvent | React.KeyboardEvent,
      anchorEl: HTMLElement,
      cellId: GridCellId,
      emp: Employee,
      date: Date,
    ) => {
      if (bulkDeleteMode) {
        event.preventDefault();
        return;
      }
      if (!onCellContextMenu || !isCellInteractive) return;
      if (canOpenCell && !canOpenCell(emp.id, date)) return;
      event.preventDefault();
      onCellContextMenu(event, anchorEl, cellId, emp, date);
    },
    [bulkDeleteMode, canOpenCell, isCellInteractive, onCellContextMenu],
  );

  if (employees.length === 0 && (!openShifts || openShifts.length === 0)) {
    return (
      <div style={{ marginBottom: 24 }}>
        <div
          style={{
            fontSize: "var(--dg-fs-section-title)",
            fontWeight: 700,
            color: "var(--dg-color-text-primary)",
            padding: "10px 0 8px",
          }}
        >
          {sectionName}
        </div>
        <EmptyState size="inline" title="No staff assigned here" />
      </div>
    );
  }

  const hasOpenShifts = (openShifts?.length ?? 0) > 0;
  const canAddOpenShiftOn = (dateKey: string) =>
    Boolean(onAddOpenShift) && sectionId != null && !isPastDateKey(dateKey, todayKey);
  // Where nobody is needed the row only offers adding one, so it doesn't warn.
  const openShiftRowBg = hasOpenShifts
    ? "var(--dg-color-warning-bg, #FFF8E1)"
    : "var(--dg-color-surface)";

  const gridTemplate = `var(--dg-grid-name-col-current, var(--dg-grid-name-col)) repeat(${weekDates.length}, minmax(var(--dg-grid-col-min-current, var(--dg-grid-col-min)), 1fr))`;
  const splitAtIndex = weekDates.length > 7 ? 7 : undefined;
  const isSplitDayDivider = (index: number) => splitAtIndex !== undefined && index === splitAtIndex;
  const getDayDividerColor = (index: number) =>
    isSplitDayDivider(index) ? "var(--dg-color-dark)" : "var(--dg-color-border-light)";

  const rowGrid: React.CSSProperties = {
    display: "grid",
    gridColumn: "1 / -1",
    gridTemplateColumns: "subgrid",
  };

  // A section this short lands on row 0, so its date row never pins. That is
  // the right outcome: there is nothing to scroll past.
  const releaseRowIndex = Math.max(0, employees.length - STICKY_RELEASE_ROWS);
  const renderedEmployees =
    renderedRows === undefined ? employees : employees.slice(0, renderedRows);
  // A definition's shift and job, for cells given ids without segments.
  const segmentOf = (assignmentId: number) => {
    const definition = assignmentById.get(assignmentId);
    if (!definition) return null;
    // A definition saved before shifts and jobs keeps its own id as the pair.
    return { shiftId: definition.shiftId ?? null, jobId: definition.jobId ?? -assignmentId };
  };
  // Older callers give a cell's ids without its segments.
  const segmentsOrIds = (
    segments: ReadonlyArray<
      Pick<ShiftJobSegment, "shiftId" | "jobId"> &
        Partial<Pick<ShiftJobSegment, "position" | "isMentored" | "shiftKey">>
    >,
    ids: number[],
  ): CellStateParts["segments"] =>
    segments.length > 0
      ? segments
      : ids.flatMap((id) => {
          const segment = segmentOf(id);
          return segment ? [segment] : [];
        });
  // One resolver tags each shift for every surface: by its lasting key, a
  // removed shift as its own ghost, a request's word on the shift it moved.
  // The row's height reads the same tags as the cell, so a ghost has room.
  const changeTagsCache = new Map<string, ShiftChangeTags | null>();
  const changeTagsForCell = (
    empId: string,
    date: Date,
    absenceTypeId: number | null,
  ): ShiftChangeTags | null => {
    const dateKey = formatDateKey(date);
    const cacheKey = `${empId}_${dateKey}`;
    if (changeTagsCache.has(cacheKey)) return changeTagsCache.get(cacheKey) ?? null;
    const draftKind = draftKindForKey?.(empId, date) ?? null;
    const publishDiff = showPublishDiffOverlay ? (publishDiffForKey?.(empId, date) ?? null) : null;
    const isPastDay = isPastDateKey(dateKey, todayKey);
    // A first publication is the baseline, and a shift new on a day already
    // past when published means nothing, to Admins too (2026-12-01).
    const isPubDiff =
      publishDiff &&
      (publishDiff.kind !== "new" ||
        (publishDiff.isNewAddition !== false &&
          !publishedNewIsStale({
            date: dateKey,
            isPastDay,
            publishedAt: publishDiff.publishedAt,
            timeZone,
          })))
        ? publishDiff
        : null;
    let tags: ShiftChangeTags | null = null;
    if (isPubDiff || draftKind) {
      const restOfDayAbsenceTypeId =
        absenceTypeId == null ? (restOfDayAbsenceTypeIdForKey?.(empId, date) ?? null) : null;
      const spans = restOfDayAbsenceLayoutForKey?.(empId, date) ?? null;
      const publishedSegments = publishedSegmentsForKey?.(empId, date) ?? [];
      const publishedCodeIds = publishedAssignmentIdsForKey?.(empId, date) ?? [];
      const publishedAbsenceTypeId = publishedAbsenceTypeIdForKey?.(empId, date) ?? null;
      tags = resolveShiftChangeTags({
        date: dateKey,
        resolvers: shiftChangeResolvers,
        timeZone,
        current:
          draftKind === "deleted"
            ? null
            : cellStateFromParts({
                segments: segmentsOrIds(
                  segmentsForKey?.(empId, date) ?? [],
                  assignmentIdsForKey?.(empId, date) ?? [],
                ),
                absenceTypeId,
                restOfDayAbsenceTypeId,
                restOfDayAbsenceTimes: spans?.range ?? null,
                customTimes: getCustomShiftTimes?.(empId, date) ?? null,
              }),
        ...(draftKind
          ? {
              published:
                publishedSegments.length > 0 ||
                publishedAbsenceTypeId != null ||
                publishedCodeIds.length > 0
                  ? cellStateFromParts({
                      segments: segmentsOrIds(publishedSegments, publishedCodeIds),
                      absenceTypeId: publishedAbsenceTypeId,
                      restOfDayAbsenceTypeId:
                        publishedRestOfDayAbsenceTypeIdForKey?.(empId, date) ?? null,
                      restOfDayAbsenceTimes: spans?.publishedRange ?? null,
                      customTimes: getPublishedCustomShiftTimes?.(empId, date) ?? null,
                    })
                  : null,
            }
          : {}),
        publishChange: isPubDiff ? withPublishStates(isPubDiff, segmentOf) : null,
        isPastDay,
        // A day no publish has covered has nothing to compare with: its drafts
        // keep their dashed outline but say no New (owner, 2026-12-13).
        draftNewOnEmptyDay: !unpublishedDateKeys?.includes(dateKey),
        dayOffAbsenceTypeId,
      });
    }
    changeTagsCache.set(cacheKey, tags);
    return tags;
  };
  // A shift that left the day, drawn crossed out as one more pill.
  const ghostCountForCell = (empId: string, date: Date, absenceTypeId: number | null) =>
    draftKindForKey?.(empId, date) === "deleted"
      ? 0
      : (changeTagsForCell(empId, date, absenceTypeId)?.removed.length ?? 0);
  // A day's draft and published change, for the Away bar that covers its cell.
  const describeDayChanges = (
    empId: string,
    date: Date,
  ): { draft: AwayRunDayChange | null; published: AwayRunDayChange | null } => {
    const dateKey = formatDateKey(date);
    const spans = restOfDayAbsenceLayoutForKey?.(empId, date) ?? null;
    const draftKind = draftKindForKey?.(empId, date) ?? null;
    let draft: AwayRunDayChange | null = null;
    if (draftKind) {
      const absenceTypeId = absenceTypeIdForKey?.(empId, date) ?? null;
      const current =
        draftKind === "deleted"
          ? null
          : cellStateFromParts({
              segments: segmentsForKey?.(empId, date) ?? [],
              absenceTypeId,
              restOfDayAbsenceTypeId:
                absenceTypeId == null
                  ? (restOfDayAbsenceTypeIdForKey?.(empId, date) ?? null)
                  : null,
              restOfDayAbsenceTimes: spans?.range ?? null,
              customTimes: getCustomShiftTimes?.(empId, date) ?? null,
            });
      // The whole published cell, when the page gives it: a pending removal
      // reports no published parts, so this is its only Before.
      const published = publishedCellStateForKey?.(empId, date) ?? null;
      const publishedSegments = publishedSegmentsForKey?.(empId, date) ?? [];
      const publishedAbsenceTypeId = publishedAbsenceTypeIdForKey?.(empId, date) ?? null;
      const before =
        published ??
        (publishedSegments.length > 0 || publishedAbsenceTypeId != null
          ? cellStateFromParts({
              segments: publishedSegments,
              absenceTypeId: publishedAbsenceTypeId,
              restOfDayAbsenceTypeId: publishedRestOfDayAbsenceTypeIdForKey?.(empId, date) ?? null,
              restOfDayAbsenceTimes: spans?.publishedRange ?? null,
              customTimes: getPublishedCustomShiftTimes?.(empId, date) ?? null,
            })
          : null);
      draft = {
        dateKey,
        kind: draftKind,
        view:
          draftKind === "new" || before
            ? describeCellStateChange(before, current, dateKey, shiftChangeResolvers, timeZone)
            : null,
      };
    }
    const publishDiff = showPublishDiffOverlay ? (publishDiffForKey?.(empId, date) ?? null) : null;
    const published: AwayRunDayChange | null = publishDiff
      ? {
          dateKey,
          kind: publishDiff.kind,
          view: publishChangeHasStates(publishDiff)
            ? describeCellStateChange(
                publishDiff.fromState,
                publishDiff.toState,
                dateKey,
                shiftChangeResolvers,
                timeZone,
              )
            : null,
        }
      : null;
    return { draft, published };
  };

  const awayAllPeriodPeople = employees.filter((employee) => awayAllPeriod?.has(employee.id));
  // Folded, the group hides its people's Away bars, so it says what they hold.
  const awayAllPeriodDraftDays = awayAllPeriodFolded
    ? awayAllPeriodPeople.reduce(
        (total, employee) =>
          total + weekDates.filter((date) => draftKindForKey?.(employee.id, date) != null).length,
        0,
      )
    : 0;
  const firstAwayAllPeriodIndex = renderedEmployees.findIndex((employee) =>
    awayAllPeriod?.has(employee.id),
  );
  const awayAllPeriodList = awayAllPeriodPeople
    .map((employee) => `${getEmployeeDisplayName(employee)} (${awayAllPeriod?.get(employee.id)})`)
    .join(", ");
  const awayAllPeriodGroupRow =
    awayAllPeriodPeople.length > 0 ? (
      <div
        role="row"
        data-away-all-period-group
        style={{ ...rowGrid, position: "relative", zIndex: 4 }}
      >
        <div
          role="gridcell"
          style={{
            gridColumn: "1 / -1",
            display: "flex",
            alignItems: "center",
            minWidth: 0,
            padding: "6px 12px",
            background: "var(--dg-color-surface-muted, var(--dg-color-bg))",
            backgroundImage:
              "linear-gradient(var(--dg-color-border-light), var(--dg-color-border-light))",
            backgroundPosition: "0 0",
            backgroundRepeat: "no-repeat",
            backgroundSize: "100% 1px",
          }}
        >
          <Button
            onClick={() => setAwayAllPeriodFolded(!awayAllPeriodFolded)}
            aria-expanded={!awayAllPeriodFolded}
            style={{
              // Stays in view while a narrow grid scrolls sideways, beside the
              // pinned name column.
              position: "sticky",
              left: 12,
              display: "flex",
              alignItems: "center",
              gap: 6,
              minWidth: 0,
              maxWidth: "100%",
              background: "transparent",
              border: "none",
              padding: 0,
              cursor: "pointer",
              fontSize: "var(--dg-fs-caption)",
              color: "var(--dg-color-text-muted)",
            }}
          >
            {awayAllPeriodFolded ? (
              <ChevronRight size={14} aria-hidden="true" />
            ) : (
              <ChevronDown size={14} aria-hidden="true" />
            )}
            <span style={{ fontWeight: 600, color: "var(--dg-color-text-secondary)" }}>
              Away all period
            </span>
            <span>· {awayAllPeriodPeople.length}</span>
            {awayAllPeriodDraftDays > 0 && (
              <span
                data-away-all-period-drafts={awayAllPeriodDraftDays}
                style={{ color: "var(--dg-color-warning-text, var(--dg-color-text-secondary))" }}
              >
                · {awayAllPeriodDraftDays} unpublished{" "}
                {awayAllPeriodDraftDays === 1 ? "change" : "changes"}
              </span>
            )}
            {awayAllPeriodFolded && (
              <TruncationHint content={awayAllPeriodList}>
                <span
                  style={{
                    marginLeft: 4,
                    whiteSpace: "nowrap",
                    overflowX: "clip",
                    textOverflow: "ellipsis",
                    minWidth: 0,
                  }}
                >
                  {awayAllPeriodList}
                </span>
              </TruncationHint>
            )}
          </Button>
        </div>
      </div>
    ) : null;

  return (
    <div
      ref={sectionRef}
      // The grid role lives here so the sticky header rowgroup and the body
      // rowgroup share one owner; the wrappers between are transparent.
      role="grid"
      aria-label={`${sectionName} schedule grid`}
      style={{
        marginBottom: 24,
        marginTop: 8,
        // The label and date row form a native sticky group whose containing
        // block is this wrapper. A sticky element is confined to its containing
        // block's content box, so padding the wrapper by the height of the last
        // rows (and pulling the card body back up by the same amount, so
        // nothing moves) releases the group that early. The sticky measurement
        // writes both.
      }}
    >
      {/* Marks the group's resting position for the stuck-state observer. */}
      <div ref={stickySentinelRef} aria-hidden="true" style={{ height: 1, marginBottom: -1 }} />
      <div ref={stickyGroupRef} className="dg-grid-sticky-group">
        {/* Section label. Its gap down to the card is padding, not margin, so
            rows cannot scroll through the space while the group is stuck. */}
        {publishStateRuns && publishStateRuns.length > 0 ? (
          // The brackets share the label's line and the date row's columns,
          // scrolling with them; the label stays over the name column.
          <div
            ref={bracketScrollerRef}
            className="dg-grid-section-label dg-grid-section-label--brackets"
            style={SECTION_LABEL_STYLE}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: gridTemplate,
                width: "var(--dg-grid-body-width, 100%)",
                alignItems: "center",
              }}
            >
              <TruncationHint content={sectionName}>
                <div className="dg-grid-section-label__name">{sectionName}</div>
              </TruncationHint>
              {publishStateRuns.map((run) => (
                <PublishStateBracket
                  key={run.start}
                  run={run}
                  dateRange={
                    formatDayRun(
                      weekDates
                        .slice(run.start, run.start + run.length)
                        .map((date) => formatDateKey(date)),
                    ) ?? ""
                  }
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="dg-grid-section-label" style={SECTION_LABEL_STYLE}>
            {sectionName}
          </div>
        )}

        {/* Header cap: the top of the card, carrying the date row. */}
        <div
          style={{
            position: "relative",
            background: "var(--dg-color-surface)",
            borderRadius: "var(--dg-radius-md) var(--dg-radius-md) 0 0",
            border: "1px solid var(--dg-color-border)",
            borderBottom: 0,
            overflow: "clip",
            // A change chip hangs above its row. Overlap the body's matching
            // top padding so the first row's chip has room to paint over this
            // cap while the group is at rest.
            marginBottom: -CHIP_OVERHANG_PX,
          }}
        >
          {!fitToContainer && canScrollRight && (
            <Button
              type="button"
              onClick={() => scrollDays("right")}
              aria-label={`Scroll ${sectionName} schedule right`}
              style={{
                position: "absolute",
                top: 12,
                right: 12,
                zIndex: 6,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 10px",
                borderRadius: 999,
                border: "1px solid var(--dg-color-brand)",
                background: "var(--dg-color-brand)",
                color: "var(--dg-color-text-inverse)",
                boxShadow: "0 8px 18px rgba(37, 99, 235, 0.32)",
                fontSize: "var(--dg-fs-caption)",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              More days
              <ChevronRight size={12} strokeWidth={2.5} aria-hidden="true" />
            </Button>
          )}
          {!fitToContainer && canScrollLeft && (
            <Button
              type="button"
              onClick={() => scrollDays("left")}
              aria-label={`Scroll ${sectionName} schedule left`}
              style={{
                position: "absolute",
                top: 12,
                left: 12,
                zIndex: 6,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 10px",
                borderRadius: 999,
                border: "1px solid var(--dg-color-brand)",
                background: "var(--dg-color-brand)",
                color: "var(--dg-color-text-inverse)",
                boxShadow: "0 8px 18px rgba(37, 99, 235, 0.32)",
                fontSize: "var(--dg-fs-caption)",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <ChevronLeft size={12} strokeWidth={2.5} aria-hidden="true" />
              Earlier days
            </Button>
          )}
          <div ref={headerScrollerRef} style={{ overflow: "hidden" }}>
            <div
              role="rowgroup"
              style={{
                display: "grid",
                gridTemplateColumns: gridTemplate,
                // Same total width as the body grid, so its equal fr tracks
                // resolve to identical columns.
                width: "var(--dg-grid-body-width, 100%)",
              }}
            >
              <div role="row" className="dg-grid-header-row" style={rowGrid}>
                <div
                  role="columnheader"
                  style={{
                    position: "sticky",
                    left: 0,
                    // Frozen name column: above all scrolling day cells (max 8).
                    zIndex: 10,
                    background: "var(--dg-color-bg)",
                    padding: "10px var(--dg-space-md)",
                    fontSize: "var(--dg-fs-footnote)",
                    fontWeight: 600,
                    color: "var(--dg-color-text-subtle)",
                    letterSpacing: "0.04em",
                    // The bottom divider is a background-image, not a box-shadow
                    // line, because Chromium clips box-shadow/border decorations
                    // on position:sticky elements at sub-100% browser zoom (see
                    // the same fix on the Open Shifts label cell below).
                    backgroundImage:
                      "linear-gradient(var(--dg-color-grid-divider-strong), var(--dg-color-grid-divider-strong))",
                    backgroundPosition: "0 100%",
                    backgroundRepeat: "no-repeat",
                    backgroundSize: "100% 1px",
                    boxShadow: joinBoxShadows(
                      "1px 0 0 0 var(--dg-color-border-light)",
                      "2px 0 4px rgba(0,0,0,0.02)",
                    ),
                  }}
                >
                  Staff
                </div>
                {weekDates.map((date, index) => {
                  const key = formatDateKey(date);
                  const isToday = key === todayKey;
                  const isPastDay = isPastDateKey(key, todayKey);
                  return (
                    <div
                      key={key}
                      role="columnheader"
                      className="dg-grid-slot dg-grid-slot--header"
                      data-date-key={key}
                      data-leading-divider={
                        index === 0 ? "none" : isSplitDayDivider(index) ? "split" : "light"
                      }
                      data-week-split-start={isSplitDayDivider(index) ? "true" : undefined}
                      data-today={isToday ? "true" : undefined}
                      data-past={isPastDay ? "true" : undefined}
                      style={{
                        position: "relative",
                        zIndex: 2,
                        textAlign: "center",
                        padding: "8px 0",
                        // background-image (not box-shadow) so this lines up
                        // exactly with the Staff cell's bottom divider — a
                        // "0 1px 0 0" box-shadow draws 1px below the box's own
                        // edge, while this draws flush at it, so mixing the two
                        // techniques put them a pixel apart vertically.
                        // The header stays opaque while it sticks, so a past day's
                        // wash is a layer over its background, not a fill.
                        backgroundImage: isPastDay
                          ? "linear-gradient(var(--dg-color-grid-divider-strong), var(--dg-color-grid-divider-strong)), linear-gradient(var(--dg-color-past-wash), var(--dg-color-past-wash))"
                          : "linear-gradient(var(--dg-color-grid-divider-strong), var(--dg-color-grid-divider-strong))",
                        backgroundPosition: isPastDay ? "0 100%, 0 0" : "0 100%",
                        backgroundRepeat: "no-repeat",
                        backgroundSize: isPastDay ? "100% 1px, 100% 100%" : "100% 1px",
                      }}
                    >
                      <div className="dg-grid-slot__chrome" aria-hidden="true" />
                      <div
                        className="dg-tabular-nums"
                        style={{
                          fontSize: "var(--dg-fs-caption)",
                          fontWeight: 600,
                          color: "var(--dg-color-text-subtle)",
                          letterSpacing: "0.04em",
                        }}
                      >
                        {DAY_LABELS[date.getDay()]}
                      </div>
                      <div
                        style={{
                          fontSize: "var(--dg-fs-title)",
                          fontWeight: 700,
                          color: "var(--dg-color-text-secondary)",
                          lineHeight: "var(--dg-lh-tight)",
                          marginTop: 1,
                        }}
                      >
                        {isToday ? (
                          <span className="dg-today-mark">{date.getDate()}</span>
                        ) : (
                          date.getDate()
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div
        ref={cardBodyRef}
        style={{
          background: "var(--dg-color-surface)",
          borderRadius: "0 0 var(--dg-radius-md) var(--dg-radius-md)",
          border: "1px solid var(--dg-color-border)",
          borderTop: 0,
          // Clips to the inner curve of the rounded corners, so the last row's
          // square cells never paint over them. A change chip still clears its
          // pill's top edge: the first row's chip has the scroller's top
          // padding, and every other chip hangs into the row above, inside.
          overflow: "clip",
          boxShadow: BOX_SHADOW_CARD,
        }}
      >
        <div
          ref={scrollContainerRef}
          style={{
            // `overflow-x: hidden` also creates a vertical clipping context in
            // Chromium. At the fitted desktop width there is nothing to scroll,
            // so leave both axes visible and let the edge-overlaid chips paint
            // above the preceding row. The narrow scrollable grid still clips
            // horizontally as before.
            overflowX: fitToContainer ? "visible" : "auto",
            overflowY: fitToContainer ? "visible" : "hidden",
            // Room for the first row's chip; the header cap overlaps it.
            paddingTop: CHIP_OVERHANG_PX,
          }}
        >
          <div
            ref={gridRef}
            role="rowgroup"
            style={{
              position: "relative",
              // Own stacking context so cell z-indexes (incl. diff tint) stay
              // contained and never paint over the floating scroll buttons.
              zIndex: 0,
              display: "grid",
              gridTemplateColumns: gridTemplate,
              minWidth: fitToContainer ? undefined : "max-content",
              width: fitToContainer ? "100%" : undefined,
            }}
          >
            {/* Open shifts row */}
            {(hasOpenShifts ||
              weekDates.some((date) => canAddOpenShiftOn(formatDateKey(date)))) && (
              <div
                role="row"
                className="dg-open-shifts-row"
                data-tour={hasOpenShifts ? "schedule-open-shifts" : undefined}
                style={{
                  ...rowGrid,
                  backgroundColor: openShiftRowBg,
                  alignItems: "stretch",
                }}
              >
                {/* Label cell */}
                <div
                  style={{
                    position: "sticky",
                    left: 0,
                    zIndex: 10,
                    backgroundColor: openShiftRowBg,
                    display: "flex",
                    alignItems: "center",
                    alignSelf: "stretch",
                    padding: "6px 10px",
                    fontWeight: 700,
                    fontSize: "var(--dg-fs-caption)",
                    color: hasOpenShifts
                      ? "var(--dg-color-warning-text, #92400E)"
                      : "var(--dg-color-text-muted)",
                    gap: 6,
                    whiteSpace: "nowrap",
                    // A real border-bottom on this sticky cell gets clipped by
                    // Chromium at fractional browser zoom (90%, 110%, etc.) —
                    // match the day cells' background-image divider technique
                    // instead, which renders correctly at every zoom level.
                    backgroundImage: hasOpenShifts
                      ? "repeating-linear-gradient(to right, var(--dg-color-warning-border, #F59E0B) 0 6px, transparent 6px 10px)"
                      : "linear-gradient(to right, var(--dg-color-border-light), var(--dg-color-border-light))",
                    backgroundPosition: "0 100%",
                    backgroundRepeat: "no-repeat",
                    backgroundSize: hasOpenShifts ? "100% 2px" : "100% 1px",
                    boxShadow: "1px 0 0 0 var(--dg-color-border-light)",
                  }}
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                    <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
                  </svg>
                  Open Shifts
                  {hasOpenShifts && openShifts ? (
                    <Hint content={hint(openShiftsCountHint(openShifts))} side="top">
                      <span
                        style={{
                          minWidth: 18,
                          height: 18,
                          borderRadius: 9,
                          background: "var(--dg-color-warning-text)",
                          color: "var(--dg-color-surface)",
                          fontSize: "var(--dg-fs-badge)",
                          fontWeight: 700,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          padding: "0 5px",
                          lineHeight: 1,
                        }}
                      >
                        {openShifts.length}
                      </span>
                    </Hint>
                  ) : null}
                </div>
                {/* Date cells */}
                {weekDates.map((date, index) => {
                  const dateKey = formatDateKey(date);
                  const isToday = dateKey === todayKey;
                  const cellOpenShifts = openShifts?.filter((os) => os.date === dateKey) ?? [];
                  const canAddHere = sectionId != null && canAddOpenShiftOn(dateKey);
                  return (
                    <div
                      key={dateKey}
                      className="dg-grid-slot dg-grid-slot--open"
                      data-leading-divider={
                        index === 0 ? "none" : isSplitDayDivider(index) ? "split" : "light"
                      }
                      data-week-split-start={isSplitDayDivider(index) ? "true" : undefined}
                      data-today={isToday ? "true" : undefined}
                      data-bottom-divider={hasOpenShifts ? "warning" : "light"}
                      style={{
                        position: "relative",
                        background:
                          !hasOpenShifts && isPastDateKey(dateKey, todayKey)
                            ? "var(--dg-color-past-wash)"
                            : undefined,
                        // The folded add button's line leaves the gap under the last card.
                        padding: hasOpenShifts && canAddHere ? "6px 6px 0" : "6px",
                        display: "flex",
                        flexWrap: "wrap",
                        alignContent: "flex-start",
                        alignItems: "flex-start",
                        gap: 6,
                      }}
                    >
                      <div className="dg-grid-slot__chrome" aria-hidden="true" />
                      {cellOpenShifts.map((os) => {
                        const sc =
                          os.assignmentIds[0] != null
                            ? assignmentById.get(os.assignmentIds[0])
                            : undefined;
                        const scPill = sc
                          ? resolveShiftPillColors(
                              { color: sc.color, text: sc.text, border: sc.border },
                              isDarkTheme,
                            )
                          : null;
                        const displayParts = getDisplayPartsByIdOrLabel(
                          os.assignmentLabel,
                          os.assignmentIds[0],
                        );
                        const hasSecondaryLabel =
                          displayParts.secondaryLabel != null &&
                          displayParts.secondaryLabel.trim().length > 0;
                        const isMentoredOpenShift =
                          os.segments?.some((segment) => segment.isMentored === true) ?? false;
                        const needed = os.needed ?? 1;
                        const viewerAction =
                          os.viewerAction ??
                          (os.viewerEligible === false ? "details" : "volunteer");
                        const namedParts = getDisplayPartsByIdOrLabel(
                          os.assignmentLabel,
                          os.assignmentIds[0],
                          "name",
                        );
                        const openShiftHintLines = openShiftPillHint({
                          title: [namedParts.primaryLabel, namedParts.secondaryLabel]
                            .filter((part) => part && part.trim().length > 0)
                            .join(", "),
                          needed,
                          claimedBy: os.claimedBy,
                          calledOffBy: os.calledOffBy,
                          addedCount: os.addedCount,
                          viewerAction,
                        });
                        const openShiftHint = openShiftHintLines.join(". ");
                        return (
                          <Hint key={os.id} content={openShiftHintLines.map(hint)} side="top">
                            <Button
                              data-tour={
                                viewerAction === "volunteer" ? "open-shift-claim" : undefined
                              }
                              className="dg-open-shift-btn"
                              onClick={() => onClaimOpenShift?.(os)}
                              aria-label={openShiftHint}
                              style={{
                                position: "relative",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: 6,
                                flex: dayColumnWidth < 92 ? "1 1 100%" : "1 1 72px",
                                width: dayColumnWidth < 92 ? "100%" : undefined,
                                maxWidth: "100%",
                                padding: hasSecondaryLabel ? "4px 8px" : "5px 8px",
                                minWidth: 0,
                                borderRadius: "var(--dg-radius-sm)",
                                border: `1.5px dashed ${scPill?.border ?? "var(--dg-color-warning-border, #F59E0B)"}`,
                                boxShadow: os.changeHighlight
                                  ? getPublishDiffRing(
                                      "new",
                                      scPill?.border ?? "var(--dg-color-warning-border, #F59E0B)",
                                    )
                                  : undefined,
                                background: scPill?.color ?? "var(--dg-color-surface)",
                                color: scPill?.text ?? "var(--dg-color-warning-text, #92400E)",
                                fontSize: "var(--dg-fs-caption)",
                                fontWeight: 600,
                                cursor: "pointer",
                                lineHeight: 1.3,
                                // The New chip straddles the top edge (57c).
                                overflow: os.changeHighlight ? "visible" : "hidden",
                              }}
                            >
                              {os.claimedBy ? (
                                <RequestCornerFold waitingOn="manager" label={openShiftHint} />
                              ) : null}
                              {os.changeHighlight ? (
                                <GridDiffBadge
                                  badge={{
                                    source: "publish",
                                    kind: "new",
                                    text: "New",
                                    tooltip: os.changeHighlight.tooltip,
                                    topOffset: 0,
                                    leftOffset: 4,
                                    overlapPillEdge: true,
                                  }}
                                />
                              ) : null}
                              {isMentoredOpenShift ? <MentoredShiftBadge compact /> : null}
                              <span
                                style={{
                                  display: "flex",
                                  flexDirection: "column",
                                  alignItems: "center",
                                  gap: hasSecondaryLabel ? 1 : 0,
                                  minWidth: 0,
                                  maxWidth: "100%",
                                  overflowX: "clip",
                                }}
                              >
                                <span
                                  style={{
                                    maxWidth: "100%",
                                    minWidth: 0,
                                    overflowX: "clip",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                    fontWeight: 600,
                                    lineHeight: 1.1,
                                  }}
                                >
                                  {displayParts.primaryLabel}
                                </span>
                                {hasSecondaryLabel ? (
                                  <span
                                    style={{
                                      maxWidth: "100%",
                                      minWidth: 0,
                                      overflowX: "clip",
                                      textOverflow: "ellipsis",
                                      whiteSpace: "nowrap",
                                      fontSize: "var(--dg-fs-footnote)",
                                      fontWeight: 700,
                                      lineHeight: 1.3,
                                      opacity: 0.9,
                                    }}
                                  >
                                    {displayParts.secondaryLabel}
                                  </span>
                                ) : null}
                              </span>
                              <NumericBadge
                                label={`${needed} needed`}
                                count={needed}
                                style={{
                                  background: scPill?.text ?? "var(--dg-color-warning-text)",
                                  color: scPill?.color ?? "var(--dg-color-surface)",
                                }}
                              />
                            </Button>
                          </Hint>
                        );
                      })}
                      {canAddHere && sectionId != null ? (
                        <MaybeHint
                          content="Add open shift"
                          disabled={!hasOpenShifts && dayColumnWidth >= 120}
                        >
                          <button
                            type="button"
                            className={
                              hasOpenShifts
                                ? "dg-open-shift-add dg-open-shift-add--folded"
                                : "dg-open-shift-add"
                            }
                            aria-label={`Add open shift, ${sectionName}, ${date.toLocaleDateString(
                              "en-US",
                              { weekday: "long", month: "long", day: "numeric" },
                            )}`}
                            onClick={() => onAddOpenShift?.(sectionId, dateKey)}
                          >
                            <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
                            {hasOpenShifts ? null : (
                              <span>{dayColumnWidth >= 120 ? "Add open shift" : "Add"}</span>
                            )}
                          </button>
                        </MaybeHint>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Employee rows */}
            {renderedEmployees.map((emp, ri) => {
              if (awayAllPeriodFolded && awayAllPeriod?.has(emp.id)) {
                return ri === firstAwayAllPeriodIndex ? (
                  <Fragment key="away-all-period">{awayAllPeriodGroupRow}</Fragment>
                ) : null;
              }
              const hasHighlightedSearch = !!(highlightEmpIds && highlightEmpIds.size > 0);
              const isHighlighted = hasHighlightedSearch
                ? (highlightEmpIds?.has(emp.id) ?? false)
                : true;
              const isCurrentUser = !!emp.userId && emp.userId === selfUserId(currentUser?.id);
              const baseRowBg = isCurrentUser
                ? "var(--dg-color-today-bg)"
                : "var(--dg-color-surface)";
              const rowBg =
                hasHighlightedSearch && isHighlighted
                  ? isCurrentUser
                    ? "linear-gradient(90deg, var(--dg-color-brand-bg) 0%, var(--dg-color-today-bg) 100%)"
                    : "var(--dg-color-brand-bg)"
                  : baseRowBg;
              const certAbbr = getCertAbbr(emp.certificationId, certifications, true);
              const certificationName = getCertName(emp.certificationId, certifications);
              const roleAbbrs = getRoleAbbrs(emp.roleIds, orgRoles, true);
              const roleNames = getRoleAbbrs(emp.roleIds, orgRoles, false);
              // An absence is one pill even when its name holds a "/".
              // A cell whose content needs more than the normal height (a double
              // shift, or a pill whose notes' row sits below a second line) makes
              // the row as tall as its fullest cell needs. Read once here; the
              // cells below reuse them by index.
              // Someone away until a date (51e) has a bar from the day they went
              // away; with an Away planned (51g1) or past a planned last day
              // (51g2), from today on. Nothing else shows there.
              const rowAwayRange = awayRanges?.get(emp.id) ?? awayRangeOf(emp);
              const rowAwayDays = buildRowAwayDays(
                rowAwayRange,
                weekDates.map((date) => formatDateKey(date)),
                todayKey,
                splitAtIndex,
              );
              // Each Away bar carries its days' changes, since it covers their cells.
              const rowAwayRunChanges = new Map<number, AwayRunChanges>();
              rowAwayDays?.runs.forEach((runDay, index) => {
                if (!runDay) return;
                const entry = rowAwayRunChanges.get(runDay.runIndex) ?? {
                  draft: [],
                  published: [],
                };
                const { draft, published } = describeDayChanges(emp.id, weekDates[index]);
                if (draft) {
                  const firstDraft = !!unpublishedDateKeys?.includes(draft.dateKey);
                  entry.draft.push(firstDraft ? { ...draft, firstDraft } : draft);
                }
                if (published) entry.published.push(published);
                rowAwayRunChanges.set(runDay.runIndex, entry);
              });
              const rowAwayAbsenceTypeId =
                rowAwayRange?.from != null ? emp.plannedAbsenceTypeId : emp.awayAbsenceTypeId;
              const rowAwayAbsence =
                rowAwayAbsenceTypeId != null
                  ? (absenceTypeMap?.get(rowAwayAbsenceTypeId) ?? null)
                  : null;
              const rowShiftLabels = weekDates.map((date, index) =>
                rowAwayDays?.runs[index] ? null : shiftForKey(emp.id, date),
              );
              const rowAbsenceTypeIds = weekDates.map((date, index) =>
                rowAwayDays?.runs[index] ? null : (absenceTypeIdForKey?.(emp.id, date) ?? null),
              );
              // Whole-day absences on days in a row draw as one bar per week
              // (item 52). Bulk removal selects day by day, so it keeps pills.
              const rowAbsenceRuns = bulkDeleteMode
                ? null
                : buildRowAbsenceRuns(
                    emp.id,
                    weekDates,
                    {
                      shiftForKey,
                      segmentsForKey,
                      draftKindForKey,
                      publishDiffForKey,
                      showPublishDiffOverlay,
                      firstPublishedForKey,
                      activeRequestForKey,
                      hasAbsenceType: (absenceTypeId) => !!absenceTypeMap?.has(absenceTypeId),
                    },
                    splitAtIndex,
                    { labels: rowShiftLabels, absenceTypeIds: rowAbsenceTypeIds },
                  );
              const grownCellHeights = new Set<string>();
              const rowCellGrows = weekDates.map(() => false);
              for (const [index, date] of weekDates.entries()) {
                if (rowAwayDays?.runs[index]) continue;
                const wholeDayAbsenceTypeId = rowAbsenceTypeIds[index] ?? null;
                // A rest-of-day absence (item 45) is one more pill, after the shifts,
                // and so is each removed shift's ghost, beside a whole-day absence too.
                const ghostCount = ghostCountForCell(emp.id, date, wholeDayAbsenceTypeId);
                if (wholeDayAbsenceTypeId != null && ghostCount === 0) continue;
                const labels =
                  wholeDayAbsenceTypeId != null
                    ? [rowShiftLabels[index] ?? ""]
                    : (rowShiftLabels[index]?.split("/") ?? []);
                const pillCount =
                  labels.length +
                  (restOfDayAbsenceTypeIdForKey?.(emp.id, date) != null ? 1 : 0) +
                  ghostCount;
                if (pillCount < 1) continue;
                const hasTime = !!getCustomShiftTimes?.(emp.id, date);
                // Most cells hold one shift on one line, which never outgrows the
                // cell; skip the rest of the lookups for them on every render.
                if (pillCount === 1 && !hasTime && !isNameMode) continue;
                const ids = assignmentIdsForKey?.(emp.id, date) ?? [];
                const content = {
                  isNameMode,
                  hasSecondary:
                    wholeDayAbsenceTypeId == null &&
                    labels.some(
                      (label, i) => !!getDisplayPartsByIdOrLabel(label, ids[i]).secondaryLabel,
                    ),
                  hasTime,
                  hasNotes:
                    (noteMarksForKey?.(emp.id, date, sectionFocusArea?.id) ?? []).length > 0,
                };
                if (pillCount > 1) {
                  grownCellHeights.add(
                    shiftCellHeight({
                      ...content,
                      pillsDown: stacksShifts(dayColumnWidth, pillCount, isNameMode)
                        ? pillCount
                        : 1,
                      chips:
                        (changeTagsForCell(emp.id, date, wholeDayAbsenceTypeId)?.pills.filter(
                          (pill) => gridDrawsChip(pill.tag),
                        ).length ?? 0) + ghostCount,
                    }),
                  );
                } else if (singleShiftNeedsRoom(content)) {
                  // A single pill's chip rides over its edge, so it reserves no room.
                  grownCellHeights.add(shiftCellHeight({ ...content, pillsDown: 1, chips: 0 }));
                } else {
                  continue;
                }
                rowCellGrows[index] = true;
              }

              return (
                <Fragment key={emp.id}>
                  {ri === firstAwayAllPeriodIndex && awayAllPeriodGroupRow}
                  <StaffRow
                    empId={emp.id}
                    className="dg-row-enter"
                    data-tour={isCurrentUser ? "schedule-row my-row" : "schedule-row"}
                    data-tour-filled={rowShiftLabels.some(Boolean) || undefined}
                    data-search-highlight={
                      hasHighlightedSearch && isHighlighted ? "true" : undefined
                    }
                    // Where the pinned date row starts sliding away, so the last
                    // staff rows and the tallies below them are never covered.
                    data-sticky-release={ri === releaseRowIndex ? "true" : undefined}
                    style={{
                      ...rowGrid,
                      // A chip deliberately hangs into the row above its shift
                      // card. Give the whole staff row a layer above header and
                      // open-shift cells; a child z-index cannot escape a lower
                      // grid-item stacking context on its own.
                      position: "relative",
                      zIndex: 4,
                      background: rowBg,
                      opacity: isHighlighted ? 1 : 0.35,
                      transition:
                        "opacity var(--dg-duration-fast) ease, background var(--dg-duration-fast) ease",
                      alignItems: "stretch",
                      ...(grownCellHeights.size > 0
                        ? {
                            [ROW_CELL_HEIGHT_VAR]: `max(var(--dg-grid-cell-height), ${[...grownCellHeights].join(", ")})`,
                          }
                        : null),
                    }}
                  >
                    {/* Name cell */}
                    <div
                      role="rowheader"
                      style={{
                        position: "sticky",
                        left: 0,
                        zIndex: 10,
                        background: rowBg,
                        padding: "7px var(--dg-space-md)",
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        minWidth: 0,
                        borderTop: ri > 0 ? "1px solid var(--dg-color-border-light)" : undefined,
                        boxShadow: joinBoxShadows(
                          hasHighlightedSearch && isHighlighted
                            ? "inset 4px 0 0 0 var(--dg-color-brand)"
                            : undefined,
                          "1px 0 0 0 var(--dg-color-border-light)",
                          "2px 0 4px rgba(0,0,0,0.02)",
                        ),
                      }}
                    >
                      <span className="dg-staff-row__avatar">
                        <PersonAvatar person={emp} name={getEmployeeDisplayName(emp)} size={24} />
                      </span>
                      <div
                        style={{
                          flex: 1,
                          minWidth: 0,
                          position: "relative",
                          overflowX: "clip",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "center",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                          <MaybeHint content={getEmployeeDisplayName(emp)} side="top">
                            <span
                              className="dg-staff-row__name"
                              style={{
                                fontSize: "var(--dg-fs-body-sm)",
                                fontWeight: 600,
                                color:
                                  hasHighlightedSearch && isHighlighted
                                    ? "var(--dg-color-brand)"
                                    : "var(--dg-color-text-secondary)",
                                whiteSpace: "nowrap",
                                minWidth: 0,
                                overflowX: "clip",
                                textOverflow: "ellipsis",
                                lineHeight: "var(--dg-lh-tight)",
                              }}
                            >
                              {getEmployeeDisplayName(emp)}
                            </span>
                          </MaybeHint>
                          {isCurrentUser ? (
                            <YouLabel className="text-[length:var(--dg-fs-body-sm)] leading-[var(--dg-lh-tight)]" />
                          ) : null}
                          <StatusMarkIcon person={emp} size={12} only={GRID_STATUS_MARKS} />
                        </div>
                        {emp.roleIds.length > 0 && (
                          <EmployeeDetailHoverCard
                            employeeName={getEmployeeDisplayName(emp)}
                            certificationName={certificationName}
                            roleNames={roleNames}
                          >
                            <div style={{ minWidth: 0 }}>
                              <span
                                style={{
                                  display: "block",
                                  fontSize: "var(--dg-fs-badge)",
                                  color: "var(--dg-color-text-subtle)",
                                  whiteSpace: "nowrap",
                                  minWidth: 0,
                                  overflowX: "clip",
                                  textOverflow: "ellipsis",
                                  lineHeight: "var(--dg-lh-tight)",
                                }}
                              >
                                {roleAbbrs.join(", ")}
                              </span>
                            </div>
                          </EmployeeDetailHoverCard>
                        )}
                      </div>
                      {emp.certificationId != null && certAbbr ? (
                        <EmployeeDetailHoverCard
                          employeeName={getEmployeeDisplayName(emp)}
                          certificationName={certificationName}
                          roleNames={roleNames}
                        >
                          <div style={{ flexShrink: 0, maxWidth: "45%", minWidth: 0 }}>
                            <span
                              style={{
                                display: "block",
                                fontSize: "var(--dg-fs-caption)",
                                color: "var(--dg-color-text-muted)",
                                whiteSpace: "nowrap",
                                minWidth: 0,
                                overflowX: "clip",
                                textOverflow: "ellipsis",
                                lineHeight: "var(--dg-lh-tight)",
                              }}
                            >
                              {certAbbr}
                            </span>
                          </div>
                        </EmployeeDetailHoverCard>
                      ) : null}
                    </div>

                    {/* Shift cells */}
                    {(() => {
                      return weekDates.map((date, index) => {
                        const dateKey = formatDateKey(date);
                        const cellKey = `${emp.id}_${dateKey}`;
                        const isToday = dateKey === todayKey;
                        const shiftLabel = rowShiftLabels[index];
                        // A worked cell's absence for the rest of the day (item 45): one more
                        // pill, always after the shifts.
                        const restOfDayAbsenceTypeId =
                          rowAbsenceTypeIds[index] == null
                            ? (restOfDayAbsenceTypeIdForKey?.(emp.id, date) ?? null)
                            : null;
                        const restOfDayAbsenceType =
                          restOfDayAbsenceTypeId != null
                            ? (absenceTypeMap?.get(restOfDayAbsenceTypeId) ?? null)
                            : null;
                        const restOfDayAbsenceName =
                          restOfDayAbsenceTypeId != null
                            ? restOfDayAbsenceType?.name || restOfDayAbsenceType?.label || "Absence"
                            : null;
                        // Where it sits and the time it covers (item 50d): first when
                        // they arrived late, joined to the shift whose time it meets.
                        const absenceSpans = restOfDayAbsenceLayoutForKey?.(emp.id, date) ?? null;
                        const absenceLayout = restOfDayAbsenceTypeId != null ? absenceSpans : null;
                        const absenceFirst = !!absenceLayout?.first;
                        const cellCodeIds = assignmentIdsForKey?.(emp.id, date) ?? [];
                        const cellSegments = segmentsForKey?.(emp.id, date) ?? [];
                        const draftKind = draftKindForKey?.(emp.id, date) ?? null;
                        const publishDiff = publishDiffForKey?.(emp.id, date) ?? null;
                        const dateMetadata = publishedMetadataForKey?.(emp.id, date) ?? null;
                        // A highlighted change is dated by the publish that made it. The
                        // date's latest publish can be a later one that left this cell
                        // alone, and "Added: ..." over that time reads as when it was added.
                        const publishedMetadata = publishDiff
                          ? {
                              publishedAt: publishDiff.publishedAt,
                              publishedBy: publishDiff.publishedBy,
                              timeZone: dateMetadata?.timeZone ?? null,
                            }
                          : dateMetadata;
                        // An approved request names what it did and who approved it (57c).
                        const approvalOutcome = publishDiff?.approvalOutcome ?? null;
                        const publishedLine = publishedMetadata
                          ? formatPublishedMetadata({
                              ...publishedMetadata,
                              resolvePublisherName,
                              verb: approvalOutcome ? "Approved" : "Published",
                            })
                          : null;
                        // A shift that says how it was got already names the
                        // approval, so the day-level line would only repeat it.
                        const cellNamesItsRequest = cellSegments.some(
                          (segment) => requestResultForShift?.(emp.id, segment.shiftKey) != null,
                        );
                        const publicationLabel =
                          approvalOutcome && cellNamesItsRequest
                            ? null
                            : approvalOutcome && publishedLine
                              ? `${approvalOutcome.title}\n${publishedLine}`
                              : publishedLine;
                        const publicationTimeZone = publishedMetadata?.timeZone ?? null;
                        const showsPublishDiff = !!(showPublishDiffOverlay && publishDiff);
                        const publishedLabel = publishedLabelForKey?.(emp.id, date) ?? null;
                        const publishedCodeIds = publishedAssignmentIdsForKey?.(emp.id, date) ?? [];
                        const publishedSegments = publishedSegmentsForKey?.(emp.id, date) ?? [];
                        const publishedCustomTimes =
                          getPublishedCustomShiftTimes?.(emp.id, date) ?? null;
                        const noteMarks =
                          noteMarksForKey?.(emp.id, date, sectionFocusArea?.id) ?? [];
                        const noteNamesFor = (marks: ScheduleNoteMark[]) =>
                          indicatorTypes
                            .filter((indicator) =>
                              marks.some((mark) => mark.indicatorTypeId === indicator.id),
                            )
                            .map((indicator) => indicator.name);
                        const customTimes = getCustomShiftTimes?.(emp.id, date) ?? null;
                        const cellEditor = cellEditors?.get(cellKey);
                        const hasPeerEditor = !!cellEditor;
                        const cellEditorTone = cellEditor
                          ? getAvatarTone(
                              cellEditor.userId,
                              isDarkTheme,
                              cellEditor.avatarColor ?? avatarColorByUserId?.get(cellEditor.userId),
                            )
                          : null;
                        const auditName = createdByNameForKey?.(emp.id, date) ?? null;
                        const shouldShowAuthorName = !!auditName && !!draftKind;
                        const shouldComputeDraftDiff = !!draftKind && draftKind !== "deleted";
                        const showsDraftBadge = cellShowsDraftDiffBadge({ draftKind });
                        const currentAbsenceTypeId = rowAbsenceTypeIds[index];
                        const publishedAbsenceTypeId =
                          publishedAbsenceTypeIdForKey?.(emp.id, date) ?? null;
                        const publishedRestOfDayAbsenceTypeId =
                          publishedRestOfDayAbsenceTypeIdForKey?.(emp.id, date) ?? null;
                        const publishChangeView =
                          showsPublishDiff && publishDiff && publishChangeHasStates(publishDiff)
                            ? describeCellStateChange(
                                publishDiff.fromState,
                                publishDiff.toState,
                                dateKey,
                                shiftChangeResolvers,
                                timeZone,
                              )
                            : null;
                        // A changed or deleted draft needs its published cell to compare
                        // with; without it, the older badge text stands.
                        const hasPublishedCell =
                          publishedSegments.length > 0 || publishedAbsenceTypeId != null;
                        const draftChangeView =
                          draftKind && (draftKind === "new" || hasPublishedCell)
                            ? describeCellStateChange(
                                cellStateFromParts({
                                  segments: publishedSegments,
                                  absenceTypeId: publishedAbsenceTypeId,
                                  restOfDayAbsenceTypeId: publishedRestOfDayAbsenceTypeId,
                                  restOfDayAbsenceTimes: absenceSpans?.publishedRange ?? null,
                                  customTimes: publishedCustomTimes,
                                }),
                                draftKind === "deleted"
                                  ? null
                                  : cellStateFromParts({
                                      segments: cellSegments,
                                      absenceTypeId: currentAbsenceTypeId,
                                      restOfDayAbsenceTypeId,
                                      restOfDayAbsenceTimes: absenceSpans?.range ?? null,
                                      customTimes,
                                    }),
                                dateKey,
                                shiftChangeResolvers,
                                timeZone,
                              )
                            : null;
                        const publishChangeText = publishChangeView
                          ? formatShiftChangeWasText(publishChangeView)
                          : null;
                        const draftChangeText = draftChangeView
                          ? formatShiftChangeWasText(draftChangeView)
                          : null;
                        const cellAbsenceType =
                          currentAbsenceTypeId != null
                            ? (absenceTypeMap?.get(currentAbsenceTypeId) ?? null)
                            : null;
                        const holdsShift =
                          Boolean(shiftLabel) && shiftLabel !== "OFF" && !cellAbsenceType;
                        const activeRequest = activeRequestForKey?.(emp.id, date) ?? null;
                        const activeRequestLabel = activeRequest
                          ? formatActiveRequestLabel(activeRequest)
                          : null;
                        // The shift a claimer would get, labeled as its pill would be.
                        const wouldGetLabel =
                          (activeRequest?.wouldGetAssignmentIds ?? [])
                            .map((assignmentId) => {
                              const assignment = assignmentById.get(assignmentId);
                              if (!assignment) return null;
                              const parts = getDisplayPartsByIdOrLabel(
                                assignment.label,
                                assignmentId,
                              );
                              return parts.secondaryLabel
                                ? `${parts.primaryLabel} · ${parts.secondaryLabel}`
                                : parts.primaryLabel;
                            })
                            .filter((label): label is string => !!label)
                            .join(" / ") || null;
                        const wouldGetNames =
                          (activeRequest?.wouldGetAssignmentIds ?? [])
                            .map((assignmentId) => {
                              const assignment = assignmentById.get(assignmentId);
                              if (!assignment) return null;
                              const parts = getDisplayPartsByIdOrLabel(
                                assignment.label,
                                assignmentId,
                                "name",
                              );
                              return parts.secondaryLabel
                                ? `${parts.primaryLabel}, ${parts.secondaryLabel}`
                                : parts.primaryLabel;
                            })
                            .filter((label): label is string => !!label)
                            .join(" or ") || null;
                        const restOfDayHoverEntries: ShiftDetailEntry[] = restOfDayAbsenceName
                          ? [
                              {
                                label: restOfDayAbsenceName,
                                jobName: null,
                                focusAreaName: null,
                                timeLabel: `${absenceLayout?.time ?? "Part of the day"}, not worked`,
                                isCustomTime: false,
                                isMentored: false,
                              },
                            ]
                          : [];
                        const shiftHoverEntries: ShiftDetailEntry[] = cellAbsenceType
                          ? [
                              {
                                label: cellAbsenceType.name || cellAbsenceType.label,
                                jobName: null,
                                focusAreaName: sectionFocusArea?.name ?? null,
                                timeLabel: null,
                                isCustomTime: false,
                                isMentored: false,
                              },
                            ]
                          : cellCodeIds.map((assignmentId, entryIndex) => {
                              const assignment = assignmentById.get(assignmentId);
                              const entrySegment = cellSegments[entryIndex];
                              const entryNoteMarks =
                                cellCodeIds.length === 1
                                  ? noteMarks
                                  : entrySegment && cellSegments.length === cellCodeIds.length
                                    ? (noteMarksForKey?.(emp.id, date, sectionFocusArea?.id, {
                                        shiftId: entrySegment.shiftId,
                                        jobId: entrySegment.jobId,
                                      }) ?? [])
                                    : [];
                              const category =
                                assignment?.categoryId != null
                                  ? categoryById.get(assignment.categoryId)
                                  : null;
                              const job =
                                assignment?.jobId != null ? jobById.get(assignment.jobId) : null;
                              const customTime =
                                customTimes?.perPill?.[entryIndex] ??
                                (entryIndex === 0 && !customTimes?.perPill ? customTimes : null);
                              const start =
                                customTime?.start ??
                                assignment?.defaultStartTime ??
                                category?.startTime ??
                                null;
                              const end =
                                customTime?.end ??
                                assignment?.defaultEndTime ??
                                category?.endTime ??
                                null;
                              const minutes =
                                start && end
                                  ? shiftChangeItemMinutes(
                                      {
                                        kind: "shift",
                                        key: String(entryIndex),
                                        shiftName: null,
                                        jobName: "",
                                        focusAreaName: null,
                                        start,
                                        end,
                                        breakMinutes: category?.breakMinutes ?? null,
                                      },
                                      { date: dateKey, timeZone },
                                    )
                                  : null;
                              const hours =
                                minutes != null ? formatShiftChangeHours(minutes) : null;
                              const clockChange = getShiftClockChange(start, end, {
                                date: dateKey,
                                timeZone,
                              });
                              const focusArea =
                                assignment?.focusAreaId != null
                                  ? (focusAreas.find((area) => area.id === assignment.focusAreaId)
                                      ?.name ?? null)
                                  : (sectionFocusArea?.name ?? null);
                              const isGeneralShift =
                                assignment?.isGeneral === true ||
                                (assignment?.focusAreaId == null &&
                                  assignment?.shiftId == null &&
                                  assignment?.categoryId == null);
                              const generalShiftName =
                                job?.name ??
                                assignment?.name ??
                                assignment?.label ??
                                shiftLabel?.split("/")[entryIndex] ??
                                "Shift";

                              return {
                                label:
                                  (isGeneralShift ? generalShiftName : null) ??
                                  category?.name ??
                                  assignment?.name ??
                                  assignment?.label ??
                                  shiftLabel?.split("/")[entryIndex] ??
                                  "Shift",
                                jobName: isGeneralShift ? null : (job?.name ?? null),
                                focusAreaName: focusArea,
                                timeLabel:
                                  start && end
                                    ? [
                                        `${fmt12h(start)} - ${fmt12h(end)}`,
                                        hours && restOfDayAbsenceName ? `${hours} worked` : hours,
                                        clockChange != null
                                          ? formatShiftClockChange(clockChange)
                                          : null,
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")
                                    : null,
                                crossFocusAreaName:
                                  assignment?.focusAreaId != null &&
                                  sectionFocusArea != null &&
                                  assignment.focusAreaId !== sectionFocusArea.id
                                    ? focusArea
                                    : null,
                                endsNextDay: isOvernightTimes(start, end),
                                // An absence beside the shift is why its times differ.
                                isCustomTime: !!customTime && !restOfDayAbsenceName,
                                isMentored: cellSegments[entryIndex]?.isMentored ?? false,
                                notes: noteNamesFor(entryNoteMarks),
                                requestResult:
                                  requestResultForShift?.(
                                    emp.id,
                                    cellSegments[entryIndex]?.shiftKey,
                                  ) ?? null,
                                requestWaitingOn:
                                  cellCodeIds.length > 1
                                    ? (activeRequest?.requests.find((line) =>
                                        line.affectedSegmentIndexes.includes(entryIndex),
                                      )?.waitingOn ?? null)
                                    : null,
                              };
                            });
                        // A shift given away or called off stays in the card, crossed out.
                        const departedShifts = departedShiftsToShow(
                          departedShiftsFor?.(emp.id, dateKey) ?? [],
                          cellSegments.map((segment) => segment.shiftKey),
                        );
                        const departedHoverEntries: ShiftDetailEntry[] = departedShifts.map(
                          (entry) => {
                            const view = describeDepartedShiftView(entry, shiftChangeResolvers);
                            return {
                              label: view.label,
                              jobName: view.jobName,
                              focusAreaName: view.focusAreaName,
                              timeLabel: view.timeLabel,
                              isCustomTime: false,
                              isMentored: false,
                              departed: true,
                              requestResult: view.lines,
                            };
                          },
                        );
                        const hoverDetailEntries = [
                          ...departedHoverEntries,
                          ...shiftHoverEntries,
                          ...restOfDayHoverEntries,
                        ];
                        // A note the shifts don't claim stays with the day, so none is lost.
                        const shiftNoteNames = new Set(
                          shiftHoverEntries.flatMap((entry) => entry.notes ?? []),
                        );
                        const hoverIndicatorNames = noteNamesFor(noteMarks).filter(
                          (name) => !shiftNoteNames.has(name),
                        );
                        const hoverStatus = draftKind
                          ? draftKind === "new"
                            ? "Draft new"
                            : draftKind === "modified"
                              ? "Draft changes"
                              : "Marked for deletion"
                          : showsPublishDiff
                            ? "Recently published change"
                            : null;
                        // The lock avatar outranks everything else in the top-right
                        // corner: it is the only mark that explains why a cell will
                        // not open. Everything else there starts past it.
                        const cornerLockClearance = hasPeerEditor ? LOCK_CORNER_CLEARANCE : 0;

                        const awayRunDay = rowAwayDays?.runs[index] ?? null;
                        // Before the return date nothing can be scheduled for them.
                        const isAwayLocked = !!rowAwayDays?.locked[index];
                        const awayHint =
                          isAwayLocked && rowAwayRange
                            ? awayLockedHint(rowAwayRange, dateKey)
                            : undefined;
                        // Days before a first day (51g4) carry its own label and no absence.
                        const awayRunBeforeFirstDay =
                          !!rowAwayRange && isBeforeRangeFirstDay(rowAwayRange, dateKey);
                        const isDayInteractive =
                          isCellInteractive &&
                          !isAwayLocked &&
                          (!canOpenCell || canOpenCell(emp.id, date));
                        // A past day is finished (53b): it opens for a correction,
                        // and nothing moves into or out of it.
                        const isPastDay = isPastDateKey(dateKey, todayKey);
                        // What the green ring says, for a screen reader.
                        const announcesNew =
                          !!showPublishDiffOverlay &&
                          (!!firstPublishedForKey?.(emp.id, date) ||
                            !!changeTagsForCell(emp.id, date, currentAbsenceTypeId)?.pills.some(
                              (pill) => pill.tag?.source === "publish" && pill.tag.word === "New",
                            ));
                        // Highlight changes scrolls to the first cell it marks.
                        const marksPublishChange =
                          !!showPublishDiffOverlay &&
                          (!!firstPublishedForKey?.(emp.id, date) ||
                            cellMarksPublishChange(
                              changeTagsForCell(emp.id, date, currentAbsenceTypeId),
                            ));
                        const correction = isPastDay ? corrections?.get(cellKey) : undefined;
                        const correctionGutter = correction ? CORRECTION_MARK_GUTTER : null;
                        const correctionChange =
                          correction && (correction.before || correction.after)
                            ? describeCellStateChange(
                                correction.before,
                                correction.after,
                                dateKey,
                                shiftChangeResolvers,
                                timeZone,
                              )
                            : null;
                        const correctionNotes = correction
                          ? describeMentoringChanges(
                              correction.before,
                              correction.after,
                              shiftChangeResolvers,
                            )
                          : [];
                        const correctionLabel = correction
                          ? formatCorrectionLabel({
                              reason: correction.reason,
                              correctedAt: correction.correctedAt,
                              correctedBy: correction.correctedBy,
                              resolveName: resolvePublisherName,
                              timeZone: publicationTimeZone,
                            })
                          : null;
                        const showDiffCellTint = !awayRunDay && (!!draftKind || showsPublishDiff);
                        // Change chips straddle the cell's top edge, so a cell that
                        // carries them lifts its content over every grid line, as a
                        // tinted cell does; an Away bar's chips ride on its first day.
                        const awayRunChanges =
                          awayRunDay?.position === "start"
                            ? rowAwayRunChanges.get(awayRunDay.runIndex)
                            : undefined;
                        const liftsChips =
                          showDiffCellTint ||
                          !!(
                            awayRunChanges &&
                            (awayRunChanges.draft.length > 0 || awayRunChanges.published.length > 0)
                          );
                        // The row above paints its own bottom stroke inside its
                        // own box — the header cells and the open-shifts row both
                        // do it with a background-image at their bottom edge. Row
                        // 0 must not repaint that stroke or the two stack and
                        // content cells read thicker than their empty neighbours.
                        const topDivider = ri > 0 ? "light" : undefined;
                        const cellId = buildCellId(emp.id, dateKey);
                        const bulkCellKey = getGridCellKey(cellId);
                        const isBulkSelectable =
                          bulkDeleteMode && !!bulkSelectableCellKeys?.has(bulkCellKey);
                        const isBulkSelected =
                          bulkDeleteMode && !!bulkSelectedCellKeys?.has(bulkCellKey);
                        const hasDraggableEntry =
                          canDragShifts &&
                          !bulkDeleteMode &&
                          !isAwayLocked &&
                          !isPastDay &&
                          !!shiftLabel &&
                          shiftLabel !== "OFF" &&
                          draftKind !== "deleted";
                        const firstStyle = hasDraggableEntry
                          ? getStyleByIdOrLabel(shiftLabel.split("/")[0], cellCodeIds[0])
                          : null;
                        const dragAbsenceStripes = cellAbsenceType
                          ? resolveAbsenceStripes(cellAbsenceType.color, isDarkTheme)
                          : null;
                        const leadingDividerInset = index === 0 ? 0 : 1;
                        const absenceRunDay = rowAbsenceRuns?.days[index] ?? null;
                        const absenceRunInside =
                          (absenceRunDay != null && absenceRunDay.position !== "start") ||
                          (awayRunDay != null && awayRunDay.position !== "start");
                        // Only the cell's own top divider eats into its box. The
                        // header/open-shifts stroke above row 0 lives in that
                        // row's box, so row 0 needs no inset and its pills line up
                        // with every other row's.
                        const topDividerInset = ri > 0 ? 1 : 0;
                        const insetFromVisibleCellLeft = (base: number) =>
                          `${base + leadingDividerInset}px`;
                        const insetFromVisibleCellTop = (base: number) =>
                          `${base + topDividerInset}px`;

                        return (
                          <DroppableCell
                            key={dateKey}
                            id={`drop_${emp.id}_${dateKey}_${sectionName}`}
                            data={{
                              cellId,
                            }}
                            disabled={!isDayInteractive || bulkDeleteMode || isPastDay}
                            className="dg-grid-cell"
                            role="gridcell"
                            aria-label={
                              awayRunDay
                                ? `${getEmployeeDisplayName(emp)}, Away on ${formatReturnDate(dateKey, { weekday: true })}`
                                : shiftLabel && shiftLabel !== "OFF"
                                  ? `${getEmployeeDisplayName(emp)}, ${DAY_LABELS[date.getDay()]} ${date.getDate()}: ${restOfDayAbsenceName && absenceFirst && absenceLayout?.time ? `${restOfDayAbsenceName} ${absenceLayout.time}, then ${shiftLabel}` : `${shiftLabel}${restOfDayAbsenceName ? (absenceLayout?.time ? `, then ${restOfDayAbsenceName} ${absenceLayout.time}` : `, then ${restOfDayAbsenceName} for part of the day`) : ""}`}${announcesNew ? ", new" : ""}${isBulkSelected ? ", selected for removal" : ""}`
                                  : `${getEmployeeDisplayName(emp)}, ${DAY_LABELS[date.getDay()]} ${date.getDate()}: empty`
                            }
                            aria-selected={bulkDeleteMode ? isBulkSelected : undefined}
                            tabIndex={isDayInteractive || isBulkSelectable ? 0 : -1}
                            data-emp-id={emp.id}
                            data-date-key={dateKey}
                            data-tour={
                              isCurrentUser && !isPastDay
                                ? wouldGetLabel
                                  ? "my-claim"
                                  : holdsShift
                                    ? "my-shift"
                                    : undefined
                                : undefined
                            }
                            data-holds-shift={holdsShift ? "true" : undefined}
                            data-holds-partial-absence={
                              restOfDayAbsenceTypeId != null ? "true" : undefined
                            }
                            data-section-id={sectionId}
                            data-change-mark={marksPublishChange ? "true" : undefined}
                            data-draft={draftKind ?? undefined}
                            data-interactive={isDayInteractive ? "true" : "false"}
                            data-peer-editing={hasPeerEditor ? "true" : "false"}
                            // A claimer's outline fills the day, so no "+" is drawn over it.
                            data-empty={
                              (!shiftLabel || shiftLabel === "OFF") && !wouldGetLabel
                                ? "true"
                                : "false"
                            }
                            // The empty cell's "+" offers a new shift, so only
                            // someone who places shifts sees it.
                            data-addable={canDragShifts ? "true" : undefined}
                            data-slot="cell"
                            data-leading-divider={
                              index === 0 || absenceRunInside
                                ? "none"
                                : isSplitDayDivider(index)
                                  ? "split"
                                  : "light"
                            }
                            data-week-split-start={isSplitDayDivider(index) ? "true" : undefined}
                            data-today={isToday ? "true" : undefined}
                            data-past={isPastDay ? "true" : undefined}
                            data-top-divider={topDivider}
                            data-absence-run={absenceRunDay?.position}
                            data-absence-run-index={absenceRunDay?.runIndex}
                            data-away-run={awayRunDay?.position}
                            data-away-locked={isAwayLocked ? "true" : undefined}
                            // A pill's hover card already says it was corrected.
                            title={
                              awayHint ??
                              (shiftLabel && showShiftDetailHoverCards
                                ? undefined
                                : (correctionLabel ?? undefined))
                            }
                            aria-description={awayHint ?? correctionLabel ?? undefined}
                            data-corrected={correction ? "true" : undefined}
                            data-bulk-mode={bulkDeleteMode ? "true" : undefined}
                            data-bulk-selectable={isBulkSelectable ? "true" : undefined}
                            data-bulk-selected={isBulkSelected ? "true" : undefined}
                            style={{
                              // A floor, not a fixed height: a name cell taller than
                              // the day cells grows the row, and every day cell must
                              // grow with it or its dividers stop short of the next row.
                              minHeight: GRID_CELL_HEIGHT,
                              background: isBulkSelected
                                ? "var(--dg-color-brand-bg)"
                                : showDiffCellTint
                                  ? rowBg
                                  : isPastDay
                                    ? "var(--dg-color-past-wash)"
                                    : undefined,
                              // A run's bar crosses into the next cells, so none of
                              // them may stack its own background above it.
                              zIndex: liftsChips
                                ? 8
                                : ri === 0 && !absenceRunDay && !awayRunDay
                                  ? 5
                                  : undefined,
                            }}
                            onFocus={() => onCellFocus?.(cellId)}
                            onMouseEnter={(event) => {
                              onCellHover?.(cellId);
                              if (absenceRunDay) setAbsenceRunHover(event.currentTarget, true);
                            }}
                            onMouseLeave={
                              absenceRunDay
                                ? (event) => setAbsenceRunHover(event.currentTarget, false)
                                : undefined
                            }
                            onClick={() => {
                              if (!isAwayLocked) triggerCellActivation(emp, date, "click");
                            }}
                            onContextMenu={(event) => {
                              if (isAwayLocked || isPastDay) return;
                              triggerCellContextMenu(event, event.currentTarget, cellId, emp, date);
                            }}
                            onKeyDown={(event) => {
                              // Prevented when Space just picked this day's shift up.
                              if (isAwayLocked || event.defaultPrevented) return;
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                triggerCellActivation(emp, date, "keyboard");
                              }
                              if (event.shiftKey && event.key === "F10" && !isPastDay) {
                                triggerCellContextMenu(
                                  event,
                                  event.currentTarget,
                                  cellId,
                                  emp,
                                  date,
                                );
                              }
                            }}
                          >
                            {correction && (
                              <span
                                aria-hidden="true"
                                data-correction-mark
                                className="dg-grid-correction-mark"
                                style={{
                                  position: "absolute",
                                  // Below the lock avatar when a peer holds the cell,
                                  // so both stay in the strip the pills leave clear.
                                  top: CORRECTION_MARK_INSET + cornerLockClearance,
                                  right: CORRECTION_MARK_INSET,
                                  zIndex: 9,
                                  width: CORRECTION_MARK_SIZE,
                                  height: CORRECTION_MARK_SIZE,
                                  borderRadius: 999,
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  background: "var(--dg-color-surface)",
                                  boxShadow: "0 0 0 1px var(--dg-color-border)",
                                  color: "var(--dg-color-text-muted)",
                                  pointerEvents: "none",
                                }}
                              >
                                <History size={9} strokeWidth={2.5} />
                              </span>
                            )}
                            <div
                              className="dg-grid-cell__content"
                              style={{
                                zIndex: liftsChips ? 4 : undefined,
                                overflow: "visible",
                                // In a row grown for one cell's content, every
                                // other cell keeps the normal height, centred.
                                ...(rowCellGrows[index]
                                  ? null
                                  : { height: "var(--dg-grid-cell-height)" }),
                              }}
                            >
                              {isBulkSelected && (
                                <span
                                  className="dg-grid-cell__bulk-selected-indicator"
                                  data-bulk-selection-indicator="true"
                                  aria-hidden="true"
                                >
                                  -
                                </span>
                              )}
                              {absenceRunDay?.position === "start" &&
                                cellAbsenceType &&
                                dragAbsenceStripes && (
                                  <AbsenceRunBar
                                    runIndex={absenceRunDay.runIndex}
                                    name={cellAbsenceType.name || cellAbsenceType.label}
                                    length={absenceRunDay.length}
                                    stripes={dragAbsenceStripes}
                                    top={insetFromVisibleCellTop(4)}
                                    left={insetFromVisibleCellLeft(4)}
                                    sideInset={4}
                                    bottom={4}
                                  />
                                )}
                              {awayRunDay?.position === "start" && (
                                <AwayRunBar
                                  runIndex={awayRunDay.runIndex}
                                  changes={awayRunChanges ?? null}
                                  personName={getEmployeeDisplayName(emp)}
                                  label={
                                    awayRunBeforeFirstDay && rowAwayRange?.firstDay
                                      ? startsRunLabel(rowAwayRange.firstDay)
                                      : rowAwayRange?.lastDay
                                        ? LEAVING_RUN_LABEL
                                        : undefined
                                  }
                                  absenceName={
                                    rowAwayAbsence && !awayRunBeforeFirstDay
                                      ? rowAwayAbsence.name || rowAwayAbsence.label
                                      : null
                                  }
                                  length={awayRunDay.length}
                                  top={insetFromVisibleCellTop(4)}
                                  left={insetFromVisibleCellLeft(4)}
                                  sideInset={4}
                                  bottom={4}
                                />
                              )}
                              {awayRunDay ? null : shiftLabel && shiftLabel !== "OFF" ? (
                                <DraggableShift
                                  id={`drag_${emp.id}_${dateKey}_${sectionName}`}
                                  data={{
                                    cellId,
                                    label: shiftLabel,
                                    payload: {
                                      kind: currentAbsenceTypeId != null ? "absence" : "worked",
                                      segments:
                                        currentAbsenceTypeId != null
                                          ? []
                                          : (cellSegments.length > 0
                                              ? cellSegments
                                              : cellCodeIds.map((assignmentId, position) => {
                                                  const assignment =
                                                    assignmentById.get(assignmentId);
                                                  if (assignment?.jobId == null) {
                                                    return null;
                                                  }
                                                  return {
                                                    shiftId:
                                                      assignment.shiftId ??
                                                      assignment.categoryId ??
                                                      null,
                                                    jobId: assignment.jobId,
                                                    position,
                                                    isMentored: false,
                                                  };
                                                })
                                            )
                                              .map((segment, position) => {
                                                if (!segment) return null;
                                                const assignmentId = assignmentIdByPair.get(
                                                  buildShiftJobPairKey(
                                                    segment.shiftId ?? null,
                                                    segment.jobId,
                                                  ),
                                                );
                                                const assignment =
                                                  assignmentId == null
                                                    ? null
                                                    : assignmentById.get(assignmentId);
                                                return {
                                                  shiftId:
                                                    segment.shiftId ??
                                                    assignment?.shiftId ??
                                                    assignment?.categoryId ??
                                                    null,
                                                  jobId: segment.jobId,
                                                  position: segment.position ?? position,
                                                  isMentored: segment.isMentored ?? false,
                                                };
                                              })
                                              .filter(
                                                (
                                                  segment,
                                                ): segment is {
                                                  shiftId: number | null;
                                                  jobId: number;
                                                  position: number;
                                                  isMentored: boolean;
                                                } => segment != null,
                                              ),
                                      // A worked cell carries its rest-of-day absence (item 45).
                                      absenceTypeId: currentAbsenceTypeId ?? restOfDayAbsenceTypeId,
                                      ...joinedCustomTimes(customTimes),
                                      seriesId: null,
                                      fromRecurring: false,
                                    },
                                    pillColor: dragAbsenceStripes
                                      ? absenceStripeCss(
                                          dragAbsenceStripes.stripeA,
                                          dragAbsenceStripes.stripeB,
                                        )
                                      : (firstStyle?.color ?? "var(--dg-color-bg)"),
                                    pillText:
                                      dragAbsenceStripes?.text ??
                                      firstStyle?.text ??
                                      "var(--dg-color-text-muted)",
                                  }}
                                  disabled={!hasDraggableEntry}
                                >
                                  {(() => {
                                    // "/" joins the segments of a worked cell,
                                    // so it is what splits that cell into pills.
                                    // An absence is a single pill whose label is
                                    // whatever the org named it — splitting one
                                    // called "PTO/Flex" tore it into two pills
                                    // that then resolved against the assignment
                                    // list and rendered someone else's label.
                                    const labels = cellAbsenceType
                                      ? [shiftLabel]
                                      : shiftLabel.split("/");
                                    // A first publication is the baseline. The
                                    // page client normally filters it already,
                                    // but keep the grid safe for direct callers
                                    // and historical test fixtures as well.
                                    // A shift new on a day already past when
                                    // published means nothing (2026-12-01).
                                    const isMeaningfulPublishNew =
                                      publishDiff?.kind !== "new" ||
                                      (publishDiff.isNewAddition !== false &&
                                        !publishedNewIsStale({
                                          date: dateKey,
                                          isPastDay,
                                          publishedAt: publishDiff.publishedAt,
                                          timeZone,
                                        }));
                                    const isPubDiff =
                                      showsPublishDiff && isMeaningfulPublishNew
                                        ? publishDiff
                                        : null;
                                    // Persisted segment snapshots carry stable IDs, not presentation
                                    // labels. Treat an absent label as absent — passing `?` here masks
                                    // the current/published label fallback and produced `Added ?`.
                                    const snapshotLabels = (
                                      segments: PublishChange["fromSegments"],
                                    ): Array<string | null> | undefined => {
                                      const labels = segments?.map((segment) => {
                                        const label = (segment as { label?: unknown }).label;
                                        return typeof label === "string" && label.trim()
                                          ? label
                                          : null;
                                      });
                                      return labels?.some((label) => label != null)
                                        ? labels
                                        : undefined;
                                    };
                                    const resolveGridShiftLabel = (assignmentId: number) => {
                                      const assignmentEntry = assignmentById.get(assignmentId);
                                      if (!assignmentEntry) return "?";
                                      return isNameMode
                                        ? assignmentEntry.name || assignmentEntry.label
                                        : assignmentEntry.label;
                                    };
                                    const resolveGridAbsenceLabel = (absenceTypeId: number) => {
                                      const absenceType = absenceTypeMap?.get(absenceTypeId);
                                      if (!absenceType) return "?";
                                      return isNameMode
                                        ? absenceType.name || absenceType.label
                                        : absenceType.label;
                                    };
                                    // History is explanatory, not compact grid chrome. Always spell
                                    // out both the shift and job so `Was …` remains meaningful when
                                    // the grid is configured to show short codes.
                                    const resolveHistoryShiftLabel = (assignmentId: number) => {
                                      const assignmentEntry = assignmentById.get(assignmentId);
                                      if (!assignmentEntry) return "?";
                                      const category =
                                        assignmentEntry.categoryId != null
                                          ? categoryById.get(assignmentEntry.categoryId)
                                          : null;
                                      const job =
                                        assignmentEntry.jobId != null
                                          ? jobById.get(assignmentEntry.jobId)
                                          : null;
                                      const isGeneral =
                                        assignmentEntry.isGeneral === true ||
                                        (assignmentEntry.focusAreaId == null &&
                                          assignmentEntry.shiftId == null &&
                                          assignmentEntry.categoryId == null);
                                      const shiftName = isGeneral
                                        ? (job?.name ??
                                          assignmentEntry.name ??
                                          assignmentEntry.label)
                                        : (assignmentEntry.name ??
                                          category?.name ??
                                          assignmentEntry.label);
                                      const shiftNameAlreadyIncludesJob =
                                        !!job?.name &&
                                        shiftName
                                          .toLocaleLowerCase()
                                          .includes(job.name.toLocaleLowerCase());
                                      return !isGeneral && job?.name && !shiftNameAlreadyIncludesJob
                                        ? `${shiftName} · ${job.name}`
                                        : shiftName;
                                    };
                                    const draftDiff = shouldComputeDraftDiff
                                      ? buildShiftDiffDescriptors({
                                          before: {
                                            assignmentIds: publishedCodeIds,
                                            absenceTypeId: publishedAbsenceTypeId,
                                            restOfDayAbsenceTypeId: publishedRestOfDayAbsenceTypeId,
                                            isMentoredFlags: publishedSegments.map(
                                              (segment) => segment.isMentored ?? false,
                                            ),
                                            shiftKeys: publishedSegments.map(
                                              (segment) => segment.shiftKey ?? null,
                                            ),
                                            timeRanges: timeRangesFromCustomTimes({
                                              customTimes: publishedCustomTimes,
                                              count: publishedCodeIds.length,
                                            }),
                                          },
                                          after: {
                                            assignmentIds: cellCodeIds,
                                            absenceTypeId: currentAbsenceTypeId,
                                            restOfDayAbsenceTypeId,
                                            isMentoredFlags: cellSegments.map(
                                              (segment) => segment.isMentored ?? false,
                                            ),
                                            shiftKeys: cellSegments.map(
                                              (segment) => segment.shiftKey ?? null,
                                            ),
                                            timeRanges: timeRangesFromCustomTimes({
                                              customTimes,
                                              count: cellCodeIds.length,
                                            }),
                                          },
                                          beforeShiftLabels: splitShiftLabelParts(publishedLabel),
                                          afterShiftLabels: splitShiftLabelParts(shiftLabel),
                                          resolveAssignmentDefinitionLabel: resolveGridShiftLabel,
                                          resolveAbsenceLabel: resolveGridAbsenceLabel,
                                        })
                                      : null;
                                    const cellChangeTags = changeTagsForCell(
                                      emp.id,
                                      date,
                                      currentAbsenceTypeId,
                                    );
                                    const tagBadge = (
                                      pillIndex: number,
                                    ): GridDiffBadgeConfig | null => {
                                      const pill = cellChangeTags?.pills[pillIndex];
                                      const tag = pill?.tag;
                                      const detail = tagDetail(pill);
                                      return gridDrawsChip(tag)
                                        ? {
                                            source: tag.source,
                                            kind: tag.tone === "given" ? "given" : tag.tone,
                                            text: tag.word,
                                            label: tag.word,
                                            tooltip:
                                              tag.source === "publish" && publishDiff
                                                ? buildPublishTooltip({
                                                    publishDiff,
                                                    resolvePublisherName,
                                                    detail: publishChangeText || detail,
                                                    timeZone: publicationTimeZone,
                                                    approvalTitle: tag.fromRequest
                                                      ? approvalOutcome?.title
                                                      : undefined,
                                                  })
                                                : draftChangeText || detail,
                                          }
                                        : null;
                                    };
                                    // The hover card reads each shift's own change, and a removed
                                    // shift the requests don't already draw is crossed out in it.
                                    const departedKeys = new Set(
                                      departedShifts.map((entry) => entry.shiftKey),
                                    );
                                    const taggedHoverEntries: ShiftDetailEntry[] = cellChangeTags
                                      ? [
                                          ...departedHoverEntries,
                                          ...[...shiftHoverEntries, ...restOfDayHoverEntries].map(
                                            (entry, entryIndex) => ({
                                              ...entry,
                                              change: cellChangeTags.pills[entryIndex] ?? null,
                                            }),
                                          ),
                                          ...removedHoverEntries(
                                            cellChangeTags.removed.filter(
                                              (ghost) =>
                                                !ghost.shiftKey ||
                                                !departedKeys.has(ghost.shiftKey),
                                            ),
                                          ),
                                        ]
                                      : hoverDetailEntries;
                                    // A day's first publication put every shift and absence out new:
                                    // each is ringed green, never tagged (owner, 2026-12-14 and
                                    // 2026-12-15). The page leaves out a day that had passed when it
                                    // was published.
                                    const firstPublished =
                                      !!showPublishDiffOverlay &&
                                      !!firstPublishedForKey?.(emp.id, date);
                                    const ringOf = (pillIndex: number): ShiftDiffBorderKind => {
                                      const tag = cellChangeTags?.pills[pillIndex]?.tag;
                                      if (tag?.source === "publish") {
                                        return tag.tone === "new" ? "new" : "modified";
                                      }
                                      return firstPublished && !tag ? "new" : null;
                                    };
                                    // A shift that left the day is drawn where it was, crossed out, so the
                                    // shift beside it never carries its tag.
                                    const ghosts =
                                      draftKind === "deleted"
                                        ? []
                                        : (cellChangeTags?.removed ?? []);
                                    const ghostLabel = (pairKey: string, fallback: string) => {
                                      if (pairKey.startsWith("absence:")) {
                                        const absence = absenceTypeMap?.get(
                                          Number(pairKey.slice(8)),
                                        );
                                        return (
                                          (isNameMode ? absence?.name : absence?.label) || fallback
                                        );
                                      }
                                      // A definition with no job is paired under its own id, negated.
                                      const legacyId = /^null:-(\d+)$/.exec(pairKey)?.[1];
                                      const id = legacyId
                                        ? Number(legacyId)
                                        : assignmentIdByPair.get(pairKey);
                                      const definition =
                                        id != null ? assignmentById.get(id) : undefined;
                                      return (
                                        (isNameMode ? definition?.name : definition?.label) ||
                                        fallback
                                      );
                                    };
                                    if (
                                      labels.length === 1 &&
                                      restOfDayAbsenceTypeId == null &&
                                      ghosts.length === 0
                                    ) {
                                      const label = labels[0];
                                      const isAbsence = cellAbsenceType != null;
                                      const style = isAbsence
                                        ? {
                                            ...getStyleByIdOrLabel(label, cellCodeIds[0]),
                                            color: cellAbsenceType!.color,
                                            text: cellAbsenceType!.text,
                                          }
                                        : getStyleByIdOrLabel(label, cellCodeIds[0]);
                                      const absenceStripes = isAbsence
                                        ? resolveAbsenceStripes(style.color, isDarkTheme)
                                        : null;
                                      const darkPillStyle =
                                        isDarkTheme && !absenceStripes
                                          ? toDarkPillColors(style.color)
                                          : null;
                                      const effectiveColor =
                                        absenceStripes?.stripeA ?? darkPillStyle?.bg ?? style.color;
                                      const effectiveText =
                                        absenceStripes?.text ?? darkPillStyle?.text ?? style.text;
                                      const codeEntry0 =
                                        cellCodeIds[0] != null
                                          ? assignmentById.get(cellCodeIds[0])
                                          : undefined;
                                      const cat0 =
                                        codeEntry0?.categoryId != null
                                          ? categoryById.get(codeEntry0.categoryId)
                                          : undefined;
                                      const isOvernight =
                                        !isAbsence &&
                                        isOvernightTimes(
                                          customTimes?.start ??
                                            codeEntry0?.defaultStartTime ??
                                            cat0?.startTime,
                                          customTimes?.end ??
                                            codeEntry0?.defaultEndTime ??
                                            cat0?.endTime,
                                        );
                                      const isCross =
                                        !isAbsence &&
                                        label !== "X" &&
                                        codeEntry0?.focusAreaId != null &&
                                        sectionFocusArea != null &&
                                        codeEntry0.focusAreaId !== sectionFocusArea.id;
                                      const displayParts = isAbsence
                                        ? {
                                            primaryLabel: label,
                                            secondaryLabel: null,
                                          }
                                        : getDisplayPartsByIdOrLabel(label, cellCodeIds[0]);
                                      const crossHomeFa = isCross
                                        ? focusAreas.find((fa) => fa.id === codeEntry0!.focusAreaId)
                                        : undefined;
                                      const singleDraftDiffBorderKind: ShiftDiffBorderKind =
                                        draftDiff?.pillDiffs[0]?.borderKind ??
                                        (draftKind === "new" || draftKind === "modified"
                                          ? draftKind
                                          : null);
                                      const singleDraftBorderKind: DraftKind =
                                        singleDraftDiffBorderKind ?? draftKind;
                                      const singlePublishRingKind = ringOf(0);
                                      const singleAuthorLeftInset = 5 + leadingDividerInset;
                                      const singleAuthorBottomInset = (customTimes ? 3 : 4) + 1;
                                      const singleUsesShiftColor = shouldUseShiftColorForDiffState({
                                        isCross,
                                      });
                                      const singleForegroundColor = singleUsesShiftColor
                                        ? effectiveText
                                        : getReadableTextOnSurface(
                                            effectiveColor,
                                            effectiveText,
                                            themeSurface,
                                          );
                                      // Only an unfilled (cross focus area) pill is outlined;
                                      // draft indicators still use a dashed border.
                                      const restingBorder = singleUsesShiftColor
                                        ? FILLED_PILL_BORDER
                                        : `1px solid ${borderColor(singleForegroundColor)}`;
                                      const effectiveBorder = singleDraftBorderKind
                                        ? getDraftBorder(singleDraftBorderKind, restingBorder)
                                        : restingBorder;
                                      const singlePillBadge = tagBadge(0);
                                      // A cell-level badge is still rendered inside this card (for
                                      // example, when the second segment of a former double shift
                                      // was removed). It must be treated as a foreground overlay too;
                                      // otherwise the card's own `overflow: hidden` cuts the chip in
                                      // half at exactly the top edge it is meant to straddle.
                                      const singleHasChangeBadge = !!singlePillBadge;
                                      // Each shift carries its own change, so the
                                      // footer repeats none of it.
                                      const singleHoverChangeDetails = Array.from(
                                        new Set(
                                          [cellChangeTags ? null : singlePillBadge?.tooltip].filter(
                                            (detail): detail is string => !!detail,
                                          ),
                                        ),
                                      );
                                      // A change chip is an overlay, never a
                                      // layout reservation: active pills keep
                                      // their normal height and vertical origin.
                                      const singleTopInset = customTimes ? 3 : 4;
                                      const singleSideInset = 4;
                                      const singleBottomInset = customTimes ? 3 : 4;
                                      const singleCrossFocusPill =
                                        isCross && crossHomeFa ? crossHomeFa : null;
                                      // The focus wing sits inside the pill's border, so its curve
                                      // uses the inner radius. Matching the outer radius left a
                                      // hairline wedge of the pill showing at each corner.
                                      const singleCrossFocusWingRadius =
                                        SINGLE_SHIFT_PILL_RADIUS - (singleDraftBorderKind ? 2 : 1);
                                      const singleCrossFocusPalette = getCrossFocusBadgePalette({
                                        color: effectiveColor,
                                        text: effectiveText,
                                      });
                                      const showSingleSecondaryLine = !!displayParts.secondaryLabel;
                                      // Name mode spells shift and job out, so each item earns its
                                      // own row; when a custom time joins them the stack steps down
                                      // a size to fit three rows in the 52px cell. Code mode's
                                      // labels are a character or two, so a row each would waste
                                      // the pill: shift and job always share a line there,
                                      // separated by a middot, at their full size.
                                      const singleIsThreeRow =
                                        showSingleSecondaryLine && !!customTimes && isNameMode;
                                      const singleInlinesSecondary =
                                        showSingleSecondaryLine && !isNameMode;
                                      const singleDisplayLabel = displayParts.primaryLabel;
                                      const singleIsMentored =
                                        !isAbsence && (cellSegments[0]?.isMentored ?? false);
                                      // Notes always take a row of their own, below every line of text.
                                      const singleHasNotes = noteMarks.length > 0;
                                      const singleTimeMarginTop = singleIsThreeRow ? 2 : 4;
                                      // A day in a run is a clear segment over the run's
                                      // bar: open on the sides it shares with the run.
                                      const runSegment = isAbsence ? absenceRunDay : null;
                                      const runOpenLeft =
                                        !!runSegment && runSegment.position !== "start";
                                      const runOpenRight =
                                        !!runSegment && runSegment.position !== "end";
                                      return (
                                        <>
                                          {isBulkSelected && (
                                            <span
                                              className="dg-grid-cell__bulk-selection-ring"
                                              data-bulk-selection-ring="true"
                                              aria-hidden="true"
                                              style={getBulkSelectionRingStyle({
                                                topInset: singleTopInset,
                                                rightInset: correctionGutter ?? singleSideInset,
                                                bottomInset: singleBottomInset,
                                                leftInset: singleSideInset,
                                                topDividerInset,
                                                leadingDividerInset,
                                                pillRadius: SINGLE_SHIFT_PILL_RADIUS,
                                              })}
                                            />
                                          )}
                                          <ShiftDetailHoverCard
                                            enabled={showShiftDetailHoverCards}
                                            employeeName={getEmployeeDisplayName(emp)}
                                            person={emp}
                                            isViewer={isCurrentUser}
                                            date={date}
                                            entries={taggedHoverEntries}
                                            indicators={hoverIndicatorNames}
                                            request={activeRequest}
                                            status={cellChangeTags ? null : hoverStatus}
                                            changeDetails={singleHoverChangeDetails}
                                            publicationLabel={publicationLabel}
                                            correctionLabel={correctionLabel}
                                            correctionChange={correctionChange}
                                            correctionNotes={correctionNotes}
                                          >
                                            <div
                                              data-shift-pill="single"
                                              data-absence-run-segment={runSegment?.position}
                                              className={
                                                runSegment ? "dg-absence-run-segment" : undefined
                                              }
                                              style={{
                                                position: "absolute",
                                                top: insetFromVisibleCellTop(singleTopInset),
                                                right: runOpenRight
                                                  ? 0
                                                  : `${correctionGutter ?? singleSideInset}px`,
                                                bottom: `${singleBottomInset}px`,
                                                left: runOpenLeft
                                                  ? 0
                                                  : insetFromVisibleCellLeft(singleSideInset),
                                                ...(runSegment && absenceStripes
                                                  ? {
                                                      ["--dg-absence-run-edge" as string]:
                                                        absenceStripes.border,
                                                    }
                                                  : null),
                                                background: runSegment
                                                  ? "transparent"
                                                  : !singleUsesShiftColor
                                                    ? "var(--dg-color-surface)"
                                                    : absenceStripes
                                                      ? absenceStripeCss(
                                                          absenceStripes.stripeA,
                                                          absenceStripes.stripeB,
                                                        )
                                                      : effectiveColor,
                                                opacity: draftKind === "deleted" ? 0.5 : 1,
                                                border: runSegment ? undefined : effectiveBorder,
                                                borderRadius: runSegment
                                                  ? `${runOpenLeft ? 0 : SINGLE_SHIFT_PILL_RADIUS}px ${runOpenRight ? 0 : SINGLE_SHIFT_PILL_RADIUS}px ${runOpenRight ? 0 : SINGLE_SHIFT_PILL_RADIUS}px ${runOpenLeft ? 0 : SINGLE_SHIFT_PILL_RADIUS}px`
                                                  : SINGLE_SHIFT_PILL_RADIUS,
                                                color: singleForegroundColor,
                                                zIndex: singleHasChangeBadge ? 2 : 1,
                                                boxShadow:
                                                  singlePublishRingKind === "new" ||
                                                  singlePublishRingKind === "modified"
                                                    ? getPublishDiffRing(
                                                        singlePublishRingKind,
                                                        borderColor(singleForegroundColor),
                                                      )
                                                    : "none",
                                                cursor: "pointer",
                                                display: "flex",
                                                flexDirection: "column",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                padding: isNameMode ? "2px 6px" : "2px 3px",
                                                paddingTop: 2,
                                                paddingLeft: singleCrossFocusPill
                                                  ? SINGLE_CROSS_FOCUS_CONTENT_LEFT_PADDING
                                                  : isNameMode
                                                    ? 6
                                                    : 3,
                                                paddingRight: isNameMode ? 6 : 3,
                                                overflow: singleHasChangeBadge
                                                  ? "visible"
                                                  : "hidden",
                                                textDecoration:
                                                  draftKind === "deleted" ? "line-through" : "none",
                                              }}
                                            >
                                              {activeRequest && activeRequestLabel && (
                                                <RequestCornerFold
                                                  waitingOn={activeRequest.waitingOn}
                                                  label={activeRequestLabel}
                                                />
                                              )}
                                              {singlePillBadge && (
                                                <GridDiffBadge
                                                  badge={{
                                                    ...singlePillBadge,
                                                    // Every status chip overlaps the same top-left
                                                    // pill edge. It is a paint-only overlay: the
                                                    // active pill remains in its normal grid slot.
                                                    topOffset: 0,
                                                    leftOffset: 4,
                                                    overlapPillEdge: true,
                                                    showChangeTooltip: !showShiftDetailHoverCards,
                                                  }}
                                                />
                                              )}
                                              {singleCrossFocusPill && (
                                                <span
                                                  data-area-wing=""
                                                  style={{
                                                    position: "absolute",
                                                    // The focus wing is part of the
                                                    // pill, not a smaller chip. It
                                                    // keeps the parent corner curve
                                                    // while a change badge overlaps it.
                                                    top: 0,
                                                    bottom: 0,
                                                    left: 0,
                                                    display: "flex",
                                                    // Initials stack upright so the wing costs one
                                                    // letter of width rather than two or three.
                                                    // Upright glyphs advance about 1.2em, so the
                                                    // negative spacing keeps three initials
                                                    // inside a draft pill's 40px.
                                                    writingMode: "vertical-rl",
                                                    textOrientation: "upright",
                                                    whiteSpace: "nowrap",
                                                    alignItems: "center",
                                                    justifyContent: "center",
                                                    fontSize: "var(--dg-fs-footnote)",
                                                    fontWeight: 600,
                                                    lineHeight: 1,
                                                    background: singleCrossFocusPalette.background,
                                                    color: singleCrossFocusPalette.color,
                                                    borderRadius: `${singleCrossFocusWingRadius}px 0 0 ${singleCrossFocusWingRadius}px`,
                                                    padding: "0 2px",
                                                    letterSpacing: "-0.2em",
                                                    pointerEvents: "none",
                                                  }}
                                                >
                                                  {getFocusAreaInitials(singleCrossFocusPill.name)}
                                                </span>
                                              )}
                                              {singleIsMentored && (
                                                <MentoredShiftBadge
                                                  rightInset={cornerLockClearance || undefined}
                                                />
                                              )}
                                              <div
                                                style={{
                                                  display: "flex",
                                                  flexDirection: "column",
                                                  alignItems: "center",
                                                  alignSelf: "stretch",
                                                  justifyContent: "center",
                                                  gap:
                                                    showSingleSecondaryLine &&
                                                    !singleInlinesSecondary
                                                      ? 1
                                                      : 0,
                                                  minWidth: 0,
                                                  overflowX: "clip",
                                                }}
                                              >
                                                <span
                                                  data-pill-fit=""
                                                  style={{
                                                    ...gridFitLine(
                                                      isNameMode
                                                        ? "var(--dg-fs-caption)"
                                                        : "var(--dg-fs-title)",
                                                      // A name alone in its pill may take two lines.
                                                      {
                                                        wrap:
                                                          isNameMode &&
                                                          !showSingleSecondaryLine &&
                                                          !customTimes &&
                                                          !singleHasNotes,
                                                      },
                                                    ),
                                                    fontWeight: 600,
                                                    lineHeight:
                                                      isNameMode && singleIsThreeRow ? 1.15 : 1.2,
                                                  }}
                                                >
                                                  {runSegment ? null : singleDisplayLabel}
                                                  {!customTimes && isOvernight && (
                                                    <sup
                                                      style={{
                                                        fontSize: "0.5em",
                                                        fontWeight: 700,
                                                        opacity: 0.5,
                                                        marginLeft: 1,
                                                      }}
                                                    >
                                                      +1
                                                    </sup>
                                                  )}
                                                  {singleInlinesSecondary && (
                                                    <>
                                                      <span
                                                        aria-hidden="true"
                                                        style={{
                                                          fontSize:
                                                            gridFitSize("var(--dg-fs-footnote)"),
                                                          fontWeight: 700,
                                                          opacity: 0.5,
                                                          margin: "0 2px",
                                                        }}
                                                      >
                                                        ·
                                                      </span>
                                                      <span
                                                        style={{
                                                          fontSize:
                                                            gridFitSize("var(--dg-fs-footnote)"),
                                                          fontWeight: 700,
                                                          color:
                                                            "color-mix(in srgb, currentColor 90%, transparent)",
                                                        }}
                                                      >
                                                        {displayParts.secondaryLabel}
                                                      </span>
                                                    </>
                                                  )}
                                                </span>
                                                {showSingleSecondaryLine &&
                                                !singleInlinesSecondary ? (
                                                  <span
                                                    data-pill-fit=""
                                                    style={{
                                                      ...gridFitLine(
                                                        singleIsThreeRow
                                                          ? "var(--dg-fs-micro)"
                                                          : "var(--dg-fs-footnote)",
                                                      ),
                                                      fontWeight: 700,
                                                      lineHeight: singleIsThreeRow ? 1.2 : 1.3,
                                                      opacity: 0.9,
                                                    }}
                                                  >
                                                    {displayParts.secondaryLabel}
                                                  </span>
                                                ) : null}
                                              </div>
                                              {customTimes && (
                                                <span
                                                  data-pill-fit=""
                                                  style={{
                                                    ...gridFitLine(
                                                      singleIsThreeRow
                                                        ? "var(--dg-fs-micro)"
                                                        : "var(--dg-fs-footnote)",
                                                    ),
                                                    fontWeight: 500,
                                                    lineHeight: 1,
                                                    marginTop: singleTimeMarginTop,
                                                    opacity: 0.85,
                                                    letterSpacing: "0.02em",
                                                  }}
                                                >
                                                  {fmt12hShort(customTimes.start)}
                                                  {" - "}
                                                  {fmt12hShort(customTimes.end)}
                                                  {isOvernight && (
                                                    <sup
                                                      style={{
                                                        fontSize: "0.7em",
                                                        fontWeight: 700,
                                                        marginLeft: 1,
                                                        opacity: 1,
                                                      }}
                                                    >
                                                      +1
                                                    </sup>
                                                  )}
                                                </span>
                                              )}
                                              <NoteDots
                                                marks={noteMarks}
                                                indicatorTypes={indicatorTypes}
                                                rimColor={singleForegroundColor}
                                                isDark={isDarkTheme}
                                                corner
                                              />
                                            </div>
                                          </ShiftDetailHoverCard>
                                          {shouldShowAuthorName && auditName && (
                                            <AuthorBadge
                                              name={auditName}
                                              leftInset={singleAuthorLeftInset}
                                              // The name shares the pill's bottom row with a
                                              // note strip, so it stops short of the dots.
                                              rightInset={
                                                singleHasNotes
                                                  ? (correctionGutter ?? singleSideInset) +
                                                    1 +
                                                    NOTE_LANE_INSET +
                                                    noteMarksWidth(noteMarks.length) +
                                                    3
                                                  : 5
                                              }
                                              bottomInset={singleAuthorBottomInset}
                                            />
                                          )}
                                        </>
                                      );
                                    }

                                    // Multi-pill: each shift is its own pill, drawn like a single
                                    // shift's. They sit side by side while the column leaves each
                                    // one a single pill's width, and stack in a taller row when it
                                    // does not; halves about 30px wide had marks over their words.
                                    const multiPillBadges = labels.map((_, labelIndex) =>
                                      tagBadge(labelIndex),
                                    );
                                    // The rest-of-day absence pill's own change (item 45).
                                    const restOfDayDraftDiff = draftDiff?.restOfDayDiff ?? null;
                                    const restOfDayPillBadge = tagBadge(labels.length);
                                    const restOfDayRingKind = ringOf(labels.length);
                                    // The rest-of-day absence is the last pill (item 45).
                                    const ghostStart =
                                      labels.length + (restOfDayAbsenceTypeId != null ? 1 : 0);
                                    const pillCount = ghostStart + ghosts.length;
                                    const stackShifts = stacksShifts(
                                      dayColumnWidth,
                                      pillCount,
                                      isNameMode,
                                    );
                                    const multiPillGap = stackShifts
                                      ? multiPillBadges.slice(1).some(Boolean) ||
                                        !!restOfDayPillBadge ||
                                        ghosts.length > 0
                                        ? STACKED_SHIFT_CHIP_GAP
                                        : STACKED_SHIFT_GAP
                                      : SIDE_BY_SIDE_SHIFT_GAP;
                                    // Neighbouring pills touch when one runs straight into
                                    // the next; the rest-of-day absence always starts where
                                    // the last shift ends.
                                    const pillSpans = labels.map((_, li) => {
                                      const code =
                                        cellCodeIds[li] != null
                                          ? assignmentById.get(cellCodeIds[li])
                                          : undefined;
                                      const category =
                                        code?.categoryId != null
                                          ? categoryById.get(code.categoryId)
                                          : undefined;
                                      const own =
                                        customTimes?.perPill?.[li] ??
                                        (li === 0 && !customTimes?.perPill ? customTimes : null);
                                      // An unset custom time is stored as "", not null.
                                      return {
                                        start:
                                          own?.start ||
                                          code?.defaultStartTime ||
                                          category?.startTime,
                                        end: own?.end || code?.defaultEndTime || category?.endTime,
                                      };
                                    });
                                    // An arrived-late absence comes first (item 50d); each
                                    // pill takes its place in the cell by CSS order.
                                    const shiftOrder = (li: number) => (absenceFirst ? li + 1 : li);
                                    const absenceOrder = absenceFirst ? 0 : labels.length;
                                    const shiftJoins = pillSpans
                                      .slice(1)
                                      .map((span, li) => timesMeet(pillSpans[li].end, span.start));
                                    const absenceJoins =
                                      restOfDayAbsenceTypeId != null
                                        ? [absenceLayout?.joinsShift ?? true]
                                        : [];
                                    const pillJoins = [
                                      ...(absenceFirst
                                        ? [...absenceJoins, ...shiftJoins]
                                        : [...shiftJoins, ...absenceJoins]),
                                      ...ghosts.map(() => false),
                                    ];
                                    // Stacked, each pill's share of spare height follows its
                                    // line count, so a one-line shift stays short beside a
                                    // pill carrying a time or a job.
                                    const shiftLines = [
                                      ...labels.map((label, li) => {
                                        const own =
                                          customTimes?.perPill?.[li] ??
                                          (li === 0 && !customTimes?.perPill ? customTimes : null);
                                        const secondary = !!getDisplayPartsByIdOrLabel(
                                          label,
                                          cellCodeIds[li],
                                        ).secondaryLabel;
                                        return (
                                          1 +
                                          (own?.start || own?.end ? 1 : 0) +
                                          (secondary && isNameMode ? 1 : 0)
                                        );
                                      }),
                                    ];
                                    const absenceLines =
                                      restOfDayAbsenceTypeId != null
                                        ? [
                                            1 +
                                              (absenceLayout?.shortTime ||
                                              (
                                                customTimes?.perPill?.[labels.length - 1] ??
                                                (labels.length === 1 && !customTimes?.perPill
                                                  ? customTimes
                                                  : null)
                                              )?.end
                                                ? 1
                                                : 0),
                                          ]
                                        : [];
                                    const pillLines = [
                                      ...(absenceFirst
                                        ? [...absenceLines, ...shiftLines]
                                        : [...shiftLines, ...absenceLines]),
                                      ...ghosts.map(() => 1),
                                    ];
                                    const pillAxis = stackShifts ? "stacked" : "side-by-side";
                                    const pillSeams = attachedPillSeams(pillAxis, pillJoins);
                                    const multiTopInset = 4;
                                    const multiSideInset = 4;
                                    const multiBottomInset = 4;
                                    const multiAuthorLeftInset = 4 + leadingDividerInset;
                                    // Each pill draws its own shift's notes when the
                                    // cell's segments line up with its pills.
                                    const notesPerPill =
                                      !!noteMarksForKey && cellSegments.length === labels.length;
                                    const multiHoverChangeDetails = Array.from(
                                      new Set(
                                        (cellChangeTags
                                          ? []
                                          : [
                                              ...multiPillBadges.map((badge) => badge?.tooltip),
                                              restOfDayPillBadge?.tooltip,
                                            ]
                                        ).filter((detail): detail is string => !!detail),
                                      ),
                                    );
                                    return (
                                      <>
                                        {isBulkSelected && (
                                          <span
                                            className="dg-grid-cell__bulk-selection-ring"
                                            data-bulk-selection-ring="true"
                                            aria-hidden="true"
                                            style={getBulkSelectionRingStyle({
                                              topInset: multiTopInset,
                                              rightInset: correctionGutter ?? multiSideInset,
                                              bottomInset: multiBottomInset,
                                              leftInset: multiSideInset,
                                              topDividerInset,
                                              leadingDividerInset,
                                              pillRadius: SINGLE_SHIFT_PILL_RADIUS,
                                            })}
                                          />
                                        )}
                                        <ShiftDetailHoverCard
                                          enabled={showShiftDetailHoverCards}
                                          employeeName={getEmployeeDisplayName(emp)}
                                          person={emp}
                                          isViewer={isCurrentUser}
                                          date={date}
                                          entries={taggedHoverEntries}
                                          indicators={hoverIndicatorNames}
                                          request={activeRequest}
                                          status={cellChangeTags ? null : hoverStatus}
                                          changeDetails={multiHoverChangeDetails}
                                          publicationLabel={publicationLabel}
                                          correctionLabel={correctionLabel}
                                          correctionChange={correctionChange}
                                          correctionNotes={correctionNotes}
                                        >
                                          <div
                                            style={{
                                              position: "absolute",
                                              top: insetFromVisibleCellTop(multiTopInset),
                                              right: `${correctionGutter ?? multiSideInset}px`,
                                              bottom: `${multiBottomInset}px`,
                                              left: insetFromVisibleCellLeft(multiSideInset),
                                              display: "flex",
                                              flexDirection: "column",
                                              gap: 1,
                                              alignItems: "stretch",
                                              opacity: draftKind === "deleted" ? 0.5 : 1,
                                            }}
                                          >
                                            <div
                                              data-shift-layout={
                                                stackShifts ? "stacked" : "side-by-side"
                                              }
                                              style={{
                                                // A grid, so a pill padded clear of its M
                                                // stays the same size as its neighbour.
                                                display: "grid",
                                                // Stacked, each pill is at least as tall as
                                                // its own lines and they share any spare room.
                                                ...(stackShifts
                                                  ? {
                                                      gridTemplateRows: pillLines
                                                        .map(
                                                          (lines) =>
                                                            `minmax(min-content, ${lines}fr)`,
                                                        )
                                                        .join(" "),
                                                    }
                                                  : {
                                                      gridTemplateColumns: `repeat(${pillCount}, minmax(0, 1fr))`,
                                                    }),
                                                gap: 0,
                                                flex: 1,
                                                minHeight: 0,
                                              }}
                                            >
                                              {labels.map((label, li) => {
                                                // A whole-day absence beside a removed shift keeps
                                                // its own stripes, as it has when alone.
                                                const absenceLi =
                                                  cellAbsenceType != null && labels.length === 1
                                                    ? cellAbsenceType
                                                    : null;
                                                const shiftStyle = getStyleByIdOrLabel(
                                                  label,
                                                  cellCodeIds[li],
                                                );
                                                const style = absenceLi
                                                  ? {
                                                      ...shiftStyle,
                                                      color: absenceLi.color,
                                                      text: absenceLi.text,
                                                    }
                                                  : shiftStyle;
                                                const absenceStripesLi = absenceLi
                                                  ? resolveAbsenceStripes(style.color, isDarkTheme)
                                                  : null;
                                                const darkPillStyleLi =
                                                  isDarkTheme && !absenceStripesLi
                                                    ? toDarkPillColors(style.color)
                                                    : null;
                                                const effectiveColorLi =
                                                  absenceStripesLi?.stripeA ??
                                                  darkPillStyleLi?.bg ??
                                                  style.color;
                                                const effectiveTextLi =
                                                  absenceStripesLi?.text ??
                                                  darkPillStyleLi?.text ??
                                                  style.text;
                                                const codeEntryLi =
                                                  !absenceLi && cellCodeIds[li] != null
                                                    ? assignmentById.get(cellCodeIds[li])
                                                    : undefined;
                                                const isCross =
                                                  label !== "X" &&
                                                  codeEntryLi?.focusAreaId != null &&
                                                  sectionFocusArea != null &&
                                                  codeEntryLi.focusAreaId !== sectionFocusArea.id;
                                                const displayParts = absenceLi
                                                  ? { primaryLabel: label, secondaryLabel: null }
                                                  : getDisplayPartsByIdOrLabel(
                                                      label,
                                                      cellCodeIds[li],
                                                    );
                                                const crossHomeFaLi = isCross
                                                  ? focusAreas.find(
                                                      (fa) => fa.id === codeEntryLi!.focusAreaId,
                                                    )
                                                  : undefined;
                                                const draftPillDiff = draftDiff?.pillDiffs[li] ?? {
                                                  borderKind:
                                                    draftKind === "new" || draftKind === "modified"
                                                      ? draftKind
                                                      : null,
                                                  badge: null,
                                                };
                                                const draftPillBorderKind: DraftKind = draftDiff
                                                  ? draftPillDiff.borderKind
                                                  : (draftPillDiff.borderKind ?? draftKind);
                                                const publishRingStatus = ringOf(li);
                                                const multiUsesShiftColor =
                                                  shouldUseShiftColorForDiffState({
                                                    isCross,
                                                  });
                                                const multiForegroundColor = multiUsesShiftColor
                                                  ? effectiveTextLi
                                                  : getReadableTextOnSurface(
                                                      effectiveColorLi,
                                                      effectiveTextLi,
                                                      themeSurface,
                                                    );
                                                const pillBadge = multiPillBadges[li];
                                                // The cell's own chip rides on the first pill.
                                                const pillHasChip = !!pillBadge;
                                                const pillSeam = pillSeams[shiftOrder(li)];
                                                const restingPillBorder = multiUsesShiftColor
                                                  ? FILLED_PILL_BORDER
                                                  : `1px solid ${borderColor(multiForegroundColor)}`;
                                                const pillBorder = draftPillBorderKind
                                                  ? getDraftBorder(
                                                      draftPillBorderKind,
                                                      restingPillBorder,
                                                    )
                                                  : restingPillBorder;
                                                const pillTime =
                                                  customTimes?.perPill?.[li] ??
                                                  (li === 0 && !customTimes?.perPill
                                                    ? customTimes
                                                    : null);
                                                const hasTime =
                                                  pillTime && (pillTime.start || pillTime.end);
                                                const catLi =
                                                  codeEntryLi?.categoryId != null
                                                    ? categoryById.get(codeEntryLi.categoryId)
                                                    : undefined;
                                                const isPillOvernight = isOvernightTimes(
                                                  pillTime?.start ??
                                                    codeEntryLi?.defaultStartTime ??
                                                    catLi?.startTime,
                                                  pillTime?.end ??
                                                    codeEntryLi?.defaultEndTime ??
                                                    catLi?.endTime,
                                                );
                                                const multiCrossFocusPill =
                                                  isCross && crossHomeFaLi ? crossHomeFaLi : null;
                                                const multiCrossFocusWingRadius =
                                                  SINGLE_SHIFT_PILL_RADIUS -
                                                  (draftPillBorderKind ? 2 : 1);
                                                const multiCrossFocusPalette =
                                                  getCrossFocusBadgePalette({
                                                    color: effectiveColorLi,
                                                    text: effectiveTextLi,
                                                  });
                                                const showMultiSecondaryLine =
                                                  !!displayParts.secondaryLabel;
                                                // Same split as the single pill: a row per item in
                                                // name mode, shift · job on one line in code mode.
                                                const multiIsThreeRow =
                                                  showMultiSecondaryLine && !!hasTime && isNameMode;
                                                const multiInlinesSecondary =
                                                  showMultiSecondaryLine && !isNameMode;
                                                const multiDisplayLabel = displayParts.primaryLabel;
                                                const isMentoredPill =
                                                  cellSegments[li]?.isMentored ?? false;
                                                const multiSidePadding = isNameMode ? 6 : 3;
                                                const multiPaddingLeft = multiCrossFocusPill
                                                  ? SINGLE_CROSS_FOCUS_CONTENT_LEFT_PADDING
                                                  : multiSidePadding;
                                                const pillSegment = notesPerPill
                                                  ? cellSegments[li]
                                                  : undefined;
                                                const pillNoteMarks = pillSegment
                                                  ? (noteMarksForKey?.(
                                                      emp.id,
                                                      date,
                                                      // A note shows only in its shift's own
                                                      // focus area, so a pill from another area
                                                      // finds none in this section.
                                                      sectionFocusArea?.id,
                                                      {
                                                        shiftId: pillSegment.shiftId,
                                                        jobId: pillSegment.jobId,
                                                      },
                                                    ) ?? [])
                                                  : // Segments that do not line up with the
                                                    // pills leave the notes with the cell, so
                                                    // the last pill carries them.
                                                    li === labels.length - 1
                                                    ? noteMarks
                                                    : [];
                                                const pillHasNotes = pillNoteMarks.length > 0;

                                                return (
                                                  <div
                                                    key={li}
                                                    data-shift-pill="multi"
                                                    data-absence-pill={
                                                      absenceLi ? "true" : undefined
                                                    }
                                                    style={{
                                                      order: shiftOrder(li),
                                                      flex: 1,
                                                      background: !multiUsesShiftColor
                                                        ? "var(--dg-color-surface)"
                                                        : absenceStripesLi
                                                          ? absenceStripeCss(
                                                              absenceStripesLi.stripeA,
                                                              absenceStripesLi.stripeB,
                                                            )
                                                          : effectiveColorLi,
                                                      ...seamBorders(pillBorder, pillSeam),
                                                      ...gapBefore(
                                                        shiftOrder(li),
                                                        pillSeam,
                                                        pillAxis,
                                                        multiPillGap,
                                                      ),
                                                      borderRadius: seamRadius(
                                                        SINGLE_SHIFT_PILL_RADIUS,
                                                        pillSeam,
                                                      ),
                                                      color: multiForegroundColor,
                                                      boxShadow:
                                                        publishRingStatus === "new" ||
                                                        publishRingStatus === "modified"
                                                          ? getPublishDiffRing(
                                                              publishRingStatus,
                                                              borderColor(multiForegroundColor),
                                                            )
                                                          : "none",
                                                      display: "flex",
                                                      flexDirection: "column",
                                                      alignItems: "center",
                                                      justifyContent: "center",
                                                      gap: 1,
                                                      fontSize: isNameMode
                                                        ? "var(--dg-fs-caption)"
                                                        : "var(--dg-fs-title)",
                                                      fontWeight: 600,
                                                      position: "relative",
                                                      // The pill above otherwise paints over the
                                                      // raised chip in the gap between them, and
                                                      // the pill below over a ring's bottom edge.
                                                      zIndex: pillBadge
                                                        ? 3
                                                        : publishRingStatus === "new" ||
                                                            publishRingStatus === "modified"
                                                          ? 2
                                                          : 1,
                                                      cursor: "pointer",
                                                      textDecoration:
                                                        draftKind === "deleted"
                                                          ? "line-through"
                                                          : "none",
                                                      lineHeight: 1.2,
                                                      overflow: pillBadge ? "visible" : "hidden",
                                                      minWidth: 0,
                                                      padding: isNameMode ? "2px 6px" : "2px 3px",
                                                      // Words start below a raised chip's lower half.
                                                      paddingTop: pillHasChip
                                                        ? RAISED_CHIP_RESERVE
                                                        : 2,
                                                      paddingLeft: multiPaddingLeft,
                                                      paddingRight: multiSidePadding,
                                                    }}
                                                  >
                                                    {/* On the shift the request is about, not the first. */}
                                                    {activeRequest &&
                                                      activeRequestLabel &&
                                                      activeRequest.affectedSegmentIndexes.includes(
                                                        li,
                                                      ) && (
                                                        <RequestCornerFold
                                                          waitingOn={activeRequest.waitingOn}
                                                          label={activeRequestLabel}
                                                        />
                                                      )}
                                                    {pillBadge && (
                                                      <GridDiffBadge
                                                        badge={{
                                                          ...pillBadge,
                                                          topOffset: 0,
                                                          // Clears the mentored M on a single pill's width.
                                                          leftOffset: 2,
                                                          overlapPillEdge: true,
                                                          showChangeTooltip:
                                                            !showShiftDetailHoverCards,
                                                        }}
                                                      />
                                                    )}
                                                    {multiCrossFocusPill && (
                                                      <span
                                                        data-area-wing=""
                                                        style={{
                                                          position: "absolute",
                                                          top: 0,
                                                          bottom: 0,
                                                          left: 0,
                                                          display: "flex",
                                                          writingMode: "vertical-rl",
                                                          textOrientation: "upright",
                                                          whiteSpace: "nowrap",
                                                          alignItems: "center",
                                                          justifyContent: "center",
                                                          fontSize: "var(--dg-fs-footnote)",
                                                          fontWeight: 600,
                                                          lineHeight: 1,
                                                          background:
                                                            multiCrossFocusPalette.background,
                                                          color: multiCrossFocusPalette.color,
                                                          borderRadius: seamRadius(
                                                            multiCrossFocusWingRadius,
                                                            [...pillSeam, "right"],
                                                          ),
                                                          padding: "0 2px",
                                                          letterSpacing: "-0.2em",
                                                          pointerEvents: "none",
                                                        }}
                                                      >
                                                        {getFocusAreaInitials(
                                                          multiCrossFocusPill.name,
                                                        )}
                                                      </span>
                                                    )}
                                                    {isMentoredPill && (
                                                      <MentoredShiftBadge
                                                        rightInset={
                                                          // Only the pill in the cell's
                                                          // top-right corner shares it
                                                          // with the lock avatar.
                                                          li === (stackShifts ? 0 : pillCount - 1)
                                                            ? cornerLockClearance || undefined
                                                            : undefined
                                                        }
                                                      />
                                                    )}
                                                    <div
                                                      style={{
                                                        display: "flex",
                                                        flexDirection: "column",
                                                        alignItems: "center",
                                                        alignSelf: "stretch",
                                                        justifyContent: "center",
                                                        gap:
                                                          showMultiSecondaryLine &&
                                                          !multiInlinesSecondary
                                                            ? 1
                                                            : 0,
                                                        // The first line shares the corner's height,
                                                        // so it alone keeps the M's room on both
                                                        // sides: clear of it and still centred.
                                                        ...(isMentoredPill
                                                          ? {
                                                              paddingLeft: Math.max(
                                                                0,
                                                                MENTORED_CORNER_CLEARANCE -
                                                                  multiPaddingLeft,
                                                              ),
                                                              paddingRight:
                                                                MENTORED_CORNER_CLEARANCE -
                                                                multiSidePadding,
                                                            }
                                                          : null),
                                                        minWidth: 0,
                                                        overflowX: "clip",
                                                      }}
                                                    >
                                                      <span
                                                        data-pill-fit=""
                                                        style={{
                                                          ...gridFitLine(
                                                            isNameMode
                                                              ? "var(--dg-fs-caption)"
                                                              : "var(--dg-fs-title)",
                                                            // A name alone in its pill may take two lines.
                                                            {
                                                              wrap:
                                                                isNameMode &&
                                                                !showMultiSecondaryLine &&
                                                                !hasTime &&
                                                                !pillHasNotes,
                                                            },
                                                          ),
                                                          lineHeight: 1.2,
                                                        }}
                                                      >
                                                        {multiDisplayLabel}
                                                        {!hasTime && isPillOvernight && (
                                                          <sup
                                                            style={{
                                                              fontSize: "0.65em",
                                                              fontWeight: 700,
                                                              opacity: 0.5,
                                                              marginLeft: 1,
                                                            }}
                                                          >
                                                            +1
                                                          </sup>
                                                        )}
                                                        {multiInlinesSecondary && (
                                                          <>
                                                            <span
                                                              aria-hidden="true"
                                                              style={{
                                                                fontSize:
                                                                  gridFitSize(
                                                                    "var(--dg-fs-footnote)",
                                                                  ),
                                                                fontWeight: 700,
                                                                opacity: 0.5,
                                                                margin: "0 2px",
                                                              }}
                                                            >
                                                              ·
                                                            </span>
                                                            <span
                                                              style={{
                                                                fontSize:
                                                                  gridFitSize(
                                                                    "var(--dg-fs-footnote)",
                                                                  ),
                                                                fontWeight: 700,
                                                                color:
                                                                  "color-mix(in srgb, currentColor 90%, transparent)",
                                                              }}
                                                            >
                                                              {displayParts.secondaryLabel}
                                                            </span>
                                                          </>
                                                        )}
                                                      </span>
                                                      {showMultiSecondaryLine &&
                                                      !multiInlinesSecondary ? (
                                                        <span
                                                          data-pill-fit=""
                                                          style={{
                                                            ...gridFitLine(
                                                              multiIsThreeRow
                                                                ? "var(--dg-fs-micro)"
                                                                : "var(--dg-fs-footnote)",
                                                            ),
                                                            fontWeight: 700,
                                                            opacity: 0.9,
                                                            // A split shift is half the width but the
                                                            // full cell height, so three rows fit on
                                                            // the same budget as the single pill.
                                                            lineHeight: multiIsThreeRow ? 1.2 : 1.3,
                                                          }}
                                                        >
                                                          {displayParts.secondaryLabel}
                                                        </span>
                                                      ) : null}
                                                    </div>
                                                    {hasTime && (
                                                      <span
                                                        data-pill-fit=""
                                                        style={{
                                                          ...gridFitLine(
                                                            multiIsThreeRow
                                                              ? "var(--dg-fs-micro)"
                                                              : "var(--dg-fs-footnote)",
                                                          ),
                                                          fontWeight: 500,
                                                          opacity: 0.85,
                                                          lineHeight: 1,
                                                        }}
                                                      >
                                                        {fmt12hShort(pillTime!.start)}
                                                        {" - "}
                                                        {fmt12hShort(pillTime!.end)}
                                                        {isPillOvernight && (
                                                          <sup
                                                            style={{
                                                              fontSize: "0.65em",
                                                              fontWeight: 700,
                                                              marginLeft: 1,
                                                              opacity: 1,
                                                            }}
                                                          >
                                                            +1
                                                          </sup>
                                                        )}
                                                      </span>
                                                    )}
                                                    <NoteDots
                                                      marks={pillNoteMarks}
                                                      indicatorTypes={indicatorTypes}
                                                      rimColor={multiForegroundColor}
                                                      isDark={isDarkTheme}
                                                      corner
                                                    />
                                                  </div>
                                                );
                                              })}
                                              {restOfDayAbsenceTypeId != null &&
                                                (() => {
                                                  // The absence for the rest of the day, after the
                                                  // shifts; from when the last shift ended, if known.
                                                  const stripes = restOfDayAbsenceType
                                                    ? resolveAbsenceStripes(
                                                        restOfDayAbsenceType.color,
                                                        isDarkTheme,
                                                      )
                                                    : null;
                                                  const absenceBg = stripes
                                                    ? absenceStripeCss(
                                                        stripes.stripeA,
                                                        stripes.stripeB,
                                                      )
                                                    : "var(--dg-color-bg)";
                                                  const absenceFg =
                                                    stripes?.text ?? "var(--dg-color-text-primary)";
                                                  const absenceBorder = stripes
                                                    ? FILLED_PILL_BORDER
                                                    : `1px solid ${borderColor(absenceFg)}`;
                                                  const absenceSeam = pillSeams[absenceOrder];
                                                  const lastShiftTime =
                                                    customTimes?.perPill?.[labels.length - 1] ??
                                                    (labels.length === 1 && !customTimes?.perPill
                                                      ? customTimes
                                                      : null);
                                                  const absenceLabel = isNameMode
                                                    ? restOfDayAbsenceName
                                                    : restOfDayAbsenceType?.label ||
                                                      restOfDayAbsenceName;
                                                  return (
                                                    <div
                                                      key="rest-of-day-absence"
                                                      data-shift-pill="rest-of-day-absence"
                                                      data-absence-first={absenceFirst || undefined}
                                                      style={{
                                                        order: absenceOrder,
                                                        flex: 1,
                                                        background: absenceBg,
                                                        ...seamBorders(
                                                          restOfDayDraftDiff?.borderKind
                                                            ? getDraftBorder(
                                                                restOfDayDraftDiff.borderKind,
                                                                absenceBorder,
                                                              )
                                                            : absenceBorder,
                                                          absenceSeam,
                                                        ),
                                                        ...gapBefore(
                                                          absenceOrder,
                                                          absenceSeam,
                                                          pillAxis,
                                                          multiPillGap,
                                                        ),
                                                        boxShadow: restOfDayRingKind
                                                          ? getPublishDiffRing(
                                                              restOfDayRingKind,
                                                              borderColor(absenceFg),
                                                            )
                                                          : "none",
                                                        borderRadius: seamRadius(
                                                          SINGLE_SHIFT_PILL_RADIUS,
                                                          absenceSeam,
                                                        ),
                                                        color: absenceFg,
                                                        display: "flex",
                                                        flexDirection: "column",
                                                        alignItems: "center",
                                                        justifyContent: "center",
                                                        gap: 1,
                                                        fontSize: isNameMode
                                                          ? "var(--dg-fs-caption)"
                                                          : "var(--dg-fs-title)",
                                                        fontWeight: 600,
                                                        position: "relative",
                                                        zIndex: restOfDayPillBadge
                                                          ? 3
                                                          : restOfDayRingKind
                                                            ? 2
                                                            : 1,
                                                        cursor: "pointer",
                                                        textDecoration:
                                                          draftKind === "deleted"
                                                            ? "line-through"
                                                            : "none",
                                                        lineHeight: 1.2,
                                                        overflow: restOfDayPillBadge
                                                          ? "visible"
                                                          : "hidden",
                                                        minWidth: 0,
                                                        padding: isNameMode ? "2px 6px" : "2px 3px",
                                                        paddingTop: restOfDayPillBadge
                                                          ? RAISED_CHIP_RESERVE
                                                          : 2,
                                                      }}
                                                    >
                                                      {restOfDayPillBadge && (
                                                        <GridDiffBadge
                                                          badge={{
                                                            ...restOfDayPillBadge,
                                                            topOffset: 0,
                                                            leftOffset: 2,
                                                            overlapPillEdge: true,
                                                            showChangeTooltip:
                                                              !showShiftDetailHoverCards,
                                                          }}
                                                        />
                                                      )}
                                                      <span
                                                        data-pill-fit=""
                                                        style={gridFitLine(
                                                          isNameMode
                                                            ? "var(--dg-fs-caption)"
                                                            : "var(--dg-fs-title)",
                                                        )}
                                                      >
                                                        {absenceLabel}
                                                      </span>
                                                      {(absenceLayout?.shortTime ||
                                                        lastShiftTime?.end) && (
                                                        <span
                                                          data-pill-fit=""
                                                          style={{
                                                            ...gridFitLine("var(--dg-fs-footnote)"),
                                                            fontWeight: 500,
                                                            opacity: 0.85,
                                                            lineHeight: 1,
                                                          }}
                                                        >
                                                          {absenceLayout?.shortTime ??
                                                            `from ${fmt12hShort(lastShiftTime!.end)}`}
                                                        </span>
                                                      )}
                                                    </div>
                                                  );
                                                })()}
                                              {ghosts.map((ghost, gi) => {
                                                const order = ghostStart + gi;
                                                const badge: GridDiffBadgeConfig = {
                                                  source: ghost.tag.source,
                                                  kind:
                                                    ghost.tag.tone === "given"
                                                      ? "given"
                                                      : ghost.tag.tone,
                                                  text: ghost.tag.word,
                                                  label: ghost.tag.word,
                                                  tooltip: `${ghost.tag.word}: ${ghost.item.plain}`,
                                                };
                                                const tone =
                                                  ghost.tag.tone === "given"
                                                    ? "var(--dg-color-text-muted)"
                                                    : "var(--dg-color-danger-dark)";
                                                return (
                                                  <div
                                                    key={`ghost-${ghost.pairKey}-${gi}`}
                                                    data-shift-pill="removed"
                                                    data-shift-ghost={ghost.tag.word}
                                                    aria-label={badge.tooltip}
                                                    style={{
                                                      order,
                                                      position: "relative",
                                                      display: "flex",
                                                      flexDirection: "column",
                                                      alignItems: "center",
                                                      justifyContent: "center",
                                                      minWidth: 0,
                                                      overflow: "visible",
                                                      padding: "2px 3px",
                                                      paddingTop: RAISED_CHIP_RESERVE,
                                                      background: "transparent",
                                                      border: `1px ${ghost.tag.source === "draft" ? "dashed" : "solid"} ${tone}`,
                                                      borderRadius: SINGLE_SHIFT_PILL_RADIUS,
                                                      color: tone,
                                                      opacity: 0.75,
                                                      lineHeight: 1.2,
                                                      ...gapBefore(
                                                        order,
                                                        pillSeams[order],
                                                        pillAxis,
                                                        multiPillGap,
                                                      ),
                                                    }}
                                                  >
                                                    <GridDiffBadge
                                                      badge={{
                                                        ...badge,
                                                        topOffset: 0,
                                                        leftOffset: 2,
                                                        overlapPillEdge: true,
                                                        showChangeTooltip:
                                                          !showShiftDetailHoverCards,
                                                      }}
                                                    />
                                                    <span
                                                      data-pill-fit=""
                                                      style={{
                                                        ...gridFitLine(
                                                          isNameMode
                                                            ? "var(--dg-fs-caption)"
                                                            : "var(--dg-fs-title)",
                                                        ),
                                                        textDecoration: "line-through",
                                                      }}
                                                    >
                                                      {ghostLabel(
                                                        ghost.pairKey,
                                                        ghost.item.title
                                                          .map((part) => part.text)
                                                          .join(""),
                                                      )}
                                                    </span>
                                                  </div>
                                                );
                                              })}
                                            </div>
                                          </div>
                                        </ShiftDetailHoverCard>
                                        {shouldShowAuthorName && auditName && (
                                          <AuthorBadge
                                            name={auditName}
                                            leftInset={multiAuthorLeftInset}
                                            rightInset={4}
                                            bottomInset={4}
                                          />
                                        )}
                                      </>
                                    );
                                  })()}
                                </DraggableShift>
                              ) : (draftKind === "deleted" && publishedLabel) ||
                                (showsPublishDiff &&
                                  publishDiff?.kind === "deleted" &&
                                  (publishDiff.detailsHidden ||
                                    (publishDiff.from ?? []).length > 0 ||
                                    publishDiff.fromAbsenceTypeId != null ||
                                    publishDiff.fromState?.kind === "worked" ||
                                    publishDiff.fromState?.kind === "absence")) ? (
                                (() => {
                                  const isDraftDelete = draftKind === "deleted";
                                  const publishDeletedFromIds =
                                    publishDiff?.from ??
                                    assignmentIdsFromPublishState(
                                      publishDiff?.fromState,
                                      publishedAssignmentIdByPair,
                                    );
                                  const publishDeletedAbsenceTypeId =
                                    publishDiff?.fromAbsenceTypeId ??
                                    absenceTypeIdFromPublishState(publishDiff?.fromState);
                                  // The organization may hide what was removed
                                  // from staff (item 46f); the pill still says
                                  // that something was.
                                  const deletedLabel = isDraftDelete
                                    ? publishedLabel!
                                    : publishDiff?.detailsHidden
                                      ? "Removed"
                                      : publishDeletedAbsenceTypeId != null
                                        ? (() => {
                                            const at = absenceTypeMap?.get(
                                              Number(publishDeletedAbsenceTypeId),
                                            );
                                            return at ? (isNameMode ? at.name : at.label) : "?";
                                          })()
                                        : publishDeletedFromIds
                                            .map((id) => {
                                              const sc = assignmentById.get(id);
                                              return sc
                                                ? isNameMode
                                                  ? sc.name || sc.label
                                                  : sc.label
                                                : "?";
                                            })
                                            .join("/");
                                  const deletedTooltip =
                                    !isDraftDelete && publishDiff
                                      ? buildPublishTooltip({
                                          publishDiff,
                                          resolvePublisherName,
                                          approvalTitle: approvalOutcome?.title,
                                          detail:
                                            publishChangeText ??
                                            (publishDiff.detailsHidden
                                              ? "Removed since the last publish."
                                              : `Removed ${deletedLabel}.`),
                                          timeZone: publicationTimeZone,
                                        })
                                      : undefined;
                                  // A reviewer checking a delete before publishing
                                  // needs the same two facts the live pill carries:
                                  // whether it was mentored, and whether it was
                                  // someone else's focus area. This branch used to
                                  // drop both, leaving only the struck-through
                                  // label. One pill stands for a joined label, so
                                  // "any segment" is the right rule for mentored.
                                  const deletedSegments = isDraftDelete
                                    ? publishedSegments
                                    : (publishDiff?.fromState?.segments ?? []);
                                  const deletedWasMentored = deletedSegments.some(
                                    (segment) => segment.isMentored ?? false,
                                  );
                                  const deletedAssignmentDefinitionId = isDraftDelete
                                    ? publishedCodeIds[0]
                                    : publishDeletedFromIds[0];
                                  const deletedAssignment =
                                    deletedAssignmentDefinitionId != null
                                      ? assignmentById.get(deletedAssignmentDefinitionId)
                                      : undefined;
                                  const deletedCrossFocusArea =
                                    publishDeletedAbsenceTypeId == null &&
                                    deletedAssignment?.focusAreaId != null &&
                                    sectionFocusArea != null &&
                                    deletedAssignment.focusAreaId !== sectionFocusArea.id
                                      ? focusAreas.find(
                                          (fa) => fa.id === deletedAssignment.focusAreaId,
                                        )
                                      : undefined;
                                  const deletedCrossFocusPalette = getCrossFocusBadgePalette({
                                    color: "var(--dg-color-danger-bg)",
                                    text: "var(--dg-color-danger-dark)",
                                  });
                                  const deletedCrossFocusWingRadius =
                                    SINGLE_SHIFT_PILL_RADIUS - (isDraftDelete ? 2 : 1);
                                  // A shift given away is what the person asked for, so
                                  // it reads gray, as it does on a day that keeps others.
                                  const isGivenAway =
                                    !isDraftDelete && approvalOutcome?.label === "Given away";
                                  const deletedInk = isGivenAway
                                    ? "var(--dg-color-text-secondary)"
                                    : "var(--dg-color-danger-dark)";
                                  const deletedPill = (
                                    <div
                                      data-shift-pill="deleted"
                                      aria-label={deletedTooltip ?? "Deleted shift"}
                                      style={{
                                        position: "absolute",
                                        top: insetFromVisibleCellTop(4),
                                        right: "4px",
                                        bottom: "4px",
                                        left: insetFromVisibleCellLeft(4),
                                        background:
                                          publishDeletedAbsenceTypeId != null
                                            ? tintStripeCss(
                                                "var(--dg-color-danger-bg)",
                                                "var(--dg-color-danger-dark)",
                                              )
                                            : isGivenAway
                                              ? "var(--dg-color-bg-secondary)"
                                              : "var(--dg-color-danger-bg)",
                                        border: isDraftDelete
                                          ? "2px dashed var(--dg-color-danger-dark)"
                                          : `1px solid ${isGivenAway ? "var(--dg-color-border)" : "var(--dg-color-danger-border)"}`,
                                        borderRadius: "var(--dg-radius-md)",
                                        ...(isDraftDelete
                                          ? {}
                                          : {
                                              boxShadow: getPublishDiffRing(
                                                isGivenAway ? "given" : "deleted",
                                                deletedInk,
                                              ),
                                            }),
                                        display: "flex",
                                        flexDirection: "column",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        color: deletedInk,
                                        overflow: "visible",
                                      }}
                                    >
                                      <GridDiffBadge
                                        badge={{
                                          source: isDraftDelete ? "draft" : "publish",
                                          kind: isGivenAway ? "given" : "deleted",
                                          text: "Removed",
                                          label:
                                            !isDraftDelete && approvalOutcome
                                              ? approvalOutcome.label
                                              : undefined,
                                          tooltip: deletedTooltip,
                                          topOffset: 0,
                                          leftOffset: 4,
                                          overlapPillEdge: true,
                                          showChangeTooltip: !showShiftDetailHoverCards,
                                        }}
                                      />
                                      {deletedCrossFocusArea && (
                                        <span
                                          data-area-wing=""
                                          style={{
                                            position: "absolute",
                                            top: 0,
                                            bottom: 0,
                                            left: 0,
                                            display: "flex",
                                            writingMode: "vertical-rl",
                                            textOrientation: "upright",
                                            whiteSpace: "nowrap",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            fontSize: "var(--dg-fs-footnote)",
                                            fontWeight: 600,
                                            lineHeight: 1,
                                            background: deletedCrossFocusPalette.background,
                                            color: deletedCrossFocusPalette.color,
                                            borderRadius: `${deletedCrossFocusWingRadius}px 0 0 ${deletedCrossFocusWingRadius}px`,
                                            padding: "0 2px",
                                            letterSpacing: "-0.2em",
                                            pointerEvents: "none",
                                          }}
                                        >
                                          {getFocusAreaInitials(deletedCrossFocusArea.name)}
                                        </span>
                                      )}
                                      {deletedWasMentored && (
                                        <MentoredShiftBadge
                                          rightInset={cornerLockClearance || undefined}
                                        />
                                      )}
                                      <span
                                        data-pill-fit=""
                                        style={{
                                          ...gridFitLine("var(--dg-fs-title)"),
                                          fontWeight: 600,
                                          lineHeight: 1,
                                          textDecoration: "line-through",
                                        }}
                                      >
                                        {deletedLabel}
                                      </span>
                                      {/* Deleting the shift does not delete the
                                        cell's notes — they outlive the draft and
                                        come back the moment it publishes. This
                                        branch used to drop them, so a note went
                                        invisible for exactly as long as the
                                        delete sat unpublished. */}
                                      <NoteDots
                                        marks={noteMarks}
                                        indicatorTypes={indicatorTypes}
                                        rimColor="var(--dg-color-danger-dark)"
                                        isDark={isDarkTheme}
                                        corner
                                      />
                                    </div>
                                  );
                                  // The day's shifts read crossed out and tagged, as on a day
                                  // that keeps another; the plain label is for hidden details.
                                  const deletedGhosts =
                                    changeTagsForCell(emp.id, date, currentAbsenceTypeId)
                                      ?.removed ?? [];
                                  const deletedHoverEntries: ShiftDetailEntry[] =
                                    deletedGhosts.length > 0
                                      ? removedHoverEntries(deletedGhosts, (ghost) =>
                                          deletedSegments.some(
                                            (segment) =>
                                              (segment.isMentored ?? false) &&
                                              buildShiftJobPairKey(
                                                segment.shiftId,
                                                segment.jobId,
                                              ) === ghost.pairKey,
                                          ),
                                        )
                                      : [
                                          {
                                            label: deletedLabel,
                                            jobName: null,
                                            focusAreaName: deletedCrossFocusArea?.name ?? null,
                                            timeLabel: null,
                                            isCustomTime: false,
                                            isMentored: deletedWasMentored,
                                          },
                                        ];
                                  const deletedShiftContent = (
                                    <ShiftDetailHoverCard
                                      enabled={showShiftDetailHoverCards}
                                      employeeName={getEmployeeDisplayName(emp)}
                                      person={emp}
                                      isViewer={isCurrentUser}
                                      date={date}
                                      entries={deletedHoverEntries}
                                      indicators={hoverIndicatorNames}
                                      request={null}
                                      status={null}
                                      changeDetails={
                                        deletedGhosts.length > 0
                                          ? []
                                          : [deletedTooltip ?? `Removed ${deletedLabel}.`]
                                      }
                                      publicationLabel={publicationLabel}
                                      correctionLabel={correctionLabel}
                                      correctionChange={correctionChange}
                                      correctionNotes={correctionNotes}
                                    >
                                      {deletedPill}
                                    </ShiftDetailHoverCard>
                                  );
                                  return (
                                    <>
                                      {deletedShiftContent}
                                      {shouldShowAuthorName && auditName && (
                                        <AuthorBadge
                                          name={auditName}
                                          leftInset={5 + leadingDividerInset}
                                          rightInset={
                                            noteMarks.length > 0
                                              ? 4 +
                                                1 +
                                                NOTE_LANE_INSET +
                                                noteMarksWidth(noteMarks.length) +
                                                3
                                              : 5
                                          }
                                          bottomInset={5}
                                        />
                                      )}
                                    </>
                                  );
                                })()
                              ) : wouldGetLabel &&
                                activeRequest &&
                                activeRequestLabel &&
                                !showShiftDetailHoverCards ? (
                                // With the cards off the outline still says what it is; the
                                // card's own plain hint would read "Nothing scheduled".
                                <Hint
                                  content={requestWouldGetHint(
                                    wouldGetNames,
                                    activeRequestLabel,
                                  ).map(hint)}
                                >
                                  <div style={{ position: "absolute", inset: 0 }}>
                                    <RequestWouldGetOutline
                                      label={wouldGetLabel}
                                      waitingOn={activeRequest.waitingOn}
                                      hint={activeRequestLabel}
                                    />
                                  </div>
                                </Hint>
                              ) : wouldGetLabel && activeRequest && activeRequestLabel ? (
                                <ShiftDetailHoverCard
                                  enabled={showShiftDetailHoverCards}
                                  employeeName={getEmployeeDisplayName(emp)}
                                  person={emp}
                                  isViewer={isCurrentUser}
                                  date={date}
                                  entries={[
                                    {
                                      label: "Nothing scheduled",
                                      jobName: null,
                                      focusAreaName: null,
                                      timeLabel: null,
                                      isCustomTime: false,
                                      isMentored: false,
                                    },
                                  ]}
                                  indicators={[]}
                                  request={activeRequest}
                                  status={null}
                                  changeDetails={[]}
                                  publicationLabel={null}
                                >
                                  <div style={{ position: "absolute", inset: 0 }}>
                                    <RequestWouldGetOutline
                                      label={wouldGetLabel}
                                      waitingOn={activeRequest.waitingOn}
                                      hint={activeRequestLabel}
                                    />
                                  </div>
                                </ShiftDetailHoverCard>
                              ) : (
                                <div
                                  style={{
                                    display: "flex",
                                    flexDirection: "column",
                                    alignItems: "center",
                                    gap: 2,
                                  }}
                                >
                                  {shiftLabel === "OFF" && (
                                    <span
                                      style={{
                                        fontSize: "var(--dg-fs-micro)",
                                        fontWeight: 600,
                                        color: "var(--dg-color-text-faint)",
                                        letterSpacing: "0.06em",
                                        userSelect: "none",
                                      }}
                                    >
                                      OFF
                                    </span>
                                  )}
                                  <NoteDots
                                    marks={noteMarks}
                                    indicatorTypes={indicatorTypes}
                                    isDark={isDarkTheme}
                                    style={{ alignSelf: "stretch", justifyContent: "center" }}
                                  />
                                </div>
                              )}
                              {cellEditor && (
                                <MaybeHint
                                  content={`Being edited by ${cellEditor.userName}`}
                                  side="top"
                                >
                                  <span
                                    style={{
                                      ...getAvatarTypography(20),
                                      position: "absolute",
                                      top: 2,
                                      right: 2,
                                      width: 20,
                                      height: 20,
                                      boxSizing: "border-box",
                                      borderRadius: "50%",
                                      // The person's own chip, the same one the
                                      // roster and the people table draw, so the
                                      // marker reads as the same someone.
                                      background: cellEditorTone?.background,
                                      color: cellEditorTone?.textColor,
                                      // Two initials at the badge size run wider
                                      // than this 20px circle, so the marker
                                      // sizes its own text off the ring instead.
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      // Takes the pointer so its hint opens; it sits in the
                                      // corner strip the pills leave clear, and a click
                                      // still reaches the cell it belongs to.
                                      zIndex: 2,
                                    }}
                                  >
                                    {getAvatarInitials(cellEditor.userName)}
                                  </span>
                                </MaybeHint>
                              )}
                            </div>
                            <div className="dg-grid-cell__chrome" aria-hidden="true" />
                          </DroppableCell>
                        );
                      });
                    })()}
                  </StaffRow>
                </Fragment>
              );
            })}
            {renderedEmployees.length < employees.length && (
              <div
                aria-hidden="true"
                data-rows-pending
                style={{
                  gridColumn: "1 / -1",
                  height: (employees.length - renderedEmployees.length) * ESTIMATED_ROW_PX,
                }}
              />
            )}

            {hasAnyTotals &&
              totalRows.map((row, rowIndex) => {
                const isLastRow = rowIndex === totalRows.length - 1;
                return (
                  <div
                    key={`total-row-${row.categoryId}`}
                    className="dg-row-enter"
                    data-tally-row={`category-${row.categoryId}`}
                    style={{
                      ...rowGrid,
                      borderTop: rowIndex === 0 ? "1px solid var(--dg-color-border)" : undefined,
                      background: "var(--dg-color-surface)",
                    }}
                  >
                    <div
                      data-tally-label={row.label}
                      style={{
                        position: "sticky",
                        left: 0,
                        zIndex: 10,
                        background: "var(--dg-color-surface)",
                        padding: "6px 14px",
                        fontSize: "var(--dg-fs-badge)",
                        fontWeight: 700,
                        color: "var(--dg-color-text-muted)",
                        letterSpacing: "0.04em",
                        display: "flex",
                        alignItems: "center",
                        // A real border-bottom on a position:sticky element
                        // gets clipped by Chromium at fractional browser
                        // zoom; drawn as a background image instead, same
                        // as the header's Staff cell above.
                        ...(isLastRow
                          ? {}
                          : {
                              backgroundImage:
                                "linear-gradient(var(--dg-color-border-light), var(--dg-color-border-light))",
                              backgroundPosition: "0 100%",
                              backgroundRepeat: "no-repeat",
                              backgroundSize: "100% 1px",
                            }),
                        boxShadow: joinBoxShadows(
                          "1px 0 0 0 var(--dg-color-border-light)",
                          "2px 0 4px rgba(0,0,0,0.02)",
                        ),
                      }}
                    >
                      <MaybeHint content={row.label} side="top">
                        <span
                          style={{
                            whiteSpace: "nowrap",
                            minWidth: 0,
                            overflowX: "clip",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {row.label}
                        </span>
                      </MaybeHint>
                    </div>
                    {weekDates.map((date, index) => {
                      const count = row.counts[index] ?? 0;
                      const required = categoryRequirementsByDay[index]?.[row.categoryId] ?? 0;
                      const hasRequirement = required > 0;
                      const isMet = count >= required;
                      // A need can differ by day, so the same count may be short on only one of them.
                      const displayValue = !isMet
                        ? `${count}/${required}`
                        : count > 0
                          ? String(count)
                          : "-";
                      const hintContent = hasRequirement
                        ? `${row.label}: ${count}/${required}`
                        : count > 0
                          ? `${row.label}: ${count}`
                          : undefined;
                      return (
                        <div
                          key={`${row.label}-${date.toISOString()}`}
                          className="dg-grid-slot dg-grid-slot--tally dg-tabular-nums"
                          data-tally-count={`${row.categoryId}-${index}`}
                          data-tally-status={
                            hasRequirement ? (isMet ? "covered" : "short") : "none"
                          }
                          data-leading-divider={
                            index === 0 ? "none" : isSplitDayDivider(index) ? "split" : "light"
                          }
                          data-week-split-start={isSplitDayDivider(index) ? "true" : undefined}
                          data-bottom-divider={isLastRow ? undefined : "light"}
                          style={{
                            position: "relative",
                            textAlign: "center",
                            padding: "8px 6px",
                            fontSize: "var(--dg-fs-badge)",
                            lineHeight: 1.4,
                            color: hasRequirement
                              ? isMet
                                ? "var(--dg-color-success-text)"
                                : "var(--dg-color-danger-dark)"
                              : "var(--dg-color-text-muted)",
                            background: hasRequirement
                              ? isMet
                                ? "rgba(22, 163, 74, 0.12)"
                                : "rgba(220, 38, 38, 0.12)"
                              : "var(--dg-color-surface)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontWeight: 600,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          <div className="dg-grid-slot__chrome" aria-hidden="true" />
                          {hintContent ? (
                            <MaybeHint content={hintContent} side="top">
                              <span>{displayValue}</span>
                            </MaybeHint>
                          ) : (
                            displayValue
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            <ActiveCellOutline
              sectionId={sectionId}
              gridRef={gridRef}
              remeasureKey={`${fitToContainer ? 1 : 0}|${colWidth}|${nameColWidth}|${shiftDisplayMode}|${weekDates.map((d) => d.getTime()).join(",")}|${employees.length}|${renderedRows ?? ""}`}
            />
          </div>
        </div>
      </div>
    </div>
  );
}, sectionBlockPropsAreEqual);

const LegacyScheduleGrid = memo(function LegacyScheduleGrid({
  expectedWidth,
  filteredEmployees,
  allEmployees,
  week1,
  week2,
  spanWeeks,
  shiftForKey,
  assignmentIdsForKey,
  segmentsForKey,
  publishedSegmentsForKey,
  getShiftStyle,
  handleCellClick,
  todayKey,
  timeZone = null,
  awayRanges,
  corrections,
  dayOffAbsenceTypeId = null,
  highlightEmpIds,
  highlightScrollKey,
  changesScrollKey,
  focusAreas,
  departments,
  assignments,
  historicalAssignments = [],
  shiftCategories,
  jobs = [],
  indicatorTypes = [],
  isCellInteractive = true,
  canDragShifts,
  noteMarksForKey,
  activeFocusArea = null,
  certifications = [],
  orgRoles = [],
  getCustomShiftTimes,
  getPublishedCustomShiftTimes,
  draftKindForKey,
  showPublishDiffOverlay,
  unpublishedDateKeys,
  publishStateRuns,
  publishedLabelForKey,
  publishedAssignmentIdsForKey,
  publishedAbsenceTypeIdForKey,
  publishedCellStateForKey,
  restOfDayAbsenceTypeIdForKey,
  restOfDayAbsenceLayoutForKey,
  publishedRestOfDayAbsenceTypeIdForKey,
  publishDiffForKey,
  publishedMetadataForKey,
  requestResultForShift,
  departedShiftsFor,
  firstPublishedForKey,
  cellEditors,
  avatarColorByUserId,
  createdByNameForKey,
  onCellHover,
  onCellContextMenu,
  onCellFocus,
  coverageRequirements,
  absenceTypeMap,
  absenceTypeIdForKey,
  activeRequestForKey,
  canOpenCell,
  shiftDisplayMode = "code",
  useCompactRoleCertificationLabels = false,
  showShiftDetailHoverCards = true,
  resolvePublisherName,
  openShifts,
  onClaimOpenShift,
  onAddOpenShift,
  bulkDeleteMode = false,
  bulkSelectedCellKeys,
  bulkSelectableCellKeys,
  onToggleBulkDeleteCell,
}: LegacyScheduleGridProps) {
  const departmentSections = useMemo(() => {
    // Get scheduled departments, sorted
    const scheduledDepts = departments
      .filter((d) => d.type === "scheduled")
      .sort((a, b) => a.sortOrder - b.sortOrder);

    // Group focus areas by department
    const result = scheduledDepts.map((dept) => ({
      department: dept,
      focusAreas: focusAreas
        .filter((fa) => fa.departmentId === dept.id)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    }));

    // Handle orphaned focus areas (no department)
    const orphaned = focusAreas.filter((fa) => !fa.departmentId);
    if (orphaned.length > 0) {
      result.push({
        department: {
          id: -1,
          orgId: "",
          name: "Ungrouped",
          abbr: "",
          type: "scheduled" as const,
          sortOrder: 999,
        },
        focusAreas: orphaned.sort((a, b) => a.sortOrder - b.sortOrder),
      });
    }

    // If activeFocusArea is set, filter to only the selected focus area
    if (activeFocusArea != null) {
      return result
        .map(({ department, focusAreas: fas }) => ({
          department,
          focusAreas: fas.filter((fa) => fa.id === activeFocusArea),
        }))
        .filter(({ focusAreas: fas }) => fas.length > 0);
    }

    return result;
  }, [departments, focusAreas, activeFocusArea]);

  // Flat list of all visible FA names (for exclusiveCodeIdsPerSection compatibility)
  const sections = useMemo(
    () => departmentSections.flatMap(({ focusAreas: fas }) => fas.map((fa) => fa.name)),
    [departmentSections],
  );

  const allDates = useMemo(
    () => (spanWeeks === 2 ? [...week1, ...week2] : week1),
    [spanWeeks, week1, week2],
  );

  const containerRef = useRef<HTMLDivElement>(null);
  // Null until known. The column widths depend on it, and rendering every
  // section at a guessed width only to render them all again once it is known
  // doubled the work before the grid first showed. The page passes the width
  // it will give, which lets the grid draw with the page rather than after it.
  const [containerWidth, setContainerWidth] = useState<number | null>(expectedWidth ?? null);
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    setContainerWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      setContainerWidth(entries[0].contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Build a name→id map for fast focus area lookups
  const focusAreaIdByName = useMemo(
    () => Object.fromEntries(focusAreas.map((w) => [w.name, w.id])),
    [focusAreas],
  );

  const assignmentLookupById = useMemo(() => {
    const map = new Map<number, AssignmentDefinition>();
    for (const assignment of historicalAssignments) {
      map.set(assignment.id, assignment);
    }
    for (const assignment of assignments) {
      map.set(assignment.id, assignment);
    }
    return map;
  }, [historicalAssignments, assignments]);

  // For each section, compute which shift code IDs belong to it
  const exclusiveCodeIdsPerSection = useMemo(() => {
    return Object.fromEntries(
      sections.map((section) => {
        const focusAreaId = focusAreaIdByName[section];
        const ids = new Set(
          assignments
            .filter((st) => focusAreaId != null && st.focusAreaId === focusAreaId)
            .map((st) => st.id),
        );
        return [section, ids];
      }),
    );
  }, [sections, assignments, focusAreaIdByName]);

  const openShiftSectionIds = useMemo(
    () => new Set((openShifts ?? []).map((shift) => shift.focusAreaId)),
    [openShifts],
  );

  // Keep sections visible when they have employee rows or open shifts to claim.
  const sectionHasVisibleContent = useCallback(
    (section: string) => {
      const sectionId = focusAreaIdByName[section];
      if (sectionId != null && openShiftSectionIds.has(sectionId)) {
        return true;
      }

      const exclusiveCodeIds = exclusiveCodeIdsPerSection[section] ?? new Set<number>();
      const rawHomeEmps = filteredEmployees.filter(
        (e) => sectionId != null && e.focusAreaIds.includes(sectionId),
      );
      const homeEmps = isCellInteractive
        ? rawHomeEmps
        : rawHomeEmps.filter((emp) =>
            allDates.some((date) => {
              const codeIds = assignmentIdsForKey?.(emp.id, date) ?? [];
              return codeIds.some(
                (id) =>
                  exclusiveCodeIds.has(id) || assignmentLookupById.get(id)?.focusAreaId === null,
              );
            }),
          );
      const guestEmps = allEmployees.filter(
        (e) =>
          e.focusAreaIds.length > 0 &&
          (sectionId == null || !e.focusAreaIds.includes(sectionId)) &&
          allDates.some((date) => {
            const codeIds = assignmentIdsForKey?.(e.id, date) ?? [];
            return codeIds.some((id) => exclusiveCodeIds.has(id));
          }),
      );
      return homeEmps.length > 0 || guestEmps.length > 0;
    },
    [
      exclusiveCodeIdsPerSection,
      focusAreaIdByName,
      openShiftSectionIds,
      filteredEmployees,
      allEmployees,
      isCellInteractive,
      allDates,
      assignmentIdsForKey,
      assignmentLookupById,
    ],
  );

  // Filter department sections to only those with visible FAs
  const renderedDepartmentSections = useMemo(
    () =>
      departmentSections
        .map(({ department, focusAreas: fas }) => ({
          department,
          focusAreas: fas.filter((fa) => sectionHasVisibleContent(fa.name)),
        }))
        .filter(({ focusAreas: fas }) => fas.length > 0),
    [departmentSections, sectionHasVisibleContent],
  );

  // Derived once per input change rather than inline in render, so a page
  // re-render that leaves rows untouched (opening a panel, moving the active
  // cell) hands every SectionBlock the same props and its memo holds.
  const sectionRenderData = useMemo(() => {
    const map = new Map<
      number,
      {
        sectionId: number;
        exclusiveCodeIds: Set<number>;
        employees: Employee[];
        awayAllPeriod: ReadonlyMap<string, string>;
        openShifts: GridOpenShift[] | undefined;
      }
    >();
    for (const { focusAreas: deptFAs } of renderedDepartmentSections) {
      for (const fa of deptFAs) {
        const sectionId = focusAreaIdByName[fa.name] ?? fa.id;
        const exclusiveCodeIds = exclusiveCodeIdsPerSection[fa.name] ?? EMPTY_ID_SET;
        const rawHomeEmps = filteredEmployees.filter(
          (e) => sectionId != null && e.focusAreaIds.includes(sectionId),
        );
        const homeEmps = isCellInteractive
          ? rawHomeEmps
          : rawHomeEmps.filter((emp) =>
              allDates.some((date) => {
                const codeIds = assignmentIdsForKey?.(emp.id, date) ?? [];
                return codeIds.some(
                  (id) =>
                    exclusiveCodeIds.has(id) ||
                    assignments.find((sc) => sc.id === id)?.focusAreaId === null,
                );
              }),
            );
        const guestEmps = allEmployees.filter(
          (e) =>
            e.focusAreaIds.length > 0 &&
            (sectionId == null || !e.focusAreaIds.includes(sectionId)) &&
            allDates.some((date) => {
              const codeIds = assignmentIdsForKey?.(e.id, date) ?? [];
              return codeIds.some((id) => exclusiveCodeIds.has(id));
            }),
        );
        // Anyone away for the whole period sits last, under a group row (item 54).
        const ordered = orderAwayAllPeriod([...homeEmps, ...guestEmps], {
          dates: allDates,
          awayRanges,
          absenceTypeIdForKey,
          assignmentIdsForKey,
          dayOffAbsenceTypeId,
          absenceName: (id) => absenceTypeMap?.get(id)?.name || "Absence",
        });
        map.set(fa.id, {
          sectionId,
          exclusiveCodeIds,
          employees: ordered.employees,
          awayAllPeriod: ordered.awayAllPeriod,
          openShifts: openShifts?.filter((os) => sectionId != null && os.focusAreaId === sectionId),
        });
      }
    }
    return map;
  }, [
    renderedDepartmentSections,
    focusAreaIdByName,
    exclusiveCodeIdsPerSection,
    filteredEmployees,
    allEmployees,
    isCellInteractive,
    allDates,
    assignmentIdsForKey,
    assignments,
    openShifts,
    awayRanges,
    absenceTypeIdForKey,
    dayOffAbsenceTypeId,
    absenceTypeMap,
  ]);

  const hasOpenShifts = (openShifts?.length ?? 0) > 0;
  // Everyone the grid can show, not just the current filter, so the column doesn't jump.
  const staffColumnWidth = useStaffColumnWidth(
    allEmployees.map((emp) => ({
      name: getEmployeeDisplayName(emp),
      detail: getRoleAbbrs(emp.roleIds, orgRoles, true).join(", "),
      designation: getCertAbbr(emp.certificationId, certifications, true) || null,
    })),
    { name: [600, 14], detail: [400, 12], designation: [400, 12] },
    {
      // Padding (12 + 12), the 24px avatar and its 8px gap, and a little slack for borders.
      chrome: 60,
      designationGap: 8,
      // The suspended mark and its gap beside the name.
      nameExtra: 18,
      ...staffColumnLimits((containerWidth ?? 0) > 0 && (containerWidth ?? 0) < 640),
    },
  );
  const gridLayout = getScheduleGridLayout({
    spanWeeks,
    shiftDisplayMode,
    containerWidth: containerWidth ?? 0,
    hasOpenShifts,
    hasStackedCellContent: false,
    staffColumnWidth,
  });
  const { nameColWidth, colWidth, fitToContainer } = gridLayout;
  const dayColumnWidth = Math.max(
    colWidth,
    Math.floor(((containerWidth ?? 0) - nameColWidth) / (spanWeeks * 7)),
  );
  const hasAnySections = renderedDepartmentSections.length > 0;
  const hasHighlightedSearch = (highlightEmpIds?.size ?? 0) > 0;

  const sectionIndexById = useMemo(() => {
    const order = new Map<number, number>();
    for (const { focusAreas: deptFAs } of renderedDepartmentSections) {
      for (const fa of deptFAs) {
        if (sectionRenderData.has(fa.id)) order.set(fa.id, order.size);
      }
    }
    return order;
  }, [renderedDepartmentSections, sectionRenderData]);

  // The first render mounts what fills the screen. The rest mounts after the
  // first paint, a few rows a step, each when the main thread is next idle:
  // mounting every cell at once held it for seconds on a slow machine before
  // the grid showed, and a whole section at once is still a visible pause. Not transitions:
  // the updates still landing then would restart one over and over, redoing
  // its work. Nothing mounted is ever unmounted again.
  const [gridMount, setGridMount] = useState<GridMount>(() =>
    typeof window === "undefined"
      ? "all"
      : initialGridMount(
          [...sectionIndexById.keys()].map(
            (id) => sectionRenderData.get(id)?.employees.length ?? 0,
          ),
          window.innerHeight,
          ESTIMATED_SECTION_CHROME_PX,
          ESTIMATED_ROW_PX,
        ),
  );
  // A search scrolls to its first match, wherever that is.
  if (hasHighlightedSearch && gridMount !== "all") setGridMount("all");
  const sectionRowCounts = [...sectionIndexById.keys()].map(
    (id) => sectionRenderData.get(id)?.employees.length ?? 0,
  );
  const sectionRowCountsRef = useLatestRef(sectionRowCounts);
  useEffect(() => {
    if (gridMount === "all" || containerWidth === null) return;
    return whenIdle(() =>
      setGridMount((mount) => nextGridMount(mount, sectionRowCountsRef.current, ROWS_PER_STEP)),
    );
  }, [gridMount, containerWidth, sectionRowCountsRef]);

  // Highlight changes brings its first marked cell into view once the
  // highlighted days have loaded. A key that marks nothing stops waiting
  // after a few seconds, so a later edit never scrolls the page on its own.
  const [scrolledChangesKey, setScrolledChangesKey] = useState<string | undefined>();
  // Turning the highlight off forgets the scroll, so turning it on scrolls again.
  if (!changesScrollKey && scrolledChangesKey !== undefined) setScrolledChangesKey(undefined);
  const changesScrollPending = !!changesScrollKey && scrolledChangesKey !== changesScrollKey;
  if (changesScrollPending && gridMount !== "all") setGridMount("all");
  useEffect(() => {
    if (!changesScrollKey) return;
    const timer = window.setTimeout(
      () => setScrolledChangesKey(changesScrollKey),
      CHANGES_SCROLL_WAIT_MS,
    );
    return () => window.clearTimeout(timer);
  }, [changesScrollKey]);
  useEffect(() => {
    if (!changesScrollPending) return;
    const firstMarkedCell = containerRef.current?.querySelector<HTMLElement>(
      '[data-change-mark="true"]',
    );
    if (!firstMarkedCell) return;
    setScrolledChangesKey(changesScrollKey);
    scrollGridTargetIntoView(firstMarkedCell, { centerOnlyWhenHidden: true });
  });

  useEffect(() => {
    if (!highlightScrollKey || !hasHighlightedSearch) return;

    const frame = window.requestAnimationFrame(() => {
      const firstHighlightedRow = containerRef.current?.querySelector<HTMLElement>(
        '[data-search-highlight="true"]',
      );
      if (firstHighlightedRow) scrollGridTargetIntoView(firstHighlightedRow);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [highlightScrollKey, hasHighlightedSearch]);

  return (
    <div
      ref={containerRef}
      data-shift-display={shiftDisplayMode}
      data-grid-fit={fitToContainer ? "true" : "false"}
      style={
        {
          width: "100%",
          maxWidth: "100%",
          position: "relative",
          "--dg-grid-name-col-current": `${nameColWidth}px`,
          "--dg-grid-col-min-current": `${colWidth}px`,
        } as React.CSSProperties
      }
    >
      {!hasAnySections ? (
        <EmptyState
          icon={<Users size={24} />}
          title={
            allEmployees.length === 0
              ? "No staff added yet"
              : filteredEmployees.length === 0
                ? "No matching staff"
                : isCellInteractive && !canOpenCell
                  ? "Nobody assigned here yet"
                  : "No published shifts for this period"
          }
          description={
            allEmployees.length === 0
              ? "Add people on the People page to start building the schedule."
              : filteredEmployees.length === 0
                ? "Clear the search or filters to see everyone."
                : isCellInteractive && !canOpenCell
                  ? "Assign people here from the People page."
                  : undefined
          }
          style={{ marginTop: 34 }}
        />
      ) : containerWidth === null ? (
        // Stands in for one commit, before the first paint, while the width is
        // measured. Roughly the grid's height, so a page that will scroll
        // already shows its scrollbar and the width read is the final one.
        <div aria-hidden="true" style={{ height: estimateGridHeight(sectionRenderData) }} />
      ) : (
        <>
          {/* Flat FA sections — departments provide ordering but don't appear visually */}
          {renderedDepartmentSections.map(({ department: dept, focusAreas: deptFAs }) => (
            <div key={dept.id}>
              {deptFAs.map((fa) => {
                const section = sectionRenderData.get(fa.id);
                if (!section) return null;
                const {
                  sectionId,
                  exclusiveCodeIds,
                  employees: sectionEmps,
                  awayAllPeriod: sectionAwayAllPeriod,
                  openShifts: sectionOpenShifts,
                } = section;
                const sectionName = fa.name;
                const mount = sectionMount(gridMount, sectionIndexById.get(fa.id) ?? 0);
                if (mount === "pending") {
                  return (
                    <div
                      key={fa.id}
                      aria-hidden="true"
                      data-section-pending
                      style={{
                        height: ESTIMATED_SECTION_CHROME_PX + sectionEmps.length * ESTIMATED_ROW_PX,
                      }}
                    />
                  );
                }

                return (
                  <SectionBlock
                    key={fa.id}
                    dayOffAbsenceTypeId={dayOffAbsenceTypeId}
                    sectionId={sectionId}
                    sectionName={sectionName}
                    exclusiveCodeIds={exclusiveCodeIds}
                    employees={sectionEmps}
                    awayAllPeriod={sectionAwayAllPeriod}
                    renderedRows={mount === "full" ? undefined : mount.rows}
                    weekDates={allDates}
                    todayKey={todayKey}
                    timeZone={timeZone}
                    awayRanges={awayRanges}
                    corrections={corrections}
                    shiftForKey={shiftForKey}
                    assignmentIdsForKey={assignmentIdsForKey}
                    segmentsForKey={segmentsForKey}
                    publishedSegmentsForKey={publishedSegmentsForKey}
                    getShiftStyle={getShiftStyle}
                    handleCellClick={handleCellClick}
                    nameColWidth={nameColWidth}
                    colWidth={colWidth}
                    dayColumnWidth={dayColumnWidth}
                    fitToContainer={fitToContainer}
                    highlightEmpIds={highlightEmpIds}
                    focusAreas={focusAreas}
                    assignments={assignments}
                    historicalAssignments={historicalAssignments}
                    shiftCategories={shiftCategories}
                    jobs={jobs}
                    indicatorTypes={indicatorTypes}
                    isCellInteractive={isCellInteractive}
                    canDragShifts={canDragShifts ?? isCellInteractive}
                    noteMarksForKey={noteMarksForKey}
                    getCustomShiftTimes={getCustomShiftTimes}
                    getPublishedCustomShiftTimes={getPublishedCustomShiftTimes}
                    draftKindForKey={draftKindForKey}
                    showPublishDiffOverlay={showPublishDiffOverlay}
                    unpublishedDateKeys={unpublishedDateKeys}
                    publishStateRuns={publishStateRuns}
                    publishedLabelForKey={publishedLabelForKey}
                    publishedAssignmentIdsForKey={publishedAssignmentIdsForKey}
                    publishedAbsenceTypeIdForKey={publishedAbsenceTypeIdForKey}
                    publishedCellStateForKey={publishedCellStateForKey}
                    restOfDayAbsenceTypeIdForKey={restOfDayAbsenceTypeIdForKey}
                    restOfDayAbsenceLayoutForKey={restOfDayAbsenceLayoutForKey}
                    publishedRestOfDayAbsenceTypeIdForKey={publishedRestOfDayAbsenceTypeIdForKey}
                    publishDiffForKey={publishDiffForKey}
                    publishedMetadataForKey={publishedMetadataForKey}
                    requestResultForShift={requestResultForShift}
                    departedShiftsFor={departedShiftsFor}
                    firstPublishedForKey={firstPublishedForKey}
                    certifications={certifications}
                    orgRoles={orgRoles}
                    cellEditors={cellEditors}
                    avatarColorByUserId={avatarColorByUserId}
                    createdByNameForKey={createdByNameForKey}
                    onCellHover={onCellHover}
                    onCellContextMenu={onCellContextMenu}
                    onCellFocus={onCellFocus}
                    coverageRequirements={coverageRequirements}
                    absenceTypeMap={absenceTypeMap}
                    absenceTypeIdForKey={absenceTypeIdForKey}
                    activeRequestForKey={activeRequestForKey}
                    canOpenCell={canOpenCell}
                    shiftDisplayMode={shiftDisplayMode}
                    useCompactRoleCertificationLabels={useCompactRoleCertificationLabels}
                    showShiftDetailHoverCards={showShiftDetailHoverCards}
                    resolvePublisherName={resolvePublisherName}
                    openShifts={sectionOpenShifts}
                    onClaimOpenShift={onClaimOpenShift}
                    onAddOpenShift={onAddOpenShift}
                    bulkDeleteMode={bulkDeleteMode}
                    bulkSelectedCellKeys={bulkSelectedCellKeys}
                    bulkSelectableCellKeys={bulkSelectableCellKeys}
                    onToggleBulkDeleteCell={onToggleBulkDeleteCell}
                  />
                );
              })}
            </div>
          ))}
        </>
      )}
    </div>
  );
});

export interface ScheduleGridProps {
  model: ScheduleGridModel;
  interactionState: ScheduleGridInteractionState;
  handlers: ScheduleGridHandlers;
  /** The width the page will give the grid, so its first render needs no measuring. */
  expectedWidth?: number;
}

const ScheduleGrid = memo(function ScheduleGrid({
  model,
  interactionState,
  handlers,
  expectedWidth,
}: ScheduleGridProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
    // Enter opens a shift, so only Space picks one up.
    useSensor(KeyboardSensor, {
      keyboardCodes: {
        start: ["Space"],
        cancel: ["Escape"],
        end: ["Space", "Enter", "Tab"],
      },
    }),
  );
  const [activeDrag, setActiveDrag] = useState<ShiftDragData | null>(null);
  const activeDragModeRef = useRef<"move" | "copy">("move");
  const [dropPreview, setDropPreview] = useState<ScheduleGridDropPreview | null>(null);
  const [glidesBack, setGlidesBack] = useState(false);
  const focusedCellIdRef = useRef<GridCellId | null>(null);
  const hoveredCellIdRef = useRef<GridCellId | null>(null);

  const sectionIdByName = useMemo(
    () => new Map(model.focusAreas.map((focusArea) => [focusArea.name, focusArea.id])),
    [model.focusAreas],
  );

  // Sections keep these for as long as their cells read the same, so they stay
  // the same functions and read the latest handlers when called.
  const handlersRef = useLatestRef(handlers);
  const sectionIdByNameRef = useLatestRef(sectionIdByName);

  const handleLegacyCellClick = useCallback<LegacyScheduleGridProps["handleCellClick"]>(
    (emp, date, focusAreaName, trigger = "click") => {
      const fallbackSectionId = emp.focusAreaIds[0] ?? null;
      const sectionId =
        (focusAreaName ? sectionIdByNameRef.current.get(focusAreaName) : null) ?? fallbackSectionId;
      if (sectionId == null) return;
      const cellId = {
        empId: emp.id,
        dateKey: formatDateKey(date),
        sectionId,
      };
      handlersRef.current.onActivateCell({
        cellId,
        emp,
        date,
        trigger,
      });
    },
    [handlersRef, sectionIdByNameRef],
  );

  const handleLegacyContextMenu = useCallback<
    NonNullable<LegacyScheduleGridProps["onCellContextMenu"]>
  >(
    (event, anchorEl, cellId, emp, date) => {
      handlersRef.current.onOpenCellMenu?.({
        event,
        anchorEl,
        cellId,
        emp,
        date,
        trigger: event.type === "contextmenu" ? "contextmenu" : "keyboard",
      });
    },
    [handlersRef],
  );

  const handleClaimOpenShift = useCallback(
    (openShift: GridOpenShift) => handlersRef.current.onClaimOpenShift?.(openShift),
    [handlersRef],
  );

  const handleAddOpenShift = useCallback(
    (focusAreaId: number, dateKey: string) =>
      handlersRef.current.onAddOpenShift?.(focusAreaId, dateKey),
    [handlersRef],
  );

  const handleToggleBulkDeleteCell = useCallback(
    (cellId: GridCellId) => handlersRef.current.onToggleBulkDeleteCell?.(cellId),
    [handlersRef],
  );

  const handleCellFocus = useCallback((cellId: GridCellId) => {
    focusedCellIdRef.current = cellId;
  }, []);

  const handleCellHover = useCallback((cellId: GridCellId) => {
    hoveredCellIdRef.current = cellId;
  }, []);

  const resolveKeyboardTarget = useCallback(() => {
    return (
      interactionState.contextMenuCellId ?? focusedCellIdRef.current ?? hoveredCellIdRef.current
    );
  }, [interactionState.contextMenuCellId]);
  const activeCellId = interactionState.activeCellId;
  const bulkDeleteMode = !!interactionState.bulkDeleteMode;

  useEffect(() => {
    if (bulkDeleteMode || (!handlers.onCopyCell && !handlers.onPasteCell)) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;

      const targetCell = resolveKeyboardTarget();
      if (!targetCell) return;

      if (event.key === "c") {
        const selection = window.getSelection();
        if (selection && selection.toString().length > 0) return;
        event.preventDefault();
        handlers.onCopyCell?.(targetCell);
      } else if (event.key === "v") {
        event.preventDefault();
        handlers.onPasteCell?.(targetCell);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [bulkDeleteMode, handlers, resolveKeyboardTarget]);

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const data = event.active.data.current as ShiftDragData | undefined;
    if (!data) return;

    const activatorEvent = event.activatorEvent;
    const wantsCopy =
      (activatorEvent instanceof MouseEvent || activatorEvent instanceof KeyboardEvent) &&
      activatorEvent.shiftKey;
    setGlidesBack(false);
    setActiveDrag(data);
    activeDragModeRef.current = wantsCopy ? "copy" : "move";
    document.documentElement.dataset.dragging = "true";
  }, []);

  const describeDrop = handlers.describeDrop;
  const handleDragOver = useCallback(
    (event: DragOverEvent) => {
      const dragData = event.active.data.current as ShiftDragData | undefined;
      const dropData = event.over?.data.current as CellDropData | undefined;
      const onItsOwnDay =
        dragData?.cellId.empId === dropData?.cellId.empId &&
        dragData?.cellId.dateKey === dropData?.cellId.dateKey;
      setDropPreview(
        dragData && dropData && !onItsOwnDay
          ? (describeDrop?.(dropData.cellId, dragData.payload) ?? null)
          : null,
      );
    },
    [describeDrop],
  );

  // A shift that landed nowhere glides back to its day, unless the grid has
  // scrolled that day out of sight.
  const finishDrag = useCallback((landed: boolean, source: GridCellId | undefined) => {
    const cell =
      source &&
      document.querySelector(
        `[data-slot="cell"][data-emp-id="${source.empId}"][data-date-key="${source.dateKey}"][data-section-id="${source.sectionId}"]`,
      );
    const rect = cell?.getBoundingClientRect();
    const inSight =
      !!rect &&
      rect.top >= 0 &&
      rect.left >= 0 &&
      rect.bottom <= window.innerHeight &&
      rect.right <= window.innerWidth;
    setGlidesBack(
      !landed && inSight && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    );
    setActiveDrag(null);
    setDropPreview(null);
    activeDragModeRef.current = "move";
    delete document.documentElement.dataset.dragging;
  }, []);

  const handleDragCancel = useCallback(
    (event: DragCancelEvent) =>
      finishDrag(false, (event.active.data.current as ShiftDragData | undefined)?.cellId),
    [finishDrag],
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const mode = activeDragModeRef.current;
      const dragData = event.active.data.current as ShiftDragData | undefined;
      const dropData = event.over?.data.current as CellDropData | undefined;
      const landed =
        !!dragData &&
        !!dropData &&
        (dragData.cellId.empId !== dropData.cellId.empId ||
          dragData.cellId.dateKey !== dropData.cellId.dateKey ||
          dragData.cellId.sectionId !== dropData.cellId.sectionId) &&
        !!handlers.onMoveEntry?.({
          sourceCellId: dragData.cellId,
          targetCellId: dropData.cellId,
          payload: dragData.payload,
          mode,
        });
      finishDrag(landed, dragData?.cellId);
    },
    [handlers, finishDrag],
  );

  const canTakeEntry = handlers.canTakeEntry;
  const entryToPlace = activeDrag?.payload ?? interactionState.copiedEntry ?? null;
  const cannotTake = useMemo(() => {
    if (!entryToPlace || !canTakeEntry) return null;
    return new Set(
      model.filteredEmployees
        .filter((employee) => !canTakeEntry(employee.id, entryToPlace))
        .map((employee) => employee.id),
    );
  }, [entryToPlace, canTakeEntry, model.filteredEmployees]);

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragCancel={handleDragCancel}
      onDragEnd={handleDragEnd}
    >
      <ActiveCellContext.Provider value={activeCellId}>
        <CannotTakeContext.Provider value={cannotTake}>
          <LegacyScheduleGrid
            expectedWidth={expectedWidth}
            filteredEmployees={model.filteredEmployees}
            allEmployees={model.allEmployees}
            week1={model.week1}
            week2={model.week2}
            spanWeeks={model.spanWeeks}
            shiftForKey={model.accessors.shiftForKey}
            assignmentIdsForKey={model.accessors.assignmentIdsForKey}
            segmentsForKey={model.accessors.segmentsForKey}
            publishedSegmentsForKey={model.accessors.publishedSegmentsForKey}
            getShiftStyle={model.accessors.getShiftStyle}
            handleCellClick={handleLegacyCellClick}
            todayKey={model.todayKey}
            timeZone={model.timeZone}
            awayRanges={model.awayRanges}
            corrections={model.corrections}
            dayOffAbsenceTypeId={model.dayOffAbsenceTypeId}
            highlightEmpIds={model.options.highlightEmpIds}
            highlightScrollKey={model.options.highlightScrollKey}
            changesScrollKey={model.options.changesScrollKey}
            focusAreas={model.focusAreas}
            departments={model.departmentList}
            assignments={model.assignments}
            historicalAssignments={model.historicalAssignments}
            shiftCategories={model.shiftCategories}
            jobs={model.jobs}
            indicatorTypes={model.indicatorTypes}
            isCellInteractive={model.options.isCellInteractive}
            canDragShifts={bulkDeleteMode ? false : model.options.canDragShifts}
            noteMarksForKey={model.accessors.noteMarksForKey}
            activeFocusArea={model.activeFocusArea}
            certifications={model.certifications}
            orgRoles={model.orgRoles}
            useCompactRoleCertificationLabels={model.useCompactRoleCertificationLabels}
            getCustomShiftTimes={model.accessors.getCustomShiftTimes}
            getPublishedCustomShiftTimes={model.accessors.getPublishedCustomShiftTimes}
            draftKindForKey={model.accessors.draftKindForKey}
            showPublishDiffOverlay={model.options.showPublishDiffOverlay}
            unpublishedDateKeys={model.options.unpublishedDateKeys}
            publishStateRuns={model.options.publishStateRuns}
            publishedLabelForKey={model.accessors.publishedLabelForKey}
            publishedAssignmentIdsForKey={model.accessors.publishedAssignmentIdsForKey}
            publishedAbsenceTypeIdForKey={model.accessors.publishedAbsenceTypeIdForKey}
            publishedCellStateForKey={model.accessors.publishedCellStateForKey}
            restOfDayAbsenceTypeIdForKey={model.accessors.restOfDayAbsenceTypeIdForKey}
            restOfDayAbsenceLayoutForKey={model.accessors.restOfDayAbsenceLayoutForKey}
            publishedRestOfDayAbsenceTypeIdForKey={
              model.accessors.publishedRestOfDayAbsenceTypeIdForKey
            }
            publishDiffForKey={model.accessors.publishDiffForKey}
            publishedMetadataForKey={model.accessors.publishedMetadataForKey}
            requestResultForShift={model.accessors.requestResultForShift}
            departedShiftsFor={model.accessors.departedShiftsFor}
            firstPublishedForKey={model.accessors.firstPublishedForKey}
            cellEditors={model.cellEditors}
            avatarColorByUserId={model.avatarColorByUserId}
            createdByNameForKey={model.accessors.createdByNameForKey}
            onCellHover={handleCellHover}
            onCellContextMenu={handleLegacyContextMenu}
            onCellFocus={handleCellFocus}
            coverageRequirements={model.coverageRequirements}
            absenceTypeMap={model.absenceTypeMap}
            absenceTypeIdForKey={model.accessors.absenceTypeIdForKey}
            activeRequestForKey={model.accessors.activeRequestForKey}
            canOpenCell={model.accessors.canOpenCell}
            shiftDisplayMode={model.options.shiftDisplayMode}
            showShiftDetailHoverCards={model.options.showShiftDetailHoverCards}
            resolvePublisherName={model.resolvePublisherName}
            openShifts={model.openShifts}
            onClaimOpenShift={handlers.onClaimOpenShift ? handleClaimOpenShift : undefined}
            onAddOpenShift={handlers.onAddOpenShift ? handleAddOpenShift : undefined}
            bulkDeleteMode={bulkDeleteMode}
            bulkSelectedCellKeys={interactionState.bulkSelectedCellKeys}
            bulkSelectableCellKeys={interactionState.bulkSelectableCellKeys}
            onToggleBulkDeleteCell={
              handlers.onToggleBulkDeleteCell ? handleToggleBulkDeleteCell : undefined
            }
          />
        </CannotTakeContext.Provider>
      </ActiveCellContext.Provider>
      <DropPreviewContext.Provider value={dropPreview}>
        <DragOverlay dropAnimation={glidesBack ? GLIDE_BACK : null}>
          {activeDrag && <DraggedShift drag={activeDrag} />}
        </DragOverlay>
      </DropPreviewContext.Provider>
    </DndContext>
  );
});

export { buildScheduleGridModel } from "./schedule-grid/model";
export type {
  ScheduleGridHandlers,
  ScheduleGridInteractionState,
  ScheduleGridModel,
} from "./schedule-grid/model";

export default ScheduleGrid;
