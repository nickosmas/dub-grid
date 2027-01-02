"use client";

import {
  parseRequestIdParam,
  parseShiftRequestParam,
  type ShiftRequestParam,
} from "./_lib/shift-request-link";
import { isRequestOnShift, ownDayRequests, type OwnDayRequests } from "@/lib/own-day-requests";
import {
  canReviewEveryRequest,
  canSeeAllOpenShifts as seesAllOpenShifts,
  isCalloffShiftHidden,
} from "@/lib/open-shift-visibility";
import {
  entryAbsenceSpan,
  layoutEntryAbsence,
  withoutAbsenceBesideShifts,
  type AbsencePillLayout,
} from "@/lib/absence-pill";
import { useChannelRejoin } from "@/hooks/useChannelRejoin";
import { useGlideOnOffsetChange } from "@/hooks/useGlideOnOffsetChange";
import { useScheduleLiveRefresh } from "./_hooks/useScheduleLiveRefresh";
import * as Sentry from "@/lib/sentry";
import { Button } from "@/components/Button";
import { formatClientErrorMessage } from "@/lib/client-facing";
import {
  useState,
  useMemo,
  useCallback,
  useRef,
  useEffect,
  useLayoutEffect,
  useDeferredValue,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { LazyOverlayFallback, LazyProgressFallback } from "@/components/ui/lazy-fallback";
import Toolbar, { type BuilderStatus } from "@/components/Toolbar";
import TimeZoneClocks from "@/components/TimeZoneClocks";
import ScheduleGrid, {
  buildScheduleGridModel,
  type ScheduleGridHandlers,
  type ScheduleGridInteractionState,
} from "@/components/ScheduleGrid";
import type { ScheduleNoteMark } from "@/components/schedule-grid/noteDots";
import { buildRowAbsenceRuns } from "@/components/schedule-grid/absenceRuns";
import {
  formatCorrectionLabel,
  formatPublishedMetadata,
} from "@/components/schedule-grid/gridHelpers";
import { approvedDayOutcome } from "@/lib/approved-request-outcome";
import MonthView from "@/components/MonthView";
import { EmptyState } from "@/components/EmptyState";
import { settleWithRequestTimeout } from "@/lib/fetch-with-timeout";
import { createTimeSlicer } from "@/lib/time-slice";
import PrintLegend from "@/components/PrintLegend";
import { startingPrintConfig, type PrintConfig } from "@/components/print-config";
import { PrintBoundary } from "@/components/PrintBoundary";
import PrintOptionsModal from "@/components/PrintOptionsModal";
import { PrintPlainView } from "@/components/PrintPlainView";
import PrintScheduleView, { type PrintScheduleViewProps } from "@/components/PrintScheduleView";
import { useBrowserPrint } from "@/hooks/useBrowserPrint";
import {
  isPageCovered,
  isPrintShortcut,
  monthHasSchedule,
  printNotices,
} from "@/components/print-schedule";
import ChangeCountChips from "@/components/ChangeCountChips";
import DraftBanner from "@/components/DraftBanner";
import DraftReviewSummary from "@/components/DraftReviewSummary";
import PublishHistoryPanel from "@/components/PublishHistoryPanel";
import ScheduleOperationModal from "@/components/ScheduleOperationModal";
import ImportResultsModal from "@/components/ImportResultsModal";
import BulkDeleteReviewContent, {
  type BulkDeleteReviewTarget,
} from "./_components/BulkDeleteReviewContent";
import {
  ScheduleSessionEndedDialog,
  ScheduleSessionWarning,
} from "./_components/ScheduleSessionDialogs";
import { resolveGridAuditLabel } from "./_lib/grid-audit-label";
import { wasChangedAfterAdded } from "./_lib/last-change";
import { publishBannerHeadline } from "./_lib/publish-banner-headline";
import {
  buildGridCalloffOpenShiftsFromRequests,
  canClaimPickup,
  countCalledOffShiftsForCoverageGap,
  countPendingVolunteerRequestsForCoverageGap,
  hasPendingVolunteerRequestForCoverageGap,
  openShiftSourceText,
  isEmployeeEligibleForOpenShift,
  selectVisibleCoverageGaps,
} from "./_lib/open-shifts";
import {
  buildOpenShiftStaffingCandidates,
  staffingStateFromEntry,
  buildStaffedOpenShiftInput,
  isCalloffOpenShiftStaffedByDraft,
  resolveOpenShiftClickAction,
  type OpenShiftStaffingCandidate,
  type OpenShiftStaffingOption,
  type StaffingScheduleState,
} from "./_lib/open-shift-staffing";
import { OpenShiftStaffingModal } from "@/components/schedule/OpenShiftStaffingModal";
import { Hint, MaybeHint } from "@/components/ui/hint";
import {
  BannerPeriodButtons,
  BannerPeriodMenu,
  orderBannerPeriods,
  otherPeriodsTitle,
} from "@/components/ui/BannerPeriodButtons";
import { ScrollOverflowCue } from "@/components/ui/ScrollOverflowCue";
import { BannerDismissButton, BannerIcon } from "@/components/ui/Banner";
import { hint } from "@/components/ui/hint.types";
import {
  Trash2,
  X,
  CircleCheck,
  CalendarPlus,
  Replace,
  Undo2,
  Send,
  Repeat,
  Import,
} from "lucide-react";

const ShiftRequestBoard = dynamic(() => import("@/components/ShiftRequestBoard"), {
  ssr: false,
  loading: LazyProgressFallback,
});
const CoveragePanel = dynamic(() => import("@/components/CoveragePanel"), {
  ssr: false,
  loading: LazyProgressFallback,
});

import ShiftEditPanel from "@/components/schedule/ShiftEditPanelLazy";
import { ScheduleArrival } from "./ScheduleArrival";
import { ScheduleLoadingScreen } from "./ScheduleLoadingScreen";
import { openingScheduleView } from "./_lib/schedule-arrival";
import {
  addDays,
  formatDate,
  formatDateKey,
  getWeekStart,
  getEmployeeDisplayName,
  iterateDateRange,
} from "@/lib/utils";
import { buildCellTimeRanges } from "@/lib/schedule-cell-times";
import { startedShiftsAt, startedShiftsKey } from "@/lib/started-shifts-key";
import {
  buildCoverageMatrix,
  computeCoverageCategorySnapshots,
  type CoverageComputationInput,
  formatScheduleTimeValue,
  getCurrentTimeValueInTimeZone,
  resolveRequirementByJobShift,
  describeCoverageCellChanges,
  describeCoverageRuledOut,
  describeCoverageRuledOutReason,
  describeCoverageSuggestion,
  normalizeCoverageRuleConfig,
  resolveDayOffAbsenceType,
  MAX_DAYS_IN_A_ROW,
  MAX_DAYS_IN_A_ROW_STRETCHED,
  MAX_DAYS_IN_A_WEEK,
  MAX_DAYS_IN_A_WEEK_STRETCHED,
  WEEKLY_OVERTIME_HOURS,
  planCoverageFixes,
  previewCoverageBuildAsync,
  type CoverageBuildPreview,
  type CoverageBuildProgress,
  type CoverageSkippedRecurring,
  type CoverageTopUpRule,
  suggestCoverageFixes,
  addDaysToIsoDate,
  getIsoDateInTimeZone,
  hasShiftStartedAtTimeRanges,
  isPastDateKey,
  parseLocalDateKey,
  type CoverageCategorySnapshot,
  type CoverageDaySide,
  type CoverageDayOverride,
  type CoverageRuledOut,
  type CoverageMatrixCell,
  type CoverageMatrixRow,
  type CoverageSuggestion,
} from "@dubgrid/schedule-core";
import {
  jobPreferencesByPerson,
  preferencesKeyOf,
  shiftPreferencesByPerson,
  type StaffPreferences,
} from "./_lib/staff-preferences";
import {
  availabilityAfterChanges,
  availabilityWithPlanned,
  rememberedAvailability,
  weekDaysWithPlanned,
  fairnessStandingWithPlanned,
  planDaysOff,
  fitRecurringFills,
  hasOpenRequest,
  type WorkLimits,
  weekHoursWithPlanned,
  workLimitBreaksAfterPublish,
  workLimitBreaksInDraft,
  workLimitWith,
  workLimitsInPlan,
  buildCoverageSuggestionInput,
  planSuggestionWrites,
  planUndo,
  type SuggestionWrite,
} from "./_lib/coverage-suggestions";
import {
  planRecurringFillReport,
  planRecurringFills,
  recurringOverlapSkippedLine,
  recurringSkippedLine,
  recurringStartedSkippedLine,
} from "./_lib/recurring-fills";
import { isDefaultShiftSystemJob, jobIdTakesNewWork } from "@/lib/system-jobs";
import {
  describeQualificationGap,
  qualificationGapHint,
  qualificationGapReasons,
  type QualificationGap,
  type QualificationWords,
} from "@/lib/qualification-gap";
import {
  PlacementWarningDetails,
  placementWarnings,
} from "@/components/schedule/placement-warnings";
import {
  preferenceWarnings,
  type ShiftEditorPreferences,
} from "@/components/schedule/shift-preference-notes";
import {
  ARCHIVED_JOB_MESSAGE,
  addsJobKeptOnlyWhereHeld,
  jobIdIsArchived,
} from "@/lib/archived-jobs";
import { awayRangesById, withoutAwayDays } from "./_lib/away-coverage";
import { isAwayOn, isBeforeRangeFirstDay } from "@/components/schedule-grid/awayRuns";
import { buildSchedulableOn } from "./_lib/schedulable-on";
import {
  CORRECTION_ADMIN_WINDOW_DAYS,
  describeClaimApproval,
  describeShiftRequestNoteRecipients,
  shiftRequestDecisions,
  singularLabelNoun,
  DEFAULT_ORGANIZATION_LABELS,
  orderFocusAreasByDepartment,
  sharedShiftFocusAreasById,
  capitalizeFirst,
  pluralLabelNoun,
} from "@dubgrid/domain";
import { useShiftRequestStories } from "@/hooks/useShiftRequestStories";
import { planAbsenceRunRemoval } from "./_lib/absence-run-removal";
import {
  buildChangeCount,
  planningPercent,
  type ScheduleBuildState,
} from "@/components/coverage-check/ScheduleBuildSection";
import {
  appliedSuggestionText,
  type AppliedCoverageSuggestion,
} from "@/components/coverage-check/CoverageSuggestions";
import type { CoverageCellFill } from "@/components/coverage-check/CoverageCellDetail";
import { formatShortDate } from "@/components/coverage-check/coverage-check-text";
import {
  filterAndSortEmployees,
  hasVisibleGridShiftEntry,
  buildAssignmentDefinitionIdsByFocusArea as buildAssignmentIdsByFocusArea,
  buildPublishedDateSet,
  computeCoverageGaps,
  createCoverageCreditResolver,
  createPublishedAssignmentIdsResolver,
  createPublishedCoverageCreditResolver,
  filterPublishedDates,
  timesOverlap,
  checkCrossDateOverlaps,
  checkSameDayOverlaps,
} from "@/lib/schedule-logic";
import {
  buildPublishStateRuns,
  dayPublishStatus,
  formatDayRun,
  formatPublishStamp,
  type PublishStateDay,
} from "@/lib/publish-day-states";
import type { TimeRange } from "@/lib/schedule-logic";
import {
  buildShiftDisplayParts,
  compareJobsByQualificationSeniority,
  formatAssignableShiftOptionLabel,
  getAssignmentDefinitionQualificationGap,
  isEmployeeQualifiedForAssignmentDefinition as isEmployeeQualifiedForAssignment,
} from "@/lib/assignable-shifts";
import { buildShiftJobPairKey, createShiftJobCompatibilityMaps } from "@/lib/shift-job-segments";
import { buildShiftChangeResolvers, mergeCellPublishChanges } from "@/lib/shift-change-web";
import {
  describeOtherPeriodPublishes,
  describeOwnChangedDays,
  groupPublishesByPeriod,
  onlyOwnPublishChanges,
  ownChangedDays,
  publishMarksAnything,
  ringsFirstPublication,
} from "@/lib/publish-notice";
import { seriesScopeRange } from "@/lib/series-dates";
import {
  asCopiedScheduleCellInput,
  buildScheduleCellEntryFromInput,
  deriveAssignmentDefinitionIdsFromScheduleCellInput as deriveAssignmentIdsFromScheduleCellInput,
  resolveScheduleCellSnapshotFromInput,
  scheduleCellSnapshotToInput,
} from "@/lib/schedule-cells";
import {
  DraftsChangedError,
  fetchPublishReview,
  OptimisticLockError,
  applyRecurringSchedules,
  createShiftSeries,
  deleteScheduleNote,
  deleteShift,
  deleteShiftBatch,
  deleteShiftSeries,
  discardScheduleDrafts,
  endScheduleEditorSessions,
  fetchCalloffOpenShifts,
  fetchPublishedDateRanges,
  fetchRecentPublishHistory,
  fetchRecurringShifts,
  fetchJobPreferences,
  fetchShiftPreferences,
  fetchScheduleActorNames,
  fetchSchedulePresenceProfiles,
  fetchScheduleEditorSessionStatus,
  fetchScheduleNotes,
  fetchShifts,
  fetchShiftSeriesPattern,
  getScheduleLastViewed,
  moveShift,
  publishSchedule,
  rescheduleShiftSeries,
  updateScheduleLastViewed,
  updateSeriesAllShifts,
  upsertScheduleNote,
  correctShift,
  fetchCorrections,
  fetchDayStaffingNeeds,
  fetchWaitingRequestDays,
  addOpenShifts,
  removeAddedOpenShifts,
  upsertShift,
  upsertShiftBatch,
  upsertShiftTimes,
  type CellCorrection,
  type EchoedCells,
  type DeleteShiftBatchItem,
} from "@/features/schedule/client";
import {
  computeDraftBreakdown,
  computeOutOfWindowDraftGroups,
  describeKeptStatusDrafts,
  draftDateKeys,
  extractDateKeyFromCellKey,
  statusDraftEmpIds,
  countShiftsAddedToPublishedCell,
  publishableDateRange,
} from "@/lib/draft-utils";
import { exportScheduleCSV, withOtherFocusAreas, withRestOfDayAbsence } from "@/lib/export-csv";
import { buildRealtimeDraftDiff } from "@/lib/realtime-draft-utils";
import {
  getMonthStartForPeriod,
  getScheduleStartForSpan,
  getViewPeriodStart,
  realignTwoWeekScheduleStart,
  resolveScheduleSpan,
} from "@/lib/schedule-view";
import {
  usePermissions,
  useOrganizationData,
  useClientFeatureFlags,
  useEmployees,
  useSchedulePresence,
  useReliableRealtimeBroadcasts,
  useShiftRequests,
  useDismissibleBanner,
  useLogout,
} from "@/hooks";
import { useAuth } from "@/components/AuthProvider";
import {
  type BrowserRealtimeChannel,
  createBrowserRealtimeChannel,
  fetchAccountIdentity,
  getBrowserRealtimeChannels,
  removeBrowserRealtimeChannel,
} from "@/features/account/client";
import PresenceAvatars, { type PresenceProfile } from "@/components/PresenceAvatars";
import { ProtectedRoute } from "@/components/RouteGuards";
import SetupGuard from "@/components/SetupGuard";
import { toast } from "sonner";
import ShiftContextMenu, {
  resolveShiftRequestMenuState,
  type ShiftRequestMenuState,
} from "@/components/ShiftContextMenu";
import ConfirmDialog from "@/components/ConfirmDialog";
import Modal from "@/components/Modal";
import CustomSelect from "@/components/CustomSelect";
import DayTimeline from "./_components/DayTimeline";
import { FirstDraftHint } from "@/features/guides/FirstDraftHint";
import { isLessonStarting } from "@/features/guides/guide-store";
import type { ScheduleView } from "@/features/guides/views-tour";
import { ScheduleLesson } from "@/features/guides/lessons/ScheduleLesson";
import { codedShift } from "@/features/guides/schedule-tour";
import { ScheduleTour } from "@/features/guides/ScheduleTour";
import AddOpenShiftsDialog, { type AddOpenShiftOption } from "./_components/AddOpenShiftsDialog";
import type { DayTimelineOpenShiftTarget } from "./_lib/day-timeline";
import { useMediaQuery, MOBILE, AUTO_ONE_WEEK } from "@/hooks";
import { useSetMobileSubNav, SubNavItem } from "@/components/MobileSubNavContext";
import {
  mergeDraftChangedBroadcastPayload,
  readDraftChangedBroadcast,
} from "./_lib/draft-broadcast";
import {
  canJoinScheduleDraftsChannel,
  getScheduleChannelName,
  getScheduleDraftsChannelName,
  getScheduleDraftsChannelOptions,
  getScheduleRealtimeChannelOptions,
} from "./_lib/realtime-channel";
import {
  activeNoteIds,
  cloneDraftNotes,
  dropNotesOfRemovedShifts,
  noteShiftOf,
  planNoteWrites,
  toggleDraftNote,
  cloneShiftEntry,
  computeScheduleEntryDraftKind,
  serializeNotesSnapshot,
  serializeShiftSnapshot,
  shiftEditableIdentityMatches,
  type DraftNoteState,
  type EditSessionDraft,
} from "./_lib/editor-session";
import { cellOpenGate } from "./_lib/cell-open-gate";
import {
  clampProgress,
  buildEmployeeNameById,
  daysBetweenDateKeys,
  DRAFT_CHANGED_BROADCAST_KEY,
  FETCH_WINDOW_RECENTER_BUFFER_DAYS,
  FETCH_WINDOW_RECENTER_THRESHOLD_DAYS,
  FETCH_WINDOW_RETRY_LIMIT,
  fetchWindowContains,
  formatImportPreviousSkipDescription,
  getFirstPaintRange,
  getFullFetchWindow,
  getInitialFetchWindow,
  mergeLoadedWindows,
  OPERATION_MODAL_DISMISS_MS,
  PERMISSIONS_WAIT_MS,
  PUBLISH_WINDOW_DATE_FORMATTER,
  SCHEDULE_DELETE_BATCH_SIZE,
  SCHEDULE_LOAD_TIMEOUT_MS,
  widenFetchWindow,
  type ScheduleOperation,
} from "./_lib/operations";
import {
  cellWriteBatchMessage,
  chunk,
  lastWritePerCell,
  reconcileCellWrites,
  SCHEDULE_UPSERT_BATCH_SIZE,
  SCHEDULE_WRITE_BATCHES_IN_FLIGHT,
  tallyCellWrites,
  onlyUnsavedWrites,
  withoutUnsavedWrites,
  type CellWriteBatchResult,
  type CellWriteOutcome,
} from "./_lib/shift-write-batch";
import {
  PublishChangeSummary,
  publishSummaryPoints,
  type PublishCoverageChange,
  type PublishActiveEditor,
  type PublishEditorRow,
} from "./_components/PublishChangeSummary";
import { UNATTRIBUTED_EDITOR_ID, computeEditorDraftBreakdowns } from "@/lib/publish-attribution";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import OrganizationBootstrapRecovery from "@/components/onboarding/OrganizationBootstrapRecovery";
import {
  saveFailedMessage,
  ScheduleSaveTimeoutError,
} from "@/features/schedule/client/save-timeout";
import { useOrganizationConfigGuard } from "@/hooks/useOrganizationConfigGuard";
import { useSettledComputation } from "@/hooks/useSettledComputation";
import { createConcurrencyLimit } from "@/lib/concurrency-limit";
import { queryKeys } from "@/lib/query-keys";
import {
  changeFailedMessage,
  liveUpdatesOrgId,
  ORGANIZATION_VIEW_REFRESH_MS,
  selfUserId,
} from "@/lib/organization-view-cookie";
import {
  draftDatedNeeds,
  publishedDatedNeeds,
  type DayStaffingNeed,
} from "@/lib/day-staffing-needs";
import {
  buildScheduleNoteMap,
  removeScheduleNotesForCell,
  buildScheduleNoteMarks,
  createLocalWriteLedger,
  indicatorIdsInNotes,
  markLocalWrite,
  reconcileFetchedWindow,
  replaceWithinWindow,
  splitVisibleFirst,
  scheduleNoteKey,
  type ScheduleNoteMap,
} from "./_lib/schedule-window";
import {
  beginPublicationRangeLoad,
  completePublicationRangeLoad,
  failPublicationRangeLoad,
  getLoadedPublishedWindowState,
  type PublicationRangeLoadState,
} from "./_lib/publication-range-state";
import { markOwnPublicationAsAdditions } from "./_lib/own-publication";
import {
  NO_REQUEST_MARKS,
  buildRequestMarks,
  foldWaitingOn,
  type RequestCellMark,
} from "@/lib/request-marks";
import { describeRequestMark } from "./_lib/request-mark-text";
import type { PanelRequestCard } from "@/components/shift-panel/ShiftPanelView";
import {
  loadApprovalDraftWarning,
  NO_APPROVAL_WARNING,
} from "@/components/shift-requests/approval-draft-warning";
import { readCoveringWindow, writeScheduleWindow } from "./_lib/schedule-cache";
import { usePublishReview } from "./_hooks/usePublishReview";
import { useScheduleImport } from "./_hooks/useScheduleImport";
import { draftMarks } from "./_lib/publish-review";
import {
  Employee,
  EditModalState,
  GridCellId,
  ShiftMap,
  AssignmentDefinition,
  AbsenceType,
  ActiveShiftRequestSummary,
  ShiftRequest,
  RecurringShift,
  SeriesFrequency,
  SeriesScope,
  ShiftSeriesReschedule,
  DraftKind,
  NotePublishChange,
  PublishChange,
  HighlightedPublishChange,
  PublishHistoryEntry,
  GridOpenShift,
  ScheduleCellInput,
  ScheduleNoteShift,
  ShiftJobSegment,
} from "@/types";

const SHIFT_WITHOUT_JOB_OFF_MESSAGE =
  "Shifts without a job are turned off. Choose a job, or allow them in Settings under Jobs.";

type CoverageGap = ReturnType<typeof computeCoverageGaps>[number];

/** An added open shift about to be removed. */
type PendingOpenShiftRemoval = {
  target: DayTimelineOpenShiftTarget;
  dateKey: string;
  /** How many of the shift's openings were added, and how many are open in all. */
  added: number;
  open: number;
};

function longDayLabel(dateKey: string): string {
  return parseLocalDateKey(dateKey).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

type ContextMenuState = {
  anchorEl: HTMLElement;
  cellId: GridCellId;
};

type BulkDeleteTarget = BulkDeleteReviewTarget & {
  key: string;
  empId: string;
  dateKey: string;
};

type ShiftDeleteUpdate = {
  key: string;
  empId: string;
  dateKey: string;
  value: ShiftMap[string] | null;
  expectedVersion: number | undefined;
};

/** A cell write checked and drawn, ready to apply (see prepareShiftWrite). */
type PreparedShiftWrite =
  | { status: "invalid"; message: string | null; warning?: boolean }
  | { status: "noop" }
  | { status: "delete"; update: ShiftDeleteUpdate }
  | {
      status: "upsert";
      key: string;
      empId: string;
      dateKey: string;
      input: ScheduleCellInput;
      value: ShiftMap[string];
      expectedVersion: number | undefined;
      /** Nothing was in the cell, so finding something there is a conflict. */
      expectEmpty: boolean;
    };

/** Days a repeat left out because the person is away or has left by then (F-319). */
function describeSkippedRepeatDays(days: number): string | undefined {
  if (days === 0) return undefined;
  return days === 1
    ? "1 day was skipped. They can't be scheduled then."
    : `${days} days were skipped. They can't be scheduled then.`;
}

function getFirstCustomTimeSegment(time: string | null | undefined): string | null {
  if (!time) return null;
  const segment = time.split("|")[0]?.trim();
  return segment ? segment : null;
}

function normalizeCustomTimeForSegmentCount(
  time: string | null | undefined,
  segmentCount: number,
): string | null {
  if (segmentCount === 1) {
    return getFirstCustomTimeSegment(time);
  }
  return time ?? null;
}

/**
 * Editor session ids, keyed by organization and sharing the channel's lifetime.
 *
 * This identifies one editor to everyone else, and the channel's presence key is
 * fixed when the channel is created. Minting a fresh id per mount therefore
 * disagreed with the key the channel still publishes under, and a leftover entry
 * from the previous mount read as a second session for the same account: the
 * account saw a phantom "schedule open elsewhere" against itself. A separate
 * browser tab is a separate module instance, so genuinely distinct sessions
 * still get distinct ids.
 */
const scheduleEditorSessionIds = new Map<string, string>();

/** How long teardown waits for a joining channel to settle before forcing it. */
const CHANNEL_SETTLE_TIMEOUT_MS = 5_000;
const NO_STAFFING_NEEDS: DayStaffingNeed[] = [];
/** The work limits a build plans with; 6 days in a week and in a row when allowed. */
function planningLimits(allowSixthDay: boolean | undefined): WorkLimits {
  return {
    maxDaysInARow: allowSixthDay ? MAX_DAYS_IN_A_ROW_STRETCHED : MAX_DAYS_IN_A_ROW,
    maxDaysInAWeek: allowSixthDay ? MAX_DAYS_IN_A_WEEK_STRETCHED : MAX_DAYS_IN_A_WEEK,
    noDoubleShifts: true,
  };
}

/** How long a build plans before letting the page draw. */
const BUILD_SLICE_MS = 12;
/** How often a build's progress is drawn while it plans. */
const BUILD_PROGRESS_MS = 120;

/** Thrown at a build's next pause once it has been stopped or replaced. */
class BuildStopped extends Error {}

function sameReads(left: unknown[], right: unknown[]): boolean {
  return (
    left.length === right.length && left.every((value, index) => Object.is(value, right[index]))
  );
}

/** Changes whenever a recurring schedule or anyone's preference does. */
function buildSourcesKey(
  recurring: ReadonlyArray<RecurringShift>,
  staffPreferences: StaffPreferences,
): string {
  const rows = recurring.map((row) => `${row.id}@${row.updatedAt}`).sort();
  return `${rows.join()}#${preferencesKeyOf(staffPreferences)}`;
}

/** Published weeks before a build's period that count toward weekend and night rotation. */
const FAIRNESS_HISTORY_DAYS = 28;

const COVERAGE_FIXES_SETTLE_MS = 250;

type CoverageSuggestionEngineInput = ReturnType<typeof buildCoverageSuggestionInput>;

function findCoverageFixes({ engine, text }: CoverageSuggestionEngineInput) {
  const result = suggestCoverageFixes(engine);
  const notSuggestedByCell = new Map<string, string[]>();
  for (const entry of result.ruledOut) {
    const key = `${entry.rowKey}|${entry.dateKey}`;
    notSuggestedByCell.set(key, [
      ...(notSuggestedByCell.get(key) ?? []),
      describeCoverageRuledOut(entry, text),
    ]);
  }
  return {
    items: result.suggestions.map((suggestion) => ({
      suggestion,
      text: describeCoverageSuggestion(suggestion, text),
    })),
    notSuggestedByCell,
  };
}

/** Suggestions from another period or other rows would mark the wrong cells. */
function coverageFixesNeedNow(
  previous: CoverageSuggestionEngineInput,
  next: CoverageSuggestionEngineInput,
): boolean {
  const before = previous.engine.matrix;
  const after = next.engine.matrix;
  return (
    before.dateKeys.join() !== after.dateKeys.join() ||
    before.rows.map((row) => row.rowKey).join() !== after.rows.map((row) => row.rowKey).join()
  );
}

const GRID_MARGIN = 16;
const PHONE_GRID_MARGIN = 12;

/** The grid's width on a page this wide; undefined where there is no layout to read. */
function gridWidthFor(pageWidth: number): number | undefined {
  if (pageWidth <= 0) return undefined;
  const isPhone = window.matchMedia(MOBILE).matches;
  return pageWidth - 2 * (isPhone ? PHONE_GRID_MARGIN : GRID_MARGIN);
}

function newEditorSessionId(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `editor-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** The board tab a `?requests=` deep link may ask for. */
type RequestsParam = "mine" | "approval" | "history";

function parseRequestsParam(value: string | null): RequestsParam | null {
  return value === "mine" || value === "approval" || value === "history" ? value : null;
}

function parseDateParam(value: string | null): string | null {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function SchedulerContent({
  initialDate,
  initialView = null,
  openRequests,
  openRequestId = null,
  openShiftRequest = null,
  onDeepLinkHandled,
}: {
  /** A `YYYY-MM-DD` the page should open on, from an alert or a link. */
  initialDate: string | null;
  /** Open Day on today (`?view=day`, the Home link, item 64a). */
  initialView?: "day" | null;
  /** Open the viewer's own cell on `initialDate` in this request panel. */
  openShiftRequest?: ShiftRequestParam | null;
  /** Open the request board on this tab on arrival. */
  openRequests: RequestsParam | null;
  /** The request on it to open, from an alert that names one. */
  openRequestId?: string | null;
  /** Called once the parameters were applied, so the caller can clear them. */
  onDeepLinkHandled: () => void;
}) {
  const isMobile = useMediaQuery(MOBILE);
  const shouldAutoUseOneWeek = useMediaQuery(AUTO_ONE_WEEK);
  const { user: authUser } = useAuth();
  const { signOut } = useLogout();
  const {
    canEditShifts,
    canEditNotes,
    canApplyRecurringSchedule,
    canViewRecurringShifts,
    canManageShiftSeries,
    canPublishSchedule,
    canApproveShiftRequests,
    canManageEmployees,
    canViewDashboardAnalytics,
    isSuperAdmin,
    isGridmaster,
    isImpersonating,
    isLoading: permsLoading,
    orgId,
    ownAvatarColor,
  } = usePermissions();
  const featureFlags = useClientFeatureFlags();
  // Schedulers/staff managers always see every open shift, as a filling
  // tool, regardless of the org's openShiftVisibility setting or their own
  // personal eligibility for a given shift (see openShifts memo below).
  const viewerPermissions = {
    isGridmaster,
    isSuperAdmin,
    canManageEmployees,
    canEditShifts,
    canApproveShiftRequests,
  };
  const canSeeAllOpenShifts = seesAllOpenShifts(viewerPermissions);
  const reviewsEveryRequest = canReviewEveryRequest(viewerPermissions);
  // Staff can inspect the current change chips, but only people who can publish
  // schedules get the cross-publication history and acknowledgement workflow.
  const canNavigatePublishHistory = canPublishSchedule || isSuperAdmin || isGridmaster;
  // Org-wide staffing shortfalls are a management view, not staff-facing. The
  // same flag gates /api/dashboard/analytics, and authz already derives it from
  // any scheduling capability, so regular staff (and benched accounts) lose the
  // Coverage button while keeping the open shifts they can volunteer for.
  const canViewCoveragePanel = canViewDashboardAnalytics;
  const {
    org,
    focusAreas,
    assignments: assignments,
    allAssignmentDefinitions: allAssignmentDefinitions,
    shiftCategories,
    jobs,
    indicatorTypes,
    certifications,
    orgRoles,
    assignmentLabelMap: assignmentLabelMap,
    assignmentNameMap,
    absenceTypes,
    allAbsenceTypes,
    absenceTypeMap,
    coverageRequirements,
    departments,
    activeEmployeeCount,
    loading: orgLoading,
    loadError,
    bootstrapRetryable,
  } = useOrganizationData();
  // Settings > Jobs can turn off shifts without a job: work already scheduled
  // stays, and nothing new is planned, filled or offered on them.
  const jobTakesNewWork = useMemo(
    () => jobIdTakesNewWork(jobs, org?.defaultShiftEnabled),
    [jobs, org?.defaultShiftEnabled],
  );
  // An archived job stays on the cells that hold it and takes no new work.
  const jobArchived = useMemo(() => jobIdIsArchived(jobs), [jobs]);
  const newWorkJobIds = useMemo(
    () =>
      jobs.filter((job) => jobTakesNewWork(job.id) && !jobArchived(job.id)).map((job) => job.id),
    [jobs, jobArchived, jobTakesNewWork],
  );
  // Use orgId from JWT (available immediately) so employee fetch starts
  // in parallel with org data instead of waiting for it.
  const {
    employees,
    inactiveEmployees,
    removedEmployees,
    loading: empLoading,
  } = useEmployees(orgId ?? org?.id ?? null);
  // Editors in presence and on a cell are known by account id; their staff
  // row holds the color the rest of the app shows them in.
  const avatarColorByUserId = useMemo(() => {
    const colors = new Map<string, number>();
    for (const employee of [...employees, ...inactiveEmployees]) {
      if (employee.userId && employee.avatarColor != null) {
        colors.set(employee.userId, employee.avatarColor);
      }
    }
    return colors;
  }, [employees, inactiveEmployees]);
  // Assignment controls stay active-staff-only. Historical schedule feedback
  // still needs names for every employee referenced by an older schedule.
  const employeeDirectory = useMemo(
    () => [...employees, ...inactiveEmployees, ...removedEmployees],
    [employees, inactiveEmployees, removedEmployees],
  );
  // Away people with a return date are scheduled again from it (51e), and an
  // Away planned for later takes its days out from its start (51g1), so the
  // grid, coverage and Auto-build count only the days in between.
  const awayRanges = useMemo(
    () => awayRangesById([...employees, ...inactiveEmployees], org?.timezone ?? null),
    [employees, inactiveEmployees, org?.timezone],
  );
  const scheduleEmployees = useMemo(
    () => [...employees, ...inactiveEmployees.filter((employee) => awayRanges.has(employee.id))],
    [employees, inactiveEmployees, awayRanges],
  );
  // Who a peer's draft broadcast may touch on this grid; see readDraftChangedBroadcast.
  const visibleEmployeeIdsRef = useRef<ReadonlySet<string> | undefined>(undefined);
  visibleEmployeeIdsRef.current = empLoading
    ? undefined
    : new Set(employeeDirectory.map((employee) => employee.id));
  const employeeNameById = useMemo(
    () => buildEmployeeNameById(employeeDirectory),
    [employeeDirectory],
  );
  const [presenceProfiles, setPresenceProfiles] = useState<Map<string, PresenceProfile>>(
    () => new Map(),
  );
  // Ids already looked up, successes and misses alike, so a member with no
  // employee record is not re-requested every time the roster is opened.
  const requestedPresenceProfileIdsRef = useRef(new Set<string>());
  const segmentCompatibility = useMemo(
    () =>
      // Every assignment, archived ones included, so a cell that holds one
      // still resolves; the pickers offer only active ones.
      createShiftJobCompatibilityMaps({
        assignments: allAssignmentDefinitions,
        shiftCategories,
        jobs,
        shiftDisplayMode: org?.shiftDisplayMode ?? "code",
      }),
    [jobs, org?.shiftDisplayMode, shiftCategories, allAssignmentDefinitions],
  );

  const [today, setToday] = useState(() => new Date());
  const [currentTimeTick, setCurrentTimeTick] = useState(() => Date.now());
  const payPeriodStartDate = org?.payPeriodStartDate ?? null;

  // "Today" is evaluated in the organization's timezone, not the viewer's
  // browser timezone, so the grid highlights the right day for staff and
  // managers viewing the schedule from elsewhere (e.g. a manager traveling
  // ahead of or behind the facility's local day).
  const orgTimeZone = org?.timezone ?? null;
  const todayKey = useMemo(() => getIsoDateInTimeZone(today, orgTimeZone), [today, orgTimeZone]);
  // Planning callbacks read today when they run, not when they were made.
  const todayKeyRef = useRef(todayKey);
  todayKeyRef.current = todayKey;
  const schedulableOn = useMemo(
    () => buildSchedulableOn(employeeDirectory, todayKey),
    [employeeDirectory, todayKey],
  );

  // A local-midnight Date standing in for "today" that's already resolved to
  // the org's calendar day, safe to feed into the local-getter week/month/
  // pay-period math below without re-introducing the device-timezone skew.
  const todayAnchor = useMemo(() => parseLocalDateKey(todayKey), [todayKey]);

  // Refresh `today` when the organization's local calendar day changes.
  // Polls rather than scheduling a single device-midnight timeout, since the
  // org's midnight can fall at any point in the viewer's day depending on
  // their offset from the org's timezone.
  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = new Date();
      if (getIsoDateInTimeZone(now, orgTimeZone) !== getIsoDateInTimeZone(today, orgTimeZone)) {
        setToday(now);
      }
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [today, orgTimeZone]);

  useEffect(() => {
    const interval = window.setInterval(() => setCurrentTimeTick(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  // Default date range for shift fetching: ±90 days from today. Used only to
  // seed/reset the actually-loaded window below — never as a fetch bound
  // directly, since the loaded window must follow navigation (see the
  // "sync loaded window to current view" effect further down).
  const defaultShiftFetchStart = useMemo(() => formatDateKey(addDays(today, -90)), [today]);
  const defaultShiftFetchEnd = useMemo(() => formatDateKey(addDays(today, 90)), [today]);

  // Holds the schedule window snapshot across navigations — see _lib/schedule-cache.
  const queryClient = useQueryClient();
  const retryOrganizationBootstrap = useCallback(async () => {
    await queryClient.resetQueries({ queryKey: queryKeys.org.bootstrap() });
  }, [queryClient]);

  // The currently-loaded shift/notes window. Starts at the ±90-day default,
  // then widens (or recenters, for a far jump) to follow wherever the user
  // navigates — see the sync effect below. Every existing reader of
  // shiftFetchStart/shiftFetchEnd keeps the same name so it transparently
  // tracks the live window instead of the fixed default.
  const [opening] = useState(() =>
    openingScheduleView({
      initialDate,
      isDay: initialView === "day",
      payPeriodStartDate,
      today: todayAnchor,
    }),
  );
  // What ScheduleArrival, or the previous visit, left ready. Starting from it
  // puts the grid in the page's first render, which React can draw in slices.
  const [openingSnapshot] = useState(() =>
    org && !permsLoading
      ? readCoveringWindow(queryClient, org.id, canEditShifts, opening.window)
      : null,
  );
  const [openingGridWidth] = useState(() =>
    gridWidthFor(typeof document === "undefined" ? 0 : document.documentElement.clientWidth),
  );
  const [loadedShiftWindow, setLoadedShiftWindow] = useState(
    () =>
      openingSnapshot?.window ?? {
        start: defaultShiftFetchStart,
        end: defaultShiftFetchEnd,
      },
  );
  const shiftFetchStart = loadedShiftWindow.start;
  const shiftFetchEnd = loadedShiftWindow.end;
  // The live window for fetches that outlast a render: a handler's closure can
  // hold a window that has since grown. Set alongside the state, not only on
  // render, so a fetch landing before the next render already sees it.
  const loadedShiftWindowRef = useRef(loadedShiftWindow);
  loadedShiftWindowRef.current = loadedShiftWindow;
  const commitLoadedShiftWindow = useCallback((next: { start: string; end: string }) => {
    loadedShiftWindowRef.current = next;
    setLoadedShiftWindow(next);
  }, []);

  // Goes up when a published day changed elsewhere, to read the marks again.
  const [correctionsRead, setCorrectionsRead] = useState(0);
  useEffect(() => {
    const orgId = org?.id;
    if (!orgId || !canEditShifts) return;
    let cancelled = false;
    fetchCorrections(orgId, shiftFetchStart, shiftFetchEnd)
      .then((rows) => {
        if (!cancelled) {
          setCorrections(new Map(rows.map((row) => [`${row.empId}_${row.date}`, row])));
        }
      })
      .catch(() => {
        if (cancelled) return;
        toast.error("Couldn't load which days were corrected. Refresh to see them.", {
          id: "corrections-load",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [org?.id, canEditShifts, shiftFetchStart, shiftFetchEnd, correctionsRead]);

  // Added open shifts (item 64b): editors count them against the draft schedule,
  // everyone else the published one. A need is a requirement, so coverage reads
  // it with them.
  const staffingNeedsQuery = useQuery({
    queryKey: queryKeys.shifts.needs(org?.id ?? "", shiftFetchStart, shiftFetchEnd, canEditShifts),
    queryFn: () => fetchDayStaffingNeeds(org!.id, shiftFetchStart, shiftFetchEnd),
    enabled: Boolean(org?.id) && !permsLoading,
  });
  const staffingNeedsFailed = staffingNeedsQuery.isError && !staffingNeedsQuery.data;
  useEffect(() => {
    if (!staffingNeedsFailed) return;
    toast.error("Couldn't load the added open shifts. Refresh to see them.", {
      id: "staffing-needs-load",
    });
  }, [staffingNeedsFailed]);
  const staffingNeeds = staffingNeedsQuery.data ?? NO_STAFFING_NEEDS;
  const datedNeeds = useMemo(
    () => (canEditShifts ? draftDatedNeeds(staffingNeeds) : publishedDatedNeeds(staffingNeeds)),
    [canEditShifts, staffingNeeds],
  );
  const publishedNeeds = useMemo(() => publishedDatedNeeds(staffingNeeds), [staffingNeeds]);
  const hasCoverageRules = coverageRequirements.length > 0 || datedNeeds.length > 0;

  const [weekStart, setWeekStart] = useState<Date>(opening.weekStart);
  const [activeFocusArea, setActiveFocusArea] = useState<number | null>(null);
  const [shifts, setShifts] = useState<ShiftMap>(() => openingSnapshot?.shifts ?? {});
  // Ref always points to the latest shifts — used in setShift to read fresh version
  // numbers even when the useCallback closure captures a stale `shifts` object.
  const shiftsRef = useRef(shifts);
  shiftsRef.current = shifts;
  // Serializes DB writes per shift key to prevent race conditions (e.g. edit → undo
  // firing before the edit's DB write completes, causing an optimistic lock conflict).
  const pendingShiftWrites = useRef<Map<string, Promise<void>>>(new Map());
  const localWrites = useRef(createLocalWriteLedger());
  const [notes, setNotes] = useState<ScheduleNoteMap>(() => openingSnapshot?.notes ?? {});
  // Each corrected past day's latest correction (53c), for the grid's mark.
  const [corrections, setCorrections] = useState<ReadonlyMap<string, CellCorrection>>(
    () => new Map(),
  );
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const [editPanel, setEditPanel] = useState<EditModalState | null>(null);
  const editPanelRef = useRef<EditModalState | null>(null);
  editPanelRef.current = editPanel;
  const [editSessionDraft, setEditSessionDraft] = useState<EditSessionDraft | null>(null);
  const editSessionDraftRef = useRef<EditSessionDraft | null>(null);
  editSessionDraftRef.current = editSessionDraft;
  const isApplyingEditSessionRef = useRef(false);
  const [preferredSpan, setPreferredSpan] = useState<1 | 2 | "month">(() =>
    // Lessons are worded for a week.
    isLessonStarting() ? 1 : 2,
  );
  // Day (item 64a) is a view of the week holding the day, so every reader of
  // the span keeps working; the span chosen before comes back on leaving it.
  // Phones already show a day view, so Day is off there.
  const [dayViewDate, setDayViewDate] = useState<Date | null>(() =>
    initialView === "day" ? (initialDate ? parseLocalDateKey(initialDate) : todayAnchor) : null,
  );
  const dayViewActive = dayViewDate != null;
  // Auto-downgrade 2-week to 1-week on cramped tablet and small-desktop widths.
  // Wider desktops keep 2-week available and rely on the grid's readable min widths.
  const spanWeeks: 1 | 2 | "month" = dayViewActive
    ? 1
    : resolveScheduleSpan(preferredSpan, shouldAutoUseOneWeek);
  useEffect(() => {
    setWeekStart((current) => realignTwoWeekScheduleStart(current, spanWeeks, payPeriodStartDate));
  }, [payPeriodStartDate, spanWeeks]);
  useEffect(() => {
    if (!dayViewActive || !dayViewDate) return;
    const start = getScheduleStartForSpan({ date: dayViewDate, span: 1, payPeriodStartDate });
    setWeekStart((current) => (current.getTime() === start.getTime() ? current : start));
  }, [dayViewActive, dayViewDate, payPeriodStartDate]);
  const [scheduleLoading, setScheduleLoading] = useState(true);
  // Set when the grid has been seeded from the previous visit's snapshot.
  // Deliberately separate from scheduleLoading, which still has to mean "a
  // fetch is in flight" — the draft-visibility and window-sync effects below
  // both gate on it to avoid racing the initial load, so clearing it early
  // would let them fire mid-flight and fight over setShifts.
  const [paintedFromSnapshot, setPaintedFromSnapshot] = useState(openingSnapshot !== null);
  const [staffSearch, setStaffSearch] = useState("");
  const [scheduleSortBy, setScheduleSortBy] = useState<"seniority" | "name">(() => {
    if (typeof window === "undefined") return "seniority";
    return localStorage.getItem("dg-schedule-sort-by") === "name" ? "name" : "seniority";
  });
  const handleSortByChange = useCallback((value: "seniority" | "name") => {
    setScheduleSortBy(value);
    localStorage.setItem("dg-schedule-sort-by", value);
  }, []);
  // My Schedule mode: for regular users, default to showing only their own shifts
  const [isPublishing, setIsPublishing] = useState(false);
  const [cancelingMode, setCancelingMode] = useState<null | "mine" | "all">(null);
  const [, setRecurringShifts] = useState<RecurringShift[]>([]);
  const [isApplyingRecurring, setIsApplyingRecurring] = useState(false);
  const [showPrintOptions, setShowPrintOptions] = useState(false);
  // The grid's order: by department, then within it. Print and the Schedule
  // Builder list focus areas the same way.
  const orderedFocusAreas = useMemo(
    () => orderFocusAreasByDepartment(focusAreas, departments),
    [departments, focusAreas],
  );
  const [activePrintConfig, setActivePrintConfig] = useState<PrintConfig | null>(null);
  const openPrintChoicesRef = useRef<PrintConfig | null>(null);
  const [printingNow, setPrintingNow] = useState(false);
  // Kept while the page is open, so printing again starts from the last choices.
  const [lastPrintConfig, setLastPrintConfig] = useState<PrintConfig | null>(null);
  const printTriggerRef = useRef<HTMLElement | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [showPublishConfirm, setShowPublishConfirm] = useState(false);
  const [showAutoFillConfirm, setShowAutoFillConfirm] = useState(false);
  const [autoFillPreview, setAutoFillPreview] = useState<{
    count: number;
    /** The days a recurring schedule matched but can't fill, and why; empty with none. */
    skipped: string;
    dateRange: string;
    cellKeys: string[];
  } | null>(null);
  const [publishHistory, setPublishHistory] = useState<PublishHistoryEntry[]>([]);
  const [showPublishDiff, setShowPublishDiff] = useState(false);
  const [showPublishHistory, setShowPublishHistory] = useState(false);
  const lastViewedRef = useRef<string | null>(null);
  const pageRootRef = useRef<HTMLDivElement>(null);
  const stickyChromeRef = useRef<HTMLDivElement>(null);
  const toolbarAreaRef = useRef<HTMLDivElement>(null);
  const [activeOperation, setActiveOperation] = useState<ScheduleOperation | null>(null);
  const [isCreatingRepeatSeries, setIsCreatingRepeatSeries] = useState(false);
  const operationDismissTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const operationTrickleIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Coverage Panel ─────────────────────────────────────────────────────────
  const [showCoveragePanel, setShowCoveragePanel] = useState(false);
  // Read by a build finishing later, to tell someone who closed the panel.
  const showCoveragePanelRef = useRef(showCoveragePanel);
  showCoveragePanelRef.current = showCoveragePanel;

  // ── Shift Requests (pickup & swap) ────────────────────────────────────────
  const [showRequestBoard, setShowRequestBoard] = useState(openRequests !== null);
  const [requestBoardTab, setRequestBoardTab] = useState<RequestsParam | null>(openRequests);
  // The request the board opens on, from an alert or a shift's View request.
  const [requestBoardFocusId, setRequestBoardFocusId] = useState<string | null>(openRequestId);
  // Counts each time something sends the board somewhere, so an open one moves.
  const [requestBoardVisit, setRequestBoardVisit] = useState(0);
  // A deep link that arrives while the page is already mounted (a bell click
  // from the schedule itself) moves the grid and opens the board the same way
  // a fresh load does; the caller then clears the parameters from the URL.
  const deepLinkKey = [initialDate, openRequests, openRequestId, initialView]
    .map((part) => part ?? "")
    .join("|");
  // Applied once the week, the staff and the requests have loaded (see below).
  const [pendingShiftRequest, setPendingShiftRequest] = useState<{
    date: string;
    mode: ShiftRequestParam;
  } | null>(initialDate && openShiftRequest ? { date: initialDate, mode: openShiftRequest } : null);
  const handledDeepLinkRef = useRef(deepLinkKey);
  useEffect(() => {
    if (deepLinkKey === "|||") {
      handledDeepLinkRef.current = deepLinkKey;
      return;
    }
    if (handledDeepLinkRef.current !== deepLinkKey) {
      handledDeepLinkRef.current = deepLinkKey;
      if (initialDate) setWeekStart(getWeekStart(parseLocalDateKey(initialDate)));
      if (initialView === "day") {
        setDayViewDate(initialDate ? parseLocalDateKey(initialDate) : todayAnchor);
      }
      if (initialDate && openShiftRequest) {
        setPendingShiftRequest({ date: initialDate, mode: openShiftRequest });
      }
      if (openRequests) {
        setRequestBoardTab(openRequests);
        setRequestBoardFocusId(openRequestId);
        setRequestBoardVisit((visit) => visit + 1);
        setShowRequestBoard(true);
      }
    }
    onDeepLinkHandled();
  }, [
    deepLinkKey,
    initialDate,
    initialView,
    openRequests,
    openRequestId,
    openShiftRequest,
    onDeepLinkHandled,
    todayAnchor,
  ]);

  const currentEmpId = useMemo(() => {
    const selfId = selfUserId(authUser?.id);
    return selfId ? (employees.find((e) => e.userId === selfId)?.id ?? null) : null;
  }, [employees, authUser]);
  const currentEmployee = useMemo(
    () => (currentEmpId ? (employees.find((e) => e.id === currentEmpId) ?? null) : null),
    [employees, currentEmpId],
  );

  const [coverageGapSelection, setCoverageGapSelection] = useState<{
    openShift: GridOpenShift;
    qualifiedAssignmentDefinitions: AssignmentDefinition[];
    selectedAssignmentDefinitionId: number;
  } | null>(null);

  const focusAreaNameById = useMemo(
    () => new Map(focusAreas.map((focusArea) => [focusArea.id, focusArea.name])),
    [focusAreas],
  );
  // Every person a request could name, past and present, sorted for a picker.
  const requestHistoryStaffOptions = useMemo(
    () =>
      employeeDirectory
        .map((e) => ({
          id: e.id,
          name: `${e.firstName} ${e.lastName}`.trim(),
          userId: e.userId,
          avatarColor: e.avatarColor,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [employeeDirectory],
  );
  // An approval publishes on the server, and the grid keeps its own copy of
  // the published days, so it reloads them (set once the loader exists).
  const reloadScheduleAfterRequestRef = useRef<() => void>(() => undefined);
  const shiftRequests = useShiftRequests(
    orgId ?? org?.id ?? null,
    assignmentLabelMap,
    currentEmpId,
    canApproveShiftRequests,
    org?.timezone ?? null,
    null,
    {
      onScheduleChanged: () => reloadScheduleAfterRequestRef.current(),
      impersonating: isImpersonating,
      approvalRequired: org?.requestsNeedApproval,
    },
  );

  // The requests above leave out other people's for anyone who can't review
  // them, so a swap asks which days are taken.
  const waitingDaysOrgId = orgId ?? org?.id ?? null;
  const { data: waitingRequestDays, isLoading: isSwapListLoading } = useQuery({
    queryKey: queryKeys.shiftRequests.waitingDays(waitingDaysOrgId ?? "none"),
    queryFn: () => fetchWaitingRequestDays(waitingDaysOrgId!),
    enabled: waitingDaysOrgId !== null && editPanel !== null,
  });
  const hasWaitingRequest = useMemo(() => {
    const days = new Set(waitingRequestDays);
    return (empId: string, date: Date) => days.has(`${empId}_${formatDateKey(date)}`);
  }, [waitingRequestDays]);

  // ── Open shifts (calloff-spawned pickups) ──
  const [calloffOpenShifts, setCalloffOpenShifts] = useState<GridOpenShift[]>([]);
  const [publicationRangeState, setPublicationRangeState] = useState<PublicationRangeLoadState>(
    () => beginPublicationRangeLoad(),
  );
  const publishedDateRanges = publicationRangeState.ranges;
  const liveCalloffOpenShifts = useMemo(
    () =>
      buildGridCalloffOpenShiftsFromRequests({
        requests: shiftRequests.requests,
        employees,
        startDate: shiftFetchStart,
        endDate: shiftFetchEnd,
        viewerEmpId: currentEmpId,
      }),
    [currentEmpId, employees, shiftFetchEnd, shiftFetchStart, shiftRequests.requests],
  );
  const resolvedCalloffOpenShifts = useMemo(
    () =>
      shiftRequests.loading || shiftRequests.error ? calloffOpenShifts : liveCalloffOpenShifts,
    [calloffOpenShifts, liveCalloffOpenShifts, shiftRequests.error, shiftRequests.loading],
  );

  const monthStart = useMemo(
    () => new Date(weekStart.getFullYear(), weekStart.getMonth(), 1),
    [weekStart],
  );
  const currentPublishWindow = useMemo(() => {
    const startDate = spanWeeks === "month" ? new Date(monthStart) : new Date(weekStart);
    const endDate =
      spanWeeks === "month"
        ? new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0)
        : addDays(weekStart, spanWeeks * 7 - 1);

    return {
      startDate,
      endDate,
      label: `${PUBLISH_WINDOW_DATE_FORMATTER.format(startDate)} to ${PUBLISH_WINDOW_DATE_FORMATTER.format(endDate)}`,
    };
  }, [monthStart, spanWeeks, weekStart]);

  const publishWindowDateRange = useMemo(
    () => ({
      startDateKey: formatDateKey(currentPublishWindow.startDate),
      endDateKey: formatDateKey(currentPublishWindow.endDate),
    }),
    [currentPublishWindow.endDate, currentPublishWindow.startDate],
  );

  // How each shift on screen came to its person through an approved request.
  // Always shown, unlike Highlight changes: it explains whose shift it is.
  const { requestResultForShift, departedShiftsFor } = useShiftRequestStories(
    org?.id,
    {
      startDate: publishWindowDateRange.startDateKey,
      endDate: publishWindowDateRange.endDateKey,
    },
    orgTimeZone,
  );

  // Breakdown for the currently visible publish window — drives the yellow
  // DraftBanner and the publish confirm dialog. Scoping is critical: the
  // publish RPC only commits cells whose date falls in [startDate, endDate],
  // so the banner count and the publish button must agree on the same set.
  const draftBreakdown = useMemo(
    () => computeDraftBreakdown(shifts, notes, publishWindowDateRange),
    [shifts, notes, publishWindowDateRange],
  );
  // What Publish writes: the window from today on. The drafts before today
  // are discarded by the publish (F-253), so the confirmation counts and
  // checks only these and names the rest (F-269). The banner above keeps the
  // whole window: its chips are the key for every draft highlighted on screen.
  const publishRange = useMemo(
    () => publishableDateRange(publishWindowDateRange, todayKey),
    [publishWindowDateRange, todayKey],
  );
  const publishStartDate = useMemo(
    () => parseLocalDateKey(publishRange.startDateKey),
    [publishRange.startDateKey],
  );
  const publishBreakdown = useMemo(
    () => computeDraftBreakdown(shifts, notes, publishRange),
    [shifts, notes, publishRange],
  );
  const pastDraftChanges = draftBreakdown.totalChanges - publishBreakdown.totalChanges;

  // Drafts that exist in the loaded ±90-day data but fall OUTSIDE the current
  // publish window. Surfaced as a secondary notice so the user can navigate
  // to those periods and publish them.
  // Days someone is Away hold drafts their status change wrote; discard
  // leaves those (migration 143).
  const isStatusDraftDay = useCallback(
    (empId: string, dateKey: string) => {
      const range = awayRanges.get(empId);
      return (
        !!range &&
        !range.lastDay &&
        !isBeforeRangeFirstDay(range, dateKey) &&
        isAwayOn(range, dateKey)
      );
    },
    [awayRanges],
  );
  const employeeNamesById = useMemo(
    () =>
      new Map(
        [...employees, ...inactiveEmployees].map((employee) => [
          employee.id,
          getEmployeeDisplayName(employee),
        ]),
      ),
    [employees, inactiveEmployees],
  );
  const keptStatusDraftsNote = useMemo(
    () =>
      describeKeptStatusDrafts(
        statusDraftEmpIds(shifts, publishWindowDateRange, isStatusDraftDay).flatMap((empId) => {
          const name = employeeNamesById.get(empId);
          return name ? [name] : [];
        }),
      ),
    [shifts, publishWindowDateRange, isStatusDraftDay, employeeNamesById],
  );
  // What a discard can remove: it leaves the drafts on someone's Away days
  // (migration 143), so the dialog doesn't count them.
  const discardableShifts = useMemo(() => {
    const kept: typeof shifts = {};
    for (const [key, entry] of Object.entries(shifts)) {
      const dateKey = extractDateKeyFromCellKey(key);
      const empId = key.split("_")[0];
      if (entry?.draftKind != null && dateKey && empId && isStatusDraftDay(empId, dateKey)) {
        continue;
      }
      kept[key] = entry;
    }
    return kept;
  }, [shifts, isStatusDraftDay]);
  const discardAllBreakdown = useMemo(
    () => computeDraftBreakdown(discardableShifts, notes, publishWindowDateRange),
    [discardableShifts, notes, publishWindowDateRange],
  );
  // Local "my drafts" breakdown — filter shifts by updatedBy. Notes can't be
  // filtered client-side (no updatedBy on the local ScheduleNote shape), so
  // they're included whole; the server-side discard with scope="mine" filters
  // notes correctly via updated_by, so any over-count here is purely cosmetic
  // for the dialog summary.
  const mineBreakdown = useMemo(() => {
    const uid = authUser?.id ?? null;
    if (!uid) return discardAllBreakdown;
    const mineShifts: typeof shifts = {};
    for (const [key, entry] of Object.entries(discardableShifts)) {
      if (entry?.updatedBy === uid) mineShifts[key] = entry;
    }
    return computeDraftBreakdown(mineShifts, notes, publishWindowDateRange);
  }, [authUser?.id, discardAllBreakdown, discardableShifts, notes, publishWindowDateRange]);
  const viewPeriodStartOf = useCallback(
    (date: Date) =>
      getViewPeriodStart({ date, span: spanWeeks, payPeriodStartDate, currentStart: weekStart }),
    [spanWeeks, payPeriodStartDate, weekStart],
  );
  const outOfWindowDraftGroups = useMemo(
    () =>
      computeOutOfWindowDraftGroups(
        shifts,
        notes,
        publishWindowDateRange,
        (dateKey) => formatDateKey(viewPeriodStartOf(parseLocalDateKey(dateKey))),
        parseLocalDateKey,
        isStatusDraftDay,
      ),
    [shifts, notes, publishWindowDateRange, viewPeriodStartOf, isStatusDraftDay],
  );
  // Formatted "start–end" label per out-of-window group, shared by the
  // summary sentence (so it names every period, not just a count) and the
  // jump-to-period buttons below it.
  const outOfWindowDraftGroupRanges = useMemo(
    () =>
      outOfWindowDraftGroups.map((group) => {
        const end =
          spanWeeks === "month"
            ? new Date(group.periodStart.getFullYear(), group.periodStart.getMonth() + 1, 0)
            : addDays(group.periodStart, spanWeeks * 7 - 1);
        return `${formatDate(group.periodStart)} - ${formatDate(end)}`;
      }),
    [outOfWindowDraftGroups, spanWeeks],
  );

  const periodNoun =
    spanWeeks === "month"
      ? "month"
      : spanWeeks === 2
        ? payPeriodStartDate
          ? "pay period"
          : "period"
        : "week";

  const hasUnpublishedChanges = draftBreakdown.totalChanges > 0;

  const editorBreakdowns = useMemo(
    () => computeEditorDraftBreakdowns(shifts, notes, authUser?.id ?? null, publishWindowDateRange),
    [shifts, notes, authUser?.id, publishWindowDateRange],
  );
  const publishEditorBreakdowns = useMemo(
    () => computeEditorDraftBreakdowns(shifts, notes, authUser?.id ?? null, publishRange),
    [shifts, notes, authUser?.id, publishRange],
  );
  // Super admins see both "discard mine" and "discard all" options only when
  // the org actually has drafts from other editors (i.e. mine totals differ).
  const showOrganizationDiscardScope =
    isSuperAdmin && mineBreakdown.totalChanges !== discardAllBreakdown.totalChanges;

  const openDiscardConfirm = useCallback(() => {
    setShowDiscardConfirm(true);
  }, []);

  const closeDiscardConfirm = useCallback(() => {
    if (cancelingMode) return;
    setShowDiscardConfirm(false);
  }, [cancelingMode]);

  const stopOperationTrickle = useCallback(() => {
    if (operationTrickleIntervalRef.current) {
      clearInterval(operationTrickleIntervalRef.current);
      operationTrickleIntervalRef.current = null;
    }
  }, []);

  const clearOperationDismissTimeout = useCallback(() => {
    if (operationDismissTimeoutRef.current) {
      clearTimeout(operationDismissTimeoutRef.current);
      operationDismissTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopOperationTrickle();
      clearOperationDismissTimeout();
    };
  }, [clearOperationDismissTimeout, stopOperationTrickle]);

  const startScheduleOperation = useCallback(
    (operation: ScheduleOperation) => {
      stopOperationTrickle();
      clearOperationDismissTimeout();
      setActiveOperation({
        ...operation,
        progress: clampProgress(operation.progress),
      });
    },
    [clearOperationDismissTimeout, stopOperationTrickle],
  );

  const updateScheduleOperation = useCallback(
    (kind: ScheduleOperation["kind"], updates: Partial<Omit<ScheduleOperation, "kind">>) => {
      setActiveOperation((current) => {
        if (!current || current.kind !== kind) return current;
        return {
          ...current,
          ...updates,
          progress: updates.progress == null ? current.progress : clampProgress(updates.progress),
        };
      });
    },
    [],
  );

  const startOperationTrickle = useCallback(
    (kind: ScheduleOperation["kind"], ceiling = 85) => {
      stopOperationTrickle();
      operationTrickleIntervalRef.current = setInterval(() => {
        setActiveOperation((current) => {
          if (!current || current.kind !== kind) return current;
          if (current.progress >= ceiling) return current;
          const remaining = ceiling - current.progress;
          const increment = Math.max(1, Math.round(remaining * 0.18));
          return {
            ...current,
            progress: clampProgress(Math.min(ceiling, current.progress + increment)),
          };
        });
      }, 240);
    },
    [stopOperationTrickle],
  );

  const finishScheduleOperation = useCallback(
    (kind: ScheduleOperation["kind"], detail?: string) => {
      stopOperationTrickle();
      clearOperationDismissTimeout();
      setActiveOperation((current) => {
        if (!current || current.kind !== kind) return current;
        return {
          ...current,
          progress: 100,
          detail: detail ?? current.detail,
        };
      });
      operationDismissTimeoutRef.current = setTimeout(() => {
        setActiveOperation((current) => (current?.kind === kind ? null : current));
        operationDismissTimeoutRef.current = null;
      }, OPERATION_MODAL_DISMISS_MS);
    },
    [clearOperationDismissTimeout, stopOperationTrickle],
  );

  const clearScheduleOperation = useCallback(
    (kind: ScheduleOperation["kind"]) => {
      stopOperationTrickle();
      clearOperationDismissTimeout();
      setActiveOperation((current) => (current?.kind === kind ? null : current));
    },
    [clearOperationDismissTimeout, stopOperationTrickle],
  );

  const [currentUser, setCurrentUser] = useState<{
    id: string;
    name: string;
  } | null>(null);

  /**
   * Establish the presence identity as early as possible.
   *
   * Presence and cell locking both key off this, and `lockCell` is a no-op
   * without it. It used to be resolved at the tail of the schedule fetch, so
   * every page load had a window where the editor published no avatar and
   * clicking a cell silently took no lock. `authUser` already carries the id,
   * which is the only part either mechanism needs; the display name starts as
   * a readable fallback and is upgraded when the identity call returns.
   */
  useEffect(() => {
    if (!authUser) {
      setCurrentUser(null);
      return;
    }

    // Publish presence exactly once per identity. Each track() adds its own
    // presence entry rather than replacing the previous one, so announcing a
    // provisional name and then correcting it left two entries for one editor,
    // and untracking on leave only cleared one. The leftover kept that person
    // looking present to everyone else. Resolving the name first still shows
    // the avatar promptly: this is one short call, not the whole grid load.
    let cancelled = false;
    void fetchAccountIdentity()
      .then((identity) => {
        if (cancelled) return;
        const name = identity.displayName || authUser.email?.split("@")[0] || "Unknown";
        setCurrentUser((prev) =>
          prev?.id === authUser.id && prev.name === name ? prev : { id: authUser.id, name },
        );
      })
      .catch(() => {
        if (cancelled) return;
        const fallback = authUser.email?.split("@")[0] || "Unknown";
        setCurrentUser((prev) =>
          prev?.id === authUser.id ? prev : { id: authUser.id, name: fallback },
        );
      });
    return () => {
      cancelled = true;
    };
  }, [authUser]);
  const orgIdForSession = org?.id ?? null;
  const editorSessionId = useMemo(() => {
    if (!orgIdForSession) return newEditorSessionId();
    const existing = scheduleEditorSessionIds.get(orgIdForSession);
    if (existing) return existing;
    const created = newEditorSessionId();
    scheduleEditorSessionIds.set(orgIdForSession, created);
    return created;
  }, [orgIdForSession]);
  const editorSessionIdRef = useRef(editorSessionId);
  editorSessionIdRef.current = editorSessionId;
  const [showSessionEndedDialog, setShowSessionEndedDialog] = useState(false);
  const isScheduleEditor = canEditShifts || canEditNotes;

  const profileNameCache = useRef<Map<string, string>>(new Map());
  const [auditInfo, setAuditInfo] = useState<{
    createdByName: string | null;
    updatedByName: string | null;
    createdAt: string | null;
    updatedAt: string | null;
  } | null>(null);

  const collectCellNotesSnapshot = useCallback(
    (empId: string, date: Date): Record<number, DraftNoteState[]> => {
      const dateKey = formatDateKey(date);
      const cellKey = `${empId}_${dateKey}`;
      const snapshot: Record<number, DraftNoteState[]> = {};

      for (const focusArea of focusAreas) {
        const noteKey = `${cellKey}_${focusArea.id}`;
        const noteList = notesRef.current[noteKey];
        if (noteList?.length) {
          snapshot[focusArea.id] = cloneDraftNotes(noteList);
        }
      }

      const genericNotes = notesRef.current[cellKey];
      if (genericNotes?.length) {
        snapshot[-1] = cloneDraftNotes(genericNotes);
      }

      return snapshot;
    },
    [focusAreas],
  );

  const buildEditSessionFingerprint = useCallback(
    (shift: ShiftMap[string] | null, notesByFocusArea: Record<number, DraftNoteState[]>): string =>
      JSON.stringify({
        shift: serializeShiftSnapshot(shift),
        notes: serializeNotesSnapshot(notesByFocusArea),
      }),
    [],
  );

  const computeEditSessionDirty = useCallback(
    (
      baseFingerprint: string,
      draftShift: ShiftMap[string] | null,
      draftNotes: Record<number, DraftNoteState[]>,
    ): boolean => buildEditSessionFingerprint(draftShift, draftNotes) !== baseFingerprint,
    [buildEditSessionFingerprint],
  );

  const startEditSession = useCallback(
    (modal: EditModalState) => {
      const cellKey = `${modal.empId}_${formatDateKey(modal.date)}`;
      const baseShift = cloneShiftEntry(shiftsRef.current[cellKey]);
      const baseNotes = collectCellNotesSnapshot(modal.empId, modal.date);
      const baseFingerprint = buildEditSessionFingerprint(baseShift, baseNotes);

      setEditPanel(modal);
      setEditSessionDraft({
        cellKey,
        baseShift,
        draftShift: cloneShiftEntry(baseShift),
        baseNotes,
        draftNotes: Object.fromEntries(
          Object.entries(baseNotes).map(([focusAreaId, noteList]) => [
            Number(focusAreaId),
            cloneDraftNotes(noteList),
          ]),
        ),
        baseVersion: baseShift?.version,
        baseFingerprint,
        isDirty: false,
        isStale: false,
      });
    },
    [buildEditSessionFingerprint, collectCellNotesSnapshot],
  );

  // ── Clipboard state (copy-paste shifts) ───────────────────────────────────
  const [clipboard, setClipboard] = useState<ScheduleCellInput | null>(null);
  // Right after a copy the grid fades whoever can't take it, until Escape or
  // the next click. The copy itself stays, to paste again later.
  const [showsCopyFit, setShowsCopyFit] = useState(false);
  useEffect(() => {
    if (!showsCopyFit) return;
    const end = () => setShowsCopyFit(false);
    const endOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") end();
    };
    const endOnClick = (event: PointerEvent) => {
      if (event.button === 0) end();
    };
    window.addEventListener("keydown", endOnEscape);
    window.addEventListener("pointerdown", endOnClick);
    return () => {
      window.removeEventListener("keydown", endOnEscape);
      window.removeEventListener("pointerdown", endOnClick);
    };
  }, [showsCopyFit]);

  // ── Context menu state ────────────────────────────────────────────────────
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [pendingClearShift, setPendingClearShift] = useState<{
    empId: string;
    date: Date;
    empName: string;
    shiftLabel: string;
  } | null>(null);
  const [isBulkDeleteMode, setIsBulkDeleteMode] = useState(false);
  const [bulkDeleteSelectedKeys, setBulkDeleteSelectedKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const [showBulkDeleteReview, setShowBulkDeleteReview] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [pendingPasteOver, setPendingPasteOver] = useState<{
    empId: string;
    date: Date;
    existingLabel: string;
    pasteEntry: ScheduleCellInput;
  } | null>(null);
  const [pendingClaimShift, setPendingClaimShift] = useState<GridOpenShift | null>(null);
  const [isClaimShiftPending, setIsClaimShiftPending] = useState(false);
  // Read-only info view for scheduler/admin viewers who can see every open
  // shift but aren't personally eligible to claim a given one for themselves.
  const [openShiftDetails, setOpenShiftDetails] = useState<GridOpenShift | null>(null);
  const [staffingOpenShift, setStaffingOpenShift] = useState<GridOpenShift | null>(null);
  const [pendingCoverageGapVolunteer, setPendingCoverageGapVolunteer] = useState<{
    assignmentLabel: string;
    date: string;
    focusAreaId: number;
    input: ScheduleCellInput;
  } | null>(null);
  const [isCoverageGapVolunteerPending, setIsCoverageGapVolunteerPending] = useState(false);

  const realtimeChannelRef = useRef<BrowserRealtimeChannel | null>(null);
  const draftChangedDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const {
    sendBroadcast: sendReliableBroadcast,
    flushPendingBroadcasts,
    resetPendingBroadcasts,
  } = useReliableRealtimeBroadcasts(realtimeChannelRef);
  // Draft diffs travel on an editor-only topic (migration 035 refuses a
  // viewer's join), with their own pending queue so a publish can drop a
  // queued diff without touching the shared channel's queue.
  const draftsChannelRef = useRef<BrowserRealtimeChannel | null>(null);
  const {
    sendBroadcast: sendDraftBroadcast,
    flushPendingBroadcasts: flushPendingDraftBroadcasts,
    clearPendingBroadcast: clearPendingDraftBroadcast,
    resetPendingBroadcasts: resetPendingDraftBroadcasts,
  } = useReliableRealtimeBroadcasts(draftsChannelRef);

  // Refs for values used by the realtime channel — reading from refs avoids
  // tearing down & recreating the channel when these change.
  // Presence publishes once per identity (see above), so it waits for
  // permissions, which carry your stored avatar color, and goes out with it.
  const presenceUser = useMemo(
    () =>
      currentUser && !permsLoading ? { ...currentUser, avatarColor: ownAvatarColor ?? null } : null,
    [currentUser, permsLoading, ownAvatarColor],
  );
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;
  const canEditShiftsRef = useRef(canEditShifts);
  canEditShiftsRef.current = canEditShifts;
  const permsLoadingRef = useRef(permsLoading);
  permsLoadingRef.current = permsLoading;
  const currentOrgIdRef = useRef(org?.id ?? null);
  currentOrgIdRef.current = org?.id ?? null;
  const canEditNotesRef = useRef(canEditNotes);
  canEditNotesRef.current = canEditNotes;
  // Stable refs for map objects — avoids recreating callbacks when maps get new
  // references (which happens on every React Query revalidation).
  const assignmentLabelMapRef = useRef(assignmentLabelMap);
  assignmentLabelMapRef.current = assignmentLabelMap;
  const absenceTypeMapRef = useRef(absenceTypeMap);
  absenceTypeMapRef.current = absenceTypeMap;

  // ── Shared refetch helper (eliminates 4x duplication) ──────────────────────
  //
  // `opts.ensureStart` / `opts.ensureEnd` widen the fetch window beyond the
  // currently-loaded one when a caller knows it just touched a date outside
  // that band (e.g. import-previous into a far-out period). `opts.recenter`
  // replaces the loaded window with `[ensureStart, ensureEnd]` outright
  // instead of widening — used when a navigation jump is far enough that
  // widening would approach the server's 366-day range cap (see the
  // "sync loaded window to current view" effect below). A bare call refetches
  // the live loaded window, read when the call starts rather than from the
  // caller's closure, and every fetch records its bounds in `loadedShiftWindow`.
  const visibleWindowRef = useRef({ start: "", end: "" });
  // When the newest read of the dates on screen began, so a change it already
  // holds isn't read a second time.
  const gridReadAtRef = useRef(0);
  const refetchScheduleData = useCallback(
    async (opts?: {
      ensureStart?: string;
      ensureEnd?: string;
      recenter?: boolean;
      /** Refresh only these loaded dates, leaving the window as it is. */
      only?: { start: string; end: string };
    }) => {
      if (!org) return;
      const orgId = org.id;
      const loaded = loadedShiftWindowRef.current;
      const recenter = Boolean(opts?.recenter && opts.ensureStart && opts.ensureEnd);
      const fetchedWindow = opts?.only
        ? opts.only
        : recenter && opts?.ensureStart && opts.ensureEnd
          ? { start: opts.ensureStart, end: opts.ensureEnd }
          : widenFetchWindow(loaded.start, loaded.end, opts);
      const { start, end } = fetchedWindow;
      const readAt = Date.now();
      const startedAt = localWrites.current.generation;
      const [fetchedShifts, noteRows] = await Promise.all([
        fetchShifts(
          orgId,
          canEditShiftsRef.current,
          assignmentLabelMapRef.current,
          absenceTypeMapRef.current,
          start,
          end,
          segmentCompatibility,
        ),
        fetchScheduleNotes(orgId, start, end),
      ]);
      // An org switch while this was in flight: these cells are not the new org's.
      if (currentOrgIdRef.current !== orgId) return;
      const reconciled = reconcileFetchedWindow({
        fetched: { shifts: fetchedShifts, notes: buildScheduleNoteMap(noteRows) },
        current: { shifts: shiftsRef.current, notes: notesRef.current },
        ledger: localWrites.current,
        startedAt,
        pendingCellKeys: pendingShiftWrites.current.keys(),
      });
      // A recenter drops the old window on purpose. Anything else may land after
      // the window grew, so it replaces only the dates it fetched.
      const nextWindow = recenter
        ? fetchedWindow
        : mergeLoadedWindows(loadedShiftWindowRef.current, fetchedWindow);
      const shiftData = recenter
        ? reconciled.shifts
        : replaceWithinWindow(shiftsRef.current, reconciled.shifts, fetchedWindow);
      const noteMap = recenter
        ? reconciled.notes
        : replaceWithinWindow(notesRef.current, reconciled.notes, fetchedWindow);
      shiftsRef.current = shiftData;
      notesRef.current = noteMap;
      setShifts(shiftData);
      setNotes(noteMap);
      commitLoadedShiftWindow(nextWindow);
      if (!permsLoadingRef.current) {
        writeScheduleWindow(queryClient, orgId, {
          window: nextWindow,
          shifts: shiftData,
          notes: noteMap,
          canEditShifts: canEditShiftsRef.current,
        });
      }
      lastRefetchAtRef.current = Date.now();
      if (start <= visibleWindowRef.current.start && end >= visibleWindowRef.current.end) {
        gridReadAtRef.current = Math.max(gridReadAtRef.current, readAt);
      }
      return { shiftData, noteMap };
    },
    [org, commitLoadedShiftWindow],
  );

  // A refresh of what is already loaded (returning to the tab, a peer's
  // publish or discard) fetches the dates on screen first and the rest of the
  // window when the browser is idle, so the grid updates without waiting on
  // months nobody is looking at (F-138). A newer refresh drops a pending rest.
  visibleWindowRef.current = {
    start: formatDateKey(currentPublishWindow.startDate),
    end: formatDateKey(currentPublishWindow.endDate),
  };
  const backfillGenerationRef = useRef(0);
  const refetchVisibleFirst = useCallback(async () => {
    const generation = ++backfillGenerationRef.current;
    const { first, rest } = splitVisibleFirst(
      loadedShiftWindowRef.current,
      visibleWindowRef.current,
    );
    const result = await refetchScheduleData({ only: first });
    if (rest.length === 0) return result;
    const backfill = async () => {
      for (const range of rest) {
        if (backfillGenerationRef.current !== generation) return;
        await refetchScheduleData({ only: range });
      }
    };
    const run = () => {
      backfill().catch((err: unknown) => Sentry.captureException(err));
    };
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(run, { timeout: 2000 });
    } else {
      setTimeout(run, 200);
    }
    return result;
  }, [refetchScheduleData]);

  // Load schedule-specific data (shifts, notes, recurring, publish history) once org data is ready.
  const scheduleLoadStarted = useRef(false);
  // The org + window the published ranges have already been fetched for, so the
  // window-change effect below doesn't re-request what the initial load just
  // fetched inside its own Promise.all (build plan item 28).
  const publishedRangesWindowRef = useRef<string | null>(null);
  const fullWindowLoadedRef = useRef(false);
  const fullWindowFailuresRef = useRef(0);
  const fullWindowRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevOrgIdRef = useRef<string | null>(openingSnapshot && org ? org.id : null);
  // The initial load reads edit, recurring and publish-history permissions, and
  // with them unresolved it fetched as staff: no recurring shifts, staff-mode
  // history, and a snapshot tagged as a viewer's. So it waits for them, up to
  // PERMISSIONS_WAIT_MS, and then loads as before.
  const [permissionsWaitExpiredFor, setPermissionsWaitExpiredFor] = useState<string | null>(null);
  // A failed initial load is retried once on its own, then shown with a way to
  // try again rather than as an empty grid. Each attempt re-runs the load.
  const [scheduleLoadAttempt, setScheduleLoadAttempt] = useState(0);
  const [scheduleLoadFailed, setScheduleLoadFailed] = useState(false);
  // The last visit's schedule stayed on screen because fetching a newer one failed.
  const [scheduleOutOfDate, setScheduleOutOfDate] = useState(false);
  const scheduleLoadAutoRetriedRef = useRef(false);
  // What the initial load is still waiting on, for the loading screen's report.
  const pendingScheduleLoadsRef = useRef(new Set<string>());
  useEffect(() => {
    if (!permsLoading || orgLoading || !org) return;
    const orgId = org.id;
    const timer = setTimeout(() => setPermissionsWaitExpiredFor(orgId), PERMISSIONS_WAIT_MS);
    return () => clearTimeout(timer);
  }, [permsLoading, orgLoading, org]);
  useEffect(() => {
    // Reset load guards when org changes (e.g. org switcher)
    if (org && org.id !== prevOrgIdRef.current) {
      prevOrgIdRef.current = org.id;
      scheduleLoadStarted.current = false;
      fullWindowLoadedRef.current = false;
      fullWindowFailuresRef.current = 0;
      publishedRangesWindowRef.current = null;
      scheduleLoadAutoRetriedRef.current = false;
      commitLoadedShiftWindow({ start: defaultShiftFetchStart, end: defaultShiftFetchEnd });
      setPublicationRangeState(beginPublicationRangeLoad());
    }
    if (orgLoading || !org || scheduleLoadStarted.current) return;
    if (permsLoading && permissionsWaitExpiredFor !== org.id) return;
    scheduleLoadStarted.current = true;
    const orgId = org.id;

    // The week start is realigned to the pay period a render after org data
    // arrives, so the first paint can show earlier dates than this render's.
    const firstPaintRange = getFirstPaintRange(
      publishWindowDateRange,
      formatDateKey(realignTwoWeekScheduleStart(weekStart, spanWeeks, payPeriodStartDate)),
    );
    const firstWindow = getInitialFetchWindow(firstPaintRange);

    // Paint the previous visit's grid immediately while the fetch below
    // refreshes it. Coming back to /schedule otherwise blocked on refetching
    // the whole default window before anything rendered. readScheduleWindow
    // returns null unless the snapshot is this org's and was taken under the
    // same edit permission, so a stale or wrong-shaped grid never shows. A
    // snapshot of other weeks would show the ones on screen as empty, so it
    // must also cover them.
    const cachedWindow = readCoveringWindow(queryClient, orgId, canEditShifts, firstWindow);
    if (cachedWindow && cachedWindow !== openingSnapshot) {
      shiftsRef.current = cachedWindow.shifts;
      notesRef.current = cachedWindow.notes;
      setShifts(cachedWindow.shifts);
      setNotes(cachedWindow.notes);
      commitLoadedShiftWindow(cachedWindow.window);
      setPaintedFromSnapshot(true);
    }

    // With nothing painted yet, fetch only what is on screen and paint from
    // that; the full-window effect below loads the rest afterwards. A painted
    // snapshot is not waiting on this fetch, so it refreshes the full window.
    const { start: initialStart, end: initialEnd } = cachedWindow
      ? getFullFetchWindow(
          firstWindow,
          { start: defaultShiftFetchStart, end: defaultShiftFetchEnd },
          firstPaintRange,
        )
      : firstWindow;
    // Claim this window before the fetch below runs, so the window-change
    // effect treats the initial load as the fetch for it rather than issuing
    // a second, identical request on every mount.
    publishedRangesWindowRef.current = `${orgId}|${initialStart}|${initialEnd}`;

    const attempt = scheduleLoadAttempt;
    const track = <T,>(label: string, promise: Promise<T>): Promise<T> => {
      const key = `${label}#${attempt}`;
      pendingScheduleLoadsRef.current.add(key);
      return promise.finally(() => pendingScheduleLoadsRef.current.delete(key));
    };

    // The deadline frees the loading screen. A painted snapshot shows no loading
    // screen, and its refresh covers the whole default window, which can be
    // slow for a large organization, so it is left to finish.
    const withLoadingDeadline = <T,>(promise: Promise<T>): Promise<T> =>
      cachedWindow ? promise : settleWithRequestTimeout(promise, SCHEDULE_LOAD_TIMEOUT_MS);

    async function loadSchedule() {
      let retrying = false;
      try {
        const startedAt = localWrites.current.generation;
        const lastViewedPromise = getScheduleLastViewed(orgId).catch(() => null);
        // Staff always need the current window's chips, including on a first
        // visit when no last-viewed baseline exists. Publish-capable users keep
        // the existing acknowledgement/history workflow instead. Nothing on the
        // first paint needs it, so it runs beside the cells rather than after.
        const recentPublishesPromise = lastViewedPromise.then((lastViewed) =>
          fetchRecentPublishHistory(
            orgId,
            lastViewed,
            !canNavigatePublishHistory,
            !canNavigatePublishHistory
              ? { startDate: defaultShiftFetchStart, endDate: defaultShiftFetchEnd }
              : undefined,
          ).catch(() => [] as PublishHistoryEntry[]),
        );
        const [
          fetchedShifts,
          noteRows,
          recShifts,
          lastViewed,
          initialCalloffOpenShifts,
          initialPublishedDateRanges,
        ] = await withLoadingDeadline(
          Promise.all([
            track(
              "shifts",
              fetchShifts(
                orgId,
                canEditShifts,
                assignmentLabelMap,
                absenceTypeMap,
                initialStart,
                initialEnd,
                segmentCompatibility,
              ),
            ),
            track("notes", fetchScheduleNotes(orgId, initialStart, initialEnd)),
            canViewRecurringShifts
              ? track(
                  "recurring",
                  fetchRecurringShifts(orgId, undefined, assignmentLabelMap, false, absenceTypeMap),
                )
              : Promise.resolve([] as RecurringShift[]),
            track("lastViewed", lastViewedPromise),
            track(
              "openShifts",
              fetchCalloffOpenShifts(orgId, initialStart, initialEnd, assignmentLabelMap).catch(
                (err) => {
                  Sentry.captureException(err, {
                    tags: { component: "calloff_open_shifts" },
                    extra: {
                      context: "schedule.initial_calloff_open_shifts",
                      orgId,
                      startDate: initialStart,
                      endDate: initialEnd,
                    },
                  });
                  toast.error("Couldn't load the open shifts. Refresh and try again.");
                  return [] as GridOpenShift[];
                },
              ),
            ),
            track(
              "publishedRanges",
              fetchPublishedDateRanges(orgId, initialStart, initialEnd)
                .then(completePublicationRangeLoad)
                .catch((err) => {
                  Sentry.captureException(err, {
                    extra: {
                      context: "schedule.initial_published_ranges",
                      orgId,
                      startDate: initialStart,
                      endDate: initialEnd,
                    },
                  });
                  return failPublicationRangeLoad();
                }),
            ),
          ]),
        );

        if (currentOrgIdRef.current !== orgId) return;
        lastViewedRef.current = lastViewed;
        commitLoadedShiftWindow({ start: initialStart, end: initialEnd });

        // A save made on the cached grid painted above can land before this
        // fetch does.
        const { shifts: shiftData, notes: noteMap } = reconcileFetchedWindow({
          fetched: { shifts: fetchedShifts, notes: buildScheduleNoteMap(noteRows) },
          current: { shifts: shiftsRef.current, notes: notesRef.current },
          ledger: localWrites.current,
          startedAt,
          pendingCellKeys: pendingShiftWrites.current.keys(),
        });
        shiftsRef.current = shiftData;
        notesRef.current = noteMap;
        setShifts(shiftData);
        setNotes(noteMap);
        // Tagged with a permission still unknown, a scheduler's grid (drafts and
        // all) could later be painted for a viewer. The live value, not this
        // load's: permissions can resolve while it is in flight.
        if (!permsLoadingRef.current) {
          writeScheduleWindow(queryClient, orgId, {
            window: { start: initialStart, end: initialEnd },
            shifts: shiftData,
            notes: noteMap,
            canEditShifts: canEditShiftsRef.current,
          });
        }
        setRecurringShifts(recShifts);
        setCalloffOpenShifts(initialCalloffOpenShifts);
        setPublicationRangeState(initialPublishedDateRanges);
        setScheduleLoadFailed(false);
        setScheduleOutOfDate(false);
        void recentPublishesPromise.then(applyInitialPublishHistory);
      } catch (err) {
        Sentry.captureException(err, {
          tags: { component: "schedule_load" },
          extra: { orgId, attempt, pending: [...pendingScheduleLoadsRef.current] },
        });
        if (currentOrgIdRef.current !== orgId) return;
        if (!scheduleLoadAutoRetriedRef.current) {
          // A dropped connection or a request that never answered usually
          // succeeds the second time, so try once more before saying so.
          scheduleLoadAutoRetriedRef.current = true;
          retrying = true;
          scheduleLoadStarted.current = false;
          setScheduleLoadAttempt((n) => n + 1);
          return;
        }
        if (cachedWindow) {
          setScheduleOutOfDate(true);
          toast.error("Couldn't refresh the schedule. It may be out of date.");
        } else {
          setScheduleLoadFailed(true);
        }
      } finally {
        if (!retrying) setScheduleLoading(false);
      }
    }

    function applyInitialPublishHistory(recentPublishes: PublishHistoryEntry[]) {
      if (currentOrgIdRef.current !== orgId) return;
      if (recentPublishes.length > 0) {
        // The grid is usable before this lands, so a publish or a picked
        // history entry may have set the history first; that one is newer.
        setPublishHistory((current) => (current.length > 0 ? current : recentPublishes));
      }

      // Fire-and-forget: update last-viewed timestamp for this user, only once
      // the history above has been read against the old one.
      void updateScheduleLastViewed(orgId);
    }
    loadSchedule();
  }, [orgLoading, org, permsLoading, permissionsWaitExpiredFor, scheduleLoadAttempt]);

  const retryScheduleLoad = useCallback(() => {
    scheduleLoadStarted.current = false;
    fullWindowLoadedRef.current = false;
    fullWindowFailuresRef.current = 0;
    setScheduleLoadFailed(false);
    setScheduleLoading(true);
    setScheduleLoadAttempt((n) => n + 1);
  }, []);

  // Resolve a user UUID to a display name via profiles table (cached).
  const resolveUserName = useCallback(
    async (userId: string | null | undefined): Promise<string | null> => {
      if (!org?.id || !userId) return null;
      const cached = profileNameCache.current.get(userId);
      if (cached) return cached;
      try {
        const { names } = await fetchScheduleActorNames({
          ids: [userId],
          orgId: org.id,
        });
        const name = names[userId] ?? null;
        if (name) {
          profileNameCache.current.set(userId, name);
          return name;
        }
        // Profile deleted or has no name — cache fallback to avoid re-fetching
        profileNameCache.current.set(userId, "Deleted user");
        return "Deleted user";
      } catch {
        return null;
      }
    },
    [org?.id],
  );

  const {
    refreshPresence,
    clearPresenceState,
    endCurrentSession,
    removeRemoteSession,
    onlineUsers,
    sameAccountSessions,
    isSessionEnded,
    syncPresence,
    announceEditingCell,
    handleEditingCellBroadcast,
    editingCells,
  } = useSchedulePresence(
    realtimeChannelRef,
    presenceUser,
    editorSessionId,
    isScheduleEditor,
    isScheduleEditor,
    sendReliableBroadcast,
  );
  /**
   * Who else has each cell open. Informational only: the grid draws a marker and
   * nothing consults it before allowing an edit.
   */
  const localSessionEndedRef = useRef(isSessionEnded);
  localSessionEndedRef.current = isSessionEnded;

  /**
   * Editor display names for the publish confirmation, resolved only when that
   * dialog is opened. Authors are user ids, and the people who left drafts
   * behind are frequently not online, so their names cannot come from presence.
   */
  const [editorNames, setEditorNames] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!showPublishConfirm || !org) return;
    const missing = editorBreakdowns
      .filter((row) => !row.isCurrentUser && row.editorId !== UNATTRIBUTED_EDITOR_ID)
      .map((row) => row.editorId)
      .filter((id) => !(id in editorNames));
    if (missing.length === 0) return;

    let cancelled = false;
    void fetchScheduleActorNames({ ids: missing, orgId: org.id })
      .then(({ names }) => {
        if (cancelled) return;
        setEditorNames((prev) => ({ ...prev, ...names }));
      })
      // Names are an enhancement; the dialog still shows correct counts without
      // them, so a failure must not block publishing.
      .catch((error) => Sentry.captureException(error));
    return () => {
      cancelled = true;
    };
  }, [showPublishConfirm, org, editorBreakdowns, editorNames]);

  /**
   * Everyone else on the schedule right now, drafts or not. Publish no longer
   * blocks on cell locks, so this is what tells the publisher that someone is
   * mid-change. Draft-based rows cannot cover it: a colleague who has just
   * started has nothing attributed to them yet.
   */
  const publishActiveEditors = useMemo<PublishActiveEditor[]>(
    () =>
      onlineUsers
        .filter((user) => !user.isSameUser)
        .map((user) => ({ userId: user.userId, name: user.userName })),
    [onlineUsers],
  );

  const publishEditorRows = useMemo<PublishEditorRow[]>(() => {
    const onlineUserIds = new Set(onlineUsers.map((user) => user.userId));
    return publishEditorBreakdowns.map((row) => ({
      ...row,
      name: editorNames[row.editorId] ?? null,
      isOnline: onlineUserIds.has(row.editorId),
    }));
  }, [publishEditorBreakdowns, editorNames, onlineUsers]);

  /**
   * Loads role and email for the editors on screen, only once the roster is
   * actually opened. A failure is silent by design: the card degrades to names,
   * which is still useful, and a popover is no place for an error toast.
   */
  const handlePresenceRosterOpen = useCallback(() => {
    if (!org) return;
    const missing = onlineUsers
      .filter((user) => !user.isSameUser)
      .map((user) => user.userId)
      .filter((userId) => !requestedPresenceProfileIdsRef.current.has(userId));
    if (missing.length === 0) return;

    for (const userId of missing) requestedPresenceProfileIdsRef.current.add(userId);

    void fetchSchedulePresenceProfiles({ orgId: org.id, userIds: missing })
      .then(({ profiles }) => {
        if (profiles.length === 0) return;
        setPresenceProfiles((prev) => {
          const next = new Map(prev);
          for (const profile of profiles) {
            next.set(profile.userId, { orgRole: profile.orgRole, email: profile.email });
          }
          return next;
        });
      })
      .catch((error) => {
        // Allow a retry on the next open rather than caching the failure.
        for (const userId of missing) requestedPresenceProfileIdsRef.current.delete(userId);
        Sentry.captureException(error);
      });
  }, [onlineUsers, org]);
  /**
   * The half of the cell guard that is never negotiable: an ended editor
   * session must not mutate anything. Split out so range-wide actions can
   * enforce it without also inheriting per-cell lock blocking.
   */
  const guardActiveSession = useCallback((): boolean => {
    if (localSessionEndedRef.current) {
      setShowSessionEndedDialog(true);
      return false;
    }
    return true;
  }, []);

  const {
    importPreview,
    importResults,
    showImportConfirm,
    showImportResults,
    isImportingPrevious,
    handleImportPreviousPreview,
    handleImportPrevious,
    cancelImportConfirm,
    closeImportResults,
  } = useScheduleImport({
    org,
    spanWeeks,
    weekStart,
    todayKey,
    employeeNameById,
    refetchScheduleData,
    startScheduleOperation,
    updateScheduleOperation,
    finishScheduleOperation,
    clearScheduleOperation,
    canMutateCells: guardActiveSession,
  });
  // Resolve audit metadata (created/updated by names) when the edit panel opens.
  useEffect(() => {
    if (!editPanel || !canEditShifts) {
      setAuditInfo(null);
      return;
    }
    const key = `${editPanel.empId}_${formatDateKey(editPanel.date)}`;
    const meta = shifts[key];
    if (!meta?.createdBy && !meta?.updatedBy) {
      setAuditInfo(null);
      return;
    }

    let cancelled = false;
    (async () => {
      const viewerId = authUser?.id ?? currentUser?.id ?? null;
      // The viewer's own changes read "Added by you".
      const nameOf = (userId: string | null | undefined) =>
        userId && userId === viewerId ? Promise.resolve("you") : resolveUserName(userId);
      const [createdByName, updatedByName] = await Promise.all([
        nameOf(meta.createdBy),
        nameOf(meta.updatedBy),
      ]);
      if (!cancelled) {
        const wasActuallyUpdated = wasChangedAfterAdded(meta, publishedDateRanges);
        setAuditInfo({
          createdByName,
          updatedByName: wasActuallyUpdated ? updatedByName : null,
          createdAt: meta.createdAt ?? null,
          updatedAt: wasActuallyUpdated ? (meta.updatedAt ?? null) : null,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    canEditShifts,
    editPanel,
    shifts,
    publishedDateRanges,
    resolveUserName,
    authUser?.id,
    currentUser?.id,
  ]);

  // Batch-fetch profile names for draft authors and publishers (publish tooltips).
  const [auditNames, setAuditNames] = useState<Map<string, string>>(new Map());
  const needsAuditNames =
    publishHistory.length > 0 ||
    corrections.size > 0 ||
    publishedDateRanges.some((range) => !!range.publishedBy) ||
    Object.values(shifts).some(
      (entry) => entry.isDraft && (!!entry.updatedBy || !!entry.createdBy),
    );
  useEffect(() => {
    if (!needsAuditNames) return;
    // Collect unique creator/updater UUIDs not yet in the cache
    const uncached = new Set<string>();
    for (const entry of Object.values(shifts)) {
      if (entry.createdBy && !profileNameCache.current.has(entry.createdBy))
        uncached.add(entry.createdBy);
      if (entry.updatedBy && !profileNameCache.current.has(entry.updatedBy))
        uncached.add(entry.updatedBy);
    }
    // Also collect updatedBy + publishedBy UUIDs from publish history (for tooltips and deleted shifts)
    for (const entry of publishHistory) {
      if (entry.publishedBy && !profileNameCache.current.has(entry.publishedBy))
        uncached.add(entry.publishedBy);
      for (const change of entry.changes) {
        if (change.updatedBy && !profileNameCache.current.has(change.updatedBy))
          uncached.add(change.updatedBy);
      }
    }
    for (const range of publishedDateRanges) {
      if (range.publishedBy && !profileNameCache.current.has(range.publishedBy)) {
        uncached.add(range.publishedBy);
      }
    }
    for (const correction of corrections.values()) {
      if (correction.correctedBy && !profileNameCache.current.has(correction.correctedBy)) {
        uncached.add(correction.correctedBy);
      }
    }
    if (uncached.size === 0) {
      // All already cached — just build the map from cache
      setAuditNames(new Map(profileNameCache.current));
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const ids = Array.from(uncached);
        if (!org?.id) return;
        const { names } = await fetchScheduleActorNames({
          ids,
          orgId: org.id,
        });
        if (cancelled) return;
        for (const [id, name] of Object.entries(names)) {
          if (name) profileNameCache.current.set(id, name);
        }
        for (const id of ids) {
          if (!profileNameCache.current.has(id)) {
            profileNameCache.current.set(id, "Deleted user");
          }
        }
        setAuditNames(new Map(profileNameCache.current));
      } catch {
        // Silently fail — audit names are non-critical
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [corrections, needsAuditNames, org?.id, publishHistory, publishedDateRanges, shifts]);

  // Split publish history by overlap with the currently visible window so
  // the banner, toggle, and overlay only describe publishes that touch
  // what the user is looking at. YYYY-MM-DD strings sort lexically, so
  // plain string comparison is a correct interval overlap test.
  const inWindowPublishHistory = useMemo(
    () =>
      publishHistory.filter(
        (entry) =>
          entry.startDate <= publishWindowDateRange.endDateKey &&
          entry.endDate >= publishWindowDateRange.startDateKey,
      ),
    [publishHistory, publishWindowDateRange.endDateKey, publishWindowDateRange.startDateKey],
  );
  const outOfWindowPublishHistory = useMemo(
    () =>
      publishHistory.filter(
        (entry) =>
          !(
            entry.startDate <= publishWindowDateRange.endDateKey &&
            entry.endDate >= publishWindowDateRange.startDateKey
          ),
      ),
    [publishHistory, publishWindowDateRange.endDateKey, publishWindowDateRange.startDateKey],
  );

  // Whoever edits or publishes hears about everyone's changes. Anyone else
  // hears only about their own shifts: a count of everyone's tells them
  // nothing they can act on, so a bar with none of theirs doesn't show.
  const seesOrgPublishChanges = isScheduleEditor || canNavigatePublishHistory;
  const ownPublishNotice = useMemo(
    () =>
      seesOrgPublishChanges
        ? null
        : describeOwnChangedDays(ownChangedDays(inWindowPublishHistory, currentEmpId, todayKey)),
    [currentEmpId, inWindowPublishHistory, seesOrgPublishChanges, todayKey],
  );
  // Show changes marks only the viewer's own row unless they edit or publish.
  const highlightPublishHistory = useMemo(
    () =>
      seesOrgPublishChanges
        ? inWindowPublishHistory
        : onlyOwnPublishChanges(inWindowPublishHistory, currentEmpId),
    [currentEmpId, inWindowPublishHistory, seesOrgPublishChanges],
  );
  const showInWindowPublishBanner =
    inWindowPublishHistory.length > 0 && (seesOrgPublishChanges || ownPublishNotice != null);
  const outOfWindowPublishGroups = useMemo(
    () =>
      groupPublishesByPeriod(outOfWindowPublishHistory, {
        seesOrgChanges: seesOrgPublishChanges,
        empId: currentEmpId,
        fromDate: todayKey,
        periodOf: (dateKey) => {
          const start = viewPeriodStartOf(parseLocalDateKey(dateKey));
          const end =
            spanWeeks === "month"
              ? new Date(start.getFullYear(), start.getMonth() + 1, 0)
              : addDays(start, spanWeeks * 7 - 1);
          return { startDate: formatDateKey(start), endDate: formatDateKey(end) };
        },
      }),
    [
      currentEmpId,
      outOfWindowPublishHistory,
      seesOrgPublishChanges,
      todayKey,
      viewPeriodStartOf,
      spanWeeks,
    ],
  );

  // Per-banner dismissals, persisted to sessionStorage so the X actually
  // sticks — surviving the data-change re-renders that previously kept
  // re-showing the banner. Each is keyed by a signature describing what was
  // dismissed, so closing one notice never swallows the *next* one. Hiding is
  // UI-only: drafts and publish history are not touched, and the dismissal
  // clears on sign-out via the dg_* sweep in clearDubgridSessionState.
  const { isDismissed: outOfWindowDraftsDismissed, dismiss: dismissOutOfWindowDrafts } =
    useDismissibleBanner(
      "schedule-out-of-window-drafts",
      outOfWindowDraftGroups
        .map((group) => `${formatDateKey(group.periodStart)}:${group.count}`)
        .join("|"),
    );
  const { isDismissed: publishBannerDismissed, reset: resetPublishBanner } = useDismissibleBanner(
    "schedule-publish",
    inWindowPublishHistory.map((entry) => entry.publishedAt).join("|"),
  );
  const { isDismissed: outOfWindowPublishesDismissed, dismiss: dismissOutOfWindowPublishes } =
    useDismissibleBanner(
      "schedule-out-of-window-publishes",
      outOfWindowPublishHistory.map((entry) => entry.publishedAt).join("|"),
    );

  // One change per cell, compared with the cell before its first in-window
  // publish: staff are assumed to have seen none of the versions in between.
  const publishChangesMap = useMemo(() => {
    if (highlightPublishHistory.length === 0) return null;
    type DatedChange = HighlightedPublishChange;
    const byCell = new Map<string, DatedChange[]>();
    // highlightPublishHistory is newest-first; collect each cell's changes oldest first.
    for (let i = highlightPublishHistory.length - 1; i >= 0; i--) {
      const entry = highlightPublishHistory[i];
      for (const change of entry.changes) {
        const key = `${change.empId}_${change.date}`;
        const dated = { ...change, publishedAt: entry.publishedAt, publishedBy: entry.publishedBy };
        const list = byCell.get(key);
        if (list) list.push(dated);
        else byCell.set(key, [dated]);
      }
    }
    const map = new Map<string, DatedChange>();
    const nameOf = (empId: string) => employeeNameById.get(empId) ?? null;
    for (const [key, changes] of byCell) {
      const merged = mergeCellPublishChanges(changes);
      const last = changes[changes.length - 1];
      // A request approved on a period first published in the same window
      // folds into that baseline publication, which shows nothing; the
      // approval still happened, so it shows on its own (57c).
      const shown =
        last?.approvedRequest &&
        (!merged || (merged.kind === "new" && merged.isNewAddition === false))
          ? last
          : merged;
      if (!shown) continue;
      map.set(
        key,
        shown.approvedRequest
          ? { ...shown, approvalOutcome: approvedDayOutcome(shown, nameOf) }
          : shown,
      );
    }
    return map;
  }, [employeeNameById, highlightPublishHistory]);

  /**
   * Published note changes, per cell and indicator.
   *
   * Notes are not part of a cell snapshot, so they arrive on their own list and
   * key on the focus area too: the same indicator can sit on two focus-area
   * sections of one employee's day.
   */
  const publishNoteChangesMap = useMemo(() => {
    if (highlightPublishHistory.length === 0) return null;
    const map = new Map<string, Map<number, NotePublishChange>>();
    for (let i = highlightPublishHistory.length - 1; i >= 0; i--) {
      for (const change of highlightPublishHistory[i].noteChanges ?? []) {
        // A period's first publication is the baseline, not a set of additions.
        // Marking its notes would ring every dot on a week whose shifts are all
        // deliberately unmarked.
        if (change.kind === "new" && change.isNewAddition === false) continue;
        const key = scheduleNoteKey(change.empId, change.date, change.focusAreaId);
        const byIndicator = map.get(key) ?? new Map<number, NotePublishChange>();
        byIndicator.set(change.indicatorTypeId, change);
        map.set(key, byIndicator);
      }
    }
    return map.size > 0 ? map : null;
  }, [highlightPublishHistory]);

  // What the "Highlight Changes" toggle puts on the grid, counted by kind so
  // the banner can name and key each one. A publish can carry any mix of new,
  // edited and deleted cells.
  const publishChangeCounts = useMemo(() => {
    const counts = { newShifts: 0, modifiedShifts: 0, deletedShifts: 0, notes: 0 };
    for (const byIndicator of publishNoteChangesMap?.values() ?? []) {
      counts.notes += byIndicator.size;
    }
    if (!publishChangesMap) return counts;
    for (const change of publishChangesMap.values()) {
      // A period's first publication is counted as the grid rings it.
      if (change.kind === "new") {
        if (
          change.isNewAddition !== false ||
          ringsFirstPublication(change, change.publishedAt, orgTimeZone)
        ) {
          counts.newShifts += 1;
        }
        continue;
      }
      if (change.kind === "deleted") {
        counts.deletedShifts += 1;
        continue;
      }
      // A shift added beside a published one is a double shift, which the
      // overlay rings green as new; count it the way the grid shows it.
      const added =
        change.fromState && change.toState
          ? countShiftsAddedToPublishedCell(change.fromState, change.toState)
          : 0;
      if (added > 0) counts.newShifts += added;
      else counts.modifiedShifts += 1;
    }
    return counts;
  }, [publishChangesMap, publishNoteChangesMap, orgTimeZone]);

  // Whether "Highlight Changes" can actually put anything on screen. Two ways
  // it cannot, and both used to render the control anyway — it flipped state
  // and nothing changed, which reads as a dead button (build plan items 27
  // and 31):
  //  - only the week/2-week grid renders the overlay. MonthView takes no
  //    publish-diff props at all.
  //  - a publish whose recorded changes are all outside the window (or which
  //    recorded none) has nothing to paint.
  const publishDiffRenderable = spanWeeks !== "month";
  const publishChangeTotal =
    publishChangeCounts.newShifts +
    publishChangeCounts.modifiedShifts +
    publishChangeCounts.deletedShifts +
    publishChangeCounts.notes;
  const canHighlightPublishChanges = publishDiffRenderable && publishChangeTotal > 0;

  // Switching to a view that cannot paint the overlay would otherwise strand it
  // on, with its only off switch hidden along with the control.
  useEffect(() => {
    if (!publishDiffRenderable) setShowPublishDiff(false);
  }, [publishDiffRenderable]);

  // Dismissals persist for the tab session via useDismissibleBanner — no
  // auto-reset on data change. The X means "hide this for the rest of the
  // session"; sign-out wipes it.

  // Who published, approved or corrected, for a "by" line; the viewer reads "you".
  const actorNameOf = useCallback(
    (userId: string): string | null =>
      userId === (authUser?.id ?? currentUser?.id ?? null)
        ? "you"
        : (auditNames.get(userId) ?? null),
    [auditNames, authUser?.id, currentUser?.id],
  );

  // "F. LastName" for a draft someone else made; the grid shows it on draft cells only.
  const createdByNameForKey = useCallback(
    (empId: string, date: Date): string | null =>
      resolveGridAuditLabel({
        cellKey: `${empId}_${formatDateKey(date)}`,
        shifts,
        auditNames,
        currentUserId: authUser?.id ?? currentUser?.id ?? null,
      }),
    [shifts, auditNames, authUser?.id, currentUser?.id],
  );

  const closeEditPanel = useCallback(() => {
    announceEditingCell(null);
    setEditPanel(null);
    setEditSessionDraft(null);
  }, [announceEditingCell]);

  const openRequestOnBoard = useCallback(
    (requestId: string) => {
      closeEditPanel();
      setContextMenu(null);
      setRequestBoardTab("mine");
      setRequestBoardFocusId(requestId);
      setRequestBoardVisit((visit) => visit + 1);
      setShowRequestBoard(true);
    },
    [closeEditPanel],
  );

  const endLocalScheduleEditor = useCallback(() => {
    localSessionEndedRef.current = true;
    // Retire this editor session id. The termination marker is durable and
    // keyed by that id, so reusing it meant every later mount read the same
    // marker and ended itself again: leaving and returning to the schedule
    // never recovered, and only a full reload did. Ending applies to this
    // visit; coming back mints a fresh identity, which also stops peers
    // matching it against the session they tombstoned.
    if (orgIdForSession) scheduleEditorSessionIds.delete(orgIdForSession);
    endCurrentSession();
    setEditPanel(null);
    setEditSessionDraft(null);
    setPendingPasteOver(null);
    setPendingClearShift(null);
    setContextMenu(null);
    setIsBulkDeleteMode(false);
    setShowBulkDeleteReview(false);
    setShowDiscardConfirm(false);
    setShowPublishConfirm(false);
    setShowAutoFillConfirm(false);
    setAutoFillPreview(null);
    cancelImportConfirm();
    setShowSessionEndedDialog(true);
  }, [cancelImportConfirm, endCurrentSession, orgIdForSession]);

  const checkCurrentScheduleEditorSession = useCallback(async (): Promise<boolean> => {
    if (!org || !isScheduleEditor) return isSessionEnded;
    if (localSessionEndedRef.current) return true;

    const status = await fetchScheduleEditorSessionStatus({
      orgId: org.id,
      editorSessionId: editorSessionIdRef.current,
    });
    if (status.ended) {
      endLocalScheduleEditor();
      return true;
    }
    return false;
  }, [endLocalScheduleEditor, isScheduleEditor, isSessionEnded, org]);

  const handleEndOtherScheduleSessions = useCallback(async () => {
    if (!org || sameAccountSessions.length === 0) return;

    if (sameAccountSessions.length > 20) {
      toast.error(
        "The schedule is open in too many tabs to close at once. Close tabs you aren't using, then try again.",
      );
      return;
    }
    const targetEditorSessionIds = sameAccountSessions.map((session) => session.editorSessionId);

    try {
      await endScheduleEditorSessions({
        orgId: org.id,
        targetEditorSessionIds,
        endingEditorSessionId: editorSessionIdRef.current,
      });
    } catch (error) {
      Sentry.captureException(error);
      toast.error(
        changeFailedMessage("Couldn't close the schedule in your other tabs. Try again."),
      );
      return;
    }

    // The single API write above commits every durable marker before any
    // best-effort Realtime notification is sent.
    for (const targetEditorSessionId of targetEditorSessionIds) {
      removeRemoteSession(targetEditorSessionId);
    }

    const channel = realtimeChannelRef.current;
    const deliveryStatuses =
      channel?.state === "joined"
        ? await Promise.all(
            targetEditorSessionIds.map(async (targetEditorSessionId) => {
              try {
                return await channel.send({
                  type: "broadcast",
                  event: "editor_session_ended",
                  payload: {
                    userId: currentUserRef.current?.id,
                    targetEditorSessionId,
                    endingEditorSessionId: editorSessionIdRef.current,
                  },
                });
              } catch (error) {
                Sentry.captureException(error);
                return null;
              }
            }),
          )
        : [];

    if (
      deliveryStatuses.length === targetEditorSessionIds.length &&
      deliveryStatuses.every((status) => status === "ok")
    ) {
      toast.success("We closed the schedule in your other tabs. You can edit here now.");
    } else {
      toast.warning(
        "We closed the schedule in your other tabs. They'll see a notice once they reconnect.",
      );
    }
  }, [org, removeRemoteSession, sameAccountSessions]);

  // Refs for realtime callbacks — allows the channel effect to depend only on
  // [org] while still calling the latest versions of these functions.
  const syncPresenceRef = useRef(syncPresence);
  syncPresenceRef.current = syncPresence;
  const handleEditingCellBroadcastRef = useRef(handleEditingCellBroadcast);
  handleEditingCellBroadcastRef.current = handleEditingCellBroadcast;
  const announceEditingCellRef = useRef(announceEditingCell);
  announceEditingCellRef.current = announceEditingCell;
  /** The cell this tab has open, for re-announcing on subscribe and on a peer joining. */
  const currentCellKeyRef = useRef<string | null>(null);
  const refreshPresenceRef = useRef(refreshPresence);
  refreshPresenceRef.current = refreshPresence;
  const checkCurrentScheduleEditorSessionRef = useRef(checkCurrentScheduleEditorSession);
  checkCurrentScheduleEditorSessionRef.current = checkCurrentScheduleEditorSession;
  const removeRemoteSessionRef = useRef(removeRemoteSession);
  removeRemoteSessionRef.current = removeRemoteSession;
  const refetchScheduleDataRef = useRef(refetchScheduleData);
  refetchScheduleDataRef.current = refetchScheduleData;
  const refetchVisibleFirstRef = useRef(refetchVisibleFirst);
  refetchVisibleFirstRef.current = refetchVisibleFirst;
  reloadScheduleAfterRequestRef.current = () => {
    refetchScheduleData().catch((err: unknown) => Sentry.captureException(err));
  };
  const refetchPublishedRangesRef = useRef<() => Promise<void>>(async () => {});
  const [openedAt] = useState(() => new Date().toISOString());
  const reloadPublishHistory = async () => {
    const orgId = org?.id;
    if (!orgId) return;
    // Without a baseline the API answers with nothing, and whatever was
    // published since this page opened is news to whoever has it open.
    const since = lastViewedRef.current ?? (canNavigatePublishHistory ? openedAt : null);
    const recentPublishes = await fetchRecentPublishHistory(
      orgId,
      since,
      !canNavigatePublishHistory,
      !canNavigatePublishHistory
        ? { startDate: defaultShiftFetchStart, endDate: defaultShiftFetchEnd }
        : undefined,
    );
    // Nothing newer: what is shown, or was closed, stays as it is.
    if (currentOrgIdRef.current !== orgId || recentPublishes.length === 0) return;
    setPublishHistory(
      canNavigatePublishHistory
        ? markOwnPublicationAsAdditions(recentPublishes, currentUserRef.current?.id, since, {
            justPublished: false,
          })
        : recentPublishes,
    );
  };
  const reloadPublishHistoryRef = useRef(reloadPublishHistory);
  reloadPublishHistoryRef.current = reloadPublishHistory;
  // Tracks when data was last fetched — used to throttle tab-visibility refetches
  const lastRefetchAtRef = useRef(0);

  useEffect(() => {
    if (!editPanel || !editSessionDraft || isApplyingEditSessionRef.current) {
      return;
    }

    const currentShift = cloneShiftEntry(shiftsRef.current[editSessionDraft.cellKey]);
    const currentNotes = collectCellNotesSnapshot(editPanel.empId, editPanel.date);
    const currentFingerprint = buildEditSessionFingerprint(currentShift, currentNotes);

    if (currentFingerprint !== editSessionDraft.baseFingerprint) {
      setEditSessionDraft((prev) => {
        if (!prev || prev.cellKey !== editSessionDraft.cellKey || prev.isStale) {
          return prev;
        }
        return { ...prev, isStale: true };
      });
    }
  }, [
    buildEditSessionFingerprint,
    collectCellNotesSnapshot,
    editPanel,
    editSessionDraft,
    notes,
    shifts,
  ]);

  // Subscribe to real-time schedule broadcasts so other tabs/users see
  // published and draft changes immediately without a manual refresh.
  // Keyed on the organization's id, not the `org` object: a settings save or
  // billing sync replaces that object, and rejoining would flicker presence
  // and drop `draft_changed` messages sent meanwhile (F-170). Callbacks read
  // from refs so permission, user or callback changes never tear it down.
  const realtimeOrgId = liveUpdatesOrgId(org?.id ?? null);
  const { attempt: scheduleChannelAttempt, rejoin: rejoinScheduleChannel } = useChannelRejoin();
  const { attempt: draftsChannelAttempt, rejoin: rejoinDraftsChannel } = useChannelRejoin();
  useEffect(() => {
    if (!realtimeOrgId) return;

    const channelName = getScheduleChannelName(realtimeOrgId);
    // Both flags belong to this effect run, not to the component. They were
    // briefly refs, which meant a later run reset the flag an earlier run's
    // pending async setup was about to check: the stale run then built a second
    // channel for the same topic, and whichever lost the race was handed the
    // already-subscribed one and threw while attaching handlers, killing that
    // mount's realtime. Strict Mode reuses one component instance across
    // mount/cleanup/mount, so shared refs are exactly the wrong lifetime here.
    let disposed = false;
    // A channel opened again after a close has changes to catch up on.
    let hadError = scheduleChannelAttempt > 0;
    // Resolves once subscribe() reports a terminal status. Tearing a channel
    // down while it is still joining drops it locally without a clean leave,
    // and the join then lands server-side with nobody left to untrack it. Those
    // stranded entries accumulate under this client's presence key, which is
    // what kept an editor looking present after the first navigation away.
    let settle: () => void = () => {};
    const settled = new Promise<void>((resolve) => {
      settle = resolve;
    });

    // Every mount gets its own channel. Handlers close over this mount's refs,
    // so a channel kept across mounts would keep dispatching into the unmounted
    // one: the new page would receive no presence or broadcast events at all
    // and sit frozen on whatever it last saw.
    //
    // Channels are cached by topic, and attaching handlers to one that is still
    // subscribed throws and aborts this effect, so wait for any survivor from a
    // previous mount to actually go away first.
    let channel: ReturnType<typeof createBrowserRealtimeChannel> | null = null;
    void (async () => {
      for (const stale of getBrowserRealtimeChannels()) {
        if (stale.topic !== channelName && stale.topic !== `realtime:${channelName}`) continue;
        try {
          await removeBrowserRealtimeChannel(stale);
        } catch {
          // Best effort; creation below still yields a usable channel.
        }
      }
      if (disposed) return;

      channel = createBrowserRealtimeChannel(
        channelName,
        getScheduleRealtimeChannelOptions(editorSessionIdRef.current),
      )
        .on("broadcast", { event: "schedule_published" }, async () => {
          try {
            await refetchVisibleFirstRef.current();
            await refetchPublishedRangesRef.current();
            await reloadPublishHistoryRef.current();
          } catch (err) {
            Sentry.captureException(err);
          }
        })
        .on("broadcast", { event: "drafts_discarded" }, async () => {
          try {
            await refetchVisibleFirstRef.current();
          } catch (err) {
            Sentry.captureException(err);
          }
        })
        // Sent by peers as they move around the grid. Informational only: a
        // dropped message means a briefly stale marker, never a blocked cell.
        // A lock change reaches everyone even if the editor that made it has
        // already navigated away.
        .on("broadcast", { event: "editing_cell" }, (msg: { payload?: unknown }) => {
          if (msg.payload) handleEditingCellBroadcastRef.current(msg.payload);
        })
        .on(
          "broadcast",
          { event: "editor_session_ended" },
          async (msg: {
            payload?: {
              userId: string;
              targetEditorSessionId: string;
              endingEditorSessionId: string;
            };
          }) => {
            const payload = msg.payload;
            if (!payload) return;

            if (payload.targetEditorSessionId === editorSessionIdRef.current) {
              try {
                // Broadcast payloads are hints, not authority. The target only
                // shuts down after its owner-scoped durable marker is confirmed.
                await checkCurrentScheduleEditorSessionRef.current();
              } catch (error) {
                Sentry.captureException(error);
              }
              return;
            }

            if (payload.endingEditorSessionId === editorSessionIdRef.current) {
              removeRemoteSessionRef.current(payload.targetEditorSessionId);
            }
          },
        )
        .on("presence", { event: "sync" }, () => syncPresenceRef.current())
        .on("presence", { event: "join" }, () => {
          syncPresenceRef.current();
          announceEditingCellRef.current(currentCellKeyRef.current);
        })
        .on("presence", { event: "leave" }, () => syncPresenceRef.current())
        .subscribe(async (status: string, err?: Error) => {
          if (
            status === "SUBSCRIBED" ||
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            settle();
          }
          if (status === "SUBSCRIBED") {
            // Refetch on reconnection to catch events missed during downtime
            if (hadError) {
              hadError = false;
              Promise.all([
                refetchScheduleDataRef.current(),
                refetchPublishedRangesRef.current(),
                reloadPublishHistoryRef.current(),
              ]).catch(() => {});
            }
            if (currentUserRef.current && (canEditShiftsRef.current || canEditNotesRef.current)) {
              // Track presence immediately rather than behind the termination
              // check. That check is an HTTP round trip, and awaiting it meant
              // nobody else saw this editor until it returned. It is not needed
              // as a gate: when it does find the session ended it calls
              // endLocalScheduleEditor, which untracks presence on its own.
              void refreshPresenceRef.current();
              void (async () => {
                try {
                  await checkCurrentScheduleEditorSessionRef.current();
                } catch (error) {
                  // Realtime remains an availability aid. If the status endpoint
                  // is temporarily unavailable, normal version checks still keep
                  // writes safe and the durable marker is checked again later.
                  Sentry.captureException(error);
                }
              })();
            }
            syncPresenceRef.current();
            // Say where this editor is, so peers that joined while we were
            // already in a cell learn our position without waiting for the beat.
            announceEditingCellRef.current(currentCellKeyRef.current);
            await flushPendingBroadcasts();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            hadError = true;
            console.warn("[Realtime] Channel error (auto-retrying):", err ?? "unknown");
          } else if (status === "CLOSED" && !disposed) {
            rejoinScheduleChannel();
          }
        });

      realtimeChannelRef.current = channel;
    })();

    return () => {
      disposed = true;
      announceEditingCell(null);
      void refreshPresence({ removePresence: true });
      clearPresenceState();
      realtimeChannelRef.current = null;
      resetPendingBroadcasts();
      if (draftChangedDebounceRef.current) clearTimeout(draftChangedDebounceRef.current);

      // Untrack directly on the captured channel rather than relying on the
      // queued presence flush above: that flush is skipped whenever one is
      // already in flight, and its deferred retry reads the channel ref this
      // cleanup just cleared, so leaving could complete without telling anyone.
      //
      // Both calls are issued without awaiting, and removal is never delayed
      // behind the untrack. Channels are cached by topic, and this topic is
      // stable across mounts, so holding removal back means a remount is handed
      // the still-subscribed channel and throws when it attaches handlers.
      // Removal also unsubscribes, which is what makes the server drop this
      // client's presence, so it is the reliable half of the leave anyway.
      // Untrack first so peers see the leave, then remove. Removal is issued
      // without awaiting: it also unsubscribes, and delaying it hands the next
      // mount a still-subscribed channel.
      const active = channel;
      if (active) {
        void (async () => {
          if (active.state !== "joined") {
            // Let the join finish (or fail) first, so the untrack below is a
            // real leave rather than a no-op against a half-joined channel.
            await Promise.race([
              settled,
              new Promise((resolve) => setTimeout(resolve, CHANNEL_SETTLE_TIMEOUT_MS)),
            ]);
          }
          try {
            await active.untrack();
          } catch {
            // Already gone; removal below still cleans up.
          }
          await removeBrowserRealtimeChannel(active);
        })();
      }
    };
  }, [
    clearPresenceState,
    createBrowserRealtimeChannel,
    flushPendingBroadcasts,
    realtimeOrgId,
    resetPendingBroadcasts,
    removeBrowserRealtimeChannel,
    announceEditingCell,
    refreshPresence,
    rejoinScheduleChannel,
    scheduleChannelAttempt,
  ]);

  // The editor-only draft channel. Viewers never join: the server refuses
  // them, and nothing here would run for them anyway. It carries only
  // `draft_changed`; presence and the publish and discard signals stay on
  // the shared channel above.
  const joinsDraftsChannel = canJoinScheduleDraftsChannel({ canEditShifts, canEditNotes });
  useEffect(() => {
    if (!realtimeOrgId || !joinsDraftsChannel) return;

    const channelName = getScheduleDraftsChannelName(realtimeOrgId);
    let disposed = false;
    let hadError = draftsChannelAttempt > 0;
    let channel: ReturnType<typeof createBrowserRealtimeChannel> | null = null;
    void (async () => {
      for (const stale of getBrowserRealtimeChannels()) {
        if (stale.topic !== channelName && stale.topic !== `realtime:${channelName}`) continue;
        try {
          await removeBrowserRealtimeChannel(stale);
        } catch {
          // Best effort; creation below still yields a usable channel.
        }
      }
      if (disposed) return;

      channel = createBrowserRealtimeChannel(channelName, getScheduleDraftsChannelOptions())
        .on(
          "broadcast",
          { event: "draft_changed" },
          (msg: { payload?: Record<string, unknown> }) => {
            const actions = readDraftChangedBroadcast(msg.payload, {
              editorSessionId: editorSessionIdRef.current,
              canEditShifts: canEditShiftsRef.current,
              currentShifts: shiftsRef.current,
              visibleEmployeeIds: visibleEmployeeIdsRef.current,
            });
            if (!actions) return;

            if (actions.shifts) {
              const shiftUpdates = actions.shifts;
              setShifts((prev) => {
                const next = { ...prev };
                for (const [key, value] of Object.entries(shiftUpdates)) {
                  if (value === null) delete next[key];
                  else next[key] = value;
                }
                return next;
              });
            }
            if (actions.notes) {
              const noteUpdates = actions.notes;
              setNotes((prev) => ({ ...prev, ...noteUpdates }));
            }
            if (!actions.refetch) return;

            if (draftChangedDebounceRef.current) clearTimeout(draftChangedDebounceRef.current);
            draftChangedDebounceRef.current = setTimeout(async () => {
              try {
                await refetchScheduleDataRef.current();
              } catch (err) {
                Sentry.captureException(err);
              }
            }, 150);
          },
        )
        .subscribe(async (status: string, err?: Error) => {
          if (status === "SUBSCRIBED") {
            if (hadError) {
              hadError = false;
              refetchScheduleDataRef.current().catch(() => {});
            }
            await flushPendingDraftBroadcasts();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            hadError = true;
            console.warn("[Realtime] Draft channel error (auto-retrying):", err ?? "unknown");
          } else if (status === "CLOSED" && !disposed) {
            rejoinDraftsChannel();
          }
        });

      draftsChannelRef.current = channel;
    })();

    return () => {
      disposed = true;
      draftsChannelRef.current = null;
      resetPendingDraftBroadcasts();
      if (draftChangedDebounceRef.current) clearTimeout(draftChangedDebounceRef.current);
      const active = channel;
      if (active) void removeBrowserRealtimeChannel(active);
    };
  }, [
    createBrowserRealtimeChannel,
    draftsChannelAttempt,
    flushPendingDraftBroadcasts,
    joinsDraftsChannel,
    realtimeOrgId,
    rejoinDraftsChannel,
    removeBrowserRealtimeChannel,
    resetPendingDraftBroadcasts,
  ]);

  useScheduleLiveRefresh({
    orgId: realtimeOrgId,
    includeDrafts: joinsDraftsChannel,
    onRefresh: async (refresh, changedAt) => {
      if (refresh.corrections) setCorrectionsRead((current) => current + 1);
      const results = await Promise.allSettled([
        refresh.grid && gridReadAtRef.current <= changedAt
          ? refetchVisibleFirstRef.current()
          : null,
        refresh.publication ? refetchPublishedRangesRef.current() : null,
        refresh.publication ? reloadPublishHistoryRef.current() : null,
      ]);
      for (const result of results) {
        if (result.status === "rejected") Sentry.captureException(result.reason);
      }
    },
  });

  // A view of the organization gets no live changes, so it reads the schedule again.
  const refreshesOnTimer = Boolean(org?.id) && !realtimeOrgId;
  useEffect(() => {
    if (!refreshesOnTimer) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible" || editPanelRef.current) return;
      // A read that fails tries again on the next turn.
      void Promise.allSettled([
        refetchVisibleFirstRef.current(),
        refetchPublishedRangesRef.current(),
        reloadPublishHistoryRef.current(),
      ]);
      setCorrectionsRead((current) => current + 1);
    }, ORGANIZATION_VIEW_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refreshesOnTimer]);

  // Track presence once currentUser and schedule-editor permissions are available.
  // Handles the case where the channel subscribes before user profile loads.
  useEffect(() => {
    const channel = realtimeChannelRef.current;
    if (!channel || !currentUser || !isScheduleEditor) return;
    if (channel.state !== "joined") return;

    // Presence goes out first. On a cold load the profile resolves after the
    // channel subscribes, so this is the path that usually publishes presence,
    // and gating it on the termination round trip is what kept avatars from
    // appearing promptly. An ended session untracks itself from within the
    // check, so running the two concurrently stays correct.
    void refreshPresence();
    void checkCurrentScheduleEditorSession().catch((error) => Sentry.captureException(error));

    // A cell opened before identity resolved has not been announced yet, so
    // peers would not see this editor in it.
    const openPanel = editPanelRef.current;
    if (openPanel) {
      announceEditingCell(`${openPanel.empId}_${formatDateKey(openPanel.date)}`);
    }
  }, [
    checkCurrentScheduleEditorSession,
    currentUser,
    announceEditingCell,
    isScheduleEditor,
    refreshPresence,
  ]);

  // Refetch when the tab regains focus — catches any missed broadcasts
  // (e.g. browser throttled WebSocket while tab was backgrounded).
  // Also re-tracks presence to recover from server-side expiry.
  useEffect(() => {
    if (!org) return;
    const handleVisibilityChange = async () => {
      const channel = realtimeChannelRef.current;
      const isVisible = document.visibilityState === "visible";
      const canEdit = canEditShiftsRef.current || canEditNotesRef.current;

      // Re-publish presence the moment the tab is back, ahead of the
      // termination round trip, so peers see this editor again immediately.
      // An ended session untracks itself from inside that check.
      if (
        isVisible &&
        !isSessionEnded &&
        canEdit &&
        channel &&
        channel.state === "joined" &&
        currentUserRef.current
      ) {
        void refreshPresenceRef.current();
      }

      let ended = isSessionEnded;
      if (isVisible && !ended && canEdit) {
        try {
          ended = await checkCurrentScheduleEditorSessionRef.current();
        } catch (error) {
          Sentry.captureException(error);
        }
      }

      // Coming back with the editor still open: retake the lock we dropped on
      // hide, unless someone else claimed the cell in the meantime.
      if (isVisible && !ended && (canEditShiftsRef.current || canEditNotesRef.current)) {
        const openPanel = editPanelRef.current;
        if (openPanel) {
          announceEditingCell(`${openPanel.empId}_${formatDateKey(openPanel.date)}`);
        }
      }

      // Stop advertising a cell the moment the tab is hidden, so peers do not
      // see a marker for someone who has switched away.
      if (!isVisible) {
        announceEditingCell(null);
        return;
      }

      if (isVisible && Date.now() - lastRefetchAtRef.current > 10_000) {
        setCorrectionsRead((current) => current + 1);
        Promise.all([
          refetchVisibleFirstRef.current(),
          refetchPublishedRangesRef.current(),
          reloadPublishHistoryRef.current(),
        ]).catch((err) => {
          Sentry.captureException(err);
          toast.error("Couldn't refresh the schedule. Try reloading the page.");
        });
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [org, announceEditingCell, isSessionEnded]);

  useEffect(() => {
    const releasePresence = () => {
      announceEditingCell(null);
      void refreshPresence({ removePresence: true });
      // Also untrack straight on the channel. Sign-out and any other hard
      // navigation tear the page down without a React cleanup, and the queued
      // flush above is skipped whenever one is already in flight, so relying on
      // it left peers showing the avatar until the socket itself timed out.
      // Issuing the send here gives it a chance to leave before teardown.
      const channel = realtimeChannelRef.current;
      if (channel && channel.state === "joined") {
        void channel.untrack().catch(() => {});
      }
    };
    window.addEventListener("pagehide", releasePresence);
    window.addEventListener("beforeunload", releasePresence);
    return () => {
      window.removeEventListener("pagehide", releasePresence);
      window.removeEventListener("beforeunload", releasePresence);
    };
  }, [announceEditingCell, refreshPresence]);

  // Set once the initial load has landed and permissions are known. It gates
  // the window sync and the full-window widen, so their snapshot writes carry
  // the right edit permission, and the draft styling. Draft visibility is the
  // server's to decide from the session, so the initial load already holds a
  // scheduler's drafts and is never refetched for them.
  const [draftCheckComplete, setDraftCheckComplete] = useState(false);
  useEffect(() => {
    if (permsLoading || !org || scheduleLoading) return;
    setDraftCheckComplete(true);
  }, [permsLoading, org, scheduleLoading]);

  // Sync the loaded shift/notes window to wherever the user has navigated.
  // Without this, `loadedShiftWindow` stays at its ±90-day default forever —
  // paging far enough forward/backward renders a misleadingly blank grid for
  // periods that actually have data, since nothing ever re-fetches outside
  // that band. Waits on `draftCheckComplete` so this doesn't race the
  // scheduler-visibility re-fetch above (both call fetchShifts + setShifts).
  const isSyncingFetchWindowRef = useRef(false);
  const fetchWindowFailuresRef = useRef(0);
  const fetchWindowRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [fetchWindowRetryToken, setFetchWindowRetryToken] = useState(0);
  useEffect(() => {
    if (!org || scheduleLoading || scheduleLoadFailed || !draftCheckComplete) return;
    if (isSyncingFetchWindowRef.current) return;

    // Two weeks either side: whether someone is free on the period's first or
    // last day depends on the days beyond it (F-369), and a month prints as
    // whole 2-week periods, which can start or end that far outside it.
    const needed = {
      startDateKey: formatDateKey(
        addDays(new Date(`${publishWindowDateRange.startDateKey}T00:00:00`), -14),
      ),
      endDateKey: formatDateKey(
        addDays(new Date(`${publishWindowDateRange.endDateKey}T00:00:00`), 14),
      ),
    };
    const isContained =
      needed.startDateKey >= loadedShiftWindow.start && needed.endDateKey <= loadedShiftWindow.end;
    if (isContained) return;

    const widened = widenFetchWindow(loadedShiftWindow.start, loadedShiftWindow.end, {
      ensureStart: needed.startDateKey,
      ensureEnd: needed.endDateKey,
    });
    const shouldRecenter =
      daysBetweenDateKeys(widened.start, widened.end) > FETCH_WINDOW_RECENTER_THRESHOLD_DAYS;

    const fetchOpts = shouldRecenter
      ? {
          ensureStart: formatDateKey(
            addDays(
              new Date(`${needed.startDateKey}T00:00:00`),
              -FETCH_WINDOW_RECENTER_BUFFER_DAYS,
            ),
          ),
          ensureEnd: formatDateKey(
            addDays(new Date(`${needed.endDateKey}T00:00:00`), FETCH_WINDOW_RECENTER_BUFFER_DAYS),
          ),
          recenter: true as const,
        }
      : { ensureStart: needed.startDateKey, ensureEnd: needed.endDateKey };

    isSyncingFetchWindowRef.current = true;
    void refetchScheduleData(fetchOpts)
      .then(() => {
        fetchWindowFailuresRef.current = 0;
      })
      .catch((err) => {
        Sentry.captureException(err);
        // A failed fetch leaves loadedShiftWindow untouched, so no dependency
        // here changes and nothing would ever re-run this effect — the period
        // would stay blank until the user navigated away and back. Nudge it
        // with a token instead, a couple of times, then stop and say so.
        fetchWindowFailuresRef.current += 1;
        if (fetchWindowFailuresRef.current <= FETCH_WINDOW_RETRY_LIMIT) {
          toast.error("Couldn't load the schedule for this period. Retrying.");
          fetchWindowRetryTimerRef.current = setTimeout(() => {
            setFetchWindowRetryToken((token) => token + 1);
          }, 3000);
        } else {
          toast.error("Couldn't load the schedule for this period. Reload to try again.");
        }
      })
      .finally(() => {
        isSyncingFetchWindowRef.current = false;
      });
  }, [
    org,
    scheduleLoading,
    scheduleLoadFailed,
    draftCheckComplete,
    publishWindowDateRange,
    loadedShiftWindow,
    refetchScheduleData,
    fetchWindowRetryToken,
  ]);

  // A cold load paints from the visible range alone. Once it has, widen the
  // loaded window to the default band, so paging nearby, the out-of-window
  // draft notice and the swap dates read the same data they always have.
  useEffect(() => {
    if (
      !org ||
      scheduleLoading ||
      scheduleLoadFailed ||
      !draftCheckComplete ||
      fullWindowLoadedRef.current
    ) {
      return;
    }
    if (isSyncingFetchWindowRef.current) return;

    const full = getFullFetchWindow(
      loadedShiftWindow,
      { start: defaultShiftFetchStart, end: defaultShiftFetchEnd },
      publishWindowDateRange,
    );
    if (fetchWindowContains(loadedShiftWindow, full)) {
      fullWindowLoadedRef.current = true;
      return;
    }

    isSyncingFetchWindowRef.current = true;
    const orgId = org.id;
    // Widening keeps the merge that protects cells written meanwhile; only the
    // far deep link, whose full window does not hold the loaded one, recenters.
    const recenter = !fetchWindowContains(full, loadedShiftWindow);
    void refetchScheduleData({ ensureStart: full.start, ensureEnd: full.end, recenter })
      .then((refreshed) => {
        if (!refreshed) {
          // Discarded by an org switch mid-flight; look again for the new org.
          setFetchWindowRetryToken((token) => token + 1);
          return;
        }
        fullWindowLoadedRef.current = true;
        // The call-off list stands in while shift requests load or fail, so it
        // has to cover the same window the grid now does.
        return fetchCalloffOpenShifts(orgId, full.start, full.end, assignmentLabelMapRef.current)
          .then((openShifts) => {
            if (currentOrgIdRef.current === orgId) setCalloffOpenShifts(openShifts);
          })
          .catch((err) => Sentry.captureException(err));
      })
      .catch((err) => {
        Sentry.captureException(err);
        fullWindowFailuresRef.current += 1;
        if (fullWindowFailuresRef.current <= FETCH_WINDOW_RETRY_LIMIT) {
          fullWindowRetryTimerRef.current = setTimeout(() => {
            setFetchWindowRetryToken((token) => token + 1);
          }, 3000);
        } else {
          // Navigation still fetches whatever it shows through the window sync,
          // which skipped any move made while this held the in-flight guard.
          fullWindowLoadedRef.current = true;
          setFetchWindowRetryToken((token) => token + 1);
        }
      })
      .finally(() => {
        isSyncingFetchWindowRef.current = false;
      });
  }, [
    org,
    scheduleLoading,
    scheduleLoadFailed,
    draftCheckComplete,
    loadedShiftWindow,
    defaultShiftFetchStart,
    defaultShiftFetchEnd,
    publishWindowDateRange,
    refetchScheduleData,
    fetchWindowRetryToken,
  ]);

  useEffect(
    () => () => {
      if (fetchWindowRetryTimerRef.current) clearTimeout(fetchWindowRetryTimerRef.current);
      if (fullWindowRetryTimerRef.current) clearTimeout(fullWindowRetryTimerRef.current);
    },
    [],
  );

  const dates = useMemo(
    () =>
      spanWeeks === "month"
        ? []
        : Array.from({ length: spanWeeks * 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart, spanWeeks],
  );
  const availableSwapDates = useMemo(
    () =>
      Array.from(
        iterateDateRange(
          new Date(`${shiftFetchStart}T00:00:00`),
          new Date(`${shiftFetchEnd}T00:00:00`),
        ),
        ({ dateKey }) => dateKey,
      ),
    [shiftFetchEnd, shiftFetchStart],
  );
  // A swap is checked against the nights either side, so the days at the edges
  // of what's loaded can't be offered yet.
  const offeredSwapDates = useMemo(() => availableSwapDates.slice(1, -1), [availableSwapDates]);
  const week1 = useMemo(() => dates.slice(0, 7), [dates]);
  const week2 = useMemo(() => (spanWeeks === 2 ? dates.slice(7, 14) : []), [dates, spanWeeks]);
  const publishedDateSet = useMemo(
    () => buildPublishedDateSet(publishedDateRanges),
    [publishedDateRanges],
  );
  // A draft on a day no publish has covered has nothing to compare with, so
  // the banner counts changes only on published days and names the rest.
  const unpublishedWindowDateKeys = useMemo(() => {
    if (publicationRangeState.status !== "loaded") return [];
    const keys: string[] = [];
    const end = publishWindowDateRange.endDateKey;
    for (
      let date = parseLocalDateKey(publishWindowDateRange.startDateKey);
      formatDateKey(date) <= end;
      date = addDays(date, 1)
    ) {
      const key = formatDateKey(date);
      if (!publishedDateSet.has(key)) keys.push(key);
    }
    return keys;
  }, [publicationRangeState.status, publishWindowDateRange, publishedDateSet]);
  const bannerBreakdown = useMemo(
    () =>
      unpublishedWindowDateKeys.length === 0
        ? draftBreakdown
        : computeDraftBreakdown(shifts, notes, publishWindowDateRange, (dateKey) =>
            publishedDateSet.has(dateKey),
          ),
    [
      draftBreakdown,
      notes,
      publishWindowDateRange,
      publishedDateSet,
      shifts,
      unpublishedWindowDateKeys,
    ],
  );
  const unpublishedBannerNote =
    unpublishedWindowDateKeys.length === 0
      ? null
      : `Staff can't see ${formatDayRun(unpublishedWindowDateKeys) ?? "some of these days"} until you publish.`;
  const loadedPublishedWindowState = useMemo(
    () => getLoadedPublishedWindowState(publicationRangeState, dates),
    [dates, publicationRangeState],
  );
  const publishedWindowState = useMemo(() => {
    if (!hasCoverageRules || dates.length === 0) {
      return "published";
    }
    return loadedPublishedWindowState ?? "published";
  }, [hasCoverageRules, dates.length, loadedPublishedWindowState]);
  const publishedVisibleDates = useMemo(() => {
    if (!hasCoverageRules || dates.length === 0) return dates;
    return filterPublishedDates(dates, publishedDateSet);
  }, [hasCoverageRules, dates, publishedDateSet]);
  // Use the raw publish state (ignoring the coverage-requirements shortcut that
  // forces publishedWindowState to "published") so non-editors see the empty
  // state whenever the visible window genuinely has no published dates.
  const rawPublishedWindowState = loadedPublishedWindowState ?? "published";

  const filteredEmployees = useMemo(
    () => filterAndSortEmployees(employees, activeFocusArea, scheduleSortBy),
    [employees, activeFocusArea, scheduleSortBy],
  );
  // The Week and 2 Weeks grid also shows Away people with a return date; its
  // model decides for which periods.
  const filteredGridEmployees = useMemo(
    () => filterAndSortEmployees(scheduleEmployees, activeFocusArea, scheduleSortBy),
    [scheduleEmployees, activeFocusArea, scheduleSortBy],
  );
  // The field updates on each keystroke; the grid's highlight follows in a
  // render React can interrupt, so typing never waits on every section.
  const deferredStaffSearch = useDeferredValue(staffSearch);
  const normalizedStaffSearch = deferredStaffSearch.trim().toLowerCase();
  const searchMatchedEmployeeIds = useMemo(() => {
    if (!normalizedStaffSearch) return undefined;
    return new Set(
      scheduleEmployees
        .filter((employee) =>
          getEmployeeDisplayName(employee).toLowerCase().includes(normalizedStaffSearch),
        )
        .map((employee) => employee.id),
    );
  }, [scheduleEmployees, normalizedStaffSearch]);
  const dayTimelinePeople = useMemo(
    () =>
      searchMatchedEmployeeIds
        ? filteredGridEmployees.filter((employee) => searchMatchedEmployeeIds.has(employee.id))
        : filteredGridEmployees,
    [filteredGridEmployees, searchMatchedEmployeeIds],
  );
  const dayTimelineFocusAreas = useMemo(
    () =>
      activeFocusArea == null
        ? focusAreas
        : focusAreas.filter((area) => area.id === activeFocusArea),
    [activeFocusArea, focusAreas],
  );
  const refetchPublishedRanges = useCallback(async () => {
    if (!org) {
      setPublicationRangeState(beginPublicationRangeLoad());
      return;
    }

    setPublicationRangeState((current) => beginPublicationRangeLoad(current.ranges));
    try {
      const ranges = await fetchPublishedDateRanges(org.id, shiftFetchStart, shiftFetchEnd);
      setPublicationRangeState(completePublicationRangeLoad(ranges));
    } catch (err) {
      Sentry.captureException(err, {
        extra: {
          context: "schedule.published_ranges",
          orgId: org.id,
          startDate: shiftFetchStart,
          endDate: shiftFetchEnd,
        },
      });
      setPublicationRangeState((current) => failPublicationRangeLoad(current.ranges));
    }
  }, [org, shiftFetchEnd, shiftFetchStart]);
  refetchPublishedRangesRef.current = refetchPublishedRanges;

  // Refetch the published ranges when the window (or org) genuinely changes.
  // This used to run unconditionally on mount as well, duplicating the fetch
  // the initial load had already issued for the same window. Until that load
  // settles, the window state still holds the default band rather than the
  // window being fetched, so comparing them would fetch the ranges twice.
  useEffect(() => {
    if (!org) {
      publishedRangesWindowRef.current = null;
      void refetchPublishedRanges();
      return;
    }
    if (scheduleLoading) return;
    const windowKey = `${org.id}|${shiftFetchStart}|${shiftFetchEnd}`;
    if (publishedRangesWindowRef.current === windowKey) return;
    publishedRangesWindowRef.current = windowKey;
    void refetchPublishedRanges();
  }, [org, scheduleLoading, shiftFetchStart, shiftFetchEnd, refetchPublishedRanges]);

  // Register focus areas as sub-nav items for the mobile bottom sheet
  const focusAreaSubNav: SubNavItem[] = useMemo(
    () => [
      {
        id: "all",
        label: "All " + (org?.focusAreaLabel || DEFAULT_ORGANIZATION_LABELS.focusArea),
        active: activeFocusArea === null,
        onClick: () => setActiveFocusArea(null),
      },
      ...focusAreas.map((fa) => ({
        id: String(fa.id),
        label: fa.name,
        active: activeFocusArea === fa.id,
        onClick: () => setActiveFocusArea(fa.id),
      })),
    ],
    [focusAreas, activeFocusArea, org?.focusAreaLabel],
  );
  useSetMobileSubNav(focusAreaSubNav);

  // ── Shift helpers ────────────────────────────────────────────────────────────

  const buildEntryPayload = useCallback((entry: ShiftMap[string]): ScheduleCellInput => {
    const input = scheduleCellSnapshotToInput(
      entry.effective ?? entry.draft ?? entry.published,
    ) ?? {
      kind: entry.isDelete ? "deleted" : entry.absenceTypeId != null ? "absence" : "worked",
      segments: (entry.segments ?? []).map((segment, index) => ({
        shiftId: segment.shiftId,
        jobId: segment.jobId,
        position: segment.position ?? index,
        isMentored: segment.isMentored ?? false,
      })),
      absenceTypeId: entry.absenceTypeId ?? null,
      customStartTime: entry.absenceTypeId != null ? null : (entry.customStartTime ?? null),
      customEndTime: entry.absenceTypeId != null ? null : (entry.customEndTime ?? null),
      seriesId: entry.seriesId ?? null,
      fromRecurring: entry.fromRecurring ?? false,
    };

    if (input.kind !== "worked") {
      return input;
    }

    return {
      ...input,
      customStartTime: normalizeCustomTimeForSegmentCount(
        input.customStartTime,
        input.segments.length,
      ),
      customEndTime: normalizeCustomTimeForSegmentCount(input.customEndTime, input.segments.length),
    };
  }, []);

  const getInputAssignmentDefinitionIds = useCallback(
    (input: ScheduleCellInput): number[] =>
      deriveAssignmentIdsFromScheduleCellInput(input, segmentCompatibility),
    [segmentCompatibility],
  );

  const resolveInputSnapshot = useCallback(
    (input: ScheduleCellInput) =>
      resolveScheduleCellSnapshotFromInput(input, {
        segmentCompatibility,
        absenceTypeMap,
      }),
    [absenceTypeMap, segmentCompatibility],
  );

  const getInputLabel = useCallback(
    (input: ScheduleCellInput): string => {
      const snapshot = resolveInputSnapshot(input);
      if (snapshot.label) return snapshot.label;
      if (input.kind === "absence") {
        return absenceTypeMap.get(input.absenceTypeId ?? -1) ?? "?";
      }
      return "shift";
    },
    [absenceTypeMap, resolveInputSnapshot],
  );

  const getPublishedSnapshot = useCallback(
    (entry: ShiftMap[string] | null | undefined) => {
      if (!entry) return null;
      if (entry.published !== undefined) {
        return entry.published ?? null;
      }
      if (
        (entry.publishedAssignmentDefinitionIds?.length ?? 0) === 0 &&
        entry.publishedAbsenceTypeId == null
      ) {
        return null;
      }
      return resolveScheduleCellSnapshotFromInput(
        {
          kind: entry.publishedAbsenceTypeId != null ? "absence" : "worked",
          segments: (entry.publishedSegments ?? []).map((segment, index) => ({
            shiftId: segment.shiftId,
            jobId: segment.jobId,
            position: segment.position ?? index,
            isMentored: segment.isMentored ?? false,
          })),
          absenceTypeId: entry.publishedAbsenceTypeId ?? null,
          customStartTime: entry.publishedCustomStartTime ?? null,
          customEndTime: entry.publishedCustomEndTime ?? null,
          seriesId: entry.seriesId ?? null,
          fromRecurring: entry.fromRecurring ?? false,
        },
        {
          segmentCompatibility,
          absenceTypeMap,
        },
      );
    },
    [absenceTypeMap, segmentCompatibility],
  );

  const shiftForKey = useCallback(
    (empId: string, date: Date): string | null => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry) return null;
      if (entry.isDelete) return null;
      if (entry.absenceTypeId != null) return absenceTypeMap.get(entry.absenceTypeId) ?? "?";
      if (entry.assignmentIds.length > 0)
        return entry.assignmentIds.map((id) => assignmentLabelMap.get(id) ?? "?").join("/");
      return entry.label ?? null;
    },
    [shifts, assignmentLabelMap, absenceTypeMap],
  );

  const shiftNameForKey = useCallback(
    (empId: string, date: Date): string | null => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry || entry.isDelete) return null;

      const absenceTypeId = entry.absenceTypeId ?? entry.publishedAbsenceTypeId ?? null;
      if (absenceTypeId != null) {
        return absenceTypeMap.get(absenceTypeId) ?? "?";
      }

      const assignmentIds =
        (entry.publishedAssignmentDefinitionIds?.length ?? 0) > 0
          ? entry.publishedAssignmentDefinitionIds
          : entry.assignmentIds;
      if (assignmentIds.length > 0) {
        return assignmentIds
          .map((id) => {
            const assignment = assignments.find((item) => item.id === id);
            if (!assignment) {
              return assignmentLabelMap.get(id) ?? "?";
            }

            const shiftId = assignment.shiftId ?? assignment.categoryId ?? null;
            const shift =
              shiftId != null
                ? (shiftCategories.find((item) => item.id === shiftId) ?? null)
                : null;
            const job =
              assignment.jobId != null
                ? (jobs.find((item) => item.id === assignment.jobId) ?? null)
                : null;
            const displayParts = buildShiftDisplayParts({
              shift,
              job,
              assignment,
              shiftDisplayMode: "name",
            });

            return formatAssignableShiftOptionLabel(displayParts);
          })
          .join(" / ");
      }

      return entry.label ?? null;
    },
    [absenceTypeMap, assignmentLabelMap, assignments, jobs, shiftCategories, shifts],
  );

  // The CSV cell adds a worked cell's absence for the rest of the day (item
  // 45), from the same published-or-current side shiftNameForKey reads.
  const scheduleCsvTextForKey = useCallback(
    (empId: string, date: Date): string | null => {
      const text = shiftNameForKey(empId, date);
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!text || !entry) return text;
      const published = (entry.publishedAssignmentDefinitionIds?.length ?? 0) > 0;
      const restOfDayAbsenceTypeId = published
        ? (entry.publishedRestOfDayAbsenceTypeId ?? null)
        : (entry.restOfDayAbsenceTypeId ?? null);
      // Two focus areas can share a shift's name, so work outside the person's
      // own areas names its area, as the grid marks it.
      const ownFocusAreaIds =
        employees.find((employee) => employee.id === empId)?.focusAreaIds ?? [];
      const otherFocusAreas = [
        ...new Set(
          ((published ? entry.publishedSegments : entry.segments) ?? []).flatMap((segment) => {
            const focusAreaId = shiftCategories.find(
              (shift) => shift.id === segment.shiftId,
            )?.focusAreaId;
            return focusAreaId != null && !ownFocusAreaIds.includes(focusAreaId)
              ? [focusAreaNameById.get(focusAreaId) ?? ""]
              : [];
          }),
        ),
      ].filter(Boolean);
      return withRestOfDayAbsence(
        withOtherFocusAreas(text, otherFocusAreas),
        restOfDayAbsenceTypeId != null ? absenceTypeMap.get(restOfDayAbsenceTypeId) : undefined,
        entryAbsenceSpan(
          published
            ? {
                segments: entry.publishedSegments ?? [],
                customStartTime: entry.publishedCustomStartTime,
                customEndTime: entry.publishedCustomEndTime,
                absenceStartTime: entry.publishedRestOfDayAbsenceStartTime,
                absenceEndTime: entry.publishedRestOfDayAbsenceEndTime,
              }
            : {
                segments: entry.segments ?? [],
                customStartTime: entry.customStartTime,
                customEndTime: entry.customEndTime,
                absenceStartTime: entry.restOfDayAbsenceStartTime,
                absenceEndTime: entry.restOfDayAbsenceEndTime,
              },
        ),
      );
    },
    [absenceTypeMap, employees, focusAreaNameById, shiftCategories, shiftNameForKey, shifts],
  );

  const getAbsenceTypeIdForKey = useCallback(
    (empId: string, date: Date): number | null => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry || entry.isDelete) return null;
      return entry.absenceTypeId ?? null;
    },
    [shifts],
  );

  const assignmentIdsForKey = useCallback(
    (empId: string, date: Date): number[] =>
      shifts[`${empId}_${formatDateKey(date)}`]?.assignmentIds ?? [],
    [shifts],
  );
  // What coverage counts: someone away until a date only from that date.
  const coverageShifts = useMemo(() => withoutAwayDays(shifts, awayRanges), [shifts, awayRanges]);
  const coverageAssignmentIdsForKey = useCallback(
    (empId: string, date: Date): number[] =>
      coverageShifts[`${empId}_${formatDateKey(date)}`]?.assignmentIds ?? [],
    [coverageShifts],
  );

  const segmentsForKey = useCallback(
    (empId: string, date: Date) => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry || entry.isDelete || entry.absenceTypeId != null) {
        return [];
      }
      return (entry.segments ?? []).map((segment, index) => ({
        shiftId: segment.shiftId,
        jobId: segment.jobId,
        position: segment.position ?? index,
        isMentored: segment.isMentored ?? false,
        shiftKey: segment.shiftKey ?? null,
      }));
    },
    [shifts],
  );

  const coverageCreditForKey = useMemo(
    () => createCoverageCreditResolver(coverageShifts, org?.coverageRuleConfig),
    [org?.coverageRuleConfig, coverageShifts],
  );

  const editSessionCellKey = editPanel
    ? `${editPanel.empId}_${formatDateKey(editPanel.date)}`
    : null;
  const panelShiftEntry = useMemo(() => {
    if (!editSessionCellKey) return null;
    if (editSessionDraft?.cellKey === editSessionCellKey) {
      return editSessionDraft.draftShift;
    }
    return shifts[editSessionCellKey] ?? null;
  }, [editSessionCellKey, editSessionDraft, shifts]);
  const panelCurrentShift = panelShiftEntry ? panelShiftEntry.label : null;
  const panelCurrentAssignmentIds = panelShiftEntry?.assignmentIds ?? [];
  // The panel names and times the archived assignments its cell already holds;
  // the picker still offers only active ones.
  const panelAssignments = useMemo(() => {
    const held = new Set([
      ...(panelShiftEntry?.assignmentIds ?? []),
      ...(panelShiftEntry?.publishedAssignmentDefinitionIds ?? []),
    ]);
    const keptArchived = allAssignmentDefinitions.filter(
      (assignment) => assignment.archivedAt && held.has(assignment.id),
    );
    return keptArchived.length > 0 ? [...assignments, ...keptArchived] : assignments;
  }, [allAssignmentDefinitions, assignments, panelShiftEntry]);
  const panelCurrentAbsenceTypeId =
    editSessionDraft?.cellKey === editSessionCellKey
      ? (panelShiftEntry?.absenceTypeId ?? null)
      : (panelShiftEntry?.absenceTypeId ?? panelShiftEntry?.publishedAbsenceTypeId ?? null);
  const panelCustomStartTime = panelShiftEntry?.customStartTime ?? null;
  const panelCustomEndTime = panelShiftEntry?.customEndTime ?? null;
  const panelDraftKind = panelShiftEntry?.draftKind ?? null;

  // Month view's whole-day absence as the schedule shows it, so a draft that
  // turns a published absence into a shift reads as the shift.
  const dayOffAbsenceTypeId =
    resolveDayOffAbsenceType(org?.coverageRuleConfig, absenceTypes)?.absenceType.id ?? null;
  const monthAbsenceForKey = useCallback(
    (empId: string, date: Date) => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry || entry.isDelete) return null;
      const absenceTypeId =
        entry.absenceTypeId ??
        (entry.assignmentIds.length === 0 ? (entry.publishedAbsenceTypeId ?? null) : null);
      if (absenceTypeId == null) return null;
      const absenceType = absenceTypes.find((type) => type.id === absenceTypeId);
      return {
        name: absenceType?.name ?? absenceTypeMap.get(absenceTypeId) ?? "Absence",
        isDayOff: absenceTypeId === dayOffAbsenceTypeId,
      };
    },
    [shifts, absenceTypes, absenceTypeMap, dayOffAbsenceTypeId],
  );

  const absenceTypeIdForKey = useCallback(
    (empId: string, date: Date): number | null => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry) return null;
      return entry.absenceTypeId ?? null;
    },
    [shifts],
  );

  const publishedCellStateForKey = useCallback(
    (empId: string, date: Date) => shifts[`${empId}_${formatDateKey(date)}`]?.published ?? null,
    [shifts],
  );
  const publishedAbsenceTypeIdForKey = useCallback(
    (empId: string, date: Date): number | null => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry) return null;
      return entry.publishedAbsenceTypeId ?? null;
    },
    [shifts],
  );

  // A worked cell's absence for the rest of the day (item 45), drawn as its last pill.
  const restOfDayAbsenceTypeIdForKey = useCallback(
    (empId: string, date: Date): number | null =>
      shifts[`${empId}_${formatDateKey(date)}`]?.restOfDayAbsenceTypeId ?? null,
    [shifts],
  );

  // Where that absence sits beside the shifts and the time it covers (item 50d).
  const restOfDayAbsenceLayoutForKey = useCallback(
    (empId: string, date: Date): AbsencePillLayout | null => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (entry?.restOfDayAbsenceTypeId == null && entry?.publishedRestOfDayAbsenceTypeId == null) {
        return null;
      }
      const range = (start?: string | null, end?: string | null) =>
        start && end ? { start: start.slice(0, 5), end: end.slice(0, 5) } : null;
      return {
        ...layoutEntryAbsence(
          {
            segments: entry.segments ?? [],
            customStartTime: entry.customStartTime,
            customEndTime: entry.customEndTime,
            absenceStartTime: entry.restOfDayAbsenceStartTime,
            absenceEndTime: entry.restOfDayAbsenceEndTime,
          },
          date,
        ),
        range: range(entry.restOfDayAbsenceStartTime, entry.restOfDayAbsenceEndTime),
        publishedRange: range(
          entry.publishedRestOfDayAbsenceStartTime,
          entry.publishedRestOfDayAbsenceEndTime,
        ),
      };
    },
    [shifts],
  );

  const publishedRestOfDayAbsenceTypeIdForKey = useCallback(
    (empId: string, date: Date): number | null =>
      shifts[`${empId}_${formatDateKey(date)}`]?.publishedRestOfDayAbsenceTypeId ?? null,
    [shifts],
  );

  /** Full AbsenceType object map for grid cell styling (includes archived for historical cells) */
  const absenceTypeObjectMap = useMemo(
    () => new Map(allAbsenceTypes.map((at) => [at.id, at])),
    [allAbsenceTypes],
  );

  /** Returns time ranges for an employee's shift. Prefers custom times, falls back to category times. */
  const getShiftTimeRanges = useCallback(
    (empId: string, date: Date): { start: string; end: string }[] => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry || entry.assignmentIds.length === 0) return [];
      const startParts = entry.customStartTime?.split("|") ?? [];
      const endParts = entry.customEndTime?.split("|") ?? [];
      const ranges: { start: string; end: string }[] = [];
      for (let i = 0; i < entry.assignmentIds.length; i++) {
        const customStart = startParts[i] || null;
        const customEnd = endParts[i] || null;
        if (customStart && customEnd) {
          ranges.push({ start: customStart, end: customEnd });
          continue;
        }
        const sc = assignments.find((c) => c.id === entry.assignmentIds[i]);
        if (sc?.defaultStartTime && sc?.defaultEndTime) {
          ranges.push({ start: sc.defaultStartTime, end: sc.defaultEndTime });
          continue;
        }
        if (sc?.categoryId != null) {
          const cat = shiftCategories.find((c) => c.id === sc.categoryId);
          if (cat?.startTime && cat?.endTime) {
            ranges.push({ start: cat.startTime, end: cat.endTime });
          }
        }
      }
      return ranges;
    },
    [shifts, assignments, shiftCategories],
  );

  const getShiftFocusAreaIds = useCallback(
    (empId: string, date: Date): number[] => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry) {
        return [];
      }

      const focusAreaIds = new Set<number>();
      for (const assignmentId of entry.publishedAssignmentDefinitionIds ?? []) {
        const assignment = assignments.find((item) => item.id === assignmentId);
        if (assignment?.focusAreaId != null) {
          focusAreaIds.add(assignment.focusAreaId);
        }
      }

      return [...focusAreaIds];
    },
    [assignments, shifts],
  );

  const getOpenShiftTimeRanges = useCallback(
    (
      assignmentIds: number[],
      customStartTime: string | null,
      customEndTime: string | null,
    ): { start: string; end: string }[] => {
      const ranges: { start: string; end: string }[] = [];
      if (customStartTime && customEndTime) {
        ranges.push({ start: customStartTime, end: customEndTime });
        return ranges;
      }

      for (const assignmentId of assignmentIds) {
        const assignment =
          assignments.find((item) => item.id === assignmentId) ??
          allAssignmentDefinitions.find((item) => item.id === assignmentId);
        if (assignment?.defaultStartTime && assignment.defaultEndTime) {
          ranges.push({
            start: assignment.defaultStartTime,
            end: assignment.defaultEndTime,
          });
          continue;
        }
        if (assignment?.categoryId != null) {
          const category = shiftCategories.find((item) => item.id === assignment.categoryId);
          if (category?.startTime && category.endTime) {
            ranges.push({ start: category.startTime, end: category.endTime });
          }
        }
      }

      return ranges;
    },
    [assignments, allAssignmentDefinitions, shiftCategories],
  );

  const buildOpenShiftInput = useCallback(
    (args: {
      segments?: ScheduleCellInput["segments"];
      shiftIds?: Array<number | null>;
      jobIds?: number[];
      customStartTime: string | null;
      customEndTime: string | null;
    }): ScheduleCellInput | null => {
      const explicitSegments = args.segments ?? [];
      const explicitShiftIds = args.shiftIds ?? [];
      const explicitJobIds = args.jobIds ?? [];
      const segments =
        explicitSegments.length > 0
          ? explicitSegments.map((segment, index) => ({
              shiftId: segment.shiftId ?? null,
              jobId: segment.jobId,
              position: index,
              isMentored: segment.isMentored ?? false,
            }))
          : explicitJobIds.map((jobId, index) => ({
              shiftId: explicitShiftIds[index] ?? null,
              jobId,
              position: index,
              isMentored: false,
            }));

      if (segments.length === 0) {
        return null;
      }

      return {
        kind: "worked",
        segments,
        absenceTypeId: null,
        customStartTime: args.customStartTime,
        customEndTime: args.customEndTime,
        seriesId: null,
        fromRecurring: false,
      };
    },
    [],
  );

  const hasOpenShiftConflict = useCallback(
    (
      assignmentIds: number[],
      date: Date,
      customStartTime: string | null,
      customEndTime: string | null,
    ) => {
      if (!currentEmpId) return false;
      const myRanges = getShiftTimeRanges(currentEmpId, date);
      if (myRanges.length === 0) return false;
      const openShiftRanges = getOpenShiftTimeRanges(assignmentIds, customStartTime, customEndTime);
      return openShiftRanges.length > 0 && timesOverlap(myRanges, openShiftRanges);
    },
    [currentEmpId, getOpenShiftTimeRanges, getShiftTimeRanges],
  );

  const hasDateAndTimeStarted = useCallback(
    (dateKey: string, timeRanges: TimeRange[]): boolean =>
      hasShiftStartedAtTimeRanges({
        shiftDate: dateKey,
        timeRanges,
        now: new Date(currentTimeTick),
        timeZone: org?.timezone ?? null,
      }),
    [currentTimeTick, org?.timezone],
  );

  const isCoverageGapStarted = useCallback(
    (gap: CoverageGap, assignmentIds: number[]): boolean =>
      hasDateAndTimeStarted(
        formatDateKey(gap.date),
        getOpenShiftTimeRanges(assignmentIds, null, null),
      ),
    [getOpenShiftTimeRanges, hasDateAndTimeStarted],
  );

  // ── Coverage gaps ──────────────────────────────────────────────────────────
  const assignmentById = useMemo(() => {
    const map = new Map<number, AssignmentDefinition>();
    for (const sc of assignments) map.set(sc.id, sc);
    // Include archived codes from allAssignmentDefinitions for shift lookup
    for (const sc of allAssignmentDefinitions) {
      if (!map.has(sc.id)) map.set(sc.id, sc);
    }
    return map;
  }, [assignments, allAssignmentDefinitions]);

  // A gap is offered only with work that can still be added: shifts without
  // a job can be turned off in Settings > Jobs.
  const getActionableCoverageGapAssignmentIds = useCallback(
    (gap: CoverageGap): number[] =>
      gap.eligibleAssignmentDefinitionIds.filter(
        (assignmentId) =>
          jobTakesNewWork(assignmentById.get(assignmentId)?.jobId) &&
          !isCoverageGapStarted(gap, [assignmentId]),
      ),
    [assignmentById, isCoverageGapStarted, jobTakesNewWork],
  );

  const isOpenShiftStarted = useCallback(
    (openShift: GridOpenShift): boolean =>
      hasDateAndTimeStarted(
        openShift.date,
        getOpenShiftTimeRanges(
          openShift.assignmentIds ?? [],
          openShift.customStartTime ?? null,
          openShift.customEndTime ?? null,
        ),
      ),
    [getOpenShiftTimeRanges, hasDateAndTimeStarted],
  );

  // ── Cross-date overlap warnings for the open edit panel ─────────────────
  const overnightOverlapWarnings = useMemo((): string[] => {
    if (!editPanel) return [];
    const empId = editPanel.empId;
    const date = editPanel.date;
    const entry =
      editSessionDraft?.cellKey === `${empId}_${formatDateKey(date)}`
        ? editSessionDraft.draftShift
        : shifts[`${empId}_${formatDateKey(date)}`];
    if (!entry || (entry.assignmentIds.length === 0 && !entry.absenceTypeId)) return [];

    // Each shift's times: its custom times, else the shift code's, else the category's.
    const shiftTimesOf = (cell: ShiftMap[string] | undefined | null) => {
      const ranges: { start: string; end: string }[] = [];
      const labels: string[] = [];
      if (!cell || cell.isDelete) return { ranges, labels };
      const startParts = cell.customStartTime?.split("|") ?? [];
      const endParts = cell.customEndTime?.split("|") ?? [];
      cell.assignmentIds.forEach((assignmentId, index) => {
        const code = assignmentById.get(assignmentId);
        const cat =
          code?.categoryId != null
            ? shiftCategories.find((c) => c.id === code.categoryId)
            : undefined;
        const start = startParts[index] || code?.defaultStartTime || cat?.startTime;
        const end = endParts[index] || code?.defaultEndTime || cat?.endTime;
        if (start && end) {
          ranges.push({ start, end });
          labels.push(code?.name || code?.label || "?");
        }
      });
      return { ranges, labels };
    };

    const current = shiftTimesOf(entry);
    if (current.ranges.length === 0) return [];

    const warnings = checkCrossDateOverlaps(current.ranges, {
      prev: shiftTimesOf(shifts[`${empId}_${formatDateKey(addDays(date, -1))}`]).ranges,
      next: shiftTimesOf(shifts[`${empId}_${formatDateKey(addDays(date, 1))}`]).ranges,
    });
    warnings.push(...checkSameDayOverlaps(current.ranges, current.labels));

    return warnings;
  }, [editPanel, editSessionDraft, shifts, assignmentById, shiftCategories]);

  const employeesByFocusArea = useMemo(() => {
    const next = new Map<number, Employee[]>();
    for (const fa of focusAreas) {
      next.set(
        fa.id,
        scheduleEmployees.filter((employee) => employee.focusAreaIds.includes(fa.id)),
      );
    }
    return next;
  }, [scheduleEmployees, focusAreas]);

  const assignmentIdsByFocusArea = useMemo(
    () => buildAssignmentIdsByFocusArea(focusAreas, assignments),
    [focusAreas, assignments],
  );

  const allCoverageGaps = useMemo(() => {
    if (!hasCoverageRules || !focusAreas.length) return [];

    return computeCoverageGaps({
      focusAreas,
      shiftCategories,
      assignments,
      requirements: coverageRequirements,
      datedNeeds,
      dates,
      employeesByFocusArea,
      assignmentIdsForKey: coverageAssignmentIdsForKey,
      assignmentIdsByFocusArea,
      assignmentLabelMap,
      assignmentNameMap,
      coverageCreditForKey,
    });
  }, [
    coverageRequirements,
    datedNeeds,
    focusAreas,
    shiftCategories,
    assignments,
    dates,
    employeesByFocusArea,
    coverageAssignmentIdsForKey,
    assignmentIdsByFocusArea,
    assignmentLabelMap,
    assignmentNameMap,
    coverageCreditForKey,
  ]);

  const publishedCoverageGaps = useMemo(() => {
    if (!hasCoverageRules || !focusAreas.length || publishedVisibleDates.length === 0) {
      return [];
    }

    return computeCoverageGaps({
      focusAreas,
      shiftCategories,
      assignments,
      requirements: coverageRequirements,
      datedNeeds,
      dates: publishedVisibleDates,
      employeesByFocusArea,
      assignmentIdsForKey: coverageAssignmentIdsForKey,
      assignmentIdsByFocusArea,
      assignmentLabelMap,
      assignmentNameMap,
      coverageCreditForKey,
    }).filter((gap) => getActionableCoverageGapAssignmentIds(gap).length > 0);
  }, [
    coverageRequirements,
    datedNeeds,
    hasCoverageRules,
    focusAreas,
    shiftCategories,
    assignments,
    publishedVisibleDates,
    employeesByFocusArea,
    coverageAssignmentIdsForKey,
    assignmentIdsByFocusArea,
    assignmentLabelMap,
    assignmentNameMap,
    coverageCreditForKey,
    getActionableCoverageGapAssignmentIds,
  ]);

  const visibleCoverageGaps = useMemo(
    () =>
      selectVisibleCoverageGaps({
        allCoverageGaps: allCoverageGaps.filter(
          (gap) => getActionableCoverageGapAssignmentIds(gap).length > 0,
        ),
        publishedCoverageGaps,
        canEditShifts,
      }),
    [allCoverageGaps, canEditShifts, getActionableCoverageGapAssignmentIds, publishedCoverageGaps],
  );

  const publishedAssignmentIdsForKey = useMemo(
    () => createPublishedAssignmentIdsResolver(shifts),
    [shifts],
  );

  const publishedCoverageCreditForKey = useMemo(
    () => createPublishedCoverageCreditResolver(coverageShifts, org?.coverageRuleConfig),
    [org?.coverageRuleConfig, coverageShifts],
  );
  const coveragePublishedAssignmentIdsForKey = useMemo(
    () => createPublishedAssignmentIdsResolver(coverageShifts),
    [coverageShifts],
  );

  // The coverage check reads its own clock, which moves only when one of
  // today's shifts starts or the day turns, so the 30s tick doesn't rebuild
  // the matrix and re-run the suggestion engine for nothing (F-136).
  const coverageRangesByShift = useMemo(
    () =>
      Array.from(
        assignmentById.keys(),
        (assignmentId) =>
          [assignmentId, getOpenShiftTimeRanges([assignmentId], null, null)] as const,
      ),
    [assignmentById, getOpenShiftTimeRanges],
  );
  const [coverageClock, setCoverageClock] = useState(currentTimeTick);
  useEffect(() => {
    const keyAt = (now: number) =>
      startedShiftsKey({ now, timeZone: orgTimeZone, rangesByShift: coverageRangesByShift });
    setCoverageClock((previous) =>
      keyAt(previous) === keyAt(currentTimeTick) ? previous : currentTimeTick,
    );
  }, [coverageRangesByShift, currentTimeTick, orgTimeZone]);

  // What Auto-build and recurring fills ask before giving anyone work today.
  const startedNow = useCallback(
    (now: number) =>
      startedShiftsAt({ now, timeZone: orgTimeZone, rangesByShift: coverageRangesByShift }),
    [coverageRangesByShift, orgTimeZone],
  );
  const recurringFillTimes = useMemo(
    () => ({
      rangesOf: buildCellTimeRanges(Array.from(assignmentById.values()), shiftCategories),
      hasStarted: (dateKey: string, timeRanges: TimeRange[]) =>
        hasShiftStartedAtTimeRanges({
          shiftDate: dateKey,
          timeRanges,
          now: new Date(),
          timeZone: orgTimeZone,
        }),
    }),
    [assignmentById, orgTimeZone, shiftCategories],
  );

  // Started means every shift that could fill the requirement has begun: the
  // same rule that drops a gap from the toolbar count, so the two agree.
  const isCoverageSnapshotStarted = useCallback(
    (snapshot: CoverageCategorySnapshot): boolean =>
      snapshot.eligibleAssignmentDefinitionIds.every((assignmentId) =>
        hasShiftStartedAtTimeRanges({
          shiftDate: formatDateKey(snapshot.date),
          timeRanges: getOpenShiftTimeRanges([assignmentId], null, null),
          now: new Date(coverageClock),
          timeZone: orgTimeZone,
        }),
      ),
    [coverageClock, getOpenShiftTimeRanges, orgTimeZone],
  );

  const coverageBase = useMemo(
    () => ({
      focusAreas: orderedFocusAreas,
      shiftCategories,
      assignments,
      requirements: coverageRequirements,
      datedNeeds,
      employeesByFocusArea,
      assignmentIdsByFocusArea,
      assignmentLabelMap,
      assignmentNameMap,
    }),
    [
      orderedFocusAreas,
      shiftCategories,
      assignments,
      coverageRequirements,
      datedNeeds,
      employeesByFocusArea,
      assignmentIdsByFocusArea,
      assignmentLabelMap,
      assignmentNameMap,
    ],
  );

  // Built only while the Schedule Builder is open, so the grid pays nothing for it.
  const coverageMatrix = useMemo(() => {
    if (!showCoveragePanel || !canViewCoveragePanel || spanWeeks === "month") return null;
    const base = coverageBase;
    if (!canEditShifts) {
      const published = computeCoverageCategorySnapshots({
        ...base,
        dates: publishedVisibleDates,
        assignmentIdsForKey: coverageAssignmentIdsForKey,
        coverageCreditForKey,
      });
      return buildCoverageMatrix({
        draft: published,
        published,
        dates: publishedVisibleDates,
        publishedDateKeys: publishedDateSet,
        isStarted: isCoverageSnapshotStarted,
      });
    }
    return buildCoverageMatrix({
      draft: computeCoverageCategorySnapshots({
        ...base,
        dates,
        assignmentIdsForKey: coverageAssignmentIdsForKey,
        coverageCreditForKey,
        includeContributors: true,
      }),
      published: computeCoverageCategorySnapshots({
        ...base,
        datedNeeds: publishedNeeds,
        dates: publishedVisibleDates,
        assignmentIdsForKey: coveragePublishedAssignmentIdsForKey,
        coverageCreditForKey: publishedCoverageCreditForKey,
        includeContributors: true,
      }),
      dates,
      publishedDateKeys: publishedDateSet,
      isStarted: isCoverageSnapshotStarted,
    });
  }, [
    publishedNeeds,
    showCoveragePanel,
    canViewCoveragePanel,
    spanWeeks,
    coverageBase,
    canEditShifts,
    dates,
    publishedVisibleDates,
    coverageAssignmentIdsForKey,
    coverageCreditForKey,
    coveragePublishedAssignmentIdsForKey,
    publishedCoverageCreditForKey,
    publishedDateSet,
    isCoverageSnapshotStarted,
  ]);

  // ── Merge calloff open shifts + coverage-gap open shifts ──
  const openShifts = useMemo<GridOpenShift[]>(() => {
    const waitingCalloffs = resolvedCalloffOpenShifts.filter(
      (openShift) =>
        !(
          canEditShifts &&
          isCalloffOpenShiftStaffedByDraft({ openShift, employees: scheduleEmployees, shifts })
        ),
    );
    const gapShifts = visibleCoverageGaps.reduce<GridOpenShift[]>((items, gap) => {
      const actionableAssignmentIds = getActionableCoverageGapAssignmentIds(gap);

      if (
        hasPendingVolunteerRequestForCoverageGap({
          actionableAssignmentIds,
          employeeId: currentEmpId,
          gap,
          requests: shiftRequests.requests,
        })
      ) {
        return items;
      }

      const remainingNeeded =
        gap.status.required -
        gap.status.actual -
        countPendingVolunteerRequestsForCoverageGap({
          actionableAssignmentIds,
          gap,
          requests: shiftRequests.requests,
        }) -
        countCalledOffShiftsForCoverageGap({
          actionableAssignmentIds,
          gap,
          calloffOpenShifts: waitingCalloffs,
          mentoredCredit:
            normalizeCoverageRuleConfig(org?.coverageRuleConfig).mentoredCoverageCreditPercent /
            100,
        });

      if (remainingNeeded <= 0) {
        return items;
      }

      const representativeAssignmentId =
        actionableAssignmentIds.find(
          (assignmentId) => assignmentId === gap.preferredOpenAssignmentDefinitionId,
        ) ?? actionableAssignmentIds[0];
      if (!representativeAssignmentId) {
        return items;
      }
      const sc = assignmentById.get(representativeAssignmentId);
      const representativeShiftId = sc?.shiftId ?? sc?.categoryId ?? null;
      const representativeJobId = sc?.jobId ?? null;
      items.push({
        id: `gap_${gap.focusAreaId}_${gap.requirementAssignmentDefinitionId}_${formatDateKey(gap.date)}`,
        source: "coverage_gap" as const,
        date: formatDateKey(gap.date),
        focusAreaId: gap.focusAreaId,
        requirementAssignmentDefinitionId: gap.requirementAssignmentDefinitionId,
        shiftIds: representativeJobId != null ? [representativeShiftId] : [],
        jobIds: representativeJobId != null ? [representativeJobId] : [],
        assignmentIds: [representativeAssignmentId],
        eligibleAssignmentDefinitionIds: actionableAssignmentIds,
        preferredOpenAssignmentDefinitionId: representativeAssignmentId,
        ruleLabel: gap.ruleLabel,
        assignmentLabel: gap.assignmentLabel,
        assignmentFullName: gap.assignmentFullName,
        // A gap runs at the assignment's default time; only a calloff carries
        // custom times, so these stay null and never reach the cell as custom.
        customStartTime: null,
        customEndTime: null,
        needed: remainingNeeded,
      });
      return items;
    }, []);
    return [...waitingCalloffs, ...gapShifts].reduce<GridOpenShift[]>((visible, openShift) => {
      if (isOpenShiftStarted(openShift)) return visible;

      const candidateAssignmentIds = openShift.eligibleAssignmentDefinitionIds?.length
        ? openShift.eligibleAssignmentDefinitionIds
        : openShift.assignmentIds;
      const viewerEligible = isEmployeeEligibleForOpenShift(
        candidateAssignmentIds,
        currentEmployee,
        {
          assignmentById,
          shiftCategories,
          jobs,
          orgRoles,
        },
      );

      // Schedulers/staff managers always see every open shift as a filling
      // tool, regardless of the org-level visibility setting or their own
      // personal eligibility for a given shift — click routing (see
      // handleOpenShiftClick) handles the "can't claim this one for
      // myself" case instead of hiding it from them.
      if (canSeeAllOpenShifts) {
        visible.push({
          ...openShift,
          viewerEligible,
          // A claimed one waits for a manager; nobody else fills it meanwhile.
          viewerAction: openShift.claimedBy
            ? "details"
            : canEditShifts
              ? "assign"
              : viewerEligible
                ? "volunteer"
                : "details",
        });
        return visible;
      }

      // Plain staff only ever see shifts they're personally eligible for,
      // and never one already claimed.
      if (!viewerEligible || openShift.claimedBy) return visible;

      const mode =
        openShift.source === "calloff"
          ? (org?.openShiftVisibility?.calloff ?? "matched")
          : (org?.openShiftVisibility?.coverageGap ?? "matched");
      if (mode === "hidden") return visible;
      if (
        mode !== "always" &&
        hasOpenShiftConflict(
          openShift.assignmentIds ?? [],
          new Date(`${openShift.date}T00:00:00`),
          openShift.customStartTime ?? null,
          openShift.customEndTime ?? null,
        )
      ) {
        return visible;
      }

      visible.push({ ...openShift, viewerEligible: true, viewerAction: "volunteer" });
      return visible;
    }, []);
  }, [
    assignmentById,
    canEditShifts,
    canSeeAllOpenShifts,
    currentEmpId,
    currentEmployee,
    getActionableCoverageGapAssignmentIds,
    hasOpenShiftConflict,
    isOpenShiftStarted,
    jobs,
    org?.openShiftVisibility,
    orgRoles,
    resolvedCalloffOpenShifts,
    shiftCategories,
    shiftRequests.requests,
    shifts,
    scheduleEmployees,
    visibleCoverageGaps,
  ]);

  const canClaimBoardPickup = useCallback(
    (request: ShiftRequest): boolean =>
      canClaimPickup(request, currentEmployee, {
        assignmentById,
        shiftCategories,
        jobs,
        orgRoles,
        hasConflict: hasOpenShiftConflict,
      }),
    [assignmentById, currentEmployee, hasOpenShiftConflict, jobs, orgRoles, shiftCategories],
  );
  // Whoever staffs the schedule sees every pickup; everyone else, those they could work.
  const boardOpenPickups = useMemo(
    () =>
      canSeeAllOpenShifts
        ? shiftRequests.openPickups
        : shiftRequests.openPickups.filter(
            (request) =>
              !isCalloffShiftHidden(request, org?.openShiftVisibility, {}) &&
              canClaimBoardPickup(request),
          ),
    [canClaimBoardPickup, canSeeAllOpenShifts, org?.openShiftVisibility, shiftRequests.openPickups],
  );

  // The open shift an approved call-off left, while Highlight changes shows it (57c).
  const gridOpenShifts = useMemo<GridOpenShift[]>(() => {
    // Someone who doesn't edit or publish sees only their own row marked.
    if (!showPublishDiff || !seesOrgPublishChanges) return openShifts;
    const approvedCallOffs = new Map<
      string,
      { publishedAt: string; publishedBy: string | null; requesterEmpId: string }
    >();
    for (const entry of inWindowPublishHistory) {
      for (const change of entry.changes) {
        const request = change.approvedRequest;
        if (request?.type !== "calloff" || approvedCallOffs.has(request.requestId)) continue;
        approvedCallOffs.set(request.requestId, {
          publishedAt: entry.publishedAt,
          publishedBy: entry.publishedBy,
          requesterEmpId: request.requesterEmpId,
        });
      }
    }
    if (approvedCallOffs.size === 0) return openShifts;
    return openShifts.map((openShift) => {
      const approval = openShift.parentRequestId
        ? approvedCallOffs.get(openShift.parentRequestId)
        : undefined;
      if (!approval) return openShift;
      const name =
        approval.requesterEmpId === currentEmpId
          ? "you"
          : employeeNameById.get(approval.requesterEmpId);
      return {
        ...openShift,
        changeHighlight: {
          tooltip: [
            name
              ? `Left open by ${name === "you" ? "your" : `${name}'s`} approved call-off`
              : "Left open by an approved call-off",
            formatPublishedMetadata({
              publishedAt: approval.publishedAt,
              publishedBy: approval.publishedBy,
              resolvePublisherName: actorNameOf,
              timeZone: org?.timezone ?? null,
              verb: "Approved",
            }),
          ].join("\n"),
        },
      };
    });
  }, [
    actorNameOf,
    currentEmpId,
    employeeNameById,
    inWindowPublishHistory,
    openShifts,
    org?.timezone,
    seesOrgPublishChanges,
    showPublishDiff,
  ]);

  // Add open shifts (item 64b): an area's day needs more people than it has.
  const [addOpenShiftsTo, setAddOpenShiftsTo] = useState<{
    focusAreaId: number;
    dateKey: string;
  } | null>(null);
  const startAddingOpenShifts = useCallback(
    (focusAreaId: number, dateKey: string) => setAddOpenShiftsTo({ focusAreaId, dateKey }),
    [],
  );
  const [pendingOpenShiftRemoval, setPendingOpenShiftRemoval] =
    useState<PendingOpenShiftRemoval | null>(null);
  const [removingOpenShift, setRemovingOpenShift] = useState(false);
  const dayViewKey = dayViewActive && dayViewDate ? formatDateKey(dayViewDate) : null;
  // Past days are finished (item 53): Correct this day is how one changes.
  const canAddOpenShifts = canEditShifts && dayViewKey != null && dayViewKey >= todayKey;

  /** The timed shifts an area offers, each with the jobs that go on it. */
  const openShiftOptionsFor = useCallback(
    (focusAreaId: number, dateKey: string): AddOpenShiftOption[] => {
      // Today, a shift that has started is already open or filled; it isn't offered.
      const startedBy =
        dateKey === todayKey
          ? getCurrentTimeValueInTimeZone(new Date(currentTimeTick), orgTimeZone)
          : null;
      const shiftById = new Map(shiftCategories.map((shift) => [shift.id, shift]));
      const jobById = new Map(jobs.map((job) => [job.id, job]));
      const byShift = new Map<number, AddOpenShiftOption & { order: number }>();
      for (const assignment of assignments) {
        if (assignment.archivedAt || assignment.shiftId == null || assignment.jobId == null) {
          continue;
        }
        if (assignment.focusAreaId != null && assignment.focusAreaId !== focusAreaId) continue;
        if (!jobTakesNewWork(assignment.jobId) || jobArchived(assignment.jobId)) continue;
        const shift = shiftById.get(assignment.shiftId);
        const job = jobById.get(assignment.jobId);
        if (!shift?.startTime || !shift.endTime || shift.archivedAt || !job) continue;
        if (startedBy && shift.startTime.slice(0, 5) <= startedBy) continue;
        let option = byShift.get(shift.id);
        if (!option) {
          option = {
            shiftId: shift.id,
            shiftName: shift.name,
            timeLabel: `${formatScheduleTimeValue(shift.startTime)} - ${formatScheduleTimeValue(shift.endTime)}`,
            jobs: [],
            order: shift.sortOrder ?? 0,
          };
          byShift.set(shift.id, option);
        }
        if (!option.jobs.some((item) => item.jobId === job.id)) {
          option.jobs.push({
            jobId: job.id,
            name: isDefaultShiftSystemJob(job) ? "None" : job.name,
          });
        }
      }
      return [...byShift.values()]
        .sort((left, right) => left.order - right.order || left.shiftId - right.shiftId)
        .map(({ order: _order, ...option }) => option);
    },
    [
      assignments,
      currentTimeTick,
      jobArchived,
      jobTakesNewWork,
      jobs,
      orgTimeZone,
      shiftCategories,
      todayKey,
    ],
  );

  /**
   * The head count for an area, shift and job on a day, as an editor sees it
   * (the draft) and as staff do (what's published): who is scheduled, or more
   * if a requirement or an earlier addition asks for it. Added open shifts go
   * on top of it.
   */
  const openShiftBases = useCallback(
    (target: DayTimelineOpenShiftTarget, dateKey: string) => {
      const rowKey = `${target.focusAreaId}:${target.jobId}:${target.shiftId}`;
      const snapshotWith = (
        needs: typeof datedNeeds,
        schedule: Pick<CoverageComputationInput, "assignmentIdsForKey" | "coverageCreditForKey">,
      ) =>
        computeCoverageCategorySnapshots({
          ...coverageBase,
          focusAreas: orderedFocusAreas.filter((area) => area.id === target.focusAreaId),
          datedNeeds: needs,
          dates: [parseLocalDateKey(dateKey)],
          ...schedule,
        }).find((snapshot) => snapshot.rowKey === rowKey);
      const baseFor = (
        needs: typeof datedNeeds,
        schedule: Parameters<typeof snapshotWith>[1],
      ): number => {
        const current = snapshotWith(needs, schedule);
        // A need this large always makes the row, so it counts who is scheduled.
        const counted = snapshotWith(
          [...needs, { ...target, date: dateKey, needed: 200 }],
          schedule,
        );
        return Math.max(current?.status.required ?? 0, Math.ceil(counted?.status.actual ?? 0));
      };
      return {
        draft: baseFor(datedNeeds, {
          assignmentIdsForKey: coverageAssignmentIdsForKey,
          coverageCreditForKey,
        }),
        published: baseFor(publishedNeeds, {
          assignmentIdsForKey: coveragePublishedAssignmentIdsForKey,
          coverageCreditForKey: publishedCoverageCreditForKey,
        }),
      };
    },
    [
      coverageAssignmentIdsForKey,
      coverageBase,
      coverageCreditForKey,
      coveragePublishedAssignmentIdsForKey,
      datedNeeds,
      orderedFocusAreas,
      publishedCoverageCreditForKey,
      publishedNeeds,
    ],
  );

  /** How much of each open shift a scheduler added, so Remove can take it back. */
  const openShiftAdditions = useMemo(() => {
    if (!canEditShifts) return undefined;
    const needByKey = new Map(
      staffingNeeds.map((need) => [
        `${need.focusAreaId}:${need.shiftId}:${need.jobId}:${need.date}`,
        need,
      ]),
    );
    const additions = new Map<string, number>();
    for (const openShift of gridOpenShifts) {
      if (openShift.source !== "coverage_gap") continue;
      const shiftId = openShift.shiftIds?.[0];
      const jobId = openShift.jobIds?.[0];
      if (shiftId == null || jobId == null) continue;
      const need = needByKey.get(`${openShift.focusAreaId}:${shiftId}:${jobId}:${openShift.date}`);
      if (!need) continue;
      const weekly =
        resolveRequirementByJobShift(
          coverageRequirements,
          openShift.focusAreaId,
          jobId,
          shiftId,
          parseLocalDateKey(openShift.date).getDay(),
        )?.minStaff ?? 0;
      const effective = need.draftNeeded ?? need.needed ?? 0;
      const shortage = Math.max(1, openShift.needed ?? 1);
      additions.set(openShift.id, Math.min(shortage, Math.max(0, effective - weekly)));
    }
    return additions;
  }, [canEditShifts, coverageRequirements, gridOpenShifts, staffingNeeds]);

  const sourcedOpenShifts = useMemo(
    () =>
      openShiftAdditions?.size
        ? gridOpenShifts.map((openShift) => ({
            ...openShift,
            addedCount: openShiftAdditions.get(openShift.id) ?? 0,
          }))
        : gridOpenShifts,
    [gridOpenShifts, openShiftAdditions],
  );

  const askToRemoveOpenShift = useCallback(
    (target: DayTimelineOpenShiftTarget, dateKey: string) => {
      const openShift = gridOpenShifts.find(
        (item) =>
          item.source === "coverage_gap" &&
          item.focusAreaId === target.focusAreaId &&
          item.shiftIds?.[0] === target.shiftId &&
          item.jobIds?.[0] === target.jobId &&
          item.date === dateKey,
      );
      setPendingOpenShiftRemoval({
        target,
        dateKey,
        added: (openShift && openShiftAdditions?.get(openShift.id)) ?? 1,
        open: openShift?.needed ?? 1,
      });
    },
    [gridOpenShifts, openShiftAdditions],
  );

  const refreshStaffingNeeds = useCallback(() => {
    if (!org?.id) return Promise.resolve();
    return queryClient.invalidateQueries({ queryKey: queryKeys.shifts.needsAll(org.id) });
  }, [org?.id, queryClient]);

  const handleAddOpenShifts = useCallback(
    async (shiftId: number, jobId: number, count: number) => {
      if (!org?.id || !addOpenShiftsTo) return;
      const { focusAreaId, dateKey } = addOpenShiftsTo;
      const target = { focusAreaId, shiftId, jobId };
      const bases = openShiftBases(target, dateKey);
      try {
        await addOpenShifts(
          org.id,
          { ...target, date: dateKey },
          bases.draft,
          bases.published,
          count,
        );
        await refreshStaffingNeeds();
        setAddOpenShiftsTo(null);
        toast.success(count === 1 ? "Open shift added" : `${count} open shifts added`);
      } catch (error) {
        toast.error(formatClientErrorMessage(error, "The open shifts weren't added. Try again."));
        void refreshStaffingNeeds();
      }
    },
    [addOpenShiftsTo, openShiftBases, org?.id, refreshStaffingNeeds],
  );

  const confirmRemoveOpenShift = useCallback(async () => {
    if (!org?.id || !pendingOpenShiftRemoval) return;
    const { target, dateKey } = pendingOpenShiftRemoval;
    setRemovingOpenShift(true);
    try {
      await removeAddedOpenShifts(org.id, { ...target, date: dateKey });
      await refreshStaffingNeeds();
      setPendingOpenShiftRemoval(null);
      setStaffingOpenShift(null);
      toast.success("Open shift removed");
    } catch (error) {
      toast.error(formatClientErrorMessage(error, "The open shift wasn't removed. Try again."));
      void refreshStaffingNeeds();
    } finally {
      setRemovingOpenShift(false);
    }
  }, [org?.id, pendingOpenShiftRemoval, refreshStaffingNeeds]);

  /** What Remove takes away in the Assign open shift popup; null when it isn't offered. */
  const staffingRemovalTarget = useMemo<DayTimelineOpenShiftTarget | null>(() => {
    if (!staffingOpenShift || !canEditShifts || staffingOpenShift.date < todayKey) return null;
    if ((openShiftAdditions?.get(staffingOpenShift.id) ?? 0) === 0) return null;
    const shiftId = staffingOpenShift.shiftIds?.[0];
    const jobId = staffingOpenShift.jobIds?.[0];
    const focusAreaId = staffingOpenShift.focusAreaId;
    if (shiftId == null || jobId == null || focusAreaId == null) return null;
    return { focusAreaId, shiftId, jobId };
  }, [canEditShifts, openShiftAdditions, staffingOpenShift, todayKey]);

  const draftKindForKey = useCallback(
    (empId: string, date: Date): DraftKind => {
      // `paintedFromSnapshot` counts as draft data being here: the snapshot is
      // only read back when it was taken under this same `canEditShifts`, so
      // its entries already carry their draft kinds. Waiting on
      // `draftCheckComplete` alone drew every draft pill with a published
      // (solid) border for the length of the initial fetch — while DraftBanner,
      // reading the same `shifts`, was already counting those drafts — and then
      // snapped them to dashed once the fetch landed.
      if (!draftCheckComplete && !paintedFromSnapshot) return null;
      if (!canEditShifts) return null;
      return shifts[`${empId}_${formatDateKey(date)}`]?.draftKind ?? null;
    },
    [shifts, draftCheckComplete, paintedFromSnapshot, canEditShifts],
  );

  const publishedLabelForKey = useCallback(
    (empId: string, date: Date): string | null => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry) return null;
      if (entry.publishedAbsenceTypeId != null)
        return absenceTypeMap.get(entry.publishedAbsenceTypeId) ?? "?";
      if (entry.publishedAssignmentDefinitionIds.length > 0)
        return entry.publishedAssignmentDefinitionIds
          .map((id) => assignmentLabelMap.get(id) ?? "?")
          .join("/");
      return null;
    },
    [shifts, assignmentLabelMap, absenceTypeMap],
  );

  // Every day a waiting request touches, and who acts next. Nothing is marked
  // while the requests are loading or failed to load, so a mark never outlives
  // its request.
  const requestMarks = useMemo(
    () =>
      shiftRequests.loading || shiftRequests.error
        ? NO_REQUEST_MARKS
        : buildRequestMarks(shiftRequests.requests),
    [shiftRequests.error, shiftRequests.loading, shiftRequests.requests],
  );
  const requestMarkResolvers = useMemo(
    () =>
      buildShiftChangeResolvers({
        assignments: allAssignmentDefinitions,
        shiftCategories,
        jobs,
        absenceTypes: allAbsenceTypes,
        focusAreas,
      }),
    [allAssignmentDefinitions, shiftCategories, jobs, allAbsenceTypes, focusAreas],
  );
  const summarizeRequestMarks = useCallback(
    (
      marks: readonly RequestCellMark[] | undefined,
      daySegments: ReadonlyArray<{ shiftId: number | null; jobId: number }> = [],
    ): ActiveShiftRequestSummary | null => {
      const waitingOn = foldWaitingOn(marks);
      if (!waitingOn || !marks) return null;
      const requestsById = new Map(shiftRequests.requests.map((request) => [request.id, request]));
      // The shifts of the day a request is about: what the asker offers, or
      // what a swap partner gives. A whole-day absence, or nothing to match,
      // is the first.
      const affectedIndexes = (mark: RequestCellMark, request: ShiftRequest): number[] => {
        const state =
          mark.role === "asker"
            ? request.requesterState
            : mark.role === "partner" && request.type === "swap"
              ? request.targetState
              : null;
        const pairs = new Set(
          (state?.segments ?? []).map((segment) =>
            buildShiftJobPairKey(segment.shiftId, segment.jobId),
          ),
        );
        const indexes = daySegments.flatMap((segment, index) =>
          pairs.has(buildShiftJobPairKey(segment.shiftId, segment.jobId)) ? [index] : [],
        );
        return indexes.length > 0 ? indexes : [0];
      };
      const kindLabel = (type: ShiftRequest["type"]) =>
        type === "calloff" ? "Call-off" : type === "swap" ? "Swap" : "Pickup";
      const requests = marks.flatMap((mark) => {
        const request = requestsById.get(mark.requestId);
        return request
          ? [
              {
                requestId: mark.requestId,
                waitingOn: mark.waitingOn,
                kind: kindLabel(request.type),
                affectedSegmentIndexes: affectedIndexes(mark, request),
                ...describeRequestMark({
                  mark,
                  request,
                  resolvers: requestMarkResolvers,
                  timeZone: org?.timezone ?? null,
                  viewerEmpId: currentEmpId,
                }),
              },
            ]
          : [];
      });
      if (requests.length === 0) return null;
      const gaining = marks.find(
        (mark) => (mark.role === "claimer" || mark.role === "volunteer") && mark.wouldGet,
      );
      const wouldGetAssignmentIds = (gaining?.wouldGet?.segments ?? []).flatMap((segment) => {
        const assignment = segmentCompatibility.assignmentByPair.get(
          buildShiftJobPairKey(segment.shiftId, segment.jobId),
        );
        return assignment ? [assignment.id] : [];
      });
      const affectedSegmentIndexes = [
        ...new Set(requests.flatMap((line) => line.affectedSegmentIndexes)),
      ].sort((left, right) => left - right);
      return { waitingOn, requests, wouldGetAssignmentIds, affectedSegmentIndexes };
    },
    [
      currentEmpId,
      org?.timezone,
      requestMarkResolvers,
      segmentCompatibility,
      shiftRequests.requests,
    ],
  );

  /** The waiting requests on a day: its corner fold and hover lines. */
  const activeRequestForKey = useCallback(
    (empId: string, date: Date): ActiveShiftRequestSummary | null =>
      summarizeRequestMarks(
        requestMarks.byCell.get(`${empId}_${formatDateKey(date)}`),
        segmentsForKey(empId, date),
      ),
    [requestMarks, segmentsForKey, summarizeRequestMarks],
  );

  // The waiting requests on the open panel's day, for its request cards.
  const panelRequestCards = useMemo<PanelRequestCard[]>(() => {
    if (!editPanel) return [];
    const summary = summarizeRequestMarks(
      requestMarks.byCell.get(`${editPanel.empId}_${formatDateKey(editPanel.date)}`),
      segmentsForKey(editPanel.empId, editPanel.date),
    );
    const requestsById = new Map(shiftRequests.requests.map((request) => [request.id, request]));
    return (summary?.requests ?? []).map((line) => {
      const request = requestsById.get(line.requestId);
      const decisions = request
        ? shiftRequestDecisions(request, {
            employeeId: currentEmpId,
            canApprove: canApproveShiftRequests,
          })
        : null;
      return {
        ...line,
        awaitingApproval: decisions?.approve ?? false,
        canDecline: decisions?.decline ?? false,
        notePlaceholder: request
          ? `Note to ${describeShiftRequestNoteRecipients(request, currentEmpId)} (optional)`
          : "Note (optional)",
      };
    });
  }, [
    canApproveShiftRequests,
    currentEmpId,
    editPanel,
    requestMarks,
    segmentsForKey,
    shiftRequests.requests,
    summarizeRequestMarks,
  ]);

  // Month view: a request's first line and its fold color, per person and day.
  const monthRequestForKey = useCallback(
    (empId: string, date: Date) => {
      const summary = activeRequestForKey(empId, date);
      const first = summary?.requests[0];
      return summary && first ? { waitingOn: summary.waitingOn, status: first.status } : null;
    },
    [activeRequestForKey],
  );

  const monthJobSeniority = useMemo(
    () =>
      new Map(
        [...jobs]
          .sort((left, right) =>
            compareJobsByQualificationSeniority(left, right, orgRoles, certifications),
          )
          .map((job, index) => [job.id, index]),
      ),
    [jobs, orgRoles, certifications],
  );

  // Month view's shortages, from the same coverage the Schedule Builder
  // measures: the draft for editors, the published days for everyone else.
  const monthCoverage = useMemo(() => {
    if (spanWeeks !== "month" || !canViewCoveragePanel || !hasCoverageRules) {
      return null;
    }
    const daysInMonth = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
    const monthDates = Array.from(
      { length: daysInMonth },
      (_, index) => new Date(monthStart.getFullYear(), monthStart.getMonth(), index + 1),
    );
    return computeCoverageCategorySnapshots({
      ...coverageBase,
      dates: canEditShifts ? monthDates : filterPublishedDates(monthDates, publishedDateSet),
      assignmentIdsForKey: coverageAssignmentIdsForKey,
      coverageCreditForKey,
    });
  }, [
    spanWeeks,
    canViewCoveragePanel,
    hasCoverageRules,
    monthStart,
    coverageBase,
    canEditShifts,
    publishedDateSet,
    coverageAssignmentIdsForKey,
    coverageCreditForKey,
  ]);

  /** What the person has asked on that day's shifts, and what they may still ask. */
  const dayRequestsFor = useCallback(
    (empId: string, date: Date): OwnDayRequests =>
      ownDayRequests(
        shiftRequests.requests,
        empId,
        formatDateKey(date),
        segmentsForKey(empId, date),
      ),
    [segmentsForKey, shiftRequests.requests],
  );

  // The viewer's own requests on the shifts in the panel, which they can open or withdraw.
  const panelDayRequests =
    editPanel && currentEmpId && editPanel.empId === currentEmpId
      ? dayRequestsFor(editPanel.empId, editPanel.date)
      : null;

  const publishDiffKindForKey = useCallback(
    (empId: string, date: Date): HighlightedPublishChange | null => {
      if (!showPublishDiff || !publishChangesMap) return null;
      const change = publishChangesMap.get(`${empId}_${formatDateKey(date)}`) ?? null;
      // Initial publication is the baseline, not an addition: it has nothing
      // to compare with, so the grid rings it (below) instead of tagging it.
      return change?.kind === "new" && change.isNewAddition === false ? null : change;
    },
    [showPublishDiff, publishChangesMap],
  );

  const firstPublishedForKey = useCallback(
    (empId: string, date: Date): boolean => {
      if (!showPublishDiff || !publishChangesMap) return false;
      const change = publishChangesMap.get(`${empId}_${formatDateKey(date)}`);
      return (
        change?.kind === "new" &&
        change.isNewAddition === false &&
        ringsFirstPublication(change, change.publishedAt, orgTimeZone)
      );
    },
    [showPublishDiff, publishChangesMap, orgTimeZone],
  );

  // Regular shift hover cards need publication context too. This deliberately
  // reads the selected period's history directly instead of the change-overlay
  // map, so turning Highlight changes off never hides the date or author.
  const publishedMetadataForKey = useCallback(
    (
      _empId: string,
      date: Date,
    ): {
      publishedAt: string;
      publishedBy: string | null;
      timeZone?: string | null;
    } | null => {
      const dateKey = formatDateKey(date);
      const matchingRanges = publishedDateRanges.filter(
        (candidate) => candidate.startDate <= dateKey && candidate.endDate >= dateKey,
      );
      const latest = matchingRanges.reduce<(typeof matchingRanges)[number] | null>(
        (current, candidate) =>
          !current || (candidate.publishedAt ?? "") > (current.publishedAt ?? "")
            ? candidate
            : current,
        null,
      );
      // The server leaves the publisher out when Settings > Display hides it
      // from this viewer (item 46f); the date and time still show.
      return latest?.publishedAt
        ? {
            publishedAt: latest.publishedAt,
            publishedBy: latest.publishedBy ?? null,
            timeZone: org?.timezone ?? null,
          }
        : null;
    },
    [org?.timezone, publishedDateRanges],
  );

  const getCustomShiftTimes = useCallback(
    (
      empId: string,
      date: Date,
    ): {
      start: string;
      end: string;
      perPill?: { start: string; end: string }[];
    } | null => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry) return null;
      const rawStart = entry.customStartTime ?? "";
      const rawEnd = entry.customEndTime ?? "";
      const startParts = rawStart.split("|");
      const endParts = rawEnd.split("|");
      const start = startParts[0] || "";
      const end = endParts[0] || "";
      const maxLen = Math.max(startParts.length, endParts.length);
      const perPill =
        maxLen > 1
          ? Array.from({ length: maxLen }, (_, i) => ({
              start: startParts[i] || "",
              end: endParts[i] || "",
            }))
          : undefined;
      if (!start && !end && !perPill) return null;
      return { start, end, perPill };
    },
    [shifts],
  );

  const getPublishedCustomShiftTimes = useCallback(
    (
      empId: string,
      date: Date,
    ): {
      start: string;
      end: string;
      perPill?: { start: string; end: string }[];
    } | null => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry) return null;
      const rawStart = entry.publishedCustomStartTime ?? "";
      const rawEnd = entry.publishedCustomEndTime ?? "";
      const startParts = rawStart.split("|");
      const endParts = rawEnd.split("|");
      const start = startParts[0] || "";
      const end = endParts[0] || "";
      const maxLen = Math.max(startParts.length, endParts.length);
      const perPill =
        maxLen > 1
          ? Array.from({ length: maxLen }, (_, i) => ({
              start: startParts[i] || "",
              end: endParts[i] || "",
            }))
          : undefined;
      if (!start && !end && !perPill) return null;
      return { start, end, perPill };
    },
    [shifts],
  );

  /** Returns published-state data used to decide whether request actions are valid. */
  const getPublishedRequestShift = useCallback(
    (empId: string, date: Date) => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry) return null;
      return {
        publishedAssignmentDefinitionIds: entry.publishedAssignmentDefinitionIds ?? [],
        publishedSegments: entry.publishedSegments ?? entry.segments ?? [],
        publishedCustomStartTime: entry.publishedCustomStartTime ?? null,
        publishedCustomEndTime: entry.publishedCustomEndTime ?? null,
      };
    },
    [shifts],
  );

  const getPublishedShiftSegments = useCallback(
    (empId: string, date: Date): ShiftJobSegment[] => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry || entry.isDelete || entry.publishedAbsenceTypeId != null) {
        return [];
      }
      return entry.publishedSegments ?? entry.segments ?? [];
    },
    [shifts],
  );

  const getPublishedShiftSegmentOptions = useCallback(
    (empId: string, date: Date) =>
      getPublishedShiftSegments(empId, date)
        .map((segment, originalIndex) => ({ segment, originalIndex }))
        .sort((left, right) => {
          const leftStart = left.segment.startTime ?? "99:99:99";
          const rightStart = right.segment.startTime ?? "99:99:99";
          const timeComparison = leftStart.localeCompare(rightStart);

          return timeComparison === 0 ? left.originalIndex - right.originalIndex : timeComparison;
        })
        .map(({ segment }, index) => ({ segment, segmentIndex: index })),
    [getPublishedShiftSegments],
  );

  const getPublishedShiftTimeRanges = useCallback(
    (empId: string, date: Date): { start: string; end: string }[] => {
      const publishedShift = getPublishedRequestShift(empId, date);
      if (!publishedShift) {
        return [];
      }

      const startParts = publishedShift.publishedCustomStartTime?.split("|") ?? [];
      const endParts = publishedShift.publishedCustomEndTime?.split("|") ?? [];
      const ranges: { start: string; end: string }[] = [];

      for (let i = 0; i < publishedShift.publishedAssignmentDefinitionIds.length; i++) {
        const customStart = startParts[i] || null;
        const customEnd = endParts[i] || null;
        if (customStart && customEnd) {
          ranges.push({ start: customStart, end: customEnd });
          continue;
        }

        const assignment = assignments.find(
          (item) => item.id === publishedShift.publishedAssignmentDefinitionIds[i],
        );
        if (assignment?.defaultStartTime && assignment?.defaultEndTime) {
          ranges.push({
            start: assignment.defaultStartTime,
            end: assignment.defaultEndTime,
          });
          continue;
        }

        if (assignment?.categoryId != null) {
          const category = shiftCategories.find((item) => item.id === assignment.categoryId);
          if (category?.startTime && category?.endTime) {
            ranges.push({ start: category.startTime, end: category.endTime });
          }
        }
      }

      return ranges;
    },
    [assignments, getPublishedRequestShift, shiftCategories],
  );

  const isPublishedShiftSegmentStarted = useCallback(
    (empId: string, date: Date, segmentIndex: number): boolean => {
      const option = getPublishedShiftSegmentOptions(empId, date)[segmentIndex];
      const sortedRanges = [...getPublishedShiftTimeRanges(empId, date)].sort((left, right) => {
        const startComparison = left.start.localeCompare(right.start);
        return startComparison === 0 ? left.end.localeCompare(right.end) : startComparison;
      });
      const range =
        option?.segment.startTime != null
          ? { start: option.segment.startTime, end: option.segment.endTime ?? "" }
          : (sortedRanges[segmentIndex] ?? null);

      return hasDateAndTimeStarted(formatDateKey(date), range ? [range] : []);
    },
    [getPublishedShiftSegmentOptions, getPublishedShiftTimeRanges, hasDateAndTimeStarted],
  );

  /** True if the published shift date is in the past, or it's today and the published shift has already started. */
  const isPublishedShiftStarted = useCallback(
    (empId: string, date: Date): boolean => {
      const dateStr = formatDateKey(date);
      const publishedShift = getPublishedRequestShift(empId, date);
      if (!publishedShift || publishedShift.publishedAssignmentDefinitionIds.length === 0)
        return true;
      const ranges = getPublishedShiftTimeRanges(empId, date);
      if (ranges.length === 0) {
        return true;
      }

      return ranges.every((range) => hasDateAndTimeStarted(dateStr, [range]));
    },
    [getPublishedRequestShift, getPublishedShiftTimeRanges, hasDateAndTimeStarted],
  );

  /** True if the published shift has at least one categorized shift code that is not an absence. */
  const isPublishedRequestableShift = useCallback(
    (empId: string, date: Date): boolean => {
      const publishedShift = getPublishedRequestShift(empId, date);
      if (!publishedShift || publishedShift.publishedAssignmentDefinitionIds.length === 0)
        return false;
      return publishedShift.publishedAssignmentDefinitionIds.some((codeId) => {
        const sc = assignments.find((c) => c.id === codeId);
        return sc != null && sc.categoryId != null;
      });
    },
    [getPublishedRequestShift, assignments],
  );

  const canCreateOwnShiftRequest = useCallback(
    (empId: string, date: Date): boolean =>
      !!currentEmpId &&
      empId === currentEmpId &&
      !isPublishedShiftStarted(empId, date) &&
      isPublishedRequestableShift(empId, date),
    [currentEmpId, isPublishedRequestableShift, isPublishedShiftStarted],
  );

  /** A shift of theirs that day has no request on it, and nothing else that day rules one out. */
  const canAskAboutOwnShift = useCallback(
    (empId: string, date: Date): boolean => {
      if (!canCreateOwnShiftRequest(empId, date)) return false;
      const { own, canAsk } = dayRequestsFor(empId, date);
      return (
        canAsk &&
        getPublishedShiftSegmentOptions(empId, date).some(
          ({ segment, segmentIndex }) =>
            !isPublishedShiftSegmentStarted(empId, date, segmentIndex) &&
            !own.some((request) => isRequestOnShift(request, segment)),
        )
      );
    },
    [
      canCreateOwnShiftRequest,
      dayRequestsFor,
      getPublishedShiftSegmentOptions,
      isPublishedShiftSegmentStarted,
    ],
  );

  const shiftRequestMenuStateFor = useCallback(
    (empId: string, date: Date): ShiftRequestMenuState =>
      resolveShiftRequestMenuState({
        isOwnShift: !!currentEmpId && empId === currentEmpId,
        canRequest:
          !shifts[`${empId}_${formatDateKey(date)}`]?.absenceTypeId &&
          canAskAboutOwnShift(empId, date),
        hasActiveRequest: dayRequestsFor(empId, date).viewable != null,
      }),
    [canAskAboutOwnShift, currentEmpId, dayRequestsFor, shifts],
  );

  const canOpenOwnRequestPanel = useCallback(
    (empId: string, date: Date): boolean =>
      !!currentEmpId &&
      empId === currentEmpId &&
      (dayRequestsFor(empId, date).viewable != null || canCreateOwnShiftRequest(empId, date)),
    [canCreateOwnShiftRequest, currentEmpId, dayRequestsFor],
  );

  const canOpenOwnShiftDetails = useCallback(
    (empId: string, date: Date): boolean => {
      if (!currentEmpId || empId !== currentEmpId) return false;
      const label = shiftForKey(empId, date);
      return !!label && label !== "OFF";
    },
    [currentEmpId, shiftForKey],
  );

  // Someone who can't edit opens only their own shift, so the grid draws every
  // other cell plain rather than inviting a click that does nothing.
  const canViewerOpenCell = useCallback(
    (empId: string, date: Date): boolean =>
      canOpenOwnRequestPanel(empId, date) || canOpenOwnShiftDetails(empId, date),
    [canOpenOwnRequestPanel, canOpenOwnShiftDetails],
  );

  const cellHasNoteShift = useCallback(
    (empId: string, date: Date): boolean =>
      segmentsForKey(empId, date).some((segment) => noteShiftOf(segment) != null),
    [segmentsForKey],
  );

  const canOpenCell = useMemo(
    () =>
      cellOpenGate({
        canEditShifts,
        canEditNotes,
        hasNoteShift: cellHasNoteShift,
        canViewerOpenCell,
      }),
    [canEditShifts, canEditNotes, cellHasNoteShift, canViewerOpenCell],
  );

  const activeIndicatorIdsForKey = useCallback(
    (
      empId: string,
      date: Date,
      focusAreaId: number | undefined,
      shift: ScheduleNoteShift | null,
    ): number[] => {
      if (!shift) return [];
      const dateKey = formatDateKey(date);
      const key =
        focusAreaId != null ? `${empId}_${dateKey}_${focusAreaId}` : `${empId}_${dateKey}`;
      // A note pending removal is still on the schedule, and one pending
      // addition is not on it yet. Non-schedulers see neither draft state, the
      // same way they never see draft shift state.
      const visible = cloneDraftNotes(notes[key])
        .filter((n) => (isScheduleEditor ? n.status !== "draft_deleted" : n.status !== "draft"))
        .map((n) => ({ ...n, status: "published" as const }));
      return activeNoteIds(visible, shift);
    },
    [isScheduleEditor, notes],
  );

  /**
   * The grid's note dots, carrying each note's publication state.
   *
   * A note change never touches the cell snapshot, so nothing else in the cell
   * moves when one is added or removed — without this the dot for an
   * unpublished note is identical to a published one, and a note queued for
   * removal simply disappears as though it were already gone.
   */
  const noteMarksForKey = useCallback(
    (
      empId: string,
      date: Date,
      focusAreaId?: number,
      shift?: ScheduleNoteShift,
    ): ScheduleNoteMark[] => {
      const dateKey = formatDateKey(date);
      const key = scheduleNoteKey(empId, dateKey, focusAreaId ?? null);
      return buildScheduleNoteMarks({
        notes: notes[key],
        publishedChanges: showPublishDiff ? publishNoteChangesMap?.get(key) : undefined,
        isScheduleEditor,
        shift,
      });
    },
    [isScheduleEditor, notes, publishNoteChangesMap, showPublishDiff],
  );

  const printedIndicatorTypes = useMemo(() => {
    const ids = indicatorIdsInNotes(notes, isScheduleEditor, {
      empIds: new Set(filteredGridEmployees.map((emp) => emp.id)),
      dateKeys: new Set(dates.map(formatDateKey)),
    });
    return indicatorTypes.filter((type) => ids.has(type.id));
  }, [dates, filteredGridEmployees, indicatorTypes, isScheduleEditor, notes]);

  const panelActiveIndicatorIds = useCallback(
    (focusAreaId: number, shift: ScheduleNoteShift | null = null): number[] => {
      // A note always belongs to a shift, so a cell without one has none.
      if (!shift) return [];
      if (
        editSessionDraft &&
        editSessionCellKey &&
        editSessionDraft.cellKey === editSessionCellKey
      ) {
        return activeNoteIds(editSessionDraft.draftNotes[focusAreaId] ?? [], shift);
      }
      if (!editPanel) return [];
      return activeIndicatorIdsForKey(editPanel.empId, editPanel.date, focusAreaId, shift);
    },
    [activeIndicatorIdsForKey, editPanel, editSessionCellKey, editSessionDraft],
  );

  const broadcastDraftChanged = useCallback(
    (payload?: Record<string, unknown>) => {
      sendDraftBroadcast(
        "draft_changed",
        {
          ...payload,
          senderId: currentUserRef.current?.id,
          senderSessionId: editorSessionIdRef.current,
        },
        {
          key: DRAFT_CHANGED_BROADCAST_KEY,
          merge: mergeDraftChangedBroadcastPayload,
        },
      );
    },
    [sendDraftBroadcast],
  );

  // Told to peers when a write this tab already broadcast optimistically did
  // not commit. It carries no diff on purpose: that is the "something changed,
  // I cannot say what" signal every receiver answers with a debounced refetch,
  // so a cell that never landed is corrected everywhere instead of only here.
  const broadcastDraftReconcile = useCallback(() => {
    sendDraftBroadcast("draft_changed", {
      senderId: currentUserRef.current?.id,
      senderSessionId: editorSessionIdRef.current,
    });
  }, [sendDraftBroadcast]);

  // Conflicts arrive in bursts once several people edit the same period, and a
  // full window refetch per conflict is expensive. Share one in-flight refetch
  // between them: they all want the same fresh state.
  const conflictRefetchRef = useRef<Promise<void> | null>(null);
  const refetchAfterShiftWriteConflict = useCallback(async () => {
    const orgId = org?.id;
    if (!orgId) return;
    if (conflictRefetchRef.current) {
      await conflictRefetchRef.current;
      return;
    }

    const refetch = (async () => {
      try {
        const fetchWindow = loadedShiftWindowRef.current;
        const freshShifts = await fetchShifts(
          orgId,
          canEditShifts,
          assignmentLabelMapRef.current,
          absenceTypeMapRef.current,
          fetchWindow.start,
          fetchWindow.end,
          segmentCompatibility,
        );
        const merged = replaceWithinWindow(shiftsRef.current, freshShifts, fetchWindow);
        shiftsRef.current = merged;
        setShifts(merged);
      } finally {
        conflictRefetchRef.current = null;
      }
    })();
    conflictRefetchRef.current = refetch;
    await refetch;
  }, [org?.id, canEditShifts, segmentCompatibility]);

  const handleShiftWriteConflict = useCallback(async () => {
    if (!org?.id) return;
    toast.error("Someone else just changed this shift. Showing the latest version.");
    // Peers may be holding the optimistic diff this tab broadcast before the
    // write was refused; tell them to go back to the server.
    broadcastDraftReconcile();
    await refetchAfterShiftWriteConflict();
  }, [broadcastDraftReconcile, org?.id, refetchAfterShiftWriteConflict]);

  /**
   * Serializes a write behind every write already pending on the cells it
   * touches. A write spanning two cells (a move) must register on both, or a
   * later edit to either one races it and loses to an optimistic-lock error.
   */
  const enqueueShiftWriteAcross = useCallback(
    (keys: string[], write: () => Promise<void>): Promise<void> => {
      const previous = keys.map((key) => pendingShiftWrites.current.get(key) ?? Promise.resolve());
      const queued = Promise.all(previous.map((pending) => pending.catch(() => {}))).then(write);
      for (const key of keys) pendingShiftWrites.current.set(key, queued);
      // Marked again once the write lands: a fetch begun while it was in flight
      // may have read the cell before the commit. A failed write is not marked,
      // so the refetch that follows it takes the server's cell.
      markLocalWrite(localWrites.current, keys);
      void queued
        .then(() => markLocalWrite(localWrites.current, keys))
        .finally(() => {
          for (const key of keys) {
            if (pendingShiftWrites.current.get(key) === queued) {
              pendingShiftWrites.current.delete(key);
            }
          }
        })
        .catch(() => {});
      return queued;
    },
    [],
  );

  const enqueueShiftWrite = useCallback(
    (key: string, write: () => Promise<void>): Promise<void> =>
      enqueueShiftWriteAcross([key], write),
    [enqueueShiftWriteAcross],
  );

  const updateEditSessionDraft = useCallback(
    (
      updater: (prev: EditSessionDraft) => {
        draftShift: ShiftMap[string] | null;
        draftNotes: Record<number, DraftNoteState[]>;
      },
    ) => {
      setEditSessionDraft((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        return {
          ...prev,
          draftShift: next.draftShift,
          draftNotes: next.draftNotes,
          isDirty: computeEditSessionDirty(prev.baseFingerprint, next.draftShift, next.draftNotes),
        };
      });
    },
    [computeEditSessionDirty],
  );

  const buildShiftDeleteUpdate = useCallback(
    (empId: string, dateKey: string): ShiftDeleteUpdate | null => {
      const key = `${empId}_${dateKey}`;
      const existing = shiftsRef.current[key];
      const hasContent =
        existing &&
        (existing.assignmentIds.length > 0 ||
          existing.publishedAssignmentDefinitionIds?.length ||
          existing.absenceTypeId != null ||
          existing.publishedAbsenceTypeId != null);
      if (!existing || !hasContent) return null;

      const expectedVersion = existing.version;
      const hasPublishedBacking =
        (existing.publishedAssignmentDefinitionIds?.length ?? 0) > 0 ||
        existing.publishedAbsenceTypeId != null;

      if (!hasPublishedBacking) {
        return {
          key,
          empId,
          dateKey,
          value: null,
          expectedVersion,
        };
      }

      const deleteValue = buildScheduleCellEntryFromInput({
        input: {
          kind: "deleted",
          segments: [],
          absenceTypeId: null,
          customStartTime: null,
          customEndTime: null,
          seriesId: existing.seriesId ?? null,
          fromRecurring: existing.fromRecurring ?? false,
        },
        published: getPublishedSnapshot(existing),
        segmentCompatibility,
        absenceTypeMap,
        draftKind: "deleted",
        isDelete: true,
        version: expectedVersion != null ? expectedVersion + 1 : undefined,
        createdBy: existing.createdBy ?? null,
        updatedBy: currentUserRef.current?.id ?? null,
        createdAt: existing.createdAt ?? null,
        updatedAt: existing.updatedAt ?? null,
      });
      if (!deleteValue) return null;

      return {
        key,
        empId,
        dateKey,
        value: deleteValue,
        expectedVersion,
      };
    },
    [absenceTypeMap, getPublishedSnapshot, segmentCompatibility],
  );

  /**
   * Applies the deletes and reports how many actually committed. Errors are
   * still toasted here, but the count comes back so callers can't announce a
   * success the server never performed — the optimistic `setShifts` above
   * already emptied those cells, so the grid alone proves nothing.
   */
  const applyShiftDeleteUpdates = useCallback(
    async (
      updates: ShiftDeleteUpdate[],
      options: { broadcast: boolean; failureMessage: string },
    ): Promise<{ deleted: number; failed: number }> => {
      if (updates.length === 0) return { deleted: 0, failed: 0 };
      if (!guardActiveSession()) {
        return { deleted: 0, failed: updates.length };
      }
      const orgId = org?.id;
      if (!orgId) {
        console.error("Cannot modify shifts before org is loaded");
        return { deleted: 0, failed: updates.length };
      }

      setShifts((prev) => {
        const next = { ...prev };
        for (const update of updates) {
          if (update.value) {
            next[update.key] = update.value;
          } else {
            delete next[update.key];
          }
        }
        return next;
      });

      // The delete endpoints clear each cell's notes, so drop them here too
      // rather than leave dots behind on a cell that no longer has a shift.
      setNotes((prev) => {
        let next = prev;
        for (const update of updates) {
          next = removeScheduleNotesForCell(next, update.empId, update.dateKey);
        }
        notesRef.current = next;
        return next;
      });

      if (options.broadcast) {
        const broadcastPayload: Record<string, ShiftMap[string] | null> = {};
        for (const update of updates) {
          broadcastPayload[update.key] = update.value;
        }
        broadcastDraftChanged({ shifts: broadcastPayload });
      }

      if (updates.length > 1) {
        markLocalWrite(
          localWrites.current,
          updates.map((update) => update.key),
        );
        const deleteItems: DeleteShiftBatchItem[] = updates.map((update) => ({
          employeeId: update.empId,
          date: update.dateKey,
          expectedVersion: update.expectedVersion,
        }));
        // Count per chunk. An earlier chunk that committed stays committed
        // when a later one fails, so a single all-or-nothing tally would
        // misreport both halves.
        let deleted = 0;
        try {
          await Promise.all(
            updates.map(
              (update) => pendingShiftWrites.current.get(update.key) ?? Promise.resolve(),
            ),
          );
          for (let i = 0; i < deleteItems.length; i += SCHEDULE_DELETE_BATCH_SIZE) {
            const chunk = deleteItems.slice(i, i + SCHEDULE_DELETE_BATCH_SIZE);
            await deleteShiftBatch(orgId, chunk);
            deleted += chunk.length;
          }
          markLocalWrite(
            localWrites.current,
            updates.map((update) => update.key),
          );
        } catch (err) {
          if (err instanceof OptimisticLockError) {
            await handleShiftWriteConflict();
          } else {
            toast.error(saveFailedMessage(err, options.failureMessage));
            broadcastDraftReconcile();
            void refetchScheduleDataRef.current();
            Sentry.captureException(err);
          }
        }
        return { deleted, failed: updates.length - deleted };
      }

      let deleted = 0;
      let refused = false;
      await Promise.all(
        updates.map((update) =>
          enqueueShiftWrite(update.key, async () => {
            try {
              await deleteShift(update.empId, update.dateKey, orgId, update.expectedVersion);
              deleted += 1;
            } catch (err) {
              if (err instanceof OptimisticLockError) {
                await handleShiftWriteConflict();
              } else {
                refused = true;
                toast.error(saveFailedMessage(err, options.failureMessage));
                broadcastDraftReconcile();
                Sentry.captureException(err);
              }
            }
          }),
        ),
      );
      if (refused) void refetchScheduleDataRef.current();
      return { deleted, failed: updates.length - deleted };
    },
    [
      broadcastDraftChanged,
      broadcastDraftReconcile,
      deleteShiftBatch,
      enqueueShiftWrite,
      guardActiveSession,
      handleShiftWriteConflict,
      org?.id,
    ],
  );

  /**
   * Checks one cell write and builds the value the grid shows for it, without
   * applying anything. Shared by a single edit and a bulk change, so both
   * refuse and draw a cell the same way.
   */
  const prepareShiftWrite = useCallback(
    (empId: string, dateKey: string, entry: ScheduleCellInput | null): PreparedShiftWrite => {
      const key = `${empId}_${dateKey}`;
      // Read from ref to get the latest version, not the stale closure value
      const existing = shiftsRef.current[key];
      const existingVersion = existing?.version;
      const isDelete =
        !entry ||
        entry.kind === "deleted" ||
        (entry.kind === "worked" && entry.segments.length === 0 && entry.absenceTypeId == null);

      if (isDelete) {
        const deleteUpdate = buildShiftDeleteUpdate(empId, dateKey);
        return deleteUpdate ? { status: "delete", update: deleteUpdate } : { status: "noop" };
      }
      const derivedCodeIds = getInputAssignmentDefinitionIds(entry);
      // Filter out any stale/archived shift code IDs
      const validCodeIds = derivedCodeIds.filter((id) => assignmentLabelMapRef.current.has(id));
      if (
        entry.kind === "worked" &&
        (derivedCodeIds.length === 0 || derivedCodeIds.length !== entry.segments.length)
      ) {
        return { status: "invalid", message: "That assignment is no longer available." };
      }
      if (validCodeIds.length < derivedCodeIds.length) {
        return {
          status: "invalid",
          message: "Removed assignments that are no longer available.",
          warning: true,
        };
      }
      // A whole-day absence, or a worked cell's absence for the rest of the day.
      if (entry.absenceTypeId != null && !absenceTypeMapRef.current.has(entry.absenceTypeId)) {
        return { status: "invalid", message: "That absence type is no longer available." };
      }
      const ex = shiftsRef.current[key];
      const normalizedEntry: ScheduleCellInput =
        entry.kind === "worked"
          ? {
              ...entry,
              customStartTime: entry.customStartTime ?? null,
              customEndTime: entry.customEndTime ?? null,
            }
          : entry.kind === "absence"
            ? {
                ...entry,
                segments: [],
                customStartTime: null,
                customEndTime: null,
              }
            : entry;
      const provisional = buildScheduleCellEntryFromInput({
        input: normalizedEntry,
        published: getPublishedSnapshot(ex),
        segmentCompatibility,
        absenceTypeMap,
        draftKind: null,
        version: existingVersion != null ? existingVersion + 1 : undefined,
        createdBy: ex?.createdBy ?? null,
        updatedBy: currentUserRef.current?.id ?? null,
        createdAt: ex?.createdAt ?? null,
        updatedAt: ex?.updatedAt ?? null,
      });
      if (!provisional) {
        return {
          status: "invalid",
          message: "Couldn't place that shift. Refresh and try again.",
        };
      }
      const dk = computeScheduleEntryDraftKind(provisional);
      const upsertValue = buildScheduleCellEntryFromInput({
        input: normalizedEntry,
        published: getPublishedSnapshot(ex),
        segmentCompatibility,
        absenceTypeMap,
        draftKind: dk,
        version: existingVersion != null ? existingVersion + 1 : undefined,
        createdBy: ex?.createdBy ?? null,
        updatedBy: currentUserRef.current?.id ?? null,
        createdAt: ex?.createdAt ?? null,
        updatedAt: ex?.updatedAt ?? null,
      });
      if (!upsertValue) return { status: "invalid", message: null };
      return {
        status: "upsert",
        key,
        empId,
        dateKey,
        input: normalizedEntry,
        value: upsertValue,
        expectedVersion: existingVersion,
        expectEmpty: existing === undefined,
      };
    },
    [
      absenceTypeMap,
      absenceTypeMapRef,
      buildShiftDeleteUpdate,
      getInputAssignmentDefinitionIds,
      getPublishedSnapshot,
      segmentCompatibility,
    ],
  );

  /**
   * Shows the change at once and saves it. Null when it was refused before
   * saving; otherwise resolves to whether it saved, so a caller announces the
   * change only once it has. A failure is toasted here.
   */
  const setShift = useCallback(
    (
      empId: string,
      date: Date,
      entry: ScheduleCellInput | null,
      // A paste replaces the cell's shift, so its indicators described the
      // shift being displaced and cannot carry over. An ordinary edit keeps them.
      options: { replacesShift?: boolean } = {},
    ): Promise<boolean> | null => {
      const orgId = org?.id;
      if (!orgId) {
        console.error("Cannot modify shifts before org is loaded");
        return null;
      }

      const dateKey = formatDateKey(date);
      const key = `${empId}_${dateKey}`;
      if (!guardActiveSession()) return null;
      const prepared = prepareShiftWrite(empId, dateKey, entry);
      if (prepared.status === "noop") return null;
      if (prepared.status === "invalid") {
        if (prepared.message) {
          if (prepared.warning) toast.warning(prepared.message);
          else toast.error(prepared.message);
        }
        return null;
      }
      if (prepared.status === "delete") {
        return applyShiftDeleteUpdates([prepared.update], {
          broadcast: true,
          failureMessage: "Couldn't delete that shift. Try again.",
        }).then(({ failed }) => failed === 0);
      }
      const { value: upsertValue, input: normalizedEntry, expectedVersion, expectEmpty } = prepared;
      setShifts((prev) => ({ ...prev, [key]: upsertValue }));
      if (options.replacesShift) {
        const remainingNotes = removeScheduleNotesForCell(notesRef.current, empId, dateKey);
        setNotes(remainingNotes);
        notesRef.current = remainingNotes;
      }
      let saved = false;
      let refused = false;
      const saving = enqueueShiftWrite(key, async () => {
        try {
          await upsertShift(
            empId,
            dateKey,
            normalizedEntry,
            orgId,
            expectedVersion,
            undefined,
            options.replacesShift,
            expectEmpty,
          );
          saved = true;
        } catch (err) {
          if (err instanceof OptimisticLockError) {
            await handleShiftWriteConflict();
          } else {
            refused = true;
            toast.error(
              saveFailedMessage(err, changeFailedMessage("Couldn't save that shift. Try again.")),
            );
            broadcastDraftReconcile();
            Sentry.captureException(err);
          }
        }
      });
      broadcastDraftChanged({ shifts: { [key]: upsertValue } });
      return saving.then(() => {
        // Only once the write has settled: a refetch begun during it is
        // ignored for this cell.
        if (refused) void refetchScheduleDataRef.current();
        return saved;
      });
    },
    [
      org?.id,
      applyShiftDeleteUpdates,
      broadcastDraftChanged,
      broadcastDraftReconcile,
      enqueueShiftWrite,
      guardActiveSession,
      handleShiftWriteConflict,
      prepareShiftWrite,
    ],
  );

  /**
   * Writes many cells as one change: applied to the grid at once, saved in
   * batch requests, then settled from each cell's result, with one toast for
   * whatever didn't save. Null, with nothing applied, when any write is
   * refused before saving. Bulk changes use this; a single edit uses setShift.
   */
  const applyShiftWriteBatch = useCallback(
    (
      writes: readonly SuggestionWrite[],
      options: { onProgress?: (settled: number, total: number) => void } = {},
    ): Promise<CellWriteBatchResult> | null => {
      const orgId = org?.id;
      if (!orgId) {
        console.error("Cannot modify shifts before org is loaded");
        return null;
      }
      if (!guardActiveSession()) return null;

      const upserts: Extract<PreparedShiftWrite, { status: "upsert" }>[] = [];
      const deletes: ShiftDeleteUpdate[] = [];
      for (const write of lastWritePerCell(writes)) {
        const prepared = prepareShiftWrite(write.employeeId, write.dateKey, write.input);
        if (prepared.status === "invalid") return null;
        if (prepared.status === "upsert") upserts.push(prepared);
        else if (prepared.status === "delete") deletes.push(prepared.update);
      }
      const total = upserts.length + deletes.length;
      if (total === 0) return Promise.resolve(tallyCellWrites([]));

      const optimistic = new Map<string, ShiftMap[string] | null>();
      const previous = new Map<string, ShiftMap[string] | undefined>();
      for (const write of [...upserts, ...deletes]) {
        optimistic.set(write.key, write.value);
        previous.set(write.key, shiftsRef.current[write.key]);
      }
      setShifts((prev) => {
        const next = { ...prev };
        for (const [key, value] of optimistic) {
          if (value) next[key] = value;
          else delete next[key];
        }
        return next;
      });
      if (deletes.length > 0) {
        // The delete endpoint clears each cell's notes, so drop them here too.
        setNotes((prev) => {
          let next = prev;
          for (const update of deletes) {
            next = removeScheduleNotesForCell(next, update.empId, update.dateKey);
          }
          notesRef.current = next;
          return next;
        });
      }
      broadcastDraftChanged({ shifts: Object.fromEntries(optimistic) });

      const echo = {
        isScheduler: canEditShiftsRef.current,
        assignmentLabelMap: assignmentLabelMapRef.current,
        absenceTypeMap: absenceTypeMapRef.current,
      };
      const outcomes: CellWriteOutcome<ShiftMap[string]>[] = [];
      const limit = createConcurrencyLimit(SCHEDULE_WRITE_BATCHES_IN_FLIGHT);
      const report = (settled: CellWriteOutcome<ShiftMap[string]>[]) => {
        outcomes.push(...settled);
        options.onProgress?.(outcomes.length, total);
      };
      options.onProgress?.(0, total);

      // Its cells may have landed, so the grid takes the server's.
      let timedOut = false;
      const upsertChunks = chunk(upserts, SCHEDULE_UPSERT_BATCH_SIZE).map((cells) =>
        enqueueShiftWriteAcross(
          cells.map((cell) => cell.key),
          () =>
            limit(async () => {
              try {
                const results = await upsertShiftBatch(
                  orgId,
                  cells.map((cell) => ({
                    employeeId: cell.empId,
                    date: cell.dateKey,
                    input: cell.input,
                    expectedVersion: cell.expectedVersion,
                    expectEmpty: cell.expectEmpty,
                  })),
                  echo,
                );
                const byKey = new Map(
                  results.map((result) => [`${result.employeeId}_${result.date}`, result]),
                );
                report(
                  cells.map((cell): CellWriteOutcome<ShiftMap[string]> => {
                    const result = byKey.get(cell.key);
                    if (!result || result.status === "error") {
                      return { key: cell.key, status: "failed" };
                    }
                    return { key: cell.key, status: result.status, row: result.cell };
                  }),
                );
              } catch (err) {
                if (err instanceof ScheduleSaveTimeoutError) timedOut = true;
                Sentry.captureException(err);
                report(cells.map((cell) => ({ key: cell.key, status: "failed" as const })));
              }
            }),
        ),
      );
      // A delete chunk commits or fails as a whole on the client's side of the
      // wire, though the server may have finished part of it; a refetch after
      // any failure puts the grid back on what the server holds.
      let deleteFailed = false;
      const deleteChunks = chunk(deletes, SCHEDULE_DELETE_BATCH_SIZE).map((cells) =>
        enqueueShiftWriteAcross(
          cells.map((cell) => cell.key),
          () =>
            limit(async () => {
              try {
                await deleteShiftBatch(
                  orgId,
                  cells.map((cell) => ({
                    employeeId: cell.empId,
                    date: cell.dateKey,
                    expectedVersion: cell.expectedVersion,
                  })),
                );
                report(cells.map((cell) => ({ key: cell.key, status: "saved" as const })));
              } catch (err) {
                deleteFailed = true;
                if (err instanceof ScheduleSaveTimeoutError) timedOut = true;
                const conflict = err instanceof OptimisticLockError;
                if (!conflict) Sentry.captureException(err);
                report(
                  cells.map((cell) => ({
                    key: cell.key,
                    status: conflict ? ("conflict" as const) : ("failed" as const),
                  })),
                );
              }
            }),
        ),
      );

      return Promise.all([...upsertChunks, ...deleteChunks]).then(async () => {
        setShifts((prev) => {
          const next = reconcileCellWrites(prev, outcomes, optimistic, previous);
          shiftsRef.current = next;
          return next;
        });
        const tally = tallyCellWrites(outcomes);
        const message = timedOut
          ? new ScheduleSaveTimeoutError().message
          : cellWriteBatchMessage(tally);
        if (message) toast.error(message);
        if (tally.failed > 0 || tally.conflicts > 0) {
          // Peers took the optimistic broadcast; tell them to go back to the server.
          broadcastDraftReconcile();
        }
        if (tally.conflicts > 0 || deleteFailed || timedOut) await refetchAfterShiftWriteConflict();
        return tally;
      });
    },
    [
      org?.id,
      broadcastDraftChanged,
      broadcastDraftReconcile,
      enqueueShiftWriteAcross,
      guardActiveSession,
      prepareShiftWrite,
      refetchAfterShiftWriteConflict,
    ],
  );

  const getShiftStyle = useCallback(
    (type: string, focusAreaName?: string): AssignmentDefinition => {
      const fa = focusAreaName ? focusAreas.find((w) => w.name === focusAreaName) : null;
      const matchesType = (t: AssignmentDefinition) => t.label === type || t.name === type;

      // 1. Code associated with this focus area → use the code's own colors
      if (fa) {
        const specific = assignments.find((t) => matchesType(t) && t.focusAreaId === fa.id);
        if (specific) return specific;
      }
      // 2. Global code (no focus area associations)
      const general = assignments.find((t) => matchesType(t) && t.focusAreaId == null);
      if (general) return general;
      // 3. Cross-area code — belongs to another focus area; use its own colors.
      // Only when one area has it: two areas' shared label can't be told apart.
      const crossArea = assignments.filter((t) => matchesType(t));
      if (
        crossArea.length > 0 &&
        crossArea.every((t) => t.focusAreaId === crossArea[0].focusAreaId)
      ) {
        return crossArea[0];
      }
      // 4. Fallback
      return {
        id: 0,
        orgId: "",
        label: type,
        name: type,
        color: "var(--dg-color-bg)",
        border: "var(--dg-color-border)",
        text: "var(--dg-color-text-muted)",
        sortOrder: 999,
      } satisfies AssignmentDefinition;
    },
    [assignments, focusAreas],
  );

  // ── Event handlers ───────────────────────────────────────────────────────────

  const openCellEditor = useCallback(
    (emp: Employee, date: Date, focusAreaName: string | undefined) => {
      const canEditCell =
        canEditShiftsRef.current || (canEditNotes && cellHasNoteShift(emp.id, date));
      const canOpenRequestPanel = canOpenOwnRequestPanel(emp.id, date);
      const canOpenDetails = canOpenOwnShiftDetails(emp.id, date);
      if (!canEditCell && !canOpenRequestPanel && !canOpenDetails) return;
      const cellKey = `${emp.id}_${formatDateKey(date)}`;
      if (canEditCell) {
        if (!guardActiveSession()) return;
        announceEditingCell(cellKey);
      }
      const activeFaId = focusAreaName
        ? (focusAreas.find((fa) => fa.name === focusAreaName)?.id ?? null)
        : null;
      startEditSession({
        empId: emp.id,
        empName: getEmployeeDisplayName(emp),
        date,
        empFocusAreaIds: emp.focusAreaIds,
        empCertificationId: emp.certificationId,
        empRoleIds: emp.roleIds,
        activeFocusAreaId: activeFaId,
      });
    },
    [
      canEditNotes,
      cellHasNoteShift,
      canOpenOwnShiftDetails,
      canOpenOwnRequestPanel,
      focusAreas,
      announceEditingCell,
      guardActiveSession,
      startEditSession,
    ],
  );
  // Lets the busy-cell override re-enter without the callback depending on itself.
  const openCellEditorRef = useRef(openCellEditor);
  openCellEditorRef.current = openCellEditor;

  /**
   * Grid-facing handler. Keeps the exact signature the grid calls, including the
   * trailing `trigger`, which is deliberately not forwarded to the editor.
   */
  const handleCellClick = useCallback(
    (emp: Employee, date: Date, focusAreaName?: string, _trigger?: "click" | "keyboard") => {
      openCellEditorRef.current(emp, date, focusAreaName);
    },
    [],
  );

  const buildDraftShiftFromInput = useCallback(
    (
      currentShift: ShiftMap[string] | null,
      input: ScheduleCellInput | null,
    ): ShiftMap[string] | null => {
      const published = getPublishedSnapshot(currentShift);
      const hasPublishedContent =
        (currentShift?.publishedAssignmentDefinitionIds.length ?? 0) > 0 ||
        currentShift?.publishedAbsenceTypeId != null;

      if (!input || input.kind === "deleted") {
        if (!currentShift) return null;
        if (!hasPublishedContent) {
          return null;
        }
        return buildScheduleCellEntryFromInput({
          input: {
            kind: "deleted",
            segments: [],
            absenceTypeId: null,
            customStartTime: null,
            customEndTime: null,
            seriesId: currentShift.seriesId ?? null,
            fromRecurring: currentShift.fromRecurring ?? false,
          },
          published,
          segmentCompatibility,
          absenceTypeMap,
          draftKind: "deleted",
          isDelete: true,
          version: currentShift.version,
          createdBy: currentShift.createdBy ?? null,
          updatedBy: currentUserRef.current?.id ?? null,
          createdAt: currentShift.createdAt ?? null,
          updatedAt: currentShift.updatedAt ?? null,
        });
      }

      if (input.kind === "worked") {
        const derivedCodeIds = getInputAssignmentDefinitionIds(input);
        if (derivedCodeIds.length === 0 || derivedCodeIds.length !== input.segments.length) {
          toast.error("That assignment is no longer available.");
          return currentShift;
        }

        const validCodeIds = derivedCodeIds.filter((id) => assignmentLabelMapRef.current.has(id));
        if (validCodeIds.length < derivedCodeIds.length) {
          toast.warning("Removed assignments that are no longer available.");
          return currentShift;
        }
      }

      if (input.absenceTypeId != null && !absenceTypeMapRef.current.has(input.absenceTypeId)) {
        toast.error("That absence type is no longer available.");
        return currentShift;
      }

      const provisional = buildScheduleCellEntryFromInput({
        input,
        published,
        segmentCompatibility,
        absenceTypeMap,
        draftKind: null,
        isDelete: false,
        version: currentShift?.version,
        createdBy: currentShift?.createdBy ?? null,
        updatedBy: currentUserRef.current?.id ?? null,
        createdAt: currentShift?.createdAt ?? null,
        updatedAt: currentShift?.updatedAt ?? null,
      });
      if (!provisional) {
        toast.error("Couldn't place that shift. Refresh and try again.");
        return currentShift;
      }

      const draftKind = computeScheduleEntryDraftKind(provisional);
      return buildScheduleCellEntryFromInput({
        input,
        published,
        segmentCompatibility,
        absenceTypeMap,
        draftKind,
        isDelete: false,
        version: currentShift?.version,
        createdBy: currentShift?.createdBy ?? null,
        updatedBy: currentUserRef.current?.id ?? null,
        createdAt: currentShift?.createdAt ?? null,
        updatedAt: currentShift?.updatedAt ?? null,
      });
    },
    [absenceTypeMap, getInputAssignmentDefinitionIds, getPublishedSnapshot, segmentCompatibility],
  );

  const handleShiftSelect = useCallback(
    (input: ScheduleCellInput | null) => {
      updateEditSessionDraft((prev) => ({
        draftShift: buildDraftShiftFromInput(prev.draftShift, input),
        draftNotes: prev.draftNotes,
      }));
    },
    [buildDraftShiftFromInput, updateEditSessionDraft],
  );

  // Rebuilt through buildDraftShiftFromInput rather than by setting the entry's
  // top-level customStartTime/customEndTime: those are derived from the entry's
  // effective snapshot, and buildEntryPayload reads the snapshot back out when
  // it builds an upsert. Patching only the derived fields left the snapshot
  // without the time, so saving a shift whose assignment also changed (every
  // brand-new shift) posted customStartTime: null.
  const handleCustomTimeChange = useCallback(
    (start: string | null, end: string | null) => {
      updateEditSessionDraft((prev) => {
        if (!prev.draftShift) {
          return {
            draftShift: prev.draftShift,
            draftNotes: prev.draftNotes,
          };
        }

        const input = buildEntryPayload(prev.draftShift);
        if (input.kind !== "worked") {
          return {
            draftShift: prev.draftShift,
            draftNotes: prev.draftNotes,
          };
        }

        return {
          draftShift: buildDraftShiftFromInput(prev.draftShift, {
            ...input,
            customStartTime: start,
            customEndTime: end,
          }),
          draftNotes: prev.draftNotes,
        };
      });
    },
    [buildDraftShiftFromInput, buildEntryPayload, updateEditSessionDraft],
  );

  const handleConfirmEditPanel = useCallback(
    async (seriesScope?: SeriesScope): Promise<boolean> => {
      const orgId = org?.id;
      const session = editSessionDraftRef.current;
      const panel = editPanel;
      if (!orgId || !session || !panel) return false;

      if (session.isStale) {
        toast.error("This cell changed while you were editing. Close and reopen it.");
        return false;
      }

      const shiftIsDeleted = (shift: ShiftMap[string] | null) =>
        !shift ||
        shift.isDelete ||
        (shift.assignmentIds.length === 0 && shift.absenceTypeId == null);

      try {
        isApplyingEditSessionRef.current = true;
        const previousShifts = shiftsRef.current;
        const previousNotes = notesRef.current;
        await (pendingShiftWrites.current.get(session.cellKey) ?? Promise.resolve());
        if (!guardActiveSession()) return false;

        const currentShift = cloneShiftEntry(shiftsRef.current[session.cellKey]);
        const currentNotes = collectCellNotesSnapshot(panel.empId, panel.date);
        const currentFingerprint = buildEditSessionFingerprint(currentShift, currentNotes);
        if (currentFingerprint !== session.baseFingerprint) {
          setEditSessionDraft((prev) => (prev ? { ...prev, isStale: true } : prev));
          toast.error("This shift changed in another tab or by another editor.");
          await refetchScheduleDataRef.current();
          return false;
        }

        if (!session.isDirty) {
          closeEditPanel();
          return true;
        }

        let workingShift = currentShift;
        let workingBaseShift = session.baseShift;
        let seriesRefreshNeeded = false;
        const initialIdentityChanged = !shiftEditableIdentityMatches(
          session.baseShift,
          session.draftShift,
        );

        if (
          seriesScope &&
          seriesScope !== "this" &&
          workingBaseShift?.seriesId &&
          initialIdentityChanged
        ) {
          // The series write is followed by a per-cell write below, which needs
          // this cell's post-series version. Ask the series endpoint to echo
          // just that one cell — this used to refetch the entire loaded window
          // to read a single number.
          const echoCell = { employeeId: panel.empId, date: formatDateKey(panel.date) };
          const range = seriesScopeRange(seriesScope, echoCell.date, todayKeyRef.current);
          const seriesEcho = {
            isScheduler: canEditShiftsRef.current,
            assignmentLabelMap: assignmentLabelMapRef.current,
            absenceTypeMap: absenceTypeMapRef.current,
          };

          let seriesCells: EchoedCells | null = null;
          if (shiftIsDeleted(session.draftShift)) {
            seriesCells = (
              await deleteShiftSeries(workingBaseShift.seriesId, orgId, echoCell, seriesEcho, range)
            ).cells;
          } else if (session.draftShift) {
            seriesCells = await updateSeriesAllShifts(
              workingBaseShift.seriesId,
              buildEntryPayload(session.draftShift),
              orgId,
              echoCell,
              seriesEcho,
              range,
            );
          }

          // A series edit touches cells far outside this one, so the grid does
          // still need a full refresh. It is deferred to the end of the confirm
          // rather than started here: a refetch launched now would race the
          // per-cell write below and could resolve with pre-write data,
          // overwriting the very cell this confirm just changed.
          seriesRefreshNeeded = true;

          if (seriesCells) {
            const merged: ShiftMap = { ...shiftsRef.current };
            for (const [key, entry] of Object.entries(seriesCells)) {
              if (entry) merged[key] = entry;
              else delete merged[key];
            }
            setShifts(merged);
            shiftsRef.current = merged;
            workingShift = cloneShiftEntry(merged[session.cellKey]);
          } else {
            workingShift = cloneShiftEntry(shiftsRef.current[session.cellKey]);
          }
          workingBaseShift = workingShift;
        }

        const expectedVersion = workingShift?.version;
        const remainingIdentityChanged = !shiftEditableIdentityMatches(
          workingBaseShift,
          session.draftShift,
        );
        const remainingTimeChanged =
          (workingBaseShift?.customStartTime ?? null) !==
            (session.draftShift?.customStartTime ?? null) ||
          (workingBaseShift?.customEndTime ?? null) !== (session.draftShift?.customEndTime ?? null);
        // Beside an absence the times-only save would have the server refill
        // the absence's span as left early, so the whole cell is saved with the
        // span the panel worked out (item 50c).
        const absenceSpanChanged =
          session.draftShift?.restOfDayAbsenceTypeId != null &&
          (remainingTimeChanged ||
            (workingBaseShift?.restOfDayAbsenceStartTime ?? null) !==
              (session.draftShift.restOfDayAbsenceStartTime ?? null) ||
            (workingBaseShift?.restOfDayAbsenceEndTime ?? null) !==
              (session.draftShift.restOfDayAbsenceEndTime ?? null));

        // Ask the write to hand the changed cell back, so this confirm can
        // merge one cell instead of refetching the org's whole loaded window.
        const echo = {
          isScheduler: canEditShiftsRef.current,
          assignmentLabelMap: assignmentLabelMapRef.current,
          absenceTypeMap: absenceTypeMapRef.current,
        };
        let echoedCells: EchoedCells | null = null;

        if (remainingIdentityChanged || absenceSpanChanged) {
          if (shiftIsDeleted(session.draftShift)) {
            if (workingShift) {
              echoedCells = await deleteShift(
                panel.empId,
                formatDateKey(panel.date),
                orgId,
                expectedVersion,
                echo,
              );
            }
          } else if (session.draftShift) {
            echoedCells = await upsertShift(
              panel.empId,
              formatDateKey(panel.date),
              buildEntryPayload(session.draftShift),
              orgId,
              expectedVersion,
              echo,
              undefined,
              !workingShift,
            );
          }
        } else if (remainingTimeChanged && session.draftShift && workingShift) {
          echoedCells = await upsertShiftTimes(
            panel.empId,
            formatDateKey(panel.date),
            session.draftShift.customStartTime ?? null,
            session.draftShift.customEndTime ?? null,
            orgId,
            expectedVersion,
            echo,
          );
        }

        // The shift save above already cleared the notes of any shift the
        // cell lost, so they are dropped here too rather than written back.
        const keptShifts = (session.draftShift?.segments ?? []).flatMap((segment) => {
          const shift = noteShiftOf(segment);
          return shift ? [shift] : [];
        });
        const draftNotes = Object.fromEntries(
          Object.entries(session.draftNotes).map(([focusAreaId, entries]) => [
            Number(focusAreaId),
            dropNotesOfRemovedShifts(entries, keptShifts),
          ]),
        );
        // Each note write is its own HTTP round trip on a distinct row, so
        // they are fired together rather than one at a time.
        const { writes: plannedNoteWrites, results: noteResults } = planNoteWrites(
          session.baseNotes,
          draftNotes,
        );
        const noteWrites = plannedNoteWrites.map((write) => () => {
          const writeNote = write.kind === "upsert" ? upsertScheduleNote : deleteScheduleNote;
          return writeNote(
            orgId,
            panel.empId,
            formatDateKey(panel.date),
            write.indicatorTypeId,
            write.focusAreaId,
            write.shift,
            write.baseStatus,
          );
        });
        await Promise.all(noteWrites.map((write) => write()));

        // ── Merge, don't refetch ──────────────────────────────────────────
        // The write already told us the cell's new state and the note results
        // are derived above, so there is nothing left to ask the server for.
        // This used to await a full ±90-day fetch of every employee's shifts
        // and notes before the panel could close, which is what made confirming
        // one cell feel slow.
        const dateKey = formatDateKey(panel.date);
        const changedShiftKeys = new Set<string>(
          echoedCells ? Object.keys(echoedCells) : [session.cellKey],
        );
        const changedNoteKeys = new Set<string>();

        // Merged onto the grid as it is now, not as it was when the confirm
        // began: a refetch that landed during the writes is kept.
        const baseShifts = shiftsRef.current;
        const baseNotes = notesRef.current;
        let nextShifts = baseShifts;
        if (echoedCells) {
          const merged: ShiftMap = { ...baseShifts };
          for (const [key, entry] of Object.entries(echoedCells)) {
            if (entry) merged[key] = entry;
            else delete merged[key];
          }
          nextShifts = merged;
        }

        let nextNotes = baseNotes;
        if (noteWrites.length > 0) {
          nextNotes = { ...baseNotes };
          for (const [focusAreaId, entries] of noteResults) {
            const noteKey = scheduleNoteKey(
              panel.empId,
              dateKey,
              focusAreaId === -1 ? null : focusAreaId,
            );
            changedNoteKeys.add(noteKey);
            if (entries.length > 0) {
              // The editor saving these notes is their author, which is what
              // attributes them in the publish confirmation.
              const author = currentUserRef.current?.id ?? null;
              nextNotes[noteKey] = entries.map((entry) => ({ ...entry, updatedBy: author }));
            } else delete nextNotes[noteKey];
          }
        }

        if (nextShifts !== baseShifts || nextNotes !== baseNotes) {
          markLocalWrite(localWrites.current, [session.cellKey, ...changedShiftKeys]);
          setShifts(nextShifts);
          setNotes(nextNotes);
          shiftsRef.current = nextShifts;
          notesRef.current = nextNotes;
          writeScheduleWindow(queryClient, orgId, {
            window: { start: shiftFetchStart, end: shiftFetchEnd },
            shifts: nextShifts,
            notes: nextNotes,
            canEditShifts: canEditShiftsRef.current,
          });
        }

        // Scoped to the keys we actually touched — the unscoped diff walks the
        // whole loaded window and JSON.stringifies every cell twice.
        const realtimeDiff = buildRealtimeDraftDiff(
          previousShifts,
          nextShifts,
          previousNotes,
          nextNotes,
          {
            shiftKeys: changedShiftKeys,
            noteKeys: changedNoteKeys,
          },
        );
        if (realtimeDiff) {
          broadcastDraftChanged(realtimeDiff);
        }

        // Refresh in the background, without holding the panel open, when this
        // confirm changed more than the one cell we merged — or when no echo
        // came back (an older server, or the read-back failed) and the grid
        // would otherwise be left showing stale state. Started only now that
        // every write has landed, so it cannot resolve with pre-write data.
        if (
          seriesRefreshNeeded ||
          (!echoedCells && (remainingIdentityChanged || remainingTimeChanged))
        ) {
          void refetchScheduleDataRef.current();
        }

        closeEditPanel();
        toast.success("Shift changes saved to draft");
        return true;
      } catch (err) {
        if (err instanceof OptimisticLockError) {
          setEditSessionDraft((prev) => (prev ? { ...prev, isStale: true } : prev));
          toast.error("This shift changed in another tab or by another editor.");
          await refetchScheduleDataRef.current();
        } else {
          toast.error(
            saveFailedMessage(
              err,
              changeFailedMessage("Couldn't save your shift changes. Try again."),
            ),
          );
          // The panel's edits are already on this grid, and some of the batch
          // may have committed before the failure, so go back to the server
          // and tell peers to do the same rather than leaving either side on
          // a state the database never agreed to.
          broadcastDraftReconcile();
          void refetchScheduleDataRef.current();
          Sentry.captureException(err);
        }
        return false;
      } finally {
        isApplyingEditSessionRef.current = false;
      }
    },
    [
      buildEditSessionFingerprint,
      closeEditPanel,
      collectCellNotesSnapshot,
      editPanel,
      guardActiveSession,
      org?.id,
      broadcastDraftChanged,
      broadcastDraftReconcile,
      shiftFetchEnd,
      shiftFetchStart,
    ],
  );

  const handleRepeatConfirm = useCallback(
    async (
      frequency: SeriesFrequency,
      daysOfWeek: number[] | null,
      startDate: string,
      endDate: string | null,
      maxOccurrences: number | null,
      previewTotal: number,
      keepExisting: boolean,
    ) => {
      if (!editPanel || !org) return;
      const cellKey = `${editPanel.empId}_${formatDateKey(editPanel.date)}`;
      const draftEntry =
        editSessionDraftRef.current?.cellKey === cellKey
          ? editSessionDraftRef.current.draftShift
          : null;
      const currentLabel = draftEntry?.label ?? shiftForKey(editPanel.empId, editPanel.date);
      if (!currentLabel || currentLabel === "OFF") return;
      const absenceTypeId =
        draftEntry?.absenceTypeId ?? absenceTypeIdForKey(editPanel.empId, editPanel.date);
      const seriesInputSource = draftEntry ?? shiftsRef.current[cellKey] ?? null;
      const seriesInput = seriesInputSource ? buildEntryPayload(seriesInputSource) : null;
      if (!seriesInput || (seriesInput.kind === "worked" && seriesInput.segments.length === 0)) {
        return;
      }
      if (!guardActiveSession()) return;
      setIsCreatingRepeatSeries(true);
      startScheduleOperation({
        kind: "repeat_series",
        title:
          absenceTypeId != null ? "Creating repeating absence..." : "Creating repeating shift...",
        detail:
          previewTotal > 0
            ? `Creating ${previewTotal} scheduled occurrence${previewTotal === 1 ? "" : "s"} for ${currentLabel}.`
            : `Creating a recurring pattern for ${currentLabel}.`,
        progress: 8,
      });
      try {
        const persistedEntry = cloneShiftEntry(shiftsRef.current[cellKey]);
        const pendingEntry = cloneShiftEntry(draftEntry);
        const pendingNeedsPersist =
          pendingEntry != null &&
          serializeShiftSnapshot(persistedEntry) !== serializeShiftSnapshot(pendingEntry);

        if (pendingNeedsPersist) {
          updateScheduleOperation("repeat_series", {
            progress: 12,
            detail: `Saving the current ${absenceTypeId != null ? "absence" : "shift"} before creating the repeating pattern...`,
          });
          await upsertShift(
            editPanel.empId,
            formatDateKey(editPanel.date),
            buildEntryPayload(pendingEntry),
            org.id,
            persistedEntry?.version,
            undefined,
            undefined,
            !persistedEntry,
          );
        }

        updateScheduleOperation("repeat_series", {
          progress: 20,
          detail:
            previewTotal > 0
              ? `Creating ${previewTotal} scheduled occurrence${previewTotal === 1 ? "" : "s"}...`
              : "Creating the repeating schedule pattern...",
        });
        const { daysAway } = await createShiftSeries(
          editPanel.empId,
          org.id,
          seriesInput,
          currentLabel,
          frequency,
          daysOfWeek,
          startDate,
          endDate,
          maxOccurrences,
          {
            onProgress: (progress) => {
              updateScheduleOperation("repeat_series", {
                progress: 20 + Math.round(progress * 0.7),
              });
            },
          },
          { keepExisting, originDate: formatDateKey(editPanel.date) },
        );
        updateScheduleOperation("repeat_series", {
          progress: 95,
          detail: "Refreshing the schedule with the new repeating entries...",
        });
        const fetchWindow = loadedShiftWindowRef.current;
        const fetched = await fetchShifts(
          org.id,
          canEditShifts,
          assignmentLabelMapRef.current,
          absenceTypeMapRef.current,
          fetchWindow.start,
          fetchWindow.end,
          segmentCompatibility,
        );
        const prevShifts = shiftsRef.current;
        const shiftData = replaceWithinWindow(prevShifts, fetched, fetchWindow);
        shiftsRef.current = shiftData;
        setShifts(shiftData);
        // Broadcast new/changed shifts to other editors
        const shiftUpdates: Record<string, ShiftMap[string] | null> = {};
        for (const [key, value] of Object.entries(shiftData)) {
          if (!prevShifts[key] || JSON.stringify(prevShifts[key]) !== JSON.stringify(value)) {
            shiftUpdates[key] = value;
          }
        }
        if (Object.keys(shiftUpdates).length > 0) {
          broadcastDraftChanged({ shifts: shiftUpdates });
        }
        toast.success("Repeating shift created", {
          description: describeSkippedRepeatDays(daysAway),
        });
        finishScheduleOperation("repeat_series");
      } catch (err) {
        clearScheduleOperation("repeat_series");
        toast.error(
          formatClientErrorMessage(err, "Couldn't create that repeating shift. Try again."),
        );
        if (err instanceof ScheduleSaveTimeoutError) void refetchScheduleDataRef.current();
        Sentry.captureException(err);
      } finally {
        setIsCreatingRepeatSeries(false);
        closeEditPanel();
      }
    },
    [
      editPanel,
      org,
      canEditShifts,
      shiftForKey,
      assignmentIdsForKey,
      absenceTypeIdForKey,
      startScheduleOperation,
      updateScheduleOperation,
      finishScheduleOperation,
      clearScheduleOperation,
      closeEditPanel,
      broadcastDraftChanged,
      guardActiveSession,
    ],
  );

  const handleLoadSeriesPattern = useCallback(
    (seriesId: string) => {
      if (!org) return Promise.reject(new Error("No organization"));
      return fetchShiftSeriesPattern(seriesId, org.id);
    },
    [org],
  );

  const handleRescheduleSeries = useCallback(
    async (seriesId: string, pattern: ShiftSeriesReschedule, isAbsence: boolean) => {
      if (!org || !guardActiveSession()) return;
      const noun = isAbsence ? "absence" : "shift";
      setIsCreatingRepeatSeries(true);
      startScheduleOperation({
        kind: "repeat_series",
        title: `Updating repeating ${noun}...`,
        detail: "Applying the new dates and pattern.",
        progress: 20,
      });
      try {
        const { daysAway } = await rescheduleShiftSeries(seriesId, org.id, pattern);
        updateScheduleOperation("repeat_series", {
          progress: 90,
          detail: "Refreshing the schedule...",
        });
        broadcastDraftReconcile();
        await refetchScheduleDataRef.current();
        toast.success(`Repeating ${noun} updated`, {
          description: describeSkippedRepeatDays(daysAway),
        });
        finishScheduleOperation("repeat_series");
      } catch (err) {
        clearScheduleOperation("repeat_series");
        toast.error(
          formatClientErrorMessage(err, `Couldn't update that repeating ${noun}. Try again.`),
        );
        if (err instanceof ScheduleSaveTimeoutError) void refetchScheduleDataRef.current();
        Sentry.captureException(err);
      } finally {
        setIsCreatingRepeatSeries(false);
        closeEditPanel();
      }
    },
    [
      org,
      guardActiveSession,
      startScheduleOperation,
      updateScheduleOperation,
      finishScheduleOperation,
      clearScheduleOperation,
      broadcastDraftReconcile,
      closeEditPanel,
    ],
  );

  // ── Qualification check for drag/paste ──────────────────────────────────
  const focusAreaNameMap = useMemo(
    () => new Map(focusAreas.map((fa) => [fa.id, fa.name])),
    [focusAreas],
  );
  // A past day opens for a correction (53b) when this person may correct it.
  const editPanelDateKey = editPanel ? formatDateKey(editPanel.date) : null;
  const editPanelIsPast = editPanelDateKey != null && isPastDateKey(editPanelDateKey, todayKey);
  // Counted on the cell as the editor shows it; a past day records what happened.
  const editPanelWorkLimits = useMemo(() => {
    if (!editPanel || !editSessionCellKey || !editPanelDateKey || editPanelIsPast) return [];
    const draft = { ...shifts };
    if (panelShiftEntry) draft[editSessionCellKey] = panelShiftEntry;
    else delete draft[editSessionCellKey];
    return workLimitBreaksInDraft(
      {
        shifts: draft,
        assignments: Array.from(assignmentById.values()),
        shiftCategories,
        timeZone: orgTimeZone,
      },
      editPanel.empId,
      editPanelDateKey,
    );
  }, [
    editPanel,
    editSessionCellKey,
    editPanelDateKey,
    editPanelIsPast,
    shifts,
    panelShiftEntry,
    assignmentById,
    shiftCategories,
    orgTimeZone,
  ]);
  const correctionWindowStart = addDaysToIsoDate(todayKey, -CORRECTION_ADMIN_WINDOW_DAYS);
  const canCorrectPanelDay =
    editPanelIsPast &&
    canEditShifts &&
    canPublishSchedule &&
    (isSuperAdmin || isGridmaster || (editPanelDateKey ?? "") >= correctionWindowStart);
  const pastDayNotice =
    editPanelIsPast && canEditShifts && !canCorrectPanelDay
      ? canPublishSchedule
        ? "Only a Super Admin can correct a day more than 14 days ago."
        : "Correcting a past day needs Publish schedule."
      : null;
  const editPanelCorrection =
    editPanel && editPanelIsPast
      ? corrections.get(`${editPanel.empId}_${editPanelDateKey}`)
      : undefined;
  const editPanelCorrectedLabel = editPanelCorrection
    ? formatCorrectionLabel({
        reason: editPanelCorrection.reason,
        correctedAt: editPanelCorrection.correctedAt,
        correctedBy: editPanelCorrection.correctedBy,
        resolveName: actorNameOf,
        timeZone: orgTimeZone,
      })
    : null;
  const [isSavingCorrection, setIsSavingCorrection] = useState(false);

  const handleSaveCorrection = useCallback(
    async (reason: string) => {
      const orgId = org?.id;
      const session = editSessionDraftRef.current;
      const panel = editPanel;
      if (!orgId || !session || !panel || !session.isDirty) return;
      if (session.isStale) {
        toast.error("This cell changed while you were editing. Close and reopen it.");
        return;
      }
      const draft = session.draftShift;
      const input: ScheduleCellInput =
        draft && !draft.isDelete && (draft.assignmentIds.length > 0 || draft.absenceTypeId != null)
          ? buildEntryPayload(draft)
          : {
              kind: "deleted",
              segments: [],
              absenceTypeId: null,
              customStartTime: null,
              customEndTime: null,
              seriesId: null,
              fromRecurring: false,
            };
      setIsSavingCorrection(true);
      try {
        const echoedCells = await correctShift(
          panel.empId,
          formatDateKey(panel.date),
          input,
          orgId,
          reason,
          shiftsRef.current[session.cellKey]?.version ?? 0,
          {
            isScheduler: canEditShiftsRef.current,
            assignmentLabelMap: assignmentLabelMapRef.current,
            absenceTypeMap: absenceTypeMapRef.current,
          },
        );
        if (echoedCells) {
          const nextShifts: ShiftMap = { ...shiftsRef.current };
          for (const [key, entry] of Object.entries(echoedCells)) {
            if (entry) nextShifts[key] = entry;
            else delete nextShifts[key];
          }
          markLocalWrite(localWrites.current, [session.cellKey, ...Object.keys(echoedCells)]);
          setShifts(nextShifts);
          shiftsRef.current = nextShifts;
          writeScheduleWindow(queryClient, orgId, {
            window: { start: shiftFetchStart, end: shiftFetchEnd },
            shifts: nextShifts,
            notes: notesRef.current,
            canEditShifts: canEditShiftsRef.current,
          });
        } else {
          await refetchScheduleDataRef.current();
        }
        const correctedDateKey = formatDateKey(panel.date);
        // The server holds the day's Before (its first correction) and After;
        // without them the mark stands and the detail follows the next read.
        const saved = await fetchCorrections(orgId, correctedDateKey, correctedDateKey)
          .then((rows) => rows.find((row) => row.empId === panel.empId) ?? null)
          .catch(() => null);
        setCorrections((current) =>
          new Map(current).set(
            `${panel.empId}_${correctedDateKey}`,
            saved ?? {
              empId: panel.empId,
              date: correctedDateKey,
              reason: reason || null,
              correctedBy: authUser?.id ?? null,
              correctedAt: new Date().toISOString(),
              before: null,
              after: null,
            },
          ),
        );
        closeEditPanel();
        toast.success("Day corrected.");
      } catch (error) {
        toast.error(formatClientErrorMessage(error, "The day wasn't corrected. Try again."));
        if (error instanceof ScheduleSaveTimeoutError) void refetchScheduleDataRef.current();
      } finally {
        setIsSavingCorrection(false);
      }
    },
    [
      authUser?.id,
      buildEntryPayload,
      closeEditPanel,
      editPanel,
      org?.id,
      queryClient,
      shiftFetchEnd,
      shiftFetchStart,
    ],
  );

  const handleGridCellActivate = useCallback<ScheduleGridHandlers["onActivateCell"]>(
    ({ emp, date, cellId }) => {
      handleCellClick(emp, date, focusAreaNameMap.get(cellId.sectionId));
    },
    [handleCellClick, focusAreaNameMap],
  );
  const certificationNameMap = useMemo(
    () => new Map(certifications.map((c) => [c.id, c.name])),
    [certifications],
  );
  const roleNameMap = useMemo(
    () => new Map(orgRoles.map((role) => [role.id, role.name])),
    [orgRoles],
  );

  // Shift and job preferences shape Auto-build's choices and show in the shift
  // editor, which works without them. Suggestions wait for them, and a build
  // reads them again, so neither ever goes against an Only preference.
  const preferencesEnabled = Boolean(org?.id && canEditShifts);
  const shiftPreferencesQuery = useQuery({
    queryKey: queryKeys.recurringShifts.preferences(org?.id ?? "none"),
    queryFn: () => fetchShiftPreferences(org!.id),
    enabled: preferencesEnabled,
  });
  const jobPreferencesQuery = useQuery({
    queryKey: queryKeys.recurringShifts.jobPreferences(org?.id ?? "none"),
    queryFn: () => fetchJobPreferences(org!.id),
    enabled: preferencesEnabled,
  });
  const shiftPreferences = useMemo(
    () => shiftPreferencesByPerson(shiftPreferencesQuery.data ?? []),
    [shiftPreferencesQuery.data],
  );
  const jobPreferences = useMemo(
    () => jobPreferencesByPerson(jobPreferencesQuery.data ?? []),
    [jobPreferencesQuery.data],
  );

  const qualificationWordsFor = useCallback(
    (assignment: AssignmentDefinition): QualificationWords => {
      const shiftId = assignment.shiftId ?? assignment.categoryId ?? null;
      const job = jobs.find((item) => item.id === assignment.jobId);
      return {
        shiftName: shiftCategories.find((item) => item.id === shiftId)?.name ?? null,
        jobName: job && !isDefaultShiftSystemJob(job) ? job.name : null,
        areaNames: focusAreaNameMap,
        roleNames: roleNameMap,
        certificationNames: certificationNameMap,
        labels: {
          role: org?.roleLabel || DEFAULT_ORGANIZATION_LABELS.role,
          certification: org?.certificationLabel || DEFAULT_ORGANIZATION_LABELS.certification,
          focusArea: org?.focusAreaLabel || DEFAULT_ORGANIZATION_LABELS.focusArea,
        },
      };
    },
    [
      jobs,
      shiftCategories,
      focusAreaNameMap,
      roleNameMap,
      certificationNameMap,
      org?.roleLabel,
      org?.certificationLabel,
      org?.focusAreaLabel,
    ],
  );

  /** The first shift in this work the person can't take, or null when they can take it all. */
  const findQualificationGap = useCallback(
    (
      empId: string,
      input: ScheduleCellInput,
    ): { gap: QualificationGap; words: QualificationWords } | null => {
      const emp = scheduleEmployees.find((e) => e.id === empId);
      if (!emp) return null;
      for (const assignmentId of getInputAssignmentDefinitionIds(input)) {
        const assignment = assignments.find((item) => item.id === assignmentId);
        if (!assignment) continue;
        const gap = getAssignmentDefinitionQualificationGap(emp, {
          assignment,
          shiftCategories,
          jobs,
          orgRoles,
        });
        if (gap) return { gap, words: qualificationWordsFor(assignment) };
      }
      return null;
    },
    [
      scheduleEmployees,
      getInputAssignmentDefinitionIds,
      assignments,
      shiftCategories,
      jobs,
      orgRoles,
      qualificationWordsFor,
    ],
  );

  const editorPreferencesFor = useCallback(
    (empId: string): ShiftEditorPreferences => ({
      shift: shiftPreferences.get(empId),
      job: jobPreferences.get(empId),
      firstName: scheduleEmployees.find((e) => e.id === empId)?.firstName || "This person",
      isSelf: empId === currentEmpId,
    }),
    [shiftPreferences, jobPreferences, scheduleEmployees, currentEmpId],
  );

  /** Tells the scheduler when this work is more than someone can take; true when it is. */
  const refuseUnqualified = useCallback(
    (empId: string, input: ScheduleCellInput): boolean => {
      const found = findQualificationGap(empId, input);
      if (!found) return false;
      const { title, description } = describeQualificationGap(
        found.gap,
        found.words,
        editorPreferencesFor(empId),
      );
      toast.error(title, { description });
      return true;
    },
    [findQualificationGap, editorPreferencesFor],
  );

  /** Confirms saved work, or warns where it goes past a preference or a work limit. */
  const confirmPlacement = useCallback(
    (empId: string, dateKey: string, input: ScheduleCellInput, done: string) => {
      const worked = input.kind === "worked";
      const warnings = placementWarnings(
        editorPreferencesFor(empId),
        worked ? input.segments : [],
        worked
          ? workLimitBreaksInDraft(
              {
                shifts: shiftsRef.current,
                assignments: Array.from(assignmentById.values()),
                shiftCategories,
                timeZone: orgTimeZone,
              },
              empId,
              dateKey,
            )
          : [],
        { shiftCategories, focusAreas, jobs },
      );
      if (warnings.length === 0) {
        toast.success(done);
        return;
      }
      toast.warning(warnings[0]!.lead, {
        description: <PlacementWarningDetails warnings={warnings} />,
      });
    },
    [editorPreferencesFor, assignmentById, shiftCategories, orgTimeZone, focusAreas, jobs],
  );

  // ── Grid-owned drag/drop handler ─────────────────────────────────────────
  // A paste or drop may not add an archived job, or a shift without a job
  // while they're off; a cell that already holds one keeps it. The server
  // refuses both too (129, 130).
  const refusedNewJobMessage = useCallback(
    (cellKey: string, input: ScheduleCellInput): string | null => {
      const entry = shifts[cellKey];
      const held = [...(entry?.segments ?? []), ...(entry?.publishedSegments ?? [])];
      if (addsJobKeptOnlyWhereHeld(input, held, jobArchived)) return ARCHIVED_JOB_MESSAGE;
      if (addsJobKeptOnlyWhereHeld(input, held, (jobId) => !jobTakesNewWork(jobId))) {
        return SHIFT_WITHOUT_JOB_OFF_MESSAGE;
      }
      return null;
    },
    [jobArchived, jobTakesNewWork, shifts],
  );
  const handleMoveGridEntry = useCallback<NonNullable<ScheduleGridHandlers["onMoveEntry"]>>(
    ({ sourceCellId, targetCellId, payload, mode }) => {
      const sourceKey = `${sourceCellId.empId}_${sourceCellId.dateKey}`;
      const targetKey = `${targetCellId.empId}_${targetCellId.dateKey}`;
      if (sourceKey === targetKey) return false;

      if (!guardActiveSession()) return false;
      const refusedMove = refusedNewJobMessage(targetKey, payload);
      if (refusedMove) {
        toast.error(refusedMove);
        return false;
      }
      if (refuseUnqualified(targetCellId.empId, payload)) return false;

      const sourceEntry = shifts[sourceKey];
      const targetEntry = shifts[targetKey];
      // The absence's own times travel with it (item 50b); the grid's drag
      // data carries only its type.
      const movePayload: ScheduleCellInput =
        payload.kind === "worked" && payload.absenceTypeId != null
          ? {
              ...payload,
              absenceStartTime: sourceEntry?.restOfDayAbsenceStartTime ?? null,
              absenceEndTime: sourceEntry?.restOfDayAbsenceEndTime ?? null,
            }
          : payload;
      const buildMovedEntry = (draftKind: DraftKind) =>
        buildScheduleCellEntryFromInput({
          input: {
            ...movePayload,
            customStartTime:
              payload.kind === "worked"
                ? (sourceEntry?.customStartTime ?? payload.customStartTime ?? null)
                : null,
            customEndTime:
              payload.kind === "worked"
                ? (sourceEntry?.customEndTime ?? payload.customEndTime ?? null)
                : null,
          },
          published: getPublishedSnapshot(targetEntry),
          segmentCompatibility,
          absenceTypeMap,
          draftKind,
          version: targetEntry?.version != null ? targetEntry.version + 1 : undefined,
          createdBy: targetEntry?.createdBy ?? null,
          updatedBy: currentUserRef.current?.id ?? null,
          createdAt: targetEntry?.createdAt ?? null,
          updatedAt: targetEntry?.updatedAt ?? null,
        });

      // Read the kind back off the built entry instead of assuming a drop onto
      // a published cell is always a modification: dropping a shift onto the
      // cell that already published that exact shift changes nothing, and
      // assuming otherwise dashed a draft border around it.
      const provisionalEntry = buildMovedEntry(null);
      const movedEntry = provisionalEntry
        ? buildMovedEntry(computeScheduleEntryDraftKind(provisionalEntry))
        : null;
      if (!movedEntry) {
        toast.error("Couldn't move that assignment.");
        return false;
      }
      const sourceReplacement =
        mode === "move"
          ? sourceEntry?.publishedAssignmentDefinitionIds?.length ||
            sourceEntry?.publishedAbsenceTypeId != null
            ? buildScheduleCellEntryFromInput({
                input: {
                  kind: "deleted",
                  segments: [],
                  absenceTypeId: null,
                  customStartTime: null,
                  customEndTime: null,
                  seriesId: sourceEntry?.seriesId ?? null,
                  fromRecurring: sourceEntry?.fromRecurring ?? false,
                },
                published: getPublishedSnapshot(sourceEntry),
                segmentCompatibility,
                absenceTypeMap,
                draftKind: "deleted",
                isDelete: true,
                version: sourceEntry?.version != null ? sourceEntry.version + 1 : undefined,
                createdBy: sourceEntry?.createdBy ?? null,
                updatedBy: currentUserRef.current?.id ?? null,
                createdAt: sourceEntry?.createdAt ?? null,
                updatedAt: sourceEntry?.updatedAt ?? null,
              })
            : null
          : undefined;

      setShifts((prev) => {
        const next = { ...prev };
        next[targetKey] = movedEntry;
        if (mode === "move") {
          if (sourceReplacement) {
            next[sourceKey] = sourceReplacement;
          } else {
            delete next[sourceKey];
          }
        }
        return next;
      });

      // Mirror the note clearing the move endpoint performs, so the grid does
      // not keep painting dots for a shift that is no longer in the cell. A
      // copy leaves the source shift, and therefore its notes, alone.
      setNotes((prev) => {
        let next = removeScheduleNotesForCell(prev, targetCellId.empId, targetCellId.dateKey);
        if (mode !== "copy") {
          next = removeScheduleNotesForCell(next, sourceCellId.empId, sourceCellId.dateKey);
        }
        notesRef.current = next;
        return next;
      });

      broadcastDraftChanged({
        shifts: {
          [targetKey]: movedEntry,
          ...(mode === "move"
            ? {
                [sourceKey]: sourceReplacement,
              }
            : {}),
        },
      });

      // Registered on both cells, so an edit saved right after the drop queues
      // behind the move instead of racing it into a version conflict.
      void enqueueShiftWriteAcross([sourceKey, targetKey], async () => {
        await moveShift(
          org!.id,
          sourceCellId.empId,
          sourceCellId.dateKey,
          targetCellId.empId,
          targetCellId.dateKey,
          movePayload,
          mode,
          sourceEntry?.version,
          targetEntry?.version,
          targetEntry == null,
        );
      })
        .then(() => {
          confirmPlacement(
            targetCellId.empId,
            targetCellId.dateKey,
            movePayload,
            mode === "copy" ? "Entry copied" : "Entry moved",
          );
        })
        .catch(async (err) => {
          if (err instanceof OptimisticLockError) {
            toast.error("Entry was modified by another editor or another tab. Refreshing.");
          } else {
            toast.error(
              saveFailedMessage(
                err,
                changeFailedMessage(
                  mode === "copy"
                    ? "Couldn't copy that. Try again."
                    : "Couldn't move that. Try again.",
                ),
              ),
            );
            Sentry.captureException(err);
          }
          // We already broadcast the optimistic move to everyone else, so
          // undoing it locally isn't enough — send the server's truth for both
          // cells or their grids keep showing a move that never happened.
          const refreshed = await refetchScheduleData();
          if (refreshed) {
            broadcastDraftChanged({
              shifts: {
                [sourceKey]: refreshed.shiftData[sourceKey] ?? null,
                [targetKey]: refreshed.shiftData[targetKey] ?? null,
              },
            });
          }
        });
      return true;
    },
    [
      shifts,
      org,
      guardActiveSession,
      refusedNewJobMessage,
      refuseUnqualified,
      confirmPlacement,
      getPublishedSnapshot,
      broadcastDraftChanged,
      refetchScheduleData,
      segmentCompatibility,
      absenceTypeMap,
      enqueueShiftWriteAcross,
    ],
  );

  // ── Copy-paste handlers ──────────────────────────────────────────────────
  const handleCopyShift = useCallback(
    (empId: string, date: Date) => {
      const key = `${empId}_${formatDateKey(date)}`;
      const shift = shifts[key];
      if (
        !shift ||
        shift.isDelete ||
        (shift.assignmentIds.length === 0 && shift.absenceTypeId == null)
      ) {
        return;
      }
      const payload = asCopiedScheduleCellInput(buildEntryPayload(shift));
      setShowsCopyFit(true);
      // An absence beside the shifts belongs to that day, so a copy takes only
      // the shifts, with the edge the absence cut back at its scheduled time.
      if (payload.kind === "worked" && payload.absenceTypeId != null) {
        setClipboard(withoutAbsenceBesideShifts(payload, shift.segments ?? []));
        toast.success("Shifts copied, without the absence");
        return;
      }
      setClipboard(payload);
      toast.success("Entry copied");
    },
    [shifts, buildEntryPayload],
  );

  const handlePasteShift = useCallback(
    (empId: string, date: Date) => {
      if (!clipboard) return;
      // A keyboard paste lands on the hovered cell, which may be an Away day.
      if (!schedulableOn(empId, formatDateKey(date))) return;
      if (!guardActiveSession()) return;
      const cellKey = `${empId}_${formatDateKey(date)}`;
      const refusedPaste = refusedNewJobMessage(cellKey, clipboard);
      if (refusedPaste) {
        toast.error(refusedPaste);
        return;
      }

      if (refuseUnqualified(empId, clipboard)) return;

      // If the target cell already has an entry, confirm before overwriting
      const existing = shifts[cellKey];
      if (
        existing &&
        (existing.assignmentIds.length > 0 || existing.absenceTypeId != null) &&
        !existing.isDelete
      ) {
        setPendingPasteOver({
          empId,
          date,
          existingLabel: existing.label,
          pasteEntry: clipboard,
        });
        return;
      }

      void setShift(empId, date, clipboard, { replacesShift: true })?.then((saved) => {
        if (saved) confirmPlacement(empId, formatDateKey(date), clipboard, "Entry pasted");
      });
    },
    [
      clipboard,
      setShift,
      guardActiveSession,
      refusedNewJobMessage,
      refuseUnqualified,
      confirmPlacement,
      schedulableOn,
      shifts,
    ],
  );

  const handleClearShift = useCallback(
    (empId: string, date: Date) => {
      // A keyboard clear lands on the hovered cell, which may be a past day.
      if (isPastDateKey(formatDateKey(date), todayKeyRef.current)) return;
      if (!guardActiveSession()) return;
      const emp = scheduleEmployees.find((e) => e.id === empId);
      const empName = emp ? getEmployeeDisplayName(emp) : "";
      const label = shiftForKey(empId, date) ?? "";
      setPendingClearShift({ empId, date, empName, shiftLabel: label });
    },
    [guardActiveSession, scheduleEmployees, shiftForKey],
  );

  const getDateFromCellId = useCallback(
    (cellId: GridCellId) => new Date(`${cellId.dateKey}T00:00:00`),
    [],
  );

  const handleCopyGridCell = useCallback(
    (cellId: GridCellId) => {
      handleCopyShift(cellId.empId, getDateFromCellId(cellId));
    },
    [getDateFromCellId, handleCopyShift],
  );

  const handlePasteGridCell = useCallback(
    (cellId: GridCellId) => {
      handlePasteShift(cellId.empId, getDateFromCellId(cellId));
    },
    [getDateFromCellId, handlePasteShift],
  );

  // Context menu handlers
  const handleGridCellContextMenu = useCallback<
    NonNullable<ScheduleGridHandlers["onOpenCellMenu"]>
  >(
    ({ event, anchorEl, cellId, date }) => {
      event.preventDefault();
      if (isBulkDeleteMode) {
        setContextMenu(null);
        return;
      }
      const cellKey = `${cellId.empId}_${formatDateKey(date)}`;
      const shiftEntry = shifts[cellKey];
      const hasShift = !!(
        shiftEntry &&
        (shiftEntry.assignmentIds.length > 0 || shiftEntry.absenceTypeId != null) &&
        !shiftEntry.isDelete
      );
      const hasEditActions = canEditShifts && (hasShift || !!clipboard);
      const requestState = shiftRequestMenuStateFor(cellId.empId, date);
      const hasRequestItems =
        hasShift && (requestState.canRequest || requestState.hasActiveRequest);

      if (!hasEditActions && !hasRequestItems) {
        setContextMenu(null);
        return;
      }

      setContextMenu({
        anchorEl,
        cellId,
      });
    },
    [canEditShifts, clipboard, isBulkDeleteMode, shiftRequestMenuStateFor, shifts],
  );

  // Compute the auto-fill date range (reused by preview + apply)
  const getAutoFillRange = useCallback((): {
    startDate: Date;
    endDate: Date;
  } => {
    if (spanWeeks === "month") {
      return {
        startDate: new Date(monthStart),
        endDate: new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0),
      };
    }
    return {
      startDate: new Date(weekStart),
      endDate: addDays(weekStart, spanWeeks * 7 - 1),
    };
  }, [spanWeeks, monthStart, weekStart]);
  const periodPassed = formatDateKey(getAutoFillRange().endDate) < todayKey;

  // Preview: count how many slots would be filled, then show confirmation dialog
  const handleAutoFillPreview = useCallback(async () => {
    if (!org) return;
    const { startDate, endDate } = getAutoFillRange();

    // The counting pass below fetches every recurring schedule and then walks
    // the whole span, so this runs long before the confirm dialog it ends in.
    // The toolbar's spinner reads this same flag; without setting it here the
    // menu item sat inert for the entire wait.
    setIsApplyingRecurring(true);
    try {
      // Fetch fresh recurring shifts to get an accurate count
      const freshRecurringShifts = await fetchRecurringShifts(
        org.id,
        undefined,
        assignmentLabelMapRef.current,
        false,
        absenceTypeMapRef.current,
      );
      setRecurringShifts(freshRecurringShifts);

      // The server's own fill rule, shared with the Schedule Builder.
      const { fills, skippedOccupied } = planRecurringFillReport({
        recurringShifts: freshRecurringShifts,
        shifts,
        startDate,
        endDate,
        activeShiftIds: new Set(shiftCategories.map((shift) => shift.id)),
        activeJobIds: new Set(newWorkJobIds),
        activeAbsenceTypeIds: new Set(absenceTypes.map((type) => type.id)),
        schedulableOn,
        fromDateKey: todayKey,
      });
      // The server skips the same days; only a build also limits days worked.
      const fitted = fitRecurringFills(fills, shifts, {
        maxDaysInARow: Infinity,
        maxDaysInAWeek: Infinity,
        times: recurringFillTimes,
      });
      const count = fitted.kept.length;
      const started = fitted.skipped.filter((day) => day.limit === "started").length;
      const overlapping = fitted.skipped.length - started;
      const skipped = [
        skippedOccupied.length > 0 ? recurringSkippedLine(skippedOccupied.length) : null,
        started > 0 ? recurringStartedSkippedLine(started) : null,
        overlapping > 0 ? recurringOverlapSkippedLine(overlapping) : null,
      ]
        .filter(Boolean)
        .join(" ");
      const cellKeys = fitted.kept.map((fill) => `${fill.employeeId}_${fill.dateKey}`);

      if (count === 0) {
        toast.info(
          skipped
            ? `No empty slots to fill. ${skipped}`
            : "No empty slots in these dates match a recurring schedule.",
        );
        return;
      }

      const dateRange = `${formatDate(startDate)} - ${formatDate(endDate)}`;
      setAutoFillPreview({ count, skipped, dateRange, cellKeys });
      setShowAutoFillConfirm(true);
    } catch (error) {
      toast.error(formatClientErrorMessage(error, "Couldn't load recurring schedules. Try again."));
    } finally {
      setIsApplyingRecurring(false);
    }
  }, [
    org,
    getAutoFillRange,
    absenceTypes,
    shifts,
    shiftCategories,
    newWorkJobIds,
    recurringFillTimes,
    schedulableOn,
    todayKey,
  ]);

  // Actually apply recurring schedules (called after confirmation)
  const handleApplyRecurring = useCallback(async () => {
    if (!org || !autoFillPreview) return;
    if (!guardActiveSession()) return;
    const { startDate, endDate } = getAutoFillRange();
    const dateRange = `${formatDate(startDate)} - ${formatDate(endDate)}`;
    startScheduleOperation({
      kind: "autofill",
      title: "Filling from recurring schedules",
      detail: autoFillPreview?.count
        ? `Filling ${autoFillPreview.count} empty slot${autoFillPreview.count === 1 ? "" : "s"} for ${dateRange} from recurring schedules.`
        : `Filling ${dateRange} from recurring schedules.`,
      progress: 10,
    });
    startOperationTrickle("autofill", 72);
    setShowAutoFillConfirm(false);
    setIsApplyingRecurring(true);
    try {
      const previousShifts = shiftsRef.current;
      const previousNotes = notesRef.current;
      // RPC reads fresh data from DB — no stale closures for recurringShifts/shifts
      const { generated, skipped, occupied, started } = await applyRecurringSchedules(
        org.id,
        startDate,
        endDate,
      );
      const skippedLine = [
        skipped.length > 0 ? ` ${recurringOverlapSkippedLine(skipped.length)}` : "",
        occupied.length > 0 ? ` ${recurringSkippedLine(occupied.length)}` : "",
        started.length > 0 ? ` ${recurringStartedSkippedLine(started.length)}` : "",
      ].join("");

      if (generated.length > 0) {
        // Refetch to get accurate state (including from_recurring flags)
        updateScheduleOperation("autofill", {
          progress: 88,
          detail: `Filled ${generated.length} slot${generated.length === 1 ? "" : "s"} from recurring schedules. Refreshing the schedule...`,
        });
        const refreshed = await refetchScheduleData();
        toast.success(
          `Filled ${generated.length} slot${generated.length === 1 ? "" : "s"} from recurring schedules.${skippedLine}`,
        );
        const realtimeDiff = refreshed
          ? buildRealtimeDraftDiff(
              previousShifts,
              refreshed.shiftData,
              previousNotes,
              refreshed.noteMap,
            )
          : null;
        if (realtimeDiff) {
          broadcastDraftChanged(realtimeDiff);
        }
        finishScheduleOperation("autofill");
      } else {
        const nothingFilled =
          skipped.length > 0
            ? `No slots filled.${skippedLine}`
            : "No empty slots in these dates match a recurring schedule.";
        finishScheduleOperation("autofill", nothingFilled);
        toast.info(nothingFilled);
      }
    } catch (err) {
      clearScheduleOperation("autofill");
      toast.error(
        saveFailedMessage(
          err,
          changeFailedMessage("Couldn't apply the recurring schedule. Try again."),
        ),
      );
      if (err instanceof ScheduleSaveTimeoutError) void refetchScheduleDataRef.current();
      Sentry.captureException(err);
    } finally {
      setIsApplyingRecurring(false);
      setAutoFillPreview(null);
    }
  }, [
    org,
    getAutoFillRange,
    autoFillPreview,
    refetchScheduleData,
    broadcastDraftChanged,
    startScheduleOperation,
    startOperationTrickle,
    updateScheduleOperation,
    finishScheduleOperation,
    clearScheduleOperation,
    guardActiveSession,
  ]);

  // ── Import Previous Schedule ────────────────────────────────────────────────
  //
  // Planning and execution both happen on the server in a single atomic RPC.
  // The client renders counts and refetches the period — no batching, no
  // local-state planning, no post-fetch reconciliation. See
  // `public.import_previous_schedule` in 002_functions_triggers.sql.

  const handleNoteToggle = useCallback(
    (
      indicatorTypeId: number,
      active: boolean,
      focusAreaId: number,
      shift: ScheduleNoteShift | null = null,
    ) => {
      if (!shift) return;
      updateEditSessionDraft((prev) => ({
        draftShift: prev.draftShift,
        draftNotes: {
          ...prev.draftNotes,
          [focusAreaId]: toggleDraftNote(
            prev.draftNotes[focusAreaId] ?? [],
            indicatorTypeId,
            active,
            shift,
          ),
        },
      }));
    },
    [updateEditSessionDraft],
  );

  // Step by exactly the span on show. A step shorter than the span lands
  // inside the current period and the pay-period snap pulls it straight back,
  // which is how "next period" used to do nothing at all on a phone.
  const handlePrev = useCallback(() => {
    if (dayViewActive) {
      setDayViewDate((day) => (day ? addDays(day, -1) : day));
      return;
    }
    if (spanWeeks === "month") {
      setWeekStart((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
    } else {
      setWeekStart((prev) =>
        getScheduleStartForSpan({
          date: addDays(prev, -spanWeeks * 7),
          span: spanWeeks,
          payPeriodStartDate,
        }),
      );
    }
  }, [dayViewActive, spanWeeks, payPeriodStartDate]);

  const handleNext = useCallback(() => {
    if (dayViewActive) {
      setDayViewDate((day) => (day ? addDays(day, 1) : day));
      return;
    }
    if (spanWeeks === "month") {
      setWeekStart((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
    } else {
      setWeekStart((prev) =>
        getScheduleStartForSpan({
          date: addDays(prev, spanWeeks * 7),
          span: spanWeeks,
          payPeriodStartDate,
        }),
      );
    }
  }, [dayViewActive, spanWeeks, payPeriodStartDate]);

  const handleToday = useCallback(() => {
    if (dayViewActive) {
      setDayViewDate(todayAnchor);
      return;
    }
    if (spanWeeks === "month") {
      setWeekStart(new Date(todayAnchor.getFullYear(), todayAnchor.getMonth(), 1));
      return;
    }

    setWeekStart(
      getScheduleStartForSpan({
        date: todayAnchor,
        span: spanWeeks,
        payPeriodStartDate,
      }),
    );
  }, [dayViewActive, payPeriodStartDate, spanWeeks, todayAnchor]);

  const handleSpanChange = useCallback(
    (next: 1 | 2 | "month" | "day") => {
      if (next === "day") {
        const periodEnd =
          spanWeeks === "month"
            ? new Date(weekStart.getFullYear(), weekStart.getMonth() + 1, 0)
            : addDays(weekStart, spanWeeks * 7 - 1);
        const periodStart =
          spanWeeks === "month"
            ? new Date(weekStart.getFullYear(), weekStart.getMonth(), 1)
            : weekStart;
        const showsToday = todayAnchor >= periodStart && todayAnchor <= periodEnd;
        setShowCoveragePanel(false);
        setDayViewDate(showsToday ? todayAnchor : periodStart);
        return;
      }
      setDayViewDate(null);
      if (next !== "month") {
        setWeekStart((prev) =>
          getScheduleStartForSpan({
            date: prev,
            span: next,
            payPeriodStartDate,
          }),
        );
      } else if (spanWeeks !== "month") {
        setWeekStart((prev) => getMonthStartForPeriod(prev, spanWeeks, todayAnchor));
      }
      setPreferredSpan(next);
    },
    [payPeriodStartDate, spanWeeks, todayAnchor, weekStart],
  );

  // A tour shows each view in turn, then leaves the page as it found it.
  const viewBeforeTour = useRef<(() => void) | null>(null);
  const showTourView = (view: ScheduleView | null) => {
    if (view === null) {
      viewBeforeTour.current?.();
      viewBeforeTour.current = null;
      return;
    }
    viewBeforeTour.current ??= () => {
      setDayViewDate(dayViewDate);
      setPreferredSpan(preferredSpan);
      setWeekStart(weekStart);
    };
    handleSpanChange(({ day: "day", week: 1, twoWeeks: 2, month: "month" } as const)[view]);
  };

  const handleOpenWeek = useCallback(
    (date: Date) => {
      setDayViewDate(null);
      setWeekStart(getScheduleStartForSpan({ date, span: 1, payPeriodStartDate }));
      setPreferredSpan(1);
    },
    [payPeriodStartDate],
  );

  const publishMarks = useMemo(
    () => draftMarks(shifts, notes, publishRange),
    [shifts, notes, publishRange],
  );
  const {
    fingerprint: reviewedDrafts,
    changedDays: changedWhileReviewing,
    changed: draftsChangedWhileReviewing,
    reviewAgain,
  } = usePublishReview({
    open: showPublishConfirm,
    paused: isPublishing,
    marks: publishMarks,
    readFingerprint: async () => {
      // An edit of the publisher's own still being saved belongs in the summary.
      await Promise.allSettled([...pendingShiftWrites.current.values()]);
      return fetchPublishReview(
        org!.id,
        currentPublishWindow.startDate,
        currentPublishWindow.endDate,
      );
    },
    refreshDrafts: async () => {
      await refetchScheduleData({
        only: {
          start: publishWindowDateRange.startDateKey,
          end: publishWindowDateRange.endDateKey,
        },
      });
      return draftMarks(shiftsRef.current, notesRef.current, publishRange);
    },
    onError: (err) => {
      Sentry.captureException(err);
      setShowPublishConfirm(false);
      toast.error("Couldn't load the changes to publish. Try again.");
    },
  });

  const handlePublish = useCallback(async () => {
    if (!org || !reviewedDrafts) return;
    // Deliberately not gated on cell locks. Publishing commits every draft in
    // the window whether or not anyone holds a cell, so blocking on a lock did
    // not protect that work: it only meant one editor with one cell open could
    // stop the whole publish. The confirmation now names whose changes are
    // going live and flags editors who are on the schedule, which is the
    // information the publisher actually needs to decide.
    if (!guardActiveSession()) return;
    setIsPublishing(true);
    try {
      let startDate: Date;
      let endDate: Date;

      if (spanWeeks === "month") {
        startDate = new Date(monthStart);
        endDate = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0); // Last day of month
      } else {
        startDate = new Date(weekStart);
        endDate = addDays(weekStart, spanWeeks * 7 - 1);
      }

      // Only the publish itself decides the outcome. Everything after it is
      // bookkeeping on an already-committed change — letting a failed refetch
      // reach the catch below told the user their publish failed when the
      // schedule was in fact live, and they'd publish again.
      const { discardedPastChanges } = await publishSchedule(
        org.id,
        startDate,
        endDate,
        reviewedDrafts,
      );

      setShowPublishConfirm(false);
      setShowPublishDiff(false);
      closeEditPanel();
      toast.success(
        discardedPastChanges > 0
          ? `Schedule published from today on. ${discardedPastChanges} ${
              discardedPastChanges === 1 ? "change" : "changes"
            } to past days couldn't be published and ${
              discardedPastChanges === 1 ? "was" : "were"
            } discarded.`
          : "Schedule published",
      );

      // Tell other tabs/users to refetch before we refetch ourselves, so a
      // slow local refresh can't leave them stale.
      clearPendingDraftBroadcast(DRAFT_CHANGED_BROADCAST_KEY);
      sendReliableBroadcast("schedule_published", {}, { key: "schedule_published" });
      // Update last-viewed so publisher doesn't see their own changes as "new" on next visit
      void updateScheduleLastViewed(org.id);

      // Cancel any pending draft-changed debounce to prevent stale data
      // from overwriting the fresh post-publish refetch.
      if (draftChangedDebounceRef.current) {
        clearTimeout(draftChangedDebounceRef.current);
        draftChangedDebounceRef.current = null;
      }

      try {
        await refetchScheduleData();
        await refetchPublishedRanges();
        // Ask for the published window itself, not only "since last viewed":
        // a first visit has no baseline and the API would answer with nothing.
        const recentPublishes = await fetchRecentPublishHistory(
          org.id,
          lastViewedRef.current,
          true,
          { startDate: formatDateKey(startDate), endDate: formatDateKey(endDate) },
        );
        setPublishHistory(
          markOwnPublicationAsAdditions(
            recentPublishes,
            authUser?.id ?? currentUser?.id ?? null,
            lastViewedRef.current,
          ),
        );
      } catch (err: unknown) {
        Sentry.captureException(err);
        toast.error("Published, but the view couldn't refresh. Reload to see the latest.");
      }
    } catch (err: unknown) {
      if (err instanceof DraftsChangedError) {
        await reviewAgain();
        return;
      }
      setShowPublishConfirm(false);
      Sentry.captureException(err);
      toast.error(
        saveFailedMessage(err, changeFailedMessage("Couldn't publish the schedule. Try again.")),
      );
      if (err instanceof ScheduleSaveTimeoutError) {
        void refetchScheduleDataRef.current();
        void refetchPublishedRanges();
      }
    } finally {
      setIsPublishing(false);
    }
  }, [
    org,
    weekStart,
    monthStart,
    spanWeeks,
    refetchScheduleData,
    refetchPublishedRanges,
    closeEditPanel,
    clearPendingDraftBroadcast,
    sendReliableBroadcast,
    guardActiveSession,
    publishWindowDateRange,
    authUser?.id,
    currentUser?.id,
    reviewedDrafts,
    reviewAgain,
  ]);

  const handleCancelChanges = useCallback(
    async (discardAll = false) => {
      const user = currentUserRef.current;
      if (!org || !user) return;
      // Deliberately not gated on cell locks. Discarding is scoped server-side
      // (by user id for "mine", by window for "all"), so another editor holding
      // an unrelated cell says nothing about whether this discard is safe.
      // Blocking on it left both buttons dead behind a lock notice.
      if (!guardActiveSession()) return;
      setCancelingMode(discardAll ? "all" : "mine");
      try {
        const previousShifts = shiftsRef.current;
        const previousNotes = notesRef.current;
        // Scoped to the same window Publish commits. The confirm dialog counts
        // drafts in this range, and the two buttons sit side by side under that
        // one count — an unscoped discard would delete every other period too.
        await discardScheduleDrafts(
          org.id,
          discardAll ? undefined : user.id,
          publishWindowDateRange.startDateKey,
          publishWindowDateRange.endDateKey,
        );

        // Past this point the drafts are gone; a failed refetch is a stale
        // view, not a failed discard.
        setShowDiscardConfirm(false);
        closeEditPanel();
        toast.success(discardAll ? "All changes discarded" : "Your changes discarded");

        if (discardAll) {
          // Dedicated event for discard-all — triggers immediate refetch on all
          // clients. Sent before our own refetch so a slow local refresh can't
          // leave everyone else looking at drafts that no longer exist.
          clearPendingDraftBroadcast(DRAFT_CHANGED_BROADCAST_KEY);
          sendReliableBroadcast("drafts_discarded", {}, { key: "drafts_discarded" });
        }

        try {
          const refreshed = await refetchScheduleDataRef.current();
          if (!discardAll) {
            const realtimeDiff = refreshed
              ? buildRealtimeDraftDiff(
                  previousShifts,
                  refreshed.shiftData,
                  previousNotes,
                  refreshed.noteMap,
                )
              : null;
            if (realtimeDiff) {
              broadcastDraftChanged(realtimeDiff);
            }
          }
        } catch (err: unknown) {
          Sentry.captureException(err);
          toast.error("Discarded, but the view couldn't refresh. Reload to see the latest.");
        }
      } catch (err: unknown) {
        toast.error(
          saveFailedMessage(err, changeFailedMessage("Couldn't discard your changes. Try again.")),
        );
        if (err instanceof ScheduleSaveTimeoutError) void refetchScheduleDataRef.current();
        Sentry.captureException(err);
      } finally {
        setCancelingMode(null);
      }
    },
    [
      org,
      broadcastDraftChanged,
      closeEditPanel,
      clearPendingDraftBroadcast,
      sendReliableBroadcast,
      publishWindowDateRange.startDateKey,
      publishWindowDateRange.endDateKey,
      guardActiveSession,
    ],
  );

  // Open shifts map to an exact assignment (the shift + job configured in the
  // coverage requirement). Popups spell that out in full names rather than the
  // compact code/category label shown in the grid.
  const spellOutAssignment = useCallback(
    (assignmentId: number | null | undefined): string | null => {
      if (assignmentId == null) return null;
      const assignment = assignments.find((item) => item.id === assignmentId);
      if (!assignment) return null;
      const shiftId = assignment.shiftId ?? assignment.categoryId ?? null;
      const shift =
        shiftId != null ? (shiftCategories.find((item) => item.id === shiftId) ?? null) : null;
      const job =
        assignment.jobId != null
          ? (jobs.find((item) => item.id === assignment.jobId) ?? null)
          : null;
      return formatAssignableShiftOptionLabel(
        buildShiftDisplayParts({
          shift,
          job,
          assignment,
          shiftDisplayMode: "name",
        }),
      );
    },
    [assignments, jobs, shiftCategories],
  );

  // Confirmations have room to name what they act on in full (shift, job and
  // absence), never the grid's codes.
  const spellOutCellParts = useCallback(
    (assignmentIds: number[], absenceTypeId: number | null | undefined, fallback: string) => {
      const parts = assignmentIds.map(
        (id) => spellOutAssignment(id) ?? assignmentLabelMap.get(id) ?? "?",
      );
      if (absenceTypeId != null) {
        parts.push(
          absenceTypeObjectMap.get(absenceTypeId)?.name ??
            absenceTypeMap.get(absenceTypeId) ??
            "Absence",
        );
      }
      return parts.length > 0 ? parts.join(" / ") : fallback;
    },
    [absenceTypeMap, absenceTypeObjectMap, assignmentLabelMap, spellOutAssignment],
  );

  const spellOutCellForKey = useCallback(
    (empId: string, date: Date, fallback: string): string => {
      const entry = shifts[`${empId}_${formatDateKey(date)}`];
      if (!entry || entry.isDelete) return fallback;
      return spellOutCellParts(
        entry.assignmentIds,
        entry.absenceTypeId ?? entry.restOfDayAbsenceTypeId ?? null,
        fallback,
      );
    },
    [shifts, spellOutCellParts],
  );

  const spellOutInput = useCallback(
    (input: ScheduleCellInput): string =>
      spellOutCellParts(
        resolveInputSnapshot(input).assignmentIds,
        input.absenceTypeId,
        getInputLabel(input),
      ),
    [getInputLabel, resolveInputSnapshot, spellOutCellParts],
  );

  // The staffing list has room to name every shift's job, even jobs the grid
  // hides, and to spell out absences rather than show their codes.
  const staffingAssignmentLabelById = useMemo(() => {
    // Someone's other work can be in another focus area under the same name,
    // which follows the shift and job.
    const sharedFocusAreaById = sharedShiftFocusAreasById(shiftCategories, focusAreas);
    return new Map(
      allAssignmentDefinitions.map((assignment) => {
        const shiftId = assignment.shiftId ?? assignment.categoryId ?? null;
        const category =
          shiftId != null ? (shiftCategories.find((item) => item.id === shiftId) ?? null) : null;
        const shift = category;
        const job =
          assignment.jobId != null
            ? (jobs.find((item) => item.id === assignment.jobId) ?? null)
            : null;
        const parts = buildShiftDisplayParts({
          shift,
          job,
          assignment,
          shiftDisplayMode: "name",
        });
        const withJob =
          !parts.secondaryLabel && shift && job && !parts.isShiftOnly
            ? { ...parts, secondaryLabel: job.name }
            : parts;
        const label = formatAssignableShiftOptionLabel(withJob);
        const area = category ? sharedFocusAreaById.get(category.id) : undefined;
        return [assignment.id, area ? `${label} · ${area}` : label];
      }),
    );
  }, [allAssignmentDefinitions, focusAreas, jobs, shiftCategories]);
  const staffingAbsenceLabelById = useMemo(
    () =>
      new Map(
        allAbsenceTypes.map((absenceType) => [
          absenceType.id,
          absenceType.name || absenceType.label,
        ]),
      ),
    [allAbsenceTypes],
  );

  // Why the viewer currently looking at openShiftDetails can't personally
  // claim it — shown in the read-only details modal below.
  const openShiftDetailsNote = useMemo(() => {
    if (!openShiftDetails) return null;
    if (!currentEmployee) return "Only people on the schedule can claim open shifts.";
    const representativeId =
      openShiftDetails.assignmentIds[0] ??
      openShiftDetails.eligibleAssignmentDefinitionIds?.[0] ??
      null;
    const assignment = representativeId != null ? assignmentById.get(representativeId) : undefined;
    const gap =
      assignment &&
      getAssignmentDefinitionQualificationGap(currentEmployee, {
        assignment,
        shiftCategories,
        jobs,
        orgRoles,
      });
    if (!gap) return "You can't claim this shift.";
    const reasons = qualificationGapReasons(gap, qualificationWordsFor(assignment));
    return ["You can't claim this shift.", ...reasons].join(" ");
  }, [
    openShiftDetails,
    currentEmployee,
    assignmentById,
    shiftCategories,
    jobs,
    orgRoles,
    qualificationWordsFor,
  ]);

  const staffingCandidates = useMemo(() => {
    if (!staffingOpenShift || !canEditShifts) return [];
    const dateKey = staffingOpenShift.date;
    const date = parseLocalDateKey(dateKey);
    const scheduleByEmployeeId = new Map<string, StaffingScheduleState | null>();
    const adjacentScheduleByEmployeeId = new Map<
      string,
      { previous: StaffingScheduleState | null; next: StaffingScheduleState | null }
    >();
    const staffingStateFor = (
      employeeId: string,
      targetDateKey: string,
    ): StaffingScheduleState | null =>
      staffingStateFromEntry(shifts[`${employeeId}_${targetDateKey}`]);
    const previousDateKey = formatDateKey(addDays(date, -1));
    const nextDateKey = formatDateKey(addDays(date, 1));
    for (const employee of scheduleEmployees) {
      scheduleByEmployeeId.set(employee.id, staffingStateFor(employee.id, dateKey));
      adjacentScheduleByEmployeeId.set(employee.id, {
        previous: staffingStateFor(employee.id, previousDateKey),
        next: staffingStateFor(employee.id, nextDateKey),
      });
    }
    // `shifts` only holds the loaded window, so a neighbouring day outside it
    // reads as "no shift" above. The window carries a 90-day buffer past the
    // visible range, so this is not expected to trip for any open shift the
    // scheduler can click; when it does, the builder flags every candidate
    // rather than letting the adjacent-day check pass silently.
    const isLoaded = (key: string) =>
      key >= loadedShiftWindow.start && key <= loadedShiftWindow.end;
    return buildOpenShiftStaffingCandidates({
      openShift: staffingOpenShift,
      employees: scheduleEmployees,
      scheduleByEmployeeId,
      adjacentScheduleByEmployeeId,
      adjacentDaysLoaded: { previous: isLoaded(previousDateKey), next: isLoaded(nextDateKey) },
      assignments,
      shiftCategories,
      jobs,
      orgRoles,
      sortBy: scheduleSortBy,
    });
  }, [
    assignments,
    canEditShifts,
    scheduleEmployees,
    jobs,
    loadedShiftWindow,
    orgRoles,
    scheduleSortBy,
    shiftCategories,
    shifts,
    staffingOpenShift,
  ]);

  const handleStaffOpenShift = useCallback(
    (candidate: OpenShiftStaffingCandidate, option: OpenShiftStaffingOption) => {
      if (!staffingOpenShift) return;
      const currentCandidate = staffingCandidates.find(
        (item) => item.employee.id === candidate.employee.id,
      );
      const currentOption = currentCandidate?.options.find(
        (item) => item.assignmentIds.join(",") === option.assignmentIds.join(","),
      );
      if (!currentCandidate || !currentOption) {
        toast.error("That person is no longer available for this shift.");
        return;
      }
      const input = buildStaffedOpenShiftInput({
        existingState: currentCandidate.existingState,
        option: currentOption,
        assignments,
        shiftCategories,
        jobs,
        orgRoles,
      });
      if (!input) {
        toast.error("That assignment is no longer available.");
        return;
      }
      const saving = setShift(
        currentCandidate.employee.id,
        parseLocalDateKey(staffingOpenShift.date),
        input,
      );
      if (!saving) return;
      setStaffingOpenShift(null);
      const name = getEmployeeDisplayName(currentCandidate.employee);
      void saving.then((saved) => {
        if (saved) toast.success(`${name} was added to the draft schedule.`);
      });
    },
    [assignments, jobs, orgRoles, setShift, shiftCategories, staffingCandidates, staffingOpenShift],
  );

  const handleClaimOpenShift = useMemo<ScheduleGridHandlers["onClaimOpenShift"]>(
    () =>
      currentEmpId
        ? (openShift: GridOpenShift) => {
            const dateObj = new Date(openShift.date + "T00:00:00");
            if (openShift.source === "coverage_gap" && currentEmployee) {
              if (!currentEmployee.focusAreaIds.includes(openShift.focusAreaId)) {
                toast.error(
                  `You aren't assigned to the ${singularLabelNoun(org?.focusAreaLabel || DEFAULT_ORGANIZATION_LABELS.focusArea)} this shift is in.`,
                );
                return;
              }

              const eligibleAssignmentDefinitions = (
                openShift.eligibleAssignmentDefinitionIds?.length
                  ? openShift.eligibleAssignmentDefinitionIds
                  : openShift.assignmentIds
              )
                .map((codeId) => assignmentById.get(codeId))
                .filter((assignment): assignment is AssignmentDefinition => !!assignment)
                .filter((assignment) =>
                  isEmployeeQualifiedForAssignment(
                    {
                      certificationId: currentEmployee.certificationId,
                      focusAreaIds: currentEmployee.focusAreaIds,
                      roleIds: currentEmployee.roleIds,
                    },
                    {
                      assignment,
                      shiftCategories,
                      jobs,
                      orgRoles,
                    },
                  ),
                );

              if (eligibleAssignmentDefinitions.length === 0) {
                toast.error("You aren't qualified to cover this gap.");
                return;
              }

              if (eligibleAssignmentDefinitions.length === 1) {
                const selectedAssignmentDefinition = eligibleAssignmentDefinitions[0];
                const selectedRange = getOpenShiftTimeRanges(
                  [selectedAssignmentDefinition.id],
                  null,
                  null,
                )[0];
                if (
                  hasOpenShiftConflict(
                    [selectedAssignmentDefinition.id],
                    dateObj,
                    selectedRange?.start ?? null,
                    selectedRange?.end ?? null,
                  )
                ) {
                  toast.error("You already have a shift during that time.");
                  return;
                }
                setPendingClaimShift({
                  ...openShift,
                  assignmentIds: [selectedAssignmentDefinition.id],
                  shiftIds: [
                    selectedAssignmentDefinition.shiftId ??
                      selectedAssignmentDefinition.categoryId ??
                      null,
                  ],
                  jobIds:
                    selectedAssignmentDefinition.jobId != null
                      ? [selectedAssignmentDefinition.jobId]
                      : [],
                  customStartTime: null,
                  customEndTime: null,
                });
                return;
              }

              const preferredAssignmentDefinition =
                eligibleAssignmentDefinitions.find(
                  (assignment) => assignment.id === openShift.preferredOpenAssignmentDefinitionId,
                ) ?? eligibleAssignmentDefinitions[0];

              setCoverageGapSelection({
                openShift,
                qualifiedAssignmentDefinitions: eligibleAssignmentDefinitions,
                selectedAssignmentDefinitionId: preferredAssignmentDefinition.id,
              });
              return;
            }

            if (
              hasOpenShiftConflict(
                openShift.assignmentIds,
                dateObj,
                openShift.customStartTime,
                openShift.customEndTime,
              )
            ) {
              toast.error("You already have a shift during that time.");
              return;
            }

            setPendingClaimShift(openShift);
          }
        : undefined,
    [
      currentEmpId,
      currentEmployee,
      getOpenShiftTimeRanges,
      hasOpenShiftConflict,
      jobs,
      orgRoles,
      shiftCategories,
      assignmentById,
    ],
  );

  // Routes an open-shift click to the claim/volunteer flow when the viewer is
  // personally eligible, or to a read-only details view when they aren't
  // (only reachable by canSeeAllOpenShifts viewers — everyone else never sees
  // an ineligible shift in the first place, per the openShifts memo above).
  const handleOpenShiftClick = useCallback(
    (openShift: GridOpenShift) => {
      if (openShift.claimedBy) {
        setOpenShiftDetails(openShift);
        return;
      }
      const action = resolveOpenShiftClickAction({
        canEditShifts,
        canSeeAllOpenShifts,
        canVolunteer: handleClaimOpenShift != null,
        viewerEligible: openShift.viewerEligible,
      });
      if (action === "staff") {
        setStaffingOpenShift(openShift);
      } else if (action === "details") {
        setOpenShiftDetails(openShift);
      } else if (action === "volunteer") {
        handleClaimOpenShift?.(openShift);
      }
    },
    [canEditShifts, canSeeAllOpenShifts, handleClaimOpenShift],
  );

  const claimFromDay = useCallback(
    (openShiftId: string) => {
      const openShift = gridOpenShifts.find((item) => item.id === openShiftId);
      if (openShift) handleOpenShiftClick(openShift);
    },
    [gridOpenShifts, handleOpenShiftClick],
  );

  const findCoverageGapForCell = useCallback(
    (focusAreaId: number, cell: CoverageMatrixCell) =>
      visibleCoverageGaps.find(
        (gap) =>
          gap.focusAreaId === focusAreaId &&
          gap.requirementAssignmentDefinitionId === cell.preferredOpenAssignmentDefinitionId &&
          formatDateKey(gap.date) === cell.dateKey,
      ) ?? null,
    [visibleCoverageGaps],
  );

  const findCoverageOpenShift = useCallback(
    (focusAreaId: number, cell: CoverageMatrixCell) =>
      openShifts.find(
        (openShift) =>
          openShift.id ===
          `gap_${focusAreaId}_${cell.preferredOpenAssignmentDefinitionId}_${cell.dateKey}`,
      ) ?? null,
    [openShifts],
  );

  const getCoverageCellFill = useCallback(
    (focusAreaId: number, cell: CoverageMatrixCell): CoverageCellFill => {
      const gap = findCoverageGapForCell(focusAreaId, cell);
      if (!gap) return { canFill: false, pendingPickups: 0 };
      return {
        canFill: findCoverageOpenShift(focusAreaId, cell) !== null,
        pendingPickups: countPendingVolunteerRequestsForCoverageGap({
          gap,
          requests: shiftRequests.requests,
          actionableAssignmentIds: getActionableCoverageGapAssignmentIds(gap),
        }),
      };
    },
    [
      findCoverageGapForCell,
      findCoverageOpenShift,
      getActionableCoverageGapAssignmentIds,
      shiftRequests.requests,
    ],
  );

  // A deleted draft counts for nothing in coverage, so it reads as an empty day here too.
  const describeCoverageCell = useCallback(
    (row: CoverageMatrixRow, cell: CoverageMatrixCell): string[] => {
      const employeeName = new Map(scheduleEmployees.map((employee) => [employee.id, employee]));
      const focusAreaNames = new Map(focusAreas.map((area) => [area.id, area.name]));
      const draftDay = (employeeId: string, dateKey: string): CoverageDaySide => {
        const entry = shifts[`${employeeId}_${dateKey}`];
        if (!entry || entry.isDelete) return { assignmentIds: [], absenceTypeId: null };
        return { assignmentIds: entry.assignmentIds, absenceTypeId: entry.absenceTypeId ?? null };
      };
      const publishedDay = (employeeId: string, dateKey: string): CoverageDaySide => {
        const entry = shifts[`${employeeId}_${dateKey}`];
        return {
          assignmentIds: entry?.publishedAssignmentDefinitionIds ?? [],
          absenceTypeId: entry?.publishedAbsenceTypeId ?? null,
        };
      };
      return describeCoverageCellChanges({
        changes: cell.contributorChanges,
        viewerEmpId: currentEmpId,
        focusAreaId: row.focusAreaId,
        dateKey: cell.dateKey,
        dateKeys: availableSwapDates,
        personName: (employeeId) => {
          const employee = employeeName.get(employeeId);
          return employee ? getEmployeeDisplayName(employee) : null;
        },
        assignmentName: (assignmentId) =>
          assignmentNameMap.get(assignmentId) ??
          assignmentById.get(assignmentId)?.name ??
          "Unknown shift",
        assignmentFocusAreaId: (assignmentId) =>
          assignmentById.get(assignmentId)?.focusAreaId ?? null,
        focusAreaName: (focusAreaId) => focusAreaNames.get(focusAreaId) ?? null,
        absenceName: (absenceTypeId) =>
          absenceTypeObjectMap.get(absenceTypeId)?.name ?? "Unknown absence",
        draftDay,
        publishedDay,
        formatDate: (dateKey) => formatShortDate(parseLocalDateKey(dateKey)),
      });
    },
    [
      currentEmpId,
      absenceTypeObjectMap,
      assignmentById,
      assignmentNameMap,
      availableSwapDates,
      scheduleEmployees,
      focusAreas,
      shifts,
    ],
  );

  // Counted only while the Publish dialog is open, over the window it publishes.
  const publishCoverageChange = useMemo((): PublishCoverageChange | null => {
    if (!showPublishConfirm || !canEditShifts || !hasCoverageRules) return null;
    const windowDates = Array.from(
      iterateDateRange(publishStartDate, currentPublishWindow.endDate),
      ({ dateKey }) => parseLocalDateKey(dateKey),
    );
    const publishedDates = windowDates.filter((date) => publishedDateSet.has(formatDateKey(date)));
    const matrix = buildCoverageMatrix({
      draft: computeCoverageCategorySnapshots({
        ...coverageBase,
        dates: windowDates,
        assignmentIdsForKey: coverageAssignmentIdsForKey,
        coverageCreditForKey,
      }),
      published: computeCoverageCategorySnapshots({
        ...coverageBase,
        datedNeeds: publishedNeeds,
        dates: publishedDates,
        assignmentIdsForKey: coveragePublishedAssignmentIdsForKey,
        coverageCreditForKey: publishedCoverageCreditForKey,
      }),
      dates: windowDates,
      publishedDateKeys: publishedDateSet,
      isStarted: isCoverageSnapshotStarted,
    });
    return {
      opened: matrix.totals.opened,
      closed: matrix.totals.closed,
      partial: publishedDates.length < windowDates.length,
    };
  }, [
    publishedNeeds,
    coverageAssignmentIdsForKey,
    canEditShifts,
    coverageBase,
    coverageCreditForKey,
    hasCoverageRules,
    currentPublishWindow.endDate,
    publishStartDate,
    isCoverageSnapshotStarted,
    coveragePublishedAssignmentIdsForKey,
    publishedCoverageCreditForKey,
    publishedDateSet,
    showPublishConfirm,
  ]);
  const publishWorkLimitWords = useMemo(() => {
    const personById = new Map(employeeDirectory.map((employee) => [employee.id, employee]));
    return {
      personName: (employeeId: string) =>
        employeeId === currentEmpId ? "You" : (employeeNameById.get(employeeId) ?? "Someone"),
      personAvatar: (employeeId: string) => ({
        ...(personById.get(employeeId) ?? { id: employeeId }),
        fullName: employeeNameById.get(employeeId),
      }),
    };
  }, [currentEmpId, employeeDirectory, employeeNameById]);
  // Counted only while the Publish dialog is open, on the schedule as the publish leaves it.
  const publishWorkLimits = useMemo(() => {
    if (!showPublishConfirm || !canEditShifts) return [];
    const windowDateKeys = Array.from(
      iterateDateRange(publishStartDate, currentPublishWindow.endDate),
      ({ dateKey }) => dateKey,
    );
    return workLimitBreaksAfterPublish(
      {
        shifts,
        assignments: Array.from(assignmentById.values()),
        shiftCategories,
        timeZone: orgTimeZone,
      },
      windowDateKeys,
    );
  }, [
    showPublishConfirm,
    canEditShifts,
    publishStartDate,
    currentPublishWindow.endDate,
    shifts,
    assignmentById,
    shiftCategories,
    orgTimeZone,
  ]);
  const publishPoints = publishSummaryPoints({
    editorRows: publishEditorRows,
    activeEditors: publishActiveEditors,
    coverageGapCount: allCoverageGaps.length,
    coverageChange: publishCoverageChange,
    discardedPastChanges: pastDraftChanges,
  });

  const preferencesLoaded =
    shiftPreferencesQuery.data !== undefined && jobPreferencesQuery.data !== undefined;
  /** Everyone's preferences as saved now, whoever saved them. */
  const readPreferences = useCallback(
    async (orgId: string): Promise<StaffPreferences> => {
      const [shift, job] = await Promise.all([
        queryClient.fetchQuery({
          queryKey: queryKeys.recurringShifts.preferences(orgId),
          queryFn: () => fetchShiftPreferences(orgId),
          staleTime: 0,
        }),
        queryClient.fetchQuery({
          queryKey: queryKeys.recurringShifts.jobPreferences(orgId),
          queryFn: () => fetchJobPreferences(orgId),
          staleTime: 0,
        }),
      ]);
      return { shift: shiftPreferencesByPerson(shift), job: jobPreferencesByPerson(job) };
    },
    [queryClient],
  );
  // Editors only, while the panel is open: every suggestion is measured on a
  // copy of the schedule by the engine, so this reruns as the draft changes.
  const coverageSuggestionInput = useMemo(() => {
    if (!coverageMatrix || !canEditShifts) return null;
    const adapterInput = {
      matrix: coverageMatrix,
      coverage: coverageBase,
      publishedDatedNeeds: publishedNeeds,
      mentoredCredit:
        normalizeCoverageRuleConfig(org?.coverageRuleConfig).mentoredCoverageCreditPercent / 100,
      // Counted as the matrix counts; an Away person is planned only from their return date.
      shifts: coverageShifts,
      employees: scheduleEmployees,
      awayRanges,
      assignments: Array.from(assignmentById.values()),
      shiftCategories,
      jobs,
      orgRoles,
      requests: shiftRequests.requests,
      focusAreaNames: new Map(focusAreas.map((area) => [area.id, area.name])),
      assignmentNames: assignmentNameMap,
      absenceNames: new Map(allAbsenceTypes.map((type) => [type.id, type.name])),
      loadedDateKeys: availableSwapDates,
      preferences: shiftPreferences,
      jobPreferences,
      defaultShiftEnabled: org?.defaultShiftEnabled,
      hasStarted: startedNow(coverageClock),
    };
    const built = buildCoverageSuggestionInput(adapterInput);
    // Suggestions about the viewer's own shifts say "you".
    return { ...built, text: { ...built.text, viewerEmpId: currentEmpId }, adapterInput };
  }, [
    publishedNeeds,
    currentEmpId,
    coverageClock,
    startedNow,
    allAbsenceTypes,
    assignmentById,
    assignmentNameMap,
    availableSwapDates,
    shiftPreferences,
    jobPreferences,
    canEditShifts,
    awayRanges,
    coverageBase,
    coverageMatrix,
    coverageShifts,
    focusAreas,
    jobs,
    org?.coverageRuleConfig,
    org?.defaultShiftEnabled,
    orgRoles,
    scheduleEmployees,
    shiftCategories,
    shiftRequests.requests,
  ]);
  // The engine runs outside render (F-136): at once when the panel opens or
  // the period changes, else once edits and peer updates settle. Build, Apply
  // all and the counts read the current input; Apply checks the live draft.
  const coverageFixes = useSettledComputation(coverageSuggestionInput, findCoverageFixes, {
    delayMs: COVERAGE_FIXES_SETTLE_MS,
    runsAtOnce: coverageFixesNeedNow,
  });
  const coverageSuggestions = useMemo(
    () =>
      coverageSuggestionInput && coverageFixes
        ? { ...coverageSuggestionInput, ...coverageFixes }
        : null,
    [coverageSuggestionInput, coverageFixes],
  );

  // What was built and applied belongs to its period; another period shows its own.
  const coveragePeriodKey = coverageMatrix
    ? `${coverageMatrix.dateKeys[0]}..${coverageMatrix.dateKeys[coverageMatrix.dateKeys.length - 1]}`
    : "";
  // The same key from the dates on screen while the panel is closed, so a
  // build finished then still belongs to its period when the panel reopens.
  const coveragePeriodKeyRef = useRef(coveragePeriodKey);
  coveragePeriodKeyRef.current =
    coveragePeriodKey ||
    (dates.length > 0
      ? `${formatDateKey(dates[0])}..${formatDateKey(dates[dates.length - 1])}`
      : "");
  const [appliedSuggestions, setAppliedSuggestions] = useState<
    Array<
      AppliedCoverageSuggestion & {
        /** What each cell held before, and what was written, so Undo can tell a later edit. */
        before: SuggestionWrite[];
        writes: SuggestionWrite[];
        /** The period it was applied in; it shows only while that period is on screen. */
        periodKey: string;
      }
    >
  >([]);
  const [busySuggestionId, setBusySuggestionId] = useState<string | null>(null);
  const [pendingApproval, setPendingApproval] = useState<{
    suggestion: CoverageSuggestion;
    title: string;
    message: string;
    points: string[];
  } | null>(null);

  // Fill a spot's own builder, so a suggestion never writes what the dialog could not.
  const buildSuggestedAssignInput = useCallback(
    (suggestion: CoverageSuggestion): ScheduleCellInput | null => {
      const employee = scheduleEmployees.find(
        (candidate) => candidate.id === suggestion.employeeId,
      );
      if (!employee) return null;
      const { dateKey, focusAreaId, assignmentId } = suggestion.subject;
      const date = parseLocalDateKey(dateKey);
      const previousKey = formatDateKey(addDays(date, -1));
      const nextKey = formatDateKey(addDays(date, 1));
      const stateFor = (key: string) => staffingStateFromEntry(shifts[`${employee.id}_${key}`]);
      const isLoaded = (key: string) =>
        key >= loadedShiftWindow.start && key <= loadedShiftWindow.end;
      const [candidate] = buildOpenShiftStaffingCandidates({
        openShift: {
          id: `suggestion_${suggestion.id}`,
          source: "coverage_gap",
          date: dateKey,
          focusAreaId,
          assignmentIds: [assignmentId],
          eligibleAssignmentDefinitionIds: [assignmentId],
          assignmentLabel: "",
          customStartTime: null,
          customEndTime: null,
        },
        employees: [employee],
        scheduleByEmployeeId: new Map([[employee.id, stateFor(dateKey)]]),
        adjacentScheduleByEmployeeId: new Map([
          [employee.id, { previous: stateFor(previousKey), next: stateFor(nextKey) }],
        ]),
        adjacentDaysLoaded: { previous: isLoaded(previousKey), next: isLoaded(nextKey) },
        assignments,
        shiftCategories,
        jobs,
        orgRoles,
      });
      const option = candidate?.options.find((item) => item.assignmentIds[0] === assignmentId);
      if (!candidate || !option) return null;
      return buildStaffedOpenShiftInput({
        existingState: candidate.existingState,
        option,
        assignments,
        shiftCategories,
        jobs,
        orgRoles,
      });
    },
    [assignments, scheduleEmployees, jobs, loadedShiftWindow, orgRoles, shiftCategories, shifts],
  );

  const forgetUnsavedWrites = useCallback((appliedId: string, unsaved: ReadonlySet<string>) => {
    if (unsaved.size === 0) return;
    setAppliedSuggestions((current) =>
      current.flatMap((item) => {
        if (item.id !== appliedId) return [item];
        const saved = withoutUnsavedWrites(item, unsaved);
        return saved.writes.length > 0 ? [{ ...item, ...saved }] : [];
      }),
    );
  }, []);

  const applyCoverageSuggestion = useCallback(
    (suggestion: CoverageSuggestion) => {
      const view = coverageSuggestions?.items.find((item) => item.suggestion.id === suggestion.id);
      if (!view || suggestion.kind === "pattern") return;
      const lookups = coverageSuggestions!.text;
      if (suggestion.kind === "approvePickup") {
        const name = lookups.personName(suggestion.employeeId ?? "") ?? "Someone";
        const entry = shifts[`${suggestion.employeeId}_${suggestion.subject.dateKey}`];
        setPendingApproval({
          suggestion,
          title: `Approve ${name}'s pickup request?`,
          message: `They get the ${lookups.assignmentName(suggestion.subject.assignmentId)} on ${lookups.formatDate(
            suggestion.subject.dateKey,
          )} right away.`,
          points: [
            "Staff see the change without a publish.",
            "You can't undo the approval here.",
            ...(entry?.draftKind ? ["Any draft change they had for that day is replaced."] : []),
          ],
        });
        return;
      }

      const plan = planSuggestionWrites(suggestion, shiftsRef.current, buildSuggestedAssignInput);
      if (!plan) {
        toast.error("That person is no longer free for this shift.");
        return;
      }
      const { writes, before } = plan;
      setBusySuggestionId(suggestion.id);
      const saving = applyShiftWriteBatch(writes);
      setBusySuggestionId(null);
      if (!saving) {
        toast.error("Couldn't save that change, so nothing changed. Try again.");
        return;
      }
      const text = appliedSuggestionText(view.text.title);
      const appliedId = `${suggestion.id}@${Date.now()}`;
      setAppliedSuggestions((current) => [
        ...current,
        {
          id: appliedId,
          text,
          final: false,
          before,
          writes,
          periodKey: coveragePeriodKeyRef.current,
        },
      ]);
      void saving.then(({ unsaved }) => {
        forgetUnsavedWrites(appliedId, unsaved);
        if (unsaved.size === 0) toast.success(text);
      });
    },
    [
      applyShiftWriteBatch,
      buildSuggestedAssignInput,
      coverageSuggestions,
      forgetUnsavedWrites,
      shifts,
    ],
  );

  // Writes a planned batch as one bulk save, all or nothing on the grid until
  // the server answers, and records one Applied entry whose Undo covers it all.
  const applyCoveragePlan = useCallback(
    (
      plan: CoverageSuggestion[],
      text: string,
      id: string,
      /** Written first, such as recurring schedule fills into empty cells. */
      fixedWrites: SuggestionWrite[] = [],
      onProgress?: (settled: number, total: number) => void,
    ): { written: SuggestionWrite[]; saving: Promise<CellWriteBatchResult> } | null => {
      setBusySuggestionId(id);
      const before: SuggestionWrite[] = [];
      const written: SuggestionWrite[] = [];
      const fail = () => {
        setBusySuggestionId(null);
        toast.error("Couldn't save those changes, so nothing changed. Try again.");
        return null;
      };
      for (const write of fixedWrites) {
        const entry = shiftsRef.current[`${write.employeeId}_${write.dateKey}`];
        const previous = entry?.isDelete ? null : scheduleCellSnapshotToInput(entry?.effective);
        before.push({ ...write, input: previous });
        written.push(write);
      }
      for (const suggestion of plan) {
        const writes = planSuggestionWrites(
          suggestion,
          shiftsRef.current,
          buildSuggestedAssignInput,
        );
        if (!writes) return fail();
        before.push(...writes.before);
        written.push(...writes.writes);
      }
      const saving = applyShiftWriteBatch(written, { onProgress });
      if (!saving) return fail();
      setBusySuggestionId(null);
      const appliedId = `${id}@${Date.now()}`;
      setAppliedSuggestions((current) => [
        ...current,
        {
          id: appliedId,
          text,
          final: false,
          before,
          writes: written,
          periodKey: coveragePeriodKeyRef.current,
        },
      ]);
      void saving.then(({ unsaved }) => {
        forgetUnsavedWrites(appliedId, unsaved);
        if (unsaved.size === 0) toast.success(text);
      });
      return { written, saving };
    },
    [applyShiftWriteBatch, buildSuggestedAssignInput, forgetUnsavedWrites],
  );

  const planOptions = useCallback(
    (options: {
      dateKey?: string;
      rowKeys?: ReadonlySet<string>;
      baseOverrides?: CoverageDayOverride[];
      /** Published cells before the period, for rotating weekends and nights. */
      history?: ShiftMap;
      skippedRecurring?: CoverageSkippedRecurring[];
      /** 6 days in a week and in a row are allowed, never 7. */
      allowSixthDay?: boolean;
      /** A build: bring these people up to 5 days a week. */
      topUp?: Pick<CoverageTopUpRule, "employeeIds" | "target"> & {
        dayOffAbsenceTypeId: number | null;
      };
      /** A build: people the scheduler left out. */
      excludedEmployeeIds?: ReadonlySet<string>;
      /** A build: preferences read just now, in place of the page's. */
      staffPreferences?: StaffPreferences;
    }) => {
      if (!coverageSuggestions) return null;
      const { history, allowSixthDay, topUp, staffPreferences, ...planned } = options;
      const pageInput = {
        ...coverageSuggestions.adapterInput,
        ...(staffPreferences && {
          preferences: staffPreferences.shift,
          jobPreferences: staffPreferences.job,
        }),
      };
      // Planning never adds a second shift on a day already worked; only a scheduler does.
      const adapterInput = {
        ...pageInput,
        ...planningLimits(allowSixthDay),
        hasStarted: startedNow(Date.now()),
      };
      const ownAvailability = rememberedAvailability(adapterInput);
      const engine = {
        ...coverageSuggestions.engine,
        hasStarted: adapterInput.hasStarted,
        availability: ownAvailability,
        availabilityAfter: (changed: ReadonlyArray<CoverageDayOverride>) =>
          availabilityAfterChanges(pageInput, changed),
        workLimit: workLimitWith(adapterInput),
      };
      return {
        engine,
        options: {
          ...planned,
          availabilityWith: (planned: ReadonlyArray<CoverageDayOverride>) =>
            availabilityWithPlanned(adapterInput, planned, ownAvailability),
          overtime: {
            thresholdHours: WEEKLY_OVERTIME_HOURS,
            weekHours: weekHoursWithPlanned({ ...adapterInput, timeZone: orgTimeZone }),
          },
          fairness: {
            standing: fairnessStandingWithPlanned(
              { ...adapterInput, timeZone: orgTimeZone },
              adapterInput.matrix.dateKeys,
              history,
            ),
          },
          topUp: topUp && {
            employeeIds: topUp.employeeIds,
            target: topUp.target,
            weekDays: weekDaysWithPlanned(adapterInput, topUp.dayOffAbsenceTypeId),
          },
        },
      };
    },
    [coverageSuggestions, orgTimeZone, startedNow],
  );

  // A day's Apply all: the engine plans the fixes one at a time, counting
  // again after each.
  const applyAllCoverageSuggestions = useCallback(
    (dateKey: string) => {
      const planned = planOptions({ dateKey });
      if (!planned) return;
      const plan = planCoverageFixes(planned.engine, planned.options);
      if (plan.length === 0) {
        toast.error("Nothing here can be fixed in the draft.");
        return;
      }
      const fixes = plan.length === 1 ? "1 fix" : `${plan.length} fixes`;
      applyCoveragePlan(
        plan,
        `Applied ${fixes} for ${formatShortDate(parseLocalDateKey(dateKey))}`,
        "apply-all",
      );
    },
    [applyCoveragePlan, planOptions],
  );

  // Build: a preview is tied to the draft's counts it was planned from, so a
  // draft change that moves any count sends the section back to idle. The
  // suggestions object is rebuilt on every refresh, so its identity is not
  // enough; Build plans again anyway and catches a change counts miss.
  // The period and rows count too: another week with the same counts is not the same plan.
  const coverageCountsKey = useMemo(() => {
    const matrix = coverageSuggestions?.engine.matrix;
    if (!matrix) return "";
    return [
      matrix.dateKeys.join(),
      ...matrix.rows.map(
        (row) =>
          `${row.rowKey}:${row.cells
            .map((cell) => (cell ? `${cell.draft.actual}/${cell.draft.required}` : "-"))
            .join()}`,
      ),
    ].join("|");
  }, [coverageSuggestions]);
  const [buildPreview, setBuildPreview] = useState<{
    state: ScheduleBuildState;
    rowKeys: string[];
    plannedFrom: string;
  } | null>(null);
  // Off unless the scheduler turns it on before generating; never more than six in a row.
  const [allowSixthDay, setAllowSixthDay] = useState(false);
  // Who the scheduler leaves out of the next build; Apply or another period clears it.
  const [buildExclusions, setBuildExclusions] = useState<{
    periodKey: string;
    employeeIds: string[];
  } | null>(null);
  // The period on screen, kept while the panel is closed, unlike coveragePeriodKey.
  // From the publish window rather than `dates`, which is empty in Month view.
  const schedulePeriodKey = `${formatDateKey(currentPublishWindow.startDate)}..${formatDateKey(currentPublishWindow.endDate)}`;
  if (buildExclusions && buildExclusions.periodKey !== schedulePeriodKey) {
    setBuildExclusions(null);
  }
  const excludedFromBuild = useMemo(() => buildExclusions?.employeeIds ?? [], [buildExclusions]);
  // Everyone a build of these rows covers: all staff, or those in the focus areas shown.
  const employeesInBuildScope = useCallback(
    (rowKeys: string[]) => {
      if (!coverageMatrix) return [];
      const scopedAreas = new Set(
        coverageMatrix.rows
          .filter((row) => rowKeys.includes(row.rowKey))
          .map((row) => row.focusAreaId),
      );
      const allAreas = coverageMatrix.rows.every((row) => rowKeys.includes(row.rowKey));
      return scheduleEmployees.filter(
        (employee) => allAreas || employee.focusAreaIds.some((areaId) => scopedAreas.has(areaId)),
      );
    },
    [coverageMatrix, scheduleEmployees],
  );
  // What the last build did, kept until Done, a new preview or its Undo.
  const [buildReport, setBuildReport] = useState<{
    preview: CoverageBuildPreview;
    periodKey: string;
  } | null>(null);
  // Apply in progress, kept apart from the preview, which its own writes make stale.
  const [buildApplying, setBuildApplying] = useState<Extract<
    ScheduleBuildState,
    { status: "applying" }
  > | null>(null);
  const buildState: ScheduleBuildState = buildApplying
    ? buildApplying
    : buildPreview && buildPreview.plannedFrom === coverageCountsKey
      ? buildPreview.state
      : buildReport && buildReport.periodKey === coveragePeriodKey
        ? { status: "built", preview: buildReport.preview }
        : {
            status: "idle",
            built: appliedSuggestions.some(
              (entry) => entry.id.startsWith("build@") && entry.periodKey === coveragePeriodKey,
            ),
          };

  // A build plans from fresh recurring schedules: each empty cell one fills
  // in scope becomes a fixed draft day, converted exactly as a save would be,
  // and the fixes are planned on top of them.
  const planBuild = useCallback(
    async (
      rowKeys: string[],
      onProgress?: (progress: CoverageBuildProgress) => void,
      /** True once the build is no longer wanted; planning then stops at its next pause. */
      stopped: () => boolean = () => false,
    ) => {
      if (!org || !coverageMatrix) return null;
      const periodStart = parseLocalDateKey(coverageMatrix.dateKeys[0]);
      const [recurring, staffPreferences, history] = await Promise.all([
        fetchRecurringShifts(
          org.id,
          undefined,
          assignmentLabelMapRef.current,
          false,
          absenceTypeMapRef.current,
        ),
        // No build without these: an Only preference would be broken unseen.
        readPreferences(org.id),
        // Without the history a build still shares the period's work fairly.
        fetchShifts(
          org.id,
          canEditShiftsRef.current,
          assignmentLabelMapRef.current,
          absenceTypeMapRef.current,
          formatDateKey(addDays(periodStart, -FAIRNESS_HISTORY_DAYS)),
          formatDateKey(addDays(periodStart, -1)),
          segmentCompatibility,
        ).catch((): ShiftMap => ({})),
      ]);
      if (stopped()) throw new BuildStopped();
      const allAreas = coverageMatrix.rows.every((row) => rowKeys.includes(row.rowKey));
      const dateKeys = coverageMatrix.dateKeys;
      const scopedEmployeeIds = employeesInBuildScope(rowKeys).map((employee) => employee.id);
      // Someone left out while other focus areas were shown is not in this build.
      const excluded = new Set(excludedFromBuild.filter((id) => scopedEmployeeIds.includes(id)));
      // The people a build may give shifts or days off: active, and not left out.
      const buildableIds = scopedEmployeeIds.filter(
        (id) =>
          !excluded.has(id) &&
          employees.find((employee) => employee.id === id)?.status === "active",
      );
      const fills = planRecurringFills({
        recurringShifts: recurring,
        shifts: shiftsRef.current,
        startDate: parseLocalDateKey(dateKeys[0]),
        endDate: parseLocalDateKey(dateKeys[dateKeys.length - 1]),
        activeShiftIds: new Set(shiftCategories.map((shift) => shift.id)),
        activeJobIds: new Set(newWorkJobIds),
        activeAbsenceTypeIds: new Set(absenceTypes.map((type) => type.id)),
        employeeIds: allAreas ? undefined : new Set(scopedEmployeeIds),
        schedulableOn,
      });
      const fixedWrites: SuggestionWrite[] = [];
      const baseOverrides: CoverageDayOverride[] = [];
      // A recurring schedule never gives a shift that has begun, too many days, or an overlap.
      const limited = fitRecurringFills(fills, shiftsRef.current, {
        ...planningLimits(allowSixthDay),
        times: recurringFillTimes,
      });
      for (const fill of limited.kept) {
        const input: ScheduleCellInput = { ...fill.input, fromRecurring: true };
        const snapshot = resolveInputSnapshot(input);
        // A fill the page can't resolve would be a count Build can't write.
        if (snapshot.kind === "worked" && snapshot.assignmentIds.length === 0) continue;
        fixedWrites.push({ employeeId: fill.employeeId, dateKey: fill.dateKey, input });
        baseOverrides.push({
          employeeId: fill.employeeId,
          dateKey: fill.dateKey,
          side: "draft",
          day: {
            assignmentIds: snapshot.assignmentIds,
            mentoredAssignmentIds: snapshot.assignmentIds.filter(
              (_, index) => snapshot.segments[index]?.isMentored === true,
            ),
            absenceTypeId: snapshot.kind === "absence" ? (snapshot.absenceTypeId ?? null) : null,
            restOfDayAbsenceTypeId: snapshot.restOfDayAbsenceTypeId ?? null,
          },
        });
      }
      const dayOff = resolveDayOffAbsenceType(org.coverageRuleConfig, absenceTypes);
      const planned = planOptions({
        rowKeys: new Set(rowKeys),
        baseOverrides,
        history,
        skippedRecurring: limited.skipped,
        allowSixthDay,
        excludedEmployeeIds: excluded,
        staffPreferences,
        // Then everyone short of five days a week gets more, even where staffed. A
        // recurring schedule only gives the days it repeats; the build fills the rest.
        topUp: {
          employeeIds: buildableIds,
          target: () => MAX_DAYS_IN_A_WEEK,
          dayOffAbsenceTypeId: dayOff?.absenceType.id ?? null,
        },
      });
      if (!planned) return null;
      const slice = createTimeSlicer(BUILD_SLICE_MS);
      const preview = await previewCoverageBuildAsync(planned.engine, planned.options, {
        // Planning a period takes long enough to freeze the page in one go.
        pause: async () => {
          await slice();
          if (stopped()) throw new BuildStopped();
        },
        onProgress,
      });
      const plannedDays = [...baseOverrides, ...preview.fixes.flatMap((fix) => fix.overrides)];
      preview.workLimits = workLimitsInPlan(
        {
          shifts: shiftsRef.current,
          assignments: Array.from(assignmentById.values()),
          shiftCategories,
          timeZone: orgTimeZone,
        },
        plannedDays,
      );
      // Then everyone who works in the period gets the day off absence on each empty day.
      const sourcesKey = buildSourcesKey(recurring, staffPreferences);
      if (!dayOff) return { preview, fixedWrites, sourcesKey };
      const todayKey = todayKeyRef.current;
      const startedRecurring = new Set(
        limited.skipped
          .filter((day) => day.limit === "started")
          .map((day) => `${day.employeeId}|${day.dateKey}`),
      );
      const { writes: daysOff, blanks } = planDaysOff({
        shifts: shiftsRef.current,
        planned: plannedDays,
        employeeIds: buildableIds,
        dateKeys: dateKeys.filter((dateKey) => dateKey >= todayKey),
        absenceTypeId: dayOff.absenceType.id,
        todayKey,
        schedulableOn,
        // They may yet work a day with a request waiting, or already be at a shift left out.
        holdsBlank: (employeeId, dateKey) =>
          startedRecurring.has(`${employeeId}|${dateKey}`) ||
          hasOpenRequest(shiftRequests.requests, employeeId, dateKey),
      });
      const people = new Set([
        ...baseOverrides.map((day) => day.employeeId),
        ...preview.fixes.flatMap((fix) => (fix.employeeId ? [fix.employeeId] : [])),
        ...daysOff.map((day) => day.employeeId),
      ]);
      return {
        preview: {
          ...preview,
          people: people.size,
          daysOff: daysOff.map(({ employeeId, dateKey }) => ({ employeeId, dateKey })),
          blankDays: blanks,
        },
        fixedWrites: [...fixedWrites, ...daysOff],
        sourcesKey,
      };
    },
    [
      absenceTypes,
      assignmentById,
      coverageMatrix,
      employees,
      jobs,
      newWorkJobIds,
      org,
      orgTimeZone,
      allowSixthDay,
      employeesInBuildScope,
      excludedFromBuild,
      planOptions,
      readPreferences,
      recurringFillTimes,
      resolveInputSnapshot,
      schedulableOn,
      segmentCompatibility,
      shiftCategories,
      shiftRequests.requests,
    ],
  );

  const buildSkippedWords = useMemo(() => {
    const text = coverageSuggestions?.text;
    if (!text) return undefined;
    const personById = new Map(employeeDirectory.map((employee) => [employee.id, employee]));
    return {
      personAvatar: (employeeId: string) => ({
        ...(personById.get(employeeId) ?? { id: employeeId }),
        fullName: employeeNameById.get(employeeId),
      }),
      personName: (employeeId: string) =>
        employeeId === currentEmpId ? "You" : (text.personName(employeeId) ?? "Someone"),
      formatDate: text.formatDate,
      reason: (entry: CoverageRuledOut) => describeCoverageRuledOutReason(entry, text),
      rowLabel: (rowKey: string) => text.rowLabel(rowKey) ?? "A requirement",
      dayOffName:
        resolveDayOffAbsenceType(org?.coverageRuleConfig, absenceTypes)?.absenceType.name ?? null,
    };
  }, [
    absenceTypes,
    coverageSuggestions,
    currentEmpId,
    employeeDirectory,
    employeeNameById,
    org?.coverageRuleConfig,
  ]);

  // The plan behind the preview, which Apply reuses while nothing it read has changed.
  const previewPlanRef = useRef<{
    built: NonNullable<Awaited<ReturnType<typeof planBuild>>>;
    reads: unknown[];
  } | null>(null);
  // Everything a plan reads, by identity, except the matrix itself, which is
  // rebuilt each time the panel opens and is compared by its counts instead.
  // Closing and reopening the panel then keeps the plan for Apply.
  const planReads = useCallback(
    (rowKeys: string[]): unknown[] => [
      shiftsRef.current,
      todayKeyRef.current,
      // A shift that has begun since the preview can't be given any more.
      startedShiftsKey({
        now: Date.now(),
        timeZone: orgTimeZone,
        rangesByShift: coverageRangesByShift,
      }),
      coverageCountsKey,
      rowKeys.join(),
      allowSixthDay,
      excludedFromBuild.join(),
      coverageBase,
      orgTimeZone,
      org?.coverageRuleConfig,
      absenceTypes,
      employees,
      newWorkJobIds.join(),
      shiftCategories,
      segmentCompatibility,
      // The sources of the suggestion engine's input, which is rebuilt as new objects.
      coverageShifts,
      scheduleEmployees,
      awayRanges,
      assignmentById,
      jobs,
      orgRoles,
      shiftRequests.requests,
      focusAreas,
      assignmentNameMap,
      allAbsenceTypes,
      availableSwapDates,
      shiftPreferences,
      jobPreferences,
      org?.defaultShiftEnabled,
    ],
    [
      absenceTypes,
      allAbsenceTypes,
      allowSixthDay,
      assignmentById,
      assignmentNameMap,
      availableSwapDates,
      awayRanges,
      coverageBase,
      coverageCountsKey,
      coverageRangesByShift,
      coverageShifts,
      employees,
      excludedFromBuild,
      focusAreas,
      jobPreferences,
      jobs,
      newWorkJobIds,
      org?.coverageRuleConfig,
      org?.defaultShiftEnabled,
      orgRoles,
      orgTimeZone,
      scheduleEmployees,
      segmentCompatibility,
      shiftCategories,
      shiftPreferences,
      shiftRequests.requests,
    ],
  );
  // Each Generate gets a number; a Stop, Discard or newer Generate retires it.
  const buildRunRef = useRef(0);
  const stopBuild = useCallback(() => {
    buildRunRef.current += 1;
    setBuildPreview(null);
  }, []);

  const previewBuild = useCallback(
    (rowKeys: string[]) => {
      const plannedFrom = coverageCountsKey;
      const reads = planReads(rowKeys);
      const run = (buildRunRef.current += 1);
      const stopped = () => buildRunRef.current !== run;
      previewPlanRef.current = null;
      setBuildReport(null);
      setBuildPreview({ state: { status: "previewing", progress: null }, rowKeys, plannedFrom });
      // Every step reports, but the page draws a few times a second: each draw
      // renders the schedule page, which would cost more than the planning.
      let shownAt = 0;
      planBuild(
        rowKeys,
        (progress) => {
          const now = performance.now();
          if (now - shownAt < BUILD_PROGRESS_MS) return;
          shownAt = now;
          setBuildPreview((current) =>
            current?.state.status === "previewing" && current.plannedFrom === plannedFrom
              ? { ...current, state: { status: "previewing", progress } }
              : current,
          );
        },
        stopped,
      )
        .then((built) => {
          if (stopped()) return;
          previewPlanRef.current =
            built && shiftsRef.current === reads[0] ? { built, reads } : null;
          setBuildPreview(
            built
              ? { state: { status: "ready", preview: built.preview }, rowKeys, plannedFrom }
              : { state: { status: "failed" }, rowKeys, plannedFrom },
          );
          if (built && !showCoveragePanelRef.current) {
            const changes = buildChangeCount(built.preview);
            toast.success("Auto-build is ready to review", {
              id: "auto-build",
              description: `${changes === 1 ? "1 change" : `${changes} changes`}, not applied yet`,
              action: { label: "Review", onClick: () => setShowCoveragePanel(true) },
            });
          }
        })
        .catch((err: unknown) => {
          if (stopped() || err instanceof BuildStopped) return;
          Sentry.captureException(err);
          setBuildPreview({ state: { status: "failed" }, rowKeys, plannedFrom });
        });
    },
    [coverageCountsKey, planBuild, planReads],
  );

  const runBuild = useCallback(async () => {
    if (!buildPreview || buildState.status !== "ready") return;
    const shown = buildState.preview;
    const rowKeys = buildPreview.rowKeys;
    setBusySuggestionId("build");
    const checking = (progress: CoverageBuildProgress | null) =>
      setBuildApplying({
        status: "applying",
        preview: shown,
        checking: progress,
        saved: null,
        total: 0,
      });
    let built: Awaited<ReturnType<typeof planBuild>> = null;
    const planned = previewPlanRef.current;
    if (
      org &&
      planned &&
      planned.built.preview === shown &&
      sameReads(planned.reads, planReads(rowKeys))
    ) {
      // The page does not follow recurring schedules or preferences live, so
      // read them again to compare.
      const sourcesKey = await Promise.all([
        fetchRecurringShifts(
          org.id,
          undefined,
          assignmentLabelMapRef.current,
          false,
          absenceTypeMapRef.current,
        ),
        readPreferences(org.id),
      ]).then(
        ([recurring, staffPreferences]) => buildSourcesKey(recurring, staffPreferences),
        () => null,
      );
      if (sourcesKey === planned.built.sourcesKey) built = planned.built;
    }
    if (!built) {
      // Something changed since the preview, such as another scheduler's edit: plan again.
      checking(null);
      try {
        built = await planBuild(rowKeys, checking);
      } catch (err) {
        Sentry.captureException(err);
      }
    }
    if (!built) {
      setBuildApplying(null);
      setBusySuggestionId(null);
      toast.error("Couldn't build the schedule, so nothing changed. Try again.");
      return;
    }
    // Planned again at Build; if anything moved on, show what Build would do now.
    const signature = (preview: CoverageBuildPreview) =>
      JSON.stringify([
        preview.recurringPeople,
        preview.recurringSkipped,
        preview.fixes.map((fix) => fix.id),
        preview.daysOff,
      ]);
    if (signature(built.preview) !== signature(shown)) {
      setBuildApplying(null);
      setBusySuggestionId(null);
      setBuildPreview({
        state: { status: "ready", preview: built.preview },
        rowKeys,
        plannedFrom: coverageCountsKey,
      });
      toast.info("The schedule changed, so the result was updated. Check it and apply again.");
      return;
    }
    const total = built.fixedWrites.length + built.preview.fixes.length;
    const changes = total === 1 ? "1 change" : `${total} changes`;
    const applied = applyCoveragePlan(
      built.preview.fixes,
      `Auto-build: ${changes}`,
      "build",
      built.fixedWrites,
      (saved, total) =>
        setBuildApplying({
          status: "applying",
          preview: built.preview,
          checking: null,
          saved,
          total,
        }),
    );
    if (!applied) {
      setBuildApplying(null);
      return;
    }
    // The report waits until every batch has settled.
    setBusySuggestionId("build");
    const saved = await applied.saving;
    setBusySuggestionId(null);
    setBuildApplying(null);
    setBuildPreview(null);
    setBuildReport({ preview: built.preview, periodKey: coveragePeriodKeyRef.current });
    // The exclusions were for this build; the next one starts with nobody left out.
    setBuildExclusions(null);
    // A build with unsaved cells already has its own error toast with the counts.
    if (!showCoveragePanelRef.current && saved.unsaved.size === 0) {
      toast.success(`Auto-build applied ${changes}`, {
        id: "auto-build",
        action: { label: "See report", onClick: () => setShowCoveragePanel(true) },
      });
    }
  }, [applyCoveragePlan, buildPreview, buildState, coverageCountsKey, org, planBuild, planReads]);

  // With the panel closed, the toolbar says a build is still working or waits to be reviewed.
  const builderStatus: BuilderStatus | null = showCoveragePanel
    ? null
    : buildApplying
      ? {
          percent:
            buildApplying.saved == null
              ? null
              : buildApplying.total > 0
                ? (buildApplying.saved / buildApplying.total) * 100
                : 100,
        }
      : buildPreview?.state.status === "previewing"
        ? {
            percent:
              buildPreview.state.progress == null
                ? null
                : planningPercent(buildPreview.state.progress),
          }
        : buildPreview?.state.status === "ready"
          ? "ready"
          : null;

  const undoCoverageSuggestion = useCallback(
    (appliedId: string) => {
      const entry = appliedSuggestions.find((item) => item.id === appliedId);
      if (!entry || entry.final) return;
      // Only cells that still hold what was applied go back; a later edit stays.
      const { restore, kept } = planUndo(entry, shiftsRef.current);
      const saving = applyShiftWriteBatch(restore);
      if (!saving) {
        toast.error("Couldn't undo that, so nothing changed. Try again.");
        return;
      }
      setAppliedSuggestions((current) => current.filter((item) => item.id !== appliedId));
      if (appliedId.startsWith("build@")) setBuildReport(null);
      void saving.then(({ unsaved }) => {
        if (unsaved.size > 0) {
          // What couldn't be undone is still applied, so it keeps its Undo.
          setAppliedSuggestions((current) => [
            ...current,
            { ...entry, ...onlyUnsavedWrites(entry, unsaved) },
          ]);
          return;
        }
        toast.success(
          kept === 0
            ? `Undone: ${entry.text}`
            : `Undone, except ${kept === 1 ? "1 cell" : `${kept} cells`} changed since, which ${kept === 1 ? "keeps its" : "keep their"} change: ${entry.text}`,
        );
      });
    },
    [appliedSuggestions, applyShiftWriteBatch],
  );

  const confirmSuggestedApproval = useCallback(async () => {
    if (!pendingApproval?.suggestion.requestId) return;
    const { suggestion } = pendingApproval;
    setBusySuggestionId(suggestion.id);
    const approved = await shiftRequests.resolve(suggestion.requestId!, true);
    // An approval publishes on the server; reload so the grid and the panel
    // show it at once instead of waiting for a realtime message.
    if (approved) {
      try {
        await refetchScheduleDataRef.current();
      } catch (err) {
        Sentry.captureException(err);
      }
    }
    setBusySuggestionId(null);
    setPendingApproval(null);
    if (!approved) return;
    const view = coverageSuggestions?.items.find((item) => item.suggestion.id === suggestion.id);
    const text = appliedSuggestionText(view?.text.title ?? "Approved the pickup request");
    setAppliedSuggestions((current) => [
      ...current,
      {
        id: `${suggestion.id}@${Date.now()}`,
        text,
        final: true,
        before: [],
        writes: [],
        periodKey: coveragePeriodKeyRef.current,
      },
    ]);
    toast.success(text);
  }, [coverageSuggestions, pendingApproval, shiftRequests]);

  const fillCoverageCell = useCallback(
    (focusAreaId: number, cell: CoverageMatrixCell) => {
      const openShift = findCoverageOpenShift(focusAreaId, cell);
      if (openShift) handleOpenShiftClick(openShift);
    },
    [findCoverageOpenShift, handleOpenShiftClick],
  );

  // The run of whole-day absences the open cell sits in, read the way the
  // Week and 2 Weeks grid draws it (item 52).
  const panelAbsenceRun = useMemo(() => {
    if (!editPanel || !canEditShifts || spanWeeks === "month" || isMobile) return null;
    const dateKey = formatDateKey(editPanel.date);
    const week = [week1, week2].find((days) =>
      days.some((date) => formatDateKey(date) === dateKey),
    );
    if (!week) return null;
    const runs = buildRowAbsenceRuns(editPanel.empId, week, {
      shiftForKey,
      absenceTypeIdForKey,
      segmentsForKey,
      draftKindForKey,
      publishDiffForKey: publishDiffKindForKey,
      showPublishDiffOverlay: showPublishDiff,
      firstPublishedForKey,
      activeRequestForKey,
      hasAbsenceType: (absenceTypeId) => absenceTypeObjectMap.has(absenceTypeId),
    });
    const day = runs.days[week.findIndex((date) => formatDateKey(date) === dateKey)];
    if (!day) return null;
    // Past days are finished: only Correct this day changes them, so a run
    // that started before today removes only the days from today on.
    if (isPastDateKey(dateKey, todayKey)) return null;
    return {
      dateKeys: week
        .slice(day.start, day.start + day.length)
        .map((date) => formatDateKey(date))
        .filter((key) => !isPastDateKey(key, todayKey)),
    };
  }, [
    absenceTypeIdForKey,
    absenceTypeObjectMap,
    activeRequestForKey,
    canEditShifts,
    draftKindForKey,
    editPanel,
    firstPublishedForKey,
    isMobile,
    publishDiffKindForKey,
    segmentsForKey,
    shiftForKey,
    showPublishDiff,
    spanWeeks,
    todayKey,
    week1,
    week2,
  ]);

  // Removes a whole run as one batch, with one Undo that puts back the days
  // nobody has changed since.
  const removeAbsenceRun = useCallback(
    async (empId: string, runDateKeys: string[], absenceName: string) => {
      const dateKeys = runDateKeys.filter((key) => !isPastDateKey(key, todayKeyRef.current));
      const applied = planAbsenceRunRemoval(empId, dateKeys, shiftsRef.current);
      const updates = dateKeys
        .map((dateKey) => buildShiftDeleteUpdate(empId, dateKey))
        .filter((update): update is ShiftDeleteUpdate => update != null);
      const { deleted } = await applyShiftDeleteUpdates(updates, {
        broadcast: true,
        failureMessage: `Couldn't remove "${absenceName}". Try again.`,
      });
      if (deleted === 0) return;
      toast.success(`Removed ${deleted} ${deleted === 1 ? "day" : "days"} of "${absenceName}"`, {
        action: {
          label: "Undo",
          onClick: () => {
            const { restore, kept } = planUndo(applied, shiftsRef.current);
            if (!applyShiftWriteBatch(restore)) {
              toast.error("Couldn't undo that, so nothing changed. Try again.");
              return;
            }
            if (kept > 0) {
              toast.info(
                `${kept === 1 ? "1 day" : `${kept} days`} changed since ${kept === 1 ? "keeps its" : "keep their"} change.`,
              );
            }
          },
        },
      });
    },
    [applyShiftDeleteUpdates, applyShiftWriteBatch, buildShiftDeleteUpdate],
  );

  // Each day on screen as staff know it, for the brackets over the grid and
  // for which drafts have a published day to compare with (owner, 2026-12-13).
  const highlightSince = useMemo(() => {
    if (!showPublishDiff || highlightPublishHistory.length === 0) return null;
    return highlightPublishHistory.reduce(
      (oldest, entry) =>
        Date.parse(entry.publishedAt) < Date.parse(oldest) ? entry.publishedAt : oldest,
      highlightPublishHistory[0].publishedAt,
    );
  }, [highlightPublishHistory, showPublishDiff]);
  // Turning on Highlight changes, picking a publish or moving to another
  // period brings its first change into view (owner, 2026-12-15).
  const highlightChangesScrollKey = showPublishDiff
    ? `${highlightPublishHistory.map((entry) => entry.id).join(",")}@${formatDateKey(weekStart)}/${spanWeeks}`
    : undefined;
  const draftDays = useMemo(() => draftDateKeys(shifts, notes), [notes, shifts]);
  const gridPublishStates = useMemo(() => {
    const dates = spanWeeks === "month" ? [] : spanWeeks === 2 ? [...week1, ...week2] : week1;
    const first = dates[0];
    const last = dates.at(-1);
    if (!first || !last || publicationRangeState.status !== "loaded") {
      return { unpublishedDateKeys: [], runs: [] };
    }
    const dayOf = (date: Date): PublishStateDay => {
      const dateKey = formatDateKey(date);
      return {
        dateKey,
        status: dayPublishStatus(dateKey, publicationRangeState.ranges, highlightSince),
        hasDraft: draftDays.has(dateKey),
      };
    };
    const days = dates.map(dayOf);
    return {
      unpublishedDateKeys: days
        .filter((day) => day.status.state === "unpublished")
        .map((day) => day.dateKey),
      runs: buildPublishStateRuns(days, dayOf(addDays(first, -1)), dayOf(addDays(last, 1)), {
        timeZone: orgTimeZone,
        nameOf: actorNameOf,
      }),
    };
  }, [
    actorNameOf,
    draftDays,
    highlightSince,
    orgTimeZone,
    publicationRangeState,
    spanWeeks,
    week1,
    week2,
  ]);

  const scheduleGridModel = useMemo(
    () =>
      buildScheduleGridModel({
        filteredEmployees: filteredGridEmployees,
        allEmployees: scheduleEmployees,
        week1,
        week2,
        spanWeeks: spanWeeks === "month" ? 1 : spanWeeks,
        todayKey,
        timeZone: orgTimeZone,
        awayRanges,
        corrections,
        dayOffAbsenceTypeId:
          resolveDayOffAbsenceType(org?.coverageRuleConfig, absenceTypes)?.absenceType.id ?? null,
        focusAreas,
        departments,
        assignments,
        historicalAssignments: allAssignmentDefinitions,
        shiftCategories,
        jobs,
        indicatorTypes,
        certifications,
        orgRoles,
        useCompactRoleCertificationLabels: org?.useCompactRoleCertificationLabels ?? false,
        coverageRequirements,
        absenceTypeMap: absenceTypeObjectMap,
        cellEditors: editingCells,
        avatarColorByUserId,
        // The server sends a publisher only to a viewer the organization lets
        // see it (item 46f); everyone else reads the time alone.
        resolvePublisherName: actorNameOf,
        openShifts: sourcedOpenShifts,
        activeFocusArea,
        highlightEmpIds: searchMatchedEmployeeIds,
        highlightScrollKey: normalizedStaffSearch || undefined,
        changesScrollKey: highlightChangesScrollKey,
        isCellInteractive: canEditShifts || canEditNotes || !!currentEmpId,
        canDragShifts: canEditShifts,
        shiftDisplayMode: org?.shiftDisplayMode ?? "code",
        showShiftDetailHoverCards: org?.showShiftDetailHoverCards ?? true,
        showPublishDiffOverlay: showPublishDiff,
        unpublishedDateKeys: gridPublishStates.unpublishedDateKeys,
        publishStateRuns: gridPublishStates.runs,
        accessors: {
          shiftForKey,
          assignmentIdsForKey,
          segmentsForKey,
          publishedSegmentsForKey: getPublishedShiftSegments,
          getShiftStyle,
          noteMarksForKey,
          getCustomShiftTimes,
          getPublishedCustomShiftTimes,
          draftKindForKey,
          publishedLabelForKey,
          publishedAssignmentIdsForKey,
          publishedAbsenceTypeIdForKey,
          publishedCellStateForKey,
          restOfDayAbsenceTypeIdForKey,
          restOfDayAbsenceLayoutForKey,
          publishedRestOfDayAbsenceTypeIdForKey,
          publishDiffForKey: publishDiffKindForKey,
          publishedMetadataForKey,
          requestResultForShift,
          departedShiftsFor,
          firstPublishedForKey,
          createdByNameForKey,
          absenceTypeIdForKey,
          activeRequestForKey,
          canOpenCell,
        },
      }),
    [
      filteredGridEmployees,
      scheduleEmployees,
      week1,
      week2,
      spanWeeks,
      todayKey,
      awayRanges,
      corrections,
      org?.coverageRuleConfig,
      absenceTypes,
      focusAreas,
      departments,
      assignments,
      allAssignmentDefinitions,
      shiftCategories,
      jobs,
      indicatorTypes,
      certifications,
      orgRoles,
      coverageRequirements,
      absenceTypeObjectMap,
      editingCells,
      avatarColorByUserId,
      actorNameOf,
      sourcedOpenShifts,
      activeFocusArea,
      searchMatchedEmployeeIds,
      normalizedStaffSearch,
      highlightChangesScrollKey,
      canEditShifts,
      canEditNotes,
      currentEmpId,
      org?.shiftDisplayMode,
      showPublishDiff,
      gridPublishStates,
      shiftForKey,
      assignmentIdsForKey,
      segmentsForKey,
      getPublishedShiftSegments,
      getShiftStyle,
      noteMarksForKey,
      getCustomShiftTimes,
      getPublishedCustomShiftTimes,
      draftKindForKey,
      publishedLabelForKey,
      publishedAssignmentIdsForKey,
      publishedAbsenceTypeIdForKey,
      publishedCellStateForKey,
      restOfDayAbsenceTypeIdForKey,
      restOfDayAbsenceLayoutForKey,
      publishedRestOfDayAbsenceTypeIdForKey,
      publishDiffKindForKey,
      publishedMetadataForKey,
      requestResultForShift,
      departedShiftsFor,
      firstPublishedForKey,
      createdByNameForKey,
      absenceTypeIdForKey,
      activeRequestForKey,
      isScheduleEditor,
      canOpenCell,
    ],
  );

  const visibleBulkDeleteTargets = useMemo<BulkDeleteTarget[]>(() => {
    if (!canEditShifts || isMobile || spanWeeks === "month") return [];
    const targetsByKey = new Map<string, BulkDeleteTarget>();

    for (const department of scheduleGridModel.departments) {
      for (const section of department.sections) {
        for (const emp of section.employees) {
          for (const column of scheduleGridModel.columns) {
            const key = `${emp.id}_${column.dateKey}`;
            if (targetsByKey.has(key) || isPastDateKey(column.dateKey, todayKey)) continue;

            const entry = shifts[key];
            const hasEntry =
              entry &&
              !entry.isDelete &&
              (entry.assignmentIds.length > 0 ||
                entry.publishedAssignmentDefinitionIds?.length ||
                entry.absenceTypeId != null ||
                entry.publishedAbsenceTypeId != null);
            if (!entry || !hasEntry) continue;

            const date = new Date(`${column.dateKey}T00:00:00`);
            targetsByKey.set(key, {
              key,
              empId: emp.id,
              person: emp,
              dateKey: column.dateKey,
              date,
              empName: getEmployeeDisplayName(emp),
              shiftLabel: shiftForKey(emp.id, date) ?? entry.label ?? "Entry",
              isPublishedBacked:
                (entry.publishedAssignmentDefinitionIds?.length ?? 0) > 0 ||
                entry.publishedAbsenceTypeId != null,
            });
          }
        }
      }
    }

    return Array.from(targetsByKey.values()).sort((left, right) => {
      if (left.dateKey !== right.dateKey) {
        return left.dateKey.localeCompare(right.dateKey);
      }
      return left.empName.localeCompare(right.empName);
    });
  }, [
    canEditShifts,
    isMobile,
    editingCells,
    scheduleGridModel.columns,
    scheduleGridModel.departments,
    shiftForKey,
    shifts,
    spanWeeks,
    todayKey,
  ]);

  const visibleBulkDeleteTargetByKey = useMemo(
    () => new Map(visibleBulkDeleteTargets.map((target) => [target.key, target])),
    [visibleBulkDeleteTargets],
  );

  const visibleBulkDeleteCellKeys = useMemo(
    () => new Set(visibleBulkDeleteTargets.map((target) => target.key)),
    [visibleBulkDeleteTargets],
  );

  // Every cell the grid is currently drawing, deletable or not. Used to tell a
  // selection that scrolled out of view (keep it — the user paged away and will
  // page back) apart from one that stopped being removable while on screen
  // (drop it — someone locked or emptied the cell).
  const renderedCellKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const department of scheduleGridModel.departments) {
      for (const section of department.sections) {
        for (const emp of section.employees) {
          for (const column of scheduleGridModel.columns) {
            keys.add(`${emp.id}_${column.dateKey}`);
          }
        }
      }
    }
    return keys;
  }, [scheduleGridModel.columns, scheduleGridModel.departments]);

  const hasVisibleScheduleEntries = useMemo(() => {
    for (const department of scheduleGridModel.departments) {
      for (const section of department.sections) {
        for (const emp of section.employees) {
          for (const column of scheduleGridModel.columns) {
            const entry = shifts[`${emp.id}_${column.dateKey}`];
            if (
              entry &&
              !entry.isDelete &&
              (entry.assignmentIds.length > 0 ||
                entry.publishedAssignmentDefinitionIds?.length ||
                entry.absenceTypeId != null ||
                entry.publishedAbsenceTypeId != null)
            ) {
              return true;
            }
          }
        }
      }
    }
    return false;
  }, [scheduleGridModel.columns, scheduleGridModel.departments, shifts]);

  const printEmployees = useMemo(
    () => filterAndSortEmployees(scheduleEmployees, null, scheduleSortBy),
    [scheduleEmployees, scheduleSortBy],
  );
  const printNoticesFor = useCallback(
    (dateKeys: readonly string[]) =>
      printNotices({
        dateKeys,
        isEditor: isScheduleEditor,
        draftDays,
        publishedDays: publicationRangeState.status === "loaded" ? publishedDateSet : null,
        isPractice: org?.workspaceKind === "sandbox",
        isCurrent:
          !orgLoading &&
          !empLoading &&
          !scheduleLoading &&
          !scheduleOutOfDate &&
          dateKeys.every((key) => key >= shiftFetchStart && key <= shiftFetchEnd),
      }),
    [
      orgLoading,
      empLoading,
      scheduleLoading,
      scheduleOutOfDate,
      shiftFetchStart,
      shiftFetchEnd,
      isScheduleEditor,
      draftDays,
      publicationRangeState.status,
      publishedDateSet,
      org?.workspaceKind,
    ],
  );

  const showPublicationRangeErrorForViewer =
    !isScheduleEditor && publicationRangeState.status === "error" && !hasVisibleScheduleEntries;
  const hideGridForUnpublishedViewer =
    !isScheduleEditor &&
    publicationRangeState.status === "loaded" &&
    rawPublishedWindowState === "unpublished";
  const hideGridForPublicationState =
    hideGridForUnpublishedViewer || showPublicationRangeErrorForViewer;

  // A month has no grid rows, so what it can print comes from its own days, and
  // staff print nothing the page is hiding from them.
  const hasPrintableSchedule = useMemo(() => {
    if (hideGridForPublicationState) return false;
    return spanWeeks === "month" && !dayViewActive
      ? monthHasSchedule(shifts, scheduleEmployees, publishWindowDateRange)
      : undefined;
  }, [
    hideGridForPublicationState,
    spanWeeks,
    dayViewActive,
    shifts,
    scheduleEmployees,
    publishWindowDateRange,
  ]);
  const hideScheduleGrid = hideGridForPublicationState || scheduleLoadFailed;

  const bulkDeleteSelectedTargets = useMemo(
    () =>
      Array.from(bulkDeleteSelectedKeys)
        .map((key) => visibleBulkDeleteTargetByKey.get(key))
        .filter((target): target is BulkDeleteTarget => !!target)
        .sort((left, right) => {
          if (left.dateKey !== right.dateKey) {
            return left.dateKey.localeCompare(right.dateKey);
          }
          return left.empName.localeCompare(right.empName);
        }),
    [bulkDeleteSelectedKeys, visibleBulkDeleteTargetByKey],
  );

  // Selections kept from periods the user has paged away from. Only the visible
  // ones can be reviewed and removed, so the banner has to say so rather than
  // let the count quietly disagree with what Remove does.
  const offscreenBulkDeleteCount = bulkDeleteSelectedKeys.size - bulkDeleteSelectedTargets.length;

  useEffect(() => {
    if (!isBulkDeleteMode) return;
    setBulkDeleteSelectedKeys((prev) => {
      const next = new Set<string>();
      for (const key of prev) {
        // On screen and no longer removable: someone locked it or emptied it,
        // so the selection is genuinely stale. Off screen: the user just paged
        // away — silently emptying their selection for that is maddening.
        if (visibleBulkDeleteTargetByKey.has(key) || !renderedCellKeys.has(key)) next.add(key);
      }
      if (next.size === prev.size) return prev;
      return next;
    });
  }, [isBulkDeleteMode, visibleBulkDeleteTargetByKey, renderedCellKeys]);

  useEffect(() => {
    if (canEditShifts && !isSessionEnded && !isMobile && spanWeeks !== "month") return;
    setIsBulkDeleteMode(false);
    setShowBulkDeleteReview(false);
    setBulkDeleteSelectedKeys(new Set());
  }, [canEditShifts, isMobile, isSessionEnded, spanWeeks]);

  const handleToggleBulkDeleteMode = useCallback(() => {
    if (isSessionEnded) {
      setShowSessionEndedDialog(true);
      return;
    }
    setContextMenu(null);
    setPendingClearShift(null);
    setShowBulkDeleteReview(false);
    if (isBulkDeleteMode) {
      setIsBulkDeleteMode(false);
      setBulkDeleteSelectedKeys(new Set());
      return;
    }

    closeEditPanel();
    setBulkDeleteSelectedKeys(new Set());
    setIsBulkDeleteMode(true);
    // Bulk mode replaces the publish banner, which is where the overlay's
    // only toggle lives — leaving it on would strand it behind the swap.
    setShowPublishDiff(false);
  }, [closeEditPanel, isBulkDeleteMode, isSessionEnded]);

  const handleToggleBulkDeleteCell = useCallback((cellId: GridCellId) => {
    const key = `${cellId.empId}_${cellId.dateKey}`;
    setBulkDeleteSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  const handleSelectVisibleBulkDeleteEntries = useCallback(() => {
    setBulkDeleteSelectedKeys(new Set(visibleBulkDeleteCellKeys));
  }, [visibleBulkDeleteCellKeys]);

  const handleCancelBulkDeleteMode = useCallback(() => {
    setIsBulkDeleteMode(false);
    setShowBulkDeleteReview(false);
    setBulkDeleteSelectedKeys(new Set());
  }, []);

  // Escape leaves whichever grid-wide mode is on. Every one of these is hosted
  // by a banner that other UI can unmount, so the keyboard is the one exit that
  // can't be taken away. Modals stop the event before it reaches us, and the
  // state guards below keep us off any overlay that owns its own Escape.
  const canExitModeWithEscape =
    (showPublishDiff || isBulkDeleteMode) &&
    !editPanel &&
    !contextMenu &&
    !pendingClearShift &&
    !activeOperation &&
    !showBulkDeleteReview &&
    !showDiscardConfirm &&
    !showPublishConfirm &&
    !showAutoFillConfirm &&
    !showPublishHistory &&
    !showPrintOptions &&
    !activePrintConfig &&
    !showRequestBoard;

  const openPrintOptions = useCallback((trigger: HTMLElement | null) => {
    printTriggerRef.current = trigger;
    setShowPrintOptions(true);
  }, []);

  // Ctrl+P and Cmd+P open the print choices. With a panel open over the grid,
  // or from the browser's own menu, the schedule's pages print with the choices
  // on screen, or the last ones. The preview prints itself.
  const canPrintFromBrowser =
    !activePrintConfig && (hasPrintableSchedule ?? hasVisibleScheduleEntries);
  useEffect(() => {
    if (!canPrintFromBrowser) return;
    const handlePrintShortcut = (event: KeyboardEvent) => {
      if (!isPrintShortcut(event)) return;
      if (showPrintOptions) {
        event.preventDefault();
        return;
      }
      if (isPageCovered()) return;
      event.preventDefault();
      openPrintOptions(document.activeElement as HTMLElement | null);
    };
    document.addEventListener("keydown", handlePrintShortcut);
    return () => document.removeEventListener("keydown", handlePrintShortcut);
  }, [canPrintFromBrowser, showPrintOptions, openPrintOptions]);
  const printConfigNow = () =>
    startingPrintConfig({
      focusAreas: orderedFocusAreas,
      viewSpan: spanWeeks,
      viewStart: spanWeeks === "month" ? monthStart : weekStart,
      payPeriodStartDate: org?.payPeriodStartDate,
      todayKey,
      last: openPrintChoicesRef.current ?? lastPrintConfig,
      shiftDisplayMode: org?.shiftDisplayMode,
    });
  useBrowserPrint(canPrintFromBrowser, () => {
    if (!showPrintOptions) {
      printTriggerRef.current = document.activeElement as HTMLElement | null;
      // The preview would be left behind whatever is open, so it goes again.
      if (isPageCovered()) {
        window.addEventListener("afterprint", () => setActivePrintConfig(null), { once: true });
      }
    }
    setShowPrintOptions(false);
    setPrintingNow(true);
    setActivePrintConfig(printConfigNow());
  });

  useEffect(() => {
    if (!canExitModeWithEscape) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setShowPublishDiff(false);
      handleCancelBulkDeleteMode();
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [canExitModeWithEscape, handleCancelBulkDeleteMode]);

  const printView: PrintScheduleViewProps | null = activePrintConfig && {
    orgName: org?.name,
    config: activePrintConfig,
    printingNow: printingNow,
    employees: printEmployees,
    allEmployees: printEmployees,
    awayRanges: awayRanges,
    dayOffAbsenceTypeId: dayOffAbsenceTypeId,
    todayKey: todayKey,
    timeZone: orgTimeZone,
    noticesFor: printNoticesFor,
    onConfigChange: (config) => {
      setLastPrintConfig(config);
      setActivePrintConfig(config);
    },
    onBack: () => {
      setLastPrintConfig(activePrintConfig);
      setActivePrintConfig(null);
      setShowPrintOptions(true);
    },
    returnFocus: printTriggerRef,
    focusAreas: orderedFocusAreas,
    coverageRequirements: coverageRequirements,
    openShifts: gridOpenShifts,
    assignments: assignments,
    shiftCategories: shiftCategories,
    jobs: jobs,
    certifications: certifications,
    orgRoles: orgRoles,
    shiftForKey: shiftForKey,
    assignmentIdsForKey: assignmentIdsForKey,
    absenceTypeIdForKey: absenceTypeIdForKey,
    restOfDayAbsenceTypeIdForKey: restOfDayAbsenceTypeIdForKey,
    restOfDayAbsenceLayoutForKey: restOfDayAbsenceLayoutForKey,
    absenceTypeMap: absenceTypeObjectMap,
    getShiftStyle: getShiftStyle,
    getCustomShiftTimes: getCustomShiftTimes,
    segmentsForKey: segmentsForKey,
    onClose: () => setActivePrintConfig(null),
    focusAreaLabel: org?.focusAreaLabel,
    shiftDisplayMode: org?.shiftDisplayMode,
    noteMarksForKey: noteMarksForKey,
    indicatorTypes: indicatorTypes,
  };

  const handleConfirmBulkDelete = useCallback(async () => {
    if (bulkDeleteSelectedTargets.length === 0) {
      setShowBulkDeleteReview(false);
      return;
    }

    const updates = bulkDeleteSelectedTargets
      .map((target) => buildShiftDeleteUpdate(target.empId, target.dateKey))
      .filter((update): update is ShiftDeleteUpdate => !!update);

    if (updates.length === 0) {
      toast.info("No selected entries are still removable.");
      setShowBulkDeleteReview(false);
      setBulkDeleteSelectedKeys(new Set());
      return;
    }
    if (!guardActiveSession()) return;

    setIsBulkDeleting(true);
    try {
      const { deleted, failed } = await applyShiftDeleteUpdates(updates, {
        broadcast: true,
        failureMessage: "Couldn't remove one or more entries. Try again.",
      });

      if (failed > 0) {
        // applyShiftDeleteUpdates already said what went wrong. Stay in bulk
        // mode with the untouched cells still selected so the user can retry
        // exactly those, rather than being told everything worked.
        const failedKeys = new Set(updates.slice(deleted).map((update) => update.key));
        setBulkDeleteSelectedKeys(failedKeys);
        setShowBulkDeleteReview(false);
        if (deleted > 0) {
          toast.info(
            `Removed ${deleted} of ${updates.length}. The rest are still selected. Try again.`,
          );
        }
        return;
      }

      toast.success(`${deleted} selected entr${deleted === 1 ? "y" : "ies"} removed`);
      setShowBulkDeleteReview(false);
      setIsBulkDeleteMode(false);
      setBulkDeleteSelectedKeys(new Set());
    } finally {
      setIsBulkDeleting(false);
    }
  }, [
    applyShiftDeleteUpdates,
    buildShiftDeleteUpdate,
    bulkDeleteSelectedTargets,
    guardActiveSession,
  ]);

  const scheduleGridInteractionState = useMemo<ScheduleGridInteractionState>(() => {
    const editPanelSectionId =
      editPanel?.activeFocusAreaId ?? editPanel?.empFocusAreaIds[0] ?? null;
    const activeCellId =
      contextMenu?.cellId ??
      (editPanel && editPanelSectionId != null
        ? {
            empId: editPanel.empId,
            dateKey: formatDateKey(editPanel.date),
            sectionId: editPanelSectionId,
          }
        : null);

    return {
      activeCellId,
      contextMenuCellId: contextMenu?.cellId ?? null,
      hasClipboard: !!clipboard,
      copiedEntry: showsCopyFit && !isBulkDeleteMode ? clipboard : null,
      bulkDeleteMode: isBulkDeleteMode,
      bulkSelectedCellKeys: bulkDeleteSelectedKeys,
      bulkSelectableCellKeys: visibleBulkDeleteCellKeys,
    };
  }, [
    bulkDeleteSelectedKeys,
    clipboard,
    contextMenu,
    editPanel,
    isBulkDeleteMode,
    showsCopyFit,
    visibleBulkDeleteCellKeys,
  ]);

  const canTakeGridEntry = useCallback(
    (empId: string, payload: ScheduleCellInput) => !findQualificationGap(empId, payload),
    [findQualificationGap],
  );
  const describeGridDrop = useCallback<NonNullable<ScheduleGridHandlers["describeDrop"]>>(
    (cellId, payload) => {
      const found = findQualificationGap(cellId.empId, payload);
      if (found) return { blocked: true, lines: [qualificationGapHint(found.gap, found.words)] };
      const replaced = spellOutCellForKey(cellId.empId, getDateFromCellId(cellId), "");
      const preferences = editorPreferencesFor(cellId.empId);
      const outside =
        payload.kind === "worked" &&
        payload.segments.some(
          (segment) =>
            preferenceWarnings(preferences, segment, { shiftCategories, focusAreas, jobs }).length >
            0,
        );
      return {
        blocked: false,
        lines: [
          ...(replaced ? [`Replaces ${replaced}`] : []),
          ...(outside
            ? [`Outside ${preferences.isSelf ? "your" : `${preferences.firstName}'s`} preference`]
            : []),
        ],
      };
    },
    [
      findQualificationGap,
      spellOutCellForKey,
      getDateFromCellId,
      editorPreferencesFor,
      shiftCategories,
      focusAreas,
      jobs,
    ],
  );

  const scheduleGridHandlers = useMemo<ScheduleGridHandlers>(
    () => ({
      onActivateCell: isSessionEnded
        ? () => setShowSessionEndedDialog(true)
        : handleGridCellActivate,
      onOpenCellMenu: isSessionEnded || isBulkDeleteMode ? undefined : handleGridCellContextMenu,
      onMoveEntry: isSessionEnded || isBulkDeleteMode ? undefined : handleMoveGridEntry,
      canTakeEntry: canTakeGridEntry,
      describeDrop: describeGridDrop,
      onCopyCell: canEditShifts && !isBulkDeleteMode ? handleCopyGridCell : undefined,
      onPasteCell:
        canEditShifts && !isSessionEnded && !isBulkDeleteMode ? handlePasteGridCell : undefined,
      onClearCell:
        canEditShifts && !isSessionEnded && !isBulkDeleteMode
          ? (cellId) => handleClearShift(cellId.empId, getDateFromCellId(cellId))
          : undefined,
      onToggleBulkDeleteCell:
        isBulkDeleteMode && !isSessionEnded ? handleToggleBulkDeleteCell : undefined,
      onClaimOpenShift: isSessionEnded ? undefined : handleOpenShiftClick,
      onAddOpenShift:
        canEditShifts && !isSessionEnded && !isBulkDeleteMode ? startAddingOpenShifts : undefined,
    }),
    [
      handleGridCellActivate,
      handleGridCellContextMenu,
      handleMoveGridEntry,
      canTakeGridEntry,
      describeGridDrop,
      canEditShifts,
      isSessionEnded,
      isBulkDeleteMode,
      handleCopyGridCell,
      handlePasteGridCell,
      handleClearShift,
      getDateFromCellId,
      handleToggleBulkDeleteCell,
      handleOpenShiftClick,
      startAddingOpenShifts,
    ],
  );

  // ── Loading / error states ───────────────────────────────────────────────────

  const isLoading = orgLoading || empLoading || scheduleLoading;

  // The Home's Drop shift and Swap land here: open the viewer's own cell in
  // that request panel once everything it checks has loaded. A shift that can
  // no longer be requested just shows the day.
  useEffect(() => {
    if (!pendingShiftRequest || isLoading || shiftRequests.loading) return;
    setPendingShiftRequest(null);
    const emp = currentEmpId ? scheduleEmployees.find((e) => e.id === currentEmpId) : null;
    const date = parseLocalDateKey(pendingShiftRequest.date);
    if (!emp || !shiftRequestMenuStateFor(emp.id, date).canRequest) return;
    startEditSession({
      empId: emp.id,
      empName: getEmployeeDisplayName(emp),
      date,
      empFocusAreaIds: emp.focusAreaIds,
      empCertificationId: emp.certificationId,
      empRoleIds: emp.roleIds,
      activeFocusAreaId: emp.focusAreaIds[0] ?? null,
      requestMode: pendingShiftRequest.mode === "drop" ? "coverage" : "swap",
    });
  }, [
    currentEmpId,
    isLoading,
    pendingShiftRequest,
    scheduleEmployees,
    shiftRequestMenuStateFor,
    shiftRequests.loading,
    startEditSession,
  ]);
  // Settings that disagree with the staff and shifts loaded beside them reload
  // once, then show the recovery screen rather than an empty or "?" grid.
  const referencedAssignmentIds = useMemo(
    () => Object.values(shifts).flatMap((entry) => entry?.assignmentIds ?? []),
    [shifts],
  );
  const configGuardInput = useMemo(
    () =>
      isLoading || !org
        ? null
        : {
            employees,
            focusAreas,
            departments,
            assignments: allAssignmentDefinitions,
            referencedAssignmentIds,
            serverActiveStaffCount: activeEmployeeCount,
          },
    [
      isLoading,
      org,
      employees,
      focusAreas,
      departments,
      allAssignmentDefinitions,
      referencedAssignmentIds,
      activeEmployeeCount,
    ],
  );
  const configGuard = useOrganizationConfigGuard(configGuardInput);
  // The snapshot only carries shifts and notes, so it can only stand in for the
  // loading screen once the roster is here too — otherwise the grid would paint
  // with no rows and read as broken.
  const canPaintFromSnapshot = paintedFromSnapshot && employees.length > 0;
  const isChromeMounted = !isLoading || canPaintFromSnapshot;

  // The banners above the toolbar are conditional, so this block's height is
  // not a constant. Publish it the way AppShell publishes its own, so the grid's
  // date row knows where the sticky chrome ends and it can pin.
  useLayoutEffect(() => {
    const chrome = stickyChromeRef.current;
    const root = pageRootRef.current;
    if (!chrome || !root) return;

    const setChromeHeight = () => {
      root.style.setProperty(
        "--dg-schedule-chrome-height",
        `${chrome.getBoundingClientRect().height}px`,
      );
    };

    setChromeHeight();
    if (typeof ResizeObserver === "undefined") {
      return () => {
        root.style.removeProperty("--dg-schedule-chrome-height");
      };
    }
    const observer = new ResizeObserver(setChromeHeight);
    observer.observe(chrome);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--dg-schedule-chrome-height");
    };
  }, [isChromeMounted]);

  useGlideOnOffsetChange(stickyChromeRef, toolbarAreaRef, isChromeMounted);

  // Read by the loading screen if the wait runs long, never during render.
  const describeScheduleWait = () => ({
    orgLoading,
    employeesLoading: empLoading,
    scheduleLoading,
    permissionsLoading: permsLoading,
    hasOrg: Boolean(org),
    employeeCount: employees.length,
    attempt: scheduleLoadAttempt,
    pending: [...pendingScheduleLoadsRef.current],
  });

  const otherDraftPeriods = outOfWindowDraftsDismissed
    ? []
    : orderBannerPeriods(
        outOfWindowDraftGroups.map((group, index) => ({
          start: group.periodStart,
          key: group.periodKey,
          label: outOfWindowDraftGroupRanges[index],
          count: group.count,
          onSelect: () => {
            setDayViewDate(null);
            setWeekStart(group.periodStart);
          },
        })),
        weekStart,
      );
  const otherPublishPeriods = outOfWindowPublishesDismissed
    ? []
    : orderBannerPeriods(
        outOfWindowPublishGroups.map((group) => {
          const [sy, sm, sd] = group.startDate.split("-").map(Number);
          const startDate = new Date(sy, sm - 1, sd);
          const [ey, em, ed] = group.endDate.split("-").map(Number);
          const endDate = new Date(ey, em - 1, ed);
          return {
            start: startDate,
            key: group.key,
            label: `${formatDate(startDate)} - ${formatDate(endDate)}`,
            count: group.changeCount,
            // Snap to the current span's own period start. A
            // raw publish start (a month's 1st, say) drops a
            // 1-week grid onto an arbitrary weekday.
            onSelect: () => {
              setDayViewDate(null);
              setWeekStart(viewPeriodStartOf(startDate));
            },
          };
        }),
        weekStart,
      );
  const showDraftBanner = !isBulkDeleteMode && canEditShifts && hasUnpublishedChanges;
  const showPublishBanner =
    !isBulkDeleteMode && showInWindowPublishBanner && !publishBannerDismissed;

  if (orgLoading || (scheduleLoading && !org)) {
    return <ScheduleLoadingScreen describeWait={describeScheduleWait} />;
  }
  if (loadError && !org) {
    return (
      <OrganizationBootstrapRecovery
        automaticallyRetry={bootstrapRetryable}
        onRetry={retryOrganizationBootstrap}
      />
    );
  }
  if (configGuard.failed) {
    return <OrganizationBootstrapRecovery automaticallyRetry={false} onRetry={configGuard.retry} />;
  }

  return (
    <div
      ref={pageRootRef}
      style={{
        fontFamily: "var(--font-sans)",
        background: "var(--dg-color-bg)",
        minHeight: "calc(100dvh - var(--dg-app-shell-header-height))",
        color: "var(--dg-color-text-primary)",
      }}
    >
      {isLoading && !canPaintFromSnapshot && employees.length > 0 && (
        <ScheduleLoadingScreen describeWait={describeScheduleWait} />
      )}

      {(!isLoading || canPaintFromSnapshot) && (
        <>
          <div
            ref={stickyChromeRef}
            data-page-top=""
            className="no-print dg-content-arrive"
            style={{
              position: "sticky",
              top: "var(--dg-app-shell-header-height)",
              display: "flow-root",
              zIndex: 99,
              background: "var(--dg-color-bg)",
            }}
          >
            {isSessionEnded && (
              <div className="dg-draft-banner no-print" role="status">
                <BannerIcon tone="warning" icon="locked" />
                <strong>You're no longer editing in this tab</strong>
                <span>Unsaved changes here were lost.</span>
                <div className="dg-draft-banner-actions">
                  <Button
                    type="button"
                    className="dg-btn dg-btn-secondary dg-btn-sm"
                    onClick={() => window.location.reload()}
                  >
                    Reload to edit
                  </Button>
                </div>
              </div>
            )}
            {sameAccountSessions.length > 0 && !isSessionEnded && (
              <ScheduleSessionWarning
                sessionCount={sameAccountSessions.length}
                onEndOtherSessions={handleEndOtherScheduleSessions}
                onSignOutThisDevice={() => signOut({ scope: "local" })}
              />
            )}
            {isBulkDeleteMode && (
              <div className="dg-draft-banner no-print">
                <BannerIcon tone="danger" icon="delete" />
                <span style={{ fontWeight: 700 }}>Bulk delete</span>
                <span style={{ fontSize: "var(--dg-fs-caption)", marginLeft: 4 }}>
                  {`${bulkDeleteSelectedKeys.size} selected of ${visibleBulkDeleteTargets.length} removable visible entr${visibleBulkDeleteTargets.length === 1 ? "y" : "ies"}`}
                  {offscreenBulkDeleteCount > 0
                    ? ` (${offscreenBulkDeleteCount} in another period, not removed from here)`
                    : ""}
                </span>
                <div className="dg-draft-banner-actions">
                  {/* One place for both: the banner holds two buttons and Cancel. */}
                  {bulkDeleteSelectedKeys.size > 0 ? (
                    <Button
                      type="button"
                      className="dg-btn dg-btn-secondary dg-btn-sm"
                      onClick={() => setBulkDeleteSelectedKeys(new Set())}
                    >
                      Clear selection
                    </Button>
                  ) : (
                    <MaybeHint
                      content={
                        visibleBulkDeleteTargets.length === 0
                          ? "Nothing shown here can be removed"
                          : null
                      }
                      side="bottom"
                    >
                      <Button
                        type="button"
                        className="dg-btn dg-btn-secondary dg-btn-sm"
                        onClick={handleSelectVisibleBulkDeleteEntries}
                        disabled={visibleBulkDeleteTargets.length === 0}
                      >
                        Select all
                      </Button>
                    </MaybeHint>
                  )}
                  <MaybeHint
                    content={
                      bulkDeleteSelectedKeys.size === 0
                        ? "Select the shifts and absences to remove first"
                        : null
                    }
                    side="bottom"
                  >
                    <Button
                      type="button"
                      className="dg-btn dg-btn-danger dg-btn-sm"
                      onClick={() => setShowBulkDeleteReview(true)}
                      disabled={bulkDeleteSelectedKeys.size === 0}
                    >
                      Review removal
                    </Button>
                  </MaybeHint>
                  <Button
                    type="button"
                    className="dg-btn dg-btn-ghost dg-btn-sm"
                    onClick={handleCancelBulkDeleteMode}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
            {showDraftBanner && (
              <DraftBanner
                onPublish={() => setShowPublishConfirm(true)}
                onCancel={openDiscardConfirm}
                isPublishing={isPublishing}
                isCanceling={cancelingMode !== null}
                breakdown={bannerBreakdown}
                unpublishedNote={unpublishedBannerNote}
                otherPeriods={otherDraftPeriods}
                periodNoun={periodNoun}
                canPublish={canPublishSchedule}
                publishBlockedReason={
                  periodPassed
                    ? "Past days can't be published. Use Correct this day instead."
                    : publishBreakdown.totalChanges === 0
                      ? "Past days can't be published. Use Correct this day instead."
                      : null
                }
              />
            )}
            {!isBulkDeleteMode &&
              canEditShifts &&
              canPublishSchedule &&
              !periodPassed &&
              publishBreakdown.totalChanges > 0 &&
              org != null &&
              org.workspaceKind !== "sandbox" && <FirstDraftHint orgId={org.id} />}
            {!isBulkDeleteMode &&
              canEditShifts &&
              !showDraftBanner &&
              otherDraftPeriods.length > 0 && (
                <div className="dg-draft-banner no-print" data-tour="draft-banner-other-weeks">
                  <BannerIcon tone="warning" icon="draft" />
                  {/* Each button names its period and count; the title says
                      how many periods. Counted from the loaded dates only. */}
                  <span className="dg-draft-banner-title">
                    {otherPeriodsTitle("Drafts in", outOfWindowDraftGroups.length, periodNoun)}
                  </span>
                  <div className="dg-draft-banner-actions">
                    <BannerPeriodButtons
                      countNoun="draft"
                      buttonHint="Jump to this period to publish or discard its drafts"
                      periods={otherDraftPeriods}
                    />
                    <Hint
                      content={hint("Hide this banner for the rest of this session")}
                      side="bottom"
                    >
                      <BannerDismissButton onClick={dismissOutOfWindowDrafts} />
                    </Hint>
                  </div>
                </div>
              )}
            {!isBulkDeleteMode &&
              !showPublishBanner &&
              otherPublishPeriods.length > 0 &&
              (() => {
                return (
                  <div className="dg-draft-banner no-print">
                    <BannerIcon tone="info" icon="published" />
                    <span className="dg-draft-banner-title" style={{ fontWeight: 600 }}>
                      Recently published:
                    </span>
                    <span className="dg-draft-banner-text">
                      {describeOtherPeriodPublishes(
                        outOfWindowPublishGroups,
                        periodNoun,
                        seesOrgPublishChanges,
                      )}
                    </span>
                    <div className="dg-draft-banner-actions">
                      <BannerPeriodButtons
                        countNoun="change"
                        buttonHint="Jump to this period to view what changed"
                        periods={otherPublishPeriods}
                      />
                      <Hint
                        content={hint("Hide this banner for the rest of this session")}
                        side="bottom"
                      >
                        <BannerDismissButton onClick={dismissOutOfWindowPublishes} />
                      </Hint>
                    </div>
                  </div>
                );
              })()}
            {showPublishBanner &&
              (() => {
                // Approved requests are counted apart from publishes (57c).
                const inWindowPublishes = inWindowPublishHistory.filter(
                  (entry) => !entry.requestId,
                );
                const approvedRequestCount =
                  inWindowPublishHistory.length - inWindowPublishes.length;
                const approvedRequestsText = `${approvedRequestCount} request${
                  approvedRequestCount === 1 ? "" : "s"
                } approved`;
                // Staff are told when their own shifts last changed, not when
                // anyone's did.
                const latest =
                  (!seesOrgPublishChanges &&
                    inWindowPublishes.find((entry) =>
                      entry.changes.some((change) => change.empId === currentEmpId),
                    )) ||
                  inWindowPublishes[0];
                return (
                  <div className="dg-draft-banner no-print">
                    <BannerIcon tone="info" icon="published" />
                    <span style={{ fontWeight: 600 }}>
                      {latest
                        ? publishBannerHeadline({
                            latest,
                            countsEveryPublish: seesOrgPublishChanges,
                            publishCount: inWindowPublishes.length,
                            formatStamp: (iso) => formatPublishStamp(iso, orgTimeZone),
                            nameOf: actorNameOf,
                          })
                        : `${approvedRequestsText} since you last looked`}
                    </span>
                    {/* The counts are the key: each kind is named, counted
                        and colored once, and only the kinds this publish
                        actually contains appear at all. */}
                    {seesOrgPublishChanges ? (
                      <ChangeCountChips counts={publishChangeCounts} />
                    ) : (
                      <span>{ownPublishNotice}</span>
                    )}
                    {seesOrgPublishChanges && inWindowPublishes.length > 1 && (
                      <span style={{ marginLeft: 4 }}>
                        across {inWindowPublishes.length} publishes
                      </span>
                    )}
                    {latest && approvedRequestCount > 0 && (
                      <span style={{ marginLeft: 4 }}>and {approvedRequestsText}</span>
                    )}
                    <BannerPeriodMenu
                      periods={otherPublishPeriods}
                      countNoun="change"
                      periodNoun={periodNoun}
                    />
                    <div className="dg-draft-banner-actions">
                      {!canNavigatePublishHistory ? (
                        canHighlightPublishChanges && (
                          <Button
                            onClick={() => setShowPublishDiff((visible) => !visible)}
                            className={`dg-btn dg-btn-sm ${showPublishDiff ? "dg-btn-info" : "dg-btn-secondary"}`}
                          >
                            {showPublishDiff ? "Hide changes" : "Highlight changes"}
                          </Button>
                        )
                      ) : isMobile ? (
                        // Publish History's "Show on grid" reaches the overlay
                        // on a phone too, so the way back out has to live here
                        // rather than only on the wide layout.
                        showPublishDiff ? (
                          <Button
                            onClick={() => setShowPublishDiff(false)}
                            className="dg-btn dg-btn-info dg-btn-sm"
                          >
                            Hide changes
                          </Button>
                        ) : (
                          <span
                            style={{
                              fontSize: "var(--dg-fs-footnote)",
                              fontStyle: "italic",
                            }}
                          >
                            Use a larger screen to view details
                          </span>
                        )
                      ) : (
                        <>
                          {canHighlightPublishChanges && (
                            <Hint
                              content={hint("Highlight this publish's changes on the grid")}
                              side="bottom"
                            >
                              <Button
                                data-tour={showPublishDiff ? "hide-changes" : "highlight-changes"}
                                onClick={() => setShowPublishDiff((v) => !v)}
                                className={`dg-btn dg-btn-sm ${showPublishDiff ? "dg-btn-info" : "dg-btn-secondary"}`}
                              >
                                {showPublishDiff ? "Hide changes" : "Highlight changes"}
                              </Button>
                            </Hint>
                          )}
                          {/* The changes exist, this view just cannot paint
                              them. Say so instead of offering a control that
                              would do nothing. */}
                          {!publishDiffRenderable && publishChangeTotal > 0 && (
                            <span
                              style={{
                                fontSize: "var(--dg-fs-footnote)",
                                fontStyle: "italic",
                              }}
                            >
                              Switch to week view to highlight changes
                            </span>
                          )}
                          <Button
                            data-tour="publish-history"
                            onClick={() => setShowPublishHistory(true)}
                            className="dg-btn dg-btn-secondary dg-btn-sm"
                          >
                            Publish history
                          </Button>
                          <Hint
                            content={hint("Hide this banner until something new is published")}
                            side="bottom"
                          >
                            <BannerDismissButton
                              // Not async: the write is deliberately
                              // fire-and-forget and the banner goes away on the
                              // spot, so there is nothing to await and nothing
                              // to double-click.
                              onClick={() => {
                                if (org) {
                                  void updateScheduleLastViewed(org.id);
                                  lastViewedRef.current = new Date().toISOString();
                                }
                                setPublishHistory([]);
                                setShowPublishDiff(false);
                              }}
                            />
                          </Hint>
                        </>
                      )}
                    </div>
                  </div>
                );
              })()}
            <div
              ref={toolbarAreaRef}
              data-tour="schedule-toolbar"
              style={{
                // Horizontally on the canonical page gutter, shared with the
                // header logo and every other page (see globals.css).
                padding: "12px var(--dg-page-gutter) 0",
                borderBottom: "1px solid var(--dg-color-border)",
              }}
            >
              <Toolbar
                weekStart={weekStart}
                spanWeeks={spanWeeks}
                activeFocusArea={activeFocusArea}
                staffSearch={staffSearch}
                sortBy={scheduleSortBy}
                onSortByChange={handleSortByChange}
                focusAreas={focusAreas}
                onPrev={handlePrev}
                onNext={handleNext}
                onToday={handleToday}
                onSpanChange={handleSpanChange}
                showDayOption
                dayViewDate={dayViewActive ? dayViewDate : null}
                onFocusAreaChange={setActiveFocusArea}
                onStaffSearchChange={setStaffSearch}
                canApplyRecurringSchedule={
                  canEditShifts && canApplyRecurringSchedule && !dayViewActive
                }
                onApplyRecurring={handleAutoFillPreview}
                isApplyingRecurring={isApplyingRecurring}
                canImportPrevious={canEditShifts}
                onImportPrevious={
                  spanWeeks !== "month" && !dayViewActive ? handleImportPreviousPreview : undefined
                }
                isImportingPrevious={isImportingPrevious}
                onPrintOpen={openPrintOptions}
                csvExportOff={!featureFlags.csvExport}
                onExportCSV={
                  // /api/export already requires canEditShifts for a schedule
                  // export; this client-side one was handing the same roster to
                  // anyone with the page open.
                  canEditShifts &&
                  !dayViewActive &&
                  dates.length > 0 &&
                  filteredGridEmployees.length > 0
                    ? () =>
                        exportScheduleCSV(filteredGridEmployees, dates, scheduleCsvTextForKey, {
                          focusAreaColumn: capitalizeFirst(
                            pluralLabelNoun(
                              org?.focusAreaLabel || DEFAULT_ORGANIZATION_LABELS.focusArea,
                            ),
                          ),
                          focusAreaNameById,
                        })
                    : undefined
                }
                presenceSlot={
                  isScheduleEditor ? (
                    <PresenceAvatars
                      onlineUsers={onlineUsers}
                      profiles={presenceProfiles}
                      onRosterOpen={handlePresenceRosterOpen}
                      avatarColors={avatarColorByUserId}
                    />
                  ) : null
                }
                requestsBadgeCount={shiftRequests.badgeCount}
                onRequestsToggle={() => {
                  setRequestBoardTab(null);
                  setRequestBoardFocusId(null);
                  setShowRequestBoard((prev) => !prev);
                }}
                onCoverageToggle={
                  canViewCoveragePanel && !dayViewActive
                    ? () => setShowCoveragePanel((prev) => !prev)
                    : undefined
                }
                builderStatus={builderStatus}
                hideTwoWeek={shouldAutoUseOneWeek}
                onPublishHistory={canEditShifts ? () => setShowPublishHistory(true) : undefined}
                onBulkDeleteToggle={
                  canEditShifts &&
                  !isMobile &&
                  spanWeeks !== "month" &&
                  (!dayViewActive || isBulkDeleteMode)
                    ? handleToggleBulkDeleteMode
                    : undefined
                }
                isBulkDeleteMode={isBulkDeleteMode}
                hasData={employees.length > 0}
                hasVisibleGridRows={dates.length > 0 && filteredGridEmployees.length > 0}
                hasVisibleScheduleEntries={hasVisibleScheduleEntries}
                hasPrintableSchedule={hasPrintableSchedule}
                hasRemovableVisibleEntries={visibleBulkDeleteTargets.length > 0}
                periodPassed={periodPassed}
              />
              <div
                data-tour="schedule-timezone-clocks"
                style={{ padding: "2px 0 8px", justifyContent: "flex-end", display: "flex" }}
              >
                <TimeZoneClocks now={new Date(currentTimeTick)} orgTimezone={orgTimeZone} compact />
              </div>
            </div>
          </div>

          <div
            className="dg-content-arrive"
            style={{ padding: isMobile ? `8px ${PHONE_GRID_MARGIN}px` : `16px ${GRID_MARGIN}px` }}
          >
            {scheduleLoadFailed && (
              <EmptyState
                heading="Couldn't load the schedule"
                description="Check your connection and try again."
                action={
                  <Button
                    type="button"
                    className="dg-btn dg-btn-secondary"
                    onClick={retryScheduleLoad}
                  >
                    Try again
                  </Button>
                }
              />
            )}

            {showPublicationRangeErrorForViewer && !scheduleLoadFailed && (
              <EmptyState
                heading="Couldn't confirm this period's publication status"
                description="Check your connection and try loading the publication status again."
                action={
                  <Button
                    type="button"
                    className="dg-btn dg-btn-secondary"
                    onClick={() => refetchPublishedRanges()}
                  >
                    Try again
                  </Button>
                }
              />
            )}

            {hideGridForUnpublishedViewer && !scheduleLoadFailed && (
              <EmptyState
                heading="This period has not been published yet"
                description="Your schedule will appear here once your manager publishes it."
              />
            )}

            {dayViewActive && dayViewDate && !hideScheduleGrid && (
              <DayTimeline
                dateKey={formatDateKey(dayViewDate)}
                todayKey={todayKey}
                nowTick={currentTimeTick}
                timeZone={orgTimeZone}
                people={dayTimelinePeople}
                viewerEmployeeId={currentEmpId}
                shifts={shifts}
                focusAreas={dayTimelineFocusAreas}
                shiftCategories={shiftCategories}
                jobs={jobs}
                absenceTypes={allAbsenceTypes}
                openShifts={gridOpenShifts}
                certifications={certifications}
                indicatorTypes={indicatorTypes}
                noteMarksForKey={noteMarksForKey}
                canSeeDrafts={canEditShifts}
                activeRequestForKey={activeRequestForKey}
                requestResultForShift={requestResultForShift}
                awayRanges={awayRanges}
                dayOffAbsenceTypeId={dayOffAbsenceTypeId}
                compact={isMobile}
                showHoverCards={org?.showShiftDetailHoverCards ?? true}
                openShiftAdditions={openShiftAdditions}
                onAddOpenShifts={
                  canAddOpenShifts
                    ? (areaId) => startAddingOpenShifts(areaId, formatDateKey(dayViewDate))
                    : undefined
                }
                onRemoveOpenShift={
                  canAddOpenShifts
                    ? (target) => askToRemoveOpenShift(target, formatDateKey(dayViewDate))
                    : undefined
                }
                onClaimOpenShift={
                  isSessionEnded || !handleClaimOpenShift ? undefined : claimFromDay
                }
              />
            )}

            {addOpenShiftsTo ? (
              <AddOpenShiftsDialog
                areaName={
                  focusAreas.find((area) => area.id === addOpenShiftsTo.focusAreaId)?.name ?? ""
                }
                dateLabel={parseLocalDateKey(addOpenShiftsTo.dateKey).toLocaleDateString("en-US", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}
                options={openShiftOptionsFor(addOpenShiftsTo.focusAreaId, addOpenShiftsTo.dateKey)}
                staffSee={
                  org?.openShiftVisibility?.coverageGap === "hidden"
                    ? "never"
                    : publishedDateSet.has(addOpenShiftsTo.dateKey)
                      ? "now"
                      : "whenPublished"
                }
                onAdd={handleAddOpenShifts}
                onClose={() => setAddOpenShiftsTo(null)}
              />
            ) : null}

            {/* On a phone too: the grid scrolls sideways rather than becoming a list. */}
            {spanWeeks !== "month" && !dayViewActive && !hideScheduleGrid && (
              <div data-tour="schedule-grid">
                <ScheduleGrid
                  model={scheduleGridModel}
                  interactionState={scheduleGridInteractionState}
                  handlers={scheduleGridHandlers}
                  expectedWidth={openingGridWidth}
                />
              </div>
            )}

            {/* Context menu for copy/paste/requests */}
            {(() => {
              if (!contextMenu) return null;
              const contextMenuDate = getDateFromCellId(contextMenu.cellId);
              const cmKey = `${contextMenu.cellId.empId}_${contextMenu.cellId.dateKey}`;
              const cmShiftEntry = shifts[cmKey];
              const cmHasEntry = !!(
                cmShiftEntry &&
                (cmShiftEntry.assignmentIds.length > 0 || cmShiftEntry.absenceTypeId != null) &&
                !cmShiftEntry.isDelete
              );
              const cmRequestState = shiftRequestMenuStateFor(
                contextMenu.cellId.empId,
                contextMenuDate,
              );
              const cmActiveRequest = cmRequestState.hasActiveRequest
                ? dayRequestsFor(contextMenu.cellId.empId, contextMenuDate).viewable
                : null;
              // Only show the menu when at least one action is usable
              const hasEditActions = canEditShifts && (cmHasEntry || !!clipboard);
              const hasRequestItems =
                cmHasEntry && (cmRequestState.canRequest || cmRequestState.hasActiveRequest);
              if (!hasEditActions && !hasRequestItems) return null;
              return (
                <ShiftContextMenu
                  anchorEl={contextMenu.anchorEl}
                  hasShift={cmHasEntry}
                  hasClipboard={!!clipboard}
                  canEdit={canEditShifts}
                  canRequest={cmRequestState.canRequest}
                  hasActiveRequest={cmRequestState.hasActiveRequest}
                  onViewRequest={
                    cmActiveRequest ? () => openRequestOnBoard(cmActiveRequest.id) : undefined
                  }
                  onCopy={() => handleCopyGridCell(contextMenu.cellId)}
                  onPaste={() => handlePasteGridCell(contextMenu.cellId)}
                  onClear={() => handleClearShift(contextMenu.cellId.empId, contextMenuDate)}
                  onNeedCoverage={() => {
                    const emp = scheduleEmployees.find((e) => e.id === contextMenu.cellId.empId);
                    if (!emp) return;
                    const cellKey = `${emp.id}_${contextMenu.cellId.dateKey}`;
                    if (!guardActiveSession()) return;
                    announceEditingCell(cellKey);
                    startEditSession({
                      empId: emp.id,
                      empName: getEmployeeDisplayName(emp),
                      date: contextMenuDate,
                      empFocusAreaIds: emp.focusAreaIds,
                      empCertificationId: emp.certificationId,
                      empRoleIds: emp.roleIds,
                      activeFocusAreaId: contextMenu.cellId.sectionId,
                      requestMode: "coverage",
                    });
                  }}
                  onProposeSwap={() => {
                    const emp = scheduleEmployees.find((e) => e.id === contextMenu.cellId.empId);
                    if (!emp) return;
                    startEditSession({
                      empId: emp.id,
                      empName: getEmployeeDisplayName(emp),
                      date: contextMenuDate,
                      empFocusAreaIds: emp.focusAreaIds,
                      empCertificationId: emp.certificationId,
                      empRoleIds: emp.roleIds,
                      activeFocusAreaId: contextMenu.cellId.sectionId,
                      requestMode: "swap",
                    });
                  }}
                  onClose={() => setContextMenu(null)}
                />
              );
            })()}

            {pendingApproval && (
              <ConfirmDialog
                icon={CircleCheck}
                title={pendingApproval.title}
                message={pendingApproval.message}
                summary={{ points: pendingApproval.points }}
                confirmLabel="Approve"
                variant="info"
                isLoading={busySuggestionId === pendingApproval.suggestion.id}
                onConfirm={() => confirmSuggestedApproval()}
                onCancel={() => setPendingApproval(null)}
              />
            )}

            {/* Confirm dialog for context-menu shift removal */}
            {pendingClearShift && (
              <ConfirmDialog
                icon={Trash2}
                title={`Remove "${spellOutCellForKey(pendingClearShift.empId, pendingClearShift.date, pendingClearShift.shiftLabel)}" on ${formatDate(pendingClearShift.date)}?`}
                confirmLabel="Remove"
                variant="danger"
                onConfirm={() => {
                  if (setShift(pendingClearShift.empId, pendingClearShift.date, null)) {
                    setPendingClearShift(null);
                  }
                }}
                onCancel={() => setPendingClearShift(null)}
              />
            )}

            {showBulkDeleteReview && (
              <ConfirmDialog
                icon={Trash2}
                title={`Remove ${bulkDeleteSelectedTargets.length} selected entr${
                  bulkDeleteSelectedTargets.length === 1 ? "y" : "ies"
                }?`}
                message={<BulkDeleteReviewContent targets={bulkDeleteSelectedTargets} />}
                confirmLabel="Remove"
                cancelLabel="Back"
                variant="danger"
                maxWidth={620}
                wrapActions
                isLoading={isBulkDeleting}
                confirmDisabled={bulkDeleteSelectedTargets.length === 0}
                onConfirm={() => handleConfirmBulkDelete()}
                onCancel={() => setShowBulkDeleteReview(false)}
              />
            )}

            {/* Confirm dialog for claiming / volunteering for an open shift */}
            {staffingOpenShift && canEditShifts && (
              <OpenShiftStaffingModal
                assignmentLabel={
                  staffingOpenShift.assignmentFullName ??
                  spellOutAssignment(staffingOpenShift.assignmentIds[0]) ??
                  staffingOpenShift.assignmentLabel
                }
                assignmentLabelById={staffingAssignmentLabelById}
                absenceTypeLabelById={staffingAbsenceLabelById}
                candidates={staffingCandidates}
                dateLabel={parseLocalDateKey(staffingOpenShift.date).toLocaleDateString(undefined, {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}
                needed={staffingOpenShift.needed ?? 1}
                source={openShiftSourceText(
                  staffingOpenShift,
                  openShiftAdditions?.get(staffingOpenShift.id) ?? 0,
                )}
                currentEmployeeId={currentEmpId}
                onAssign={handleStaffOpenShift}
                onRemove={
                  staffingRemovalTarget
                    ? () => askToRemoveOpenShift(staffingRemovalTarget, staffingOpenShift.date)
                    : undefined
                }
                onClose={() => setStaffingOpenShift(null)}
              />
            )}
            {pendingOpenShiftRemoval ? (
              <ConfirmDialog
                icon={Trash2}
                title={
                  pendingOpenShiftRemoval.added > 1
                    ? `Remove one of the ${pendingOpenShiftRemoval.added} added open shifts?`
                    : pendingOpenShiftRemoval.open > 1
                      ? "Remove the added open shift?"
                      : "Remove this open shift?"
                }
                message="Staff stop seeing it right away."
                confirmLabel="Remove"
                variant="danger"
                isLoading={removingOpenShift}
                onConfirm={() => confirmRemoveOpenShift()}
                onCancel={() => setPendingOpenShiftRemoval(null)}
              />
            ) : null}
            {coverageGapSelection && currentEmpId && (
              <Modal
                title="Choose a shift and job"
                onClose={() => setCoverageGapSelection(null)}
                footer={
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                    <Button
                      type="button"
                      className="dg-btn dg-btn-secondary"
                      onClick={() => setCoverageGapSelection(null)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      className="dg-btn dg-btn-primary"
                      onClick={() => {
                        const selectedAssignmentDefinition =
                          coverageGapSelection.qualifiedAssignmentDefinitions.find(
                            (assignment) =>
                              assignment.id === coverageGapSelection.selectedAssignmentDefinitionId,
                          );
                        if (!selectedAssignmentDefinition) return;
                        const dateObj = new Date(coverageGapSelection.openShift.date + "T00:00:00");
                        const selectedRange = getOpenShiftTimeRanges(
                          [selectedAssignmentDefinition.id],
                          null,
                          null,
                        )[0];
                        if (
                          hasOpenShiftConflict(
                            [selectedAssignmentDefinition.id],
                            dateObj,
                            selectedRange?.start ?? null,
                            selectedRange?.end ?? null,
                          )
                        ) {
                          toast.error("You already have a shift during that time.");
                          return;
                        }
                        const volunteerInput = buildOpenShiftInput({
                          shiftIds: [
                            selectedAssignmentDefinition.shiftId ??
                              selectedAssignmentDefinition.categoryId ??
                              null,
                          ],
                          jobIds:
                            selectedAssignmentDefinition.jobId != null
                              ? [selectedAssignmentDefinition.jobId]
                              : [],
                          customStartTime: null,
                          customEndTime: null,
                        });
                        if (!volunteerInput) {
                          toast.error("That open shift is no longer available.");
                          return;
                        }
                        setCoverageGapSelection(null);
                        setPendingCoverageGapVolunteer({
                          assignmentLabel:
                            spellOutAssignment(selectedAssignmentDefinition.id) ??
                            coverageGapSelection.openShift.assignmentFullName ??
                            selectedAssignmentDefinition.label ??
                            coverageGapSelection.openShift.assignmentLabel,
                          date: coverageGapSelection.openShift.date,
                          focusAreaId: coverageGapSelection.openShift.focusAreaId,
                          input: volunteerInput,
                        });
                      }}
                    >
                      Continue
                    </Button>
                  </div>
                }
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <div
                    style={{
                      fontSize: "var(--dg-fs-body-sm)",
                      color: "var(--dg-color-text-secondary)",
                      lineHeight: 1.5,
                    }}
                  >
                    <strong>
                      {coverageGapSelection.openShift.assignmentFullName ??
                        coverageGapSelection.openShift.ruleLabel ??
                        coverageGapSelection.openShift.assignmentLabel}
                    </strong>{" "}
                    on <strong>{longDayLabel(coverageGapSelection.openShift.date)}</strong> needs
                    someone. You qualify for more than one.
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <span
                      style={{
                        fontSize: "var(--dg-fs-footnote)",
                        fontWeight: 600,
                        color: "var(--dg-color-text-muted)",
                      }}
                    >
                      Shift and job
                    </span>
                    <CustomSelect
                      value={String(coverageGapSelection.selectedAssignmentDefinitionId)}
                      options={coverageGapSelection.qualifiedAssignmentDefinitions.map(
                        (assignment) => ({
                          value: String(assignment.id),
                          label:
                            spellOutAssignment(assignment.id) ??
                            assignmentLabelMap.get(assignment.id) ??
                            (assignment.name || assignment.label),
                        }),
                      )}
                      onChange={(value) =>
                        setCoverageGapSelection((current) =>
                          current
                            ? { ...current, selectedAssignmentDefinitionId: Number(value) }
                            : current,
                        )
                      }
                      style={{ width: "100%" }}
                      fontSize="var(--dg-fs-caption)"
                    />
                  </div>
                </div>
              </Modal>
            )}
            {pendingCoverageGapVolunteer && currentEmpId && (
              <ConfirmDialog
                icon={CalendarPlus}
                confirmLabel="Claim"
                confirmTourTarget="request-confirm"
                isLoading={isCoverageGapVolunteerPending}
                // The volunteer posts a coverage gap's request themselves.
                message={`${longDayLabel(pendingCoverageGapVolunteer.date)}. ${describeClaimApproval(
                  {
                    viewerCanApprove: canApproveShiftRequests,
                    posterApprovalCounts: false,
                    impersonating: isImpersonating,
                    approvalRequired: org?.requestsNeedApproval,
                  },
                )}`}
                title={`Claim ${pendingCoverageGapVolunteer.assignmentLabel}?`}
                variant="info"
                onCancel={() => {
                  if (!isCoverageGapVolunteerPending) {
                    setPendingCoverageGapVolunteer(null);
                  }
                }}
                // Async so the dialog's latch holds for the whole request:
                // returning the promise is what blocks a second confirm, which
                // the old `isCoverageGapVolunteerPending` check could not do
                // (both clicks read it before React re-rendered).
                onConfirm={async () => {
                  const pendingVolunteer = pendingCoverageGapVolunteer;
                  setIsCoverageGapVolunteerPending(true);
                  try {
                    const completed = await shiftRequests.volunteer(
                      currentEmpId,
                      pendingVolunteer.date,
                      pendingVolunteer.input,
                      pendingVolunteer.focusAreaId,
                    );
                    if (completed) {
                      setPendingCoverageGapVolunteer(null);
                    }
                  } finally {
                    setIsCoverageGapVolunteerPending(false);
                  }
                }}
              />
            )}
            {pendingClaimShift && currentEmpId && (
              <ConfirmDialog
                icon={CalendarPlus}
                title={`Claim ${
                  spellOutAssignment(pendingClaimShift.assignmentIds[0]) ??
                  pendingClaimShift.assignmentLabel
                }?`}
                // Grid open shifts are call-off vacancies and coverage gaps,
                // where only the claimer's approval counts.
                message={`${longDayLabel(pendingClaimShift.date)}. ${pendingClaimShift.calledOffBy ? "This shift was called off. " : ""}${describeClaimApproval(
                  {
                    viewerCanApprove: canApproveShiftRequests,
                    posterApprovalCounts: false,
                    impersonating: isImpersonating,
                    approvalRequired: org?.requestsNeedApproval,
                  },
                )}`}
                confirmLabel="Claim"
                confirmTourTarget="request-confirm"
                variant="info"
                isLoading={isClaimShiftPending}
                // Async so the dialog's latch holds for the whole request:
                // returning the promise is what blocks a second confirm, which
                // the old `isClaimShiftPending` check could not do (both clicks
                // read it before React re-rendered).
                onConfirm={async () => {
                  const os = pendingClaimShift;
                  setIsClaimShiftPending(true);
                  try {
                    let completed = false;
                    if (os.source === "calloff" && os.requestId) {
                      completed = await shiftRequests.claim(os.requestId, currentEmpId);
                    } else if (os.source === "coverage_gap") {
                      const volunteerInput = buildOpenShiftInput({
                        segments:
                          os.segments?.map((segment, index) => ({
                            shiftId: segment.shiftId ?? null,
                            jobId: segment.jobId,
                            position: index,
                            isMentored: segment.isMentored ?? false,
                          })) ?? [],
                        shiftIds: os.shiftIds,
                        jobIds: os.jobIds,
                        customStartTime: os.customStartTime,
                        customEndTime: os.customEndTime,
                      });
                      if (!volunteerInput) {
                        toast.error("That open shift is no longer available.");
                        setPendingClaimShift(null);
                        return;
                      }
                      completed = await shiftRequests.volunteer(
                        currentEmpId,
                        os.date,
                        volunteerInput,
                        os.focusAreaId,
                      );
                    }

                    if (completed) {
                      setPendingClaimShift(null);
                    }
                  } finally {
                    setIsClaimShiftPending(false);
                  }
                }}
                onCancel={() => {
                  if (!isClaimShiftPending) {
                    setPendingClaimShift(null);
                  }
                }}
              />
            )}

            {/* Read-only info view for scheduler/admin viewers who see every
                open shift but aren't personally eligible to claim this one. */}
            {openShiftDetails && (
              <Modal title="Open Shift Details" onClose={() => setOpenShiftDetails(null)}>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div>
                    <strong>
                      {spellOutAssignment(openShiftDetails.assignmentIds[0]) ??
                        openShiftDetails.assignmentLabel}
                    </strong>{" "}
                    on <strong>{longDayLabel(openShiftDetails.date)}</strong>
                  </div>
                  {openShiftDetails.calledOffBy && (
                    <div>Called off by {openShiftDetails.calledOffBy}</div>
                  )}
                  {openShiftDetails.claimedBy ? (
                    <div>Claimed by {openShiftDetails.claimedBy}, awaiting approval</div>
                  ) : (
                    <>
                      <div>{openShiftDetails.needed ?? 1} needed</div>
                      <div style={{ color: "var(--dg-color-text-muted)" }}>
                        {openShiftDetailsNote}
                      </div>
                    </>
                  )}
                </div>
              </Modal>
            )}

            {/* Confirm dialog for pasting over an existing shift */}
            {pendingPasteOver && (
              <ConfirmDialog
                icon={Replace}
                title={`Replace "${spellOutCellForKey(pendingPasteOver.empId, pendingPasteOver.date, pendingPasteOver.existingLabel)}" with "${spellOutInput(pendingPasteOver.pasteEntry)}"?`}
                confirmLabel="Replace"
                variant="warning"
                onConfirm={() => {
                  const saving = setShift(
                    pendingPasteOver.empId,
                    pendingPasteOver.date,
                    pendingPasteOver.pasteEntry,
                    { replacesShift: true },
                  );
                  if (!saving) return;
                  setPendingPasteOver(null);
                  void saving.then((saved) => {
                    if (!saved) return;
                    confirmPlacement(
                      pendingPasteOver.empId,
                      formatDateKey(pendingPasteOver.date),
                      pendingPasteOver.pasteEntry,
                      "Entry pasted",
                    );
                  });
                }}
                onCancel={() => setPendingPasteOver(null)}
              />
            )}

            {spanWeeks === "month" && !hideScheduleGrid && (
              <MonthView
                monthStart={monthStart}
                filteredEmployees={filteredGridEmployees}
                shiftForKey={shiftForKey}
                assignmentIdsForKey={assignmentIdsForKey}
                absenceForKey={monthAbsenceForKey}
                getShiftStyle={getShiftStyle}
                todayKey={todayKey}
                focusAreas={orderedFocusAreas}
                assignments={assignments}
                shiftCategories={shiftCategories}
                activeFocusArea={activeFocusArea}
                draftKindForKey={draftKindForKey}
                shiftDisplayMode={org?.shiftDisplayMode}
                highlightEmpIds={searchMatchedEmployeeIds}
                highlightScrollKey={normalizedStaffSearch || undefined}
                noteMarksForKey={noteMarksForKey}
                indicatorTypes={indicatorTypes}
                openShifts={openShifts}
                coverage={monthCoverage}
                requestForKey={monthRequestForKey}
                jobSeniority={monthJobSeniority}
                onOpenWeek={handleOpenWeek}
                compact={isMobile}
              />
            )}
          </div>

          {editPanel && (
            <ShiftEditPanel
              key={`${editSessionCellKey ?? "panel"}_${editSessionDraft?.baseVersion ?? "new"}_${editPanel.requestMode ?? "edit"}`}
              modal={editPanel}
              currentShift={panelCurrentShift}
              currentAssignmentIds={panelCurrentAssignmentIds}
              currentSegments={panelShiftEntry?.segments ?? []}
              requestResultForShift={requestResultForShift}
              departedShiftsFor={departedShiftsFor}
              assignments={panelAssignments}
              shiftCategories={shiftCategories}
              jobs={jobs}
              focusAreas={focusAreas}
              certifications={certifications}
              orgRoles={orgRoles}
              indicatorTypes={indicatorTypes}
              onSelect={handleShiftSelect}
              onConfirmDraft={editPanelIsPast ? undefined : handleConfirmEditPanel}
              correction={
                canCorrectPanelDay
                  ? { onSave: handleSaveCorrection, saving: isSavingCorrection }
                  : null
              }
              pastDay={editPanelIsPast && canEditShifts}
              pastDayNotice={pastDayNotice}
              correctedLabel={editPanelCorrectedLabel}
              correctedChange={editPanelCorrection ?? null}
              todayKey={todayKey}
              allowShiftEdits={canEditShifts && (!editPanelIsPast || canCorrectPanelDay)}
              canEditScheduleIndicators={canEditNotes && !editPanelIsPast}
              getActiveIndicatorIds={panelActiveIndicatorIds}
              onNoteToggle={handleNoteToggle}
              onClose={closeEditPanel}
              absenceRun={panelAbsenceRun}
              onRemoveAbsenceRun={
                panelAbsenceRun
                  ? () => {
                      const absenceType =
                        panelCurrentAbsenceTypeId != null
                          ? absenceTypeObjectMap.get(panelCurrentAbsenceTypeId)
                          : undefined;
                      void removeAbsenceRun(
                        editPanel.empId,
                        panelAbsenceRun.dateKeys,
                        absenceType?.name || absenceType?.label || "Absence",
                      );
                    }
                  : undefined
              }
              seriesId={
                panelShiftEntry?.seriesId ??
                shifts[`${editPanel.empId}_${formatDateKey(editPanel.date)}`]?.seriesId ??
                null
              }
              fromRecurring={panelShiftEntry?.fromRecurring ?? false}
              onRepeatConfirm={
                canEditShifts && canManageShiftSeries && !editPanelIsPast
                  ? handleRepeatConfirm
                  : undefined
              }
              onLoadSeriesPattern={
                canEditShifts && canManageShiftSeries && !editPanelIsPast
                  ? handleLoadSeriesPattern
                  : undefined
              }
              onRescheduleSeries={
                canEditShifts && canManageShiftSeries && !editPanelIsPast
                  ? handleRescheduleSeries
                  : undefined
              }
              isCreatingRepeatSeries={isCreatingRepeatSeries}
              preferences={editPanel.empId ? editorPreferencesFor(editPanel.empId) : undefined}
              isSelf={!!editPanel.empId && editPanel.empId === currentEmpId}
              workLimitBreaks={editPanelWorkLimits}
              empId={editPanel.empId}
              customStartTime={panelCustomStartTime}
              customEndTime={panelCustomEndTime}
              onCustomTimeChange={canEditShifts ? handleCustomTimeChange : undefined}
              publishedAssignmentIds={
                panelShiftEntry?.publishedAssignmentDefinitionIds ??
                shifts[`${editPanel.empId}_${formatDateKey(editPanel.date)}`]
                  ?.publishedAssignmentDefinitionIds ??
                []
              }
              publishedAbsenceTypeId={
                panelShiftEntry?.publishedAbsenceTypeId ??
                shifts[`${editPanel.empId}_${formatDateKey(editPanel.date)}`]
                  ?.publishedAbsenceTypeId ??
                null
              }
              publishedRestOfDayAbsenceTypeId={
                panelShiftEntry?.publishedRestOfDayAbsenceTypeId ??
                shifts[`${editPanel.empId}_${formatDateKey(editPanel.date)}`]
                  ?.publishedRestOfDayAbsenceTypeId ??
                null
              }
              dayOffAbsenceTypeId={dayOffAbsenceTypeId}
              publishedRestOfDayAbsenceTimes={(() => {
                const entry =
                  panelShiftEntry ?? shifts[`${editPanel.empId}_${formatDateKey(editPanel.date)}`];
                return entry?.publishedRestOfDayAbsenceStartTime &&
                  entry.publishedRestOfDayAbsenceEndTime
                  ? {
                      start: entry.publishedRestOfDayAbsenceStartTime,
                      end: entry.publishedRestOfDayAbsenceEndTime,
                    }
                  : null;
              })()}
              publishedSegments={
                panelShiftEntry?.publishedSegments ??
                shifts[`${editPanel.empId}_${formatDateKey(editPanel.date)}`]?.publishedSegments ??
                undefined
              }
              publishedCustomStartTime={
                panelShiftEntry?.publishedCustomStartTime ??
                shifts[`${editPanel.empId}_${formatDateKey(editPanel.date)}`]
                  ?.publishedCustomStartTime ??
                null
              }
              publishedCustomEndTime={
                panelShiftEntry?.publishedCustomEndTime ??
                shifts[`${editPanel.empId}_${formatDateKey(editPanel.date)}`]
                  ?.publishedCustomEndTime ??
                null
              }
              draftKind={panelDraftKind}
              publishChange={publishDiffKindForKey(editPanel.empId, editPanel.date)}
              historicalAssignments={allAssignmentDefinitions}
              resolvePublisherName={actorNameOf}
              publicationTimeZone={org?.timezone ?? null}
              publishedLine={(() => {
                const metadata = publishedMetadataForKey(editPanel.empId, editPanel.date);
                return metadata
                  ? formatPublishedMetadata({ ...metadata, resolvePublisherName: actorNameOf })
                  : null;
              })()}
              requestCards={panelRequestCards}
              onResolveRequest={
                canApproveShiftRequests
                  ? (requestId, approved, note) => shiftRequests.resolve(requestId, approved, note)
                  : undefined
              }
              loadRequestApprovalWarning={async (requestId) => {
                const request = shiftRequests.requests.find((item) => item.id === requestId);
                return request
                  ? loadApprovalDraftWarning(orgId ?? org?.id ?? null, request, currentEmpId)
                  : NO_APPROVAL_WARNING;
              }}
              isStale={editSessionDraft?.isStale ?? false}
              auditInfo={canEditShifts ? auditInfo : undefined}
              overlapWarnings={overnightOverlapWarnings}
              enforceConflicts={org?.enforceConflictPrevention ?? false}
              defaultShiftEnabled={org?.defaultShiftEnabled ?? true}
              isOwnShift={!!currentEmpId && editPanel.empId === currentEmpId}
              ownRequests={panelDayRequests?.own}
              canAskAbsence={panelDayRequests?.canAskAbsence}
              onViewOwnRequest={openRequestOnBoard}
              onCancelOwnRequest={
                currentEmpId
                  ? (requestId) => shiftRequests.cancel(requestId, currentEmpId)
                  : undefined
              }
              onMakeAvailable={
                canAskAboutOwnShift(editPanel.empId, editPanel.date)
                  ? async (options) => {
                      const requestId = await shiftRequests.create(
                        "pickup",
                        editPanel.empId,
                        formatDateKey(editPanel.date),
                        options?.targetEmpId,
                        options?.targetShiftDate,
                        options?.absenceTypeId,
                        options?.requesterSegmentIndex,
                      );
                      if (requestId) {
                        closeEditPanel();
                      }
                      return requestId;
                    }
                  : undefined
              }
              onCallOff={
                canAskAboutOwnShift(editPanel.empId, editPanel.date)
                  ? async (absenceType, options) => {
                      const requestId = await shiftRequests.create(
                        "calloff",
                        editPanel.empId,
                        formatDateKey(editPanel.date),
                        undefined,
                        undefined,
                        absenceType.id,
                        options?.requesterSegmentIndex,
                      );
                      if (requestId) {
                        closeEditPanel();
                      }
                      return requestId;
                    }
                  : undefined
              }
              employees={employees}
              shiftForKey={shiftForKey}
              shiftNameForKey={shiftNameForKey}
              isRequestableShift={isPublishedRequestableShift}
              availableSwapDates={offeredSwapDates}
              isShiftStarted={isPublishedShiftStarted}
              hasWaitingRequest={hasWaitingRequest}
              isSwapListLoading={isSwapListLoading}
              isShiftSegmentStarted={isPublishedShiftSegmentStarted}
              getShiftTimeRanges={getShiftTimeRanges}
              getShiftFocusAreaIds={getShiftFocusAreaIds}
              getShiftSegments={getPublishedShiftSegments}
              getAbsenceTypeIdForKey={getAbsenceTypeIdForKey}
              onSubmitSwap={
                canAskAboutOwnShift(editPanel.empId, editPanel.date)
                  ? async (targetEmpId, targetShiftDate, options) => {
                      const requestId = await shiftRequests.create(
                        "swap",
                        editPanel.empId,
                        formatDateKey(editPanel.date),
                        targetEmpId,
                        targetShiftDate,
                        undefined,
                        options?.requesterSegmentIndex,
                        options?.targetSegmentIndex,
                      );
                      if (requestId) {
                        closeEditPanel();
                      }
                      return requestId;
                    }
                  : undefined
              }
              shiftDisplayMode={org?.shiftDisplayMode}
              absenceTypes={absenceTypes}
              currentAbsenceTypeId={panelCurrentAbsenceTypeId}
              currentRestOfDayAbsenceTypeId={panelShiftEntry?.restOfDayAbsenceTypeId ?? null}
              currentRestOfDayAbsenceStartTime={panelShiftEntry?.restOfDayAbsenceStartTime ?? null}
              currentRestOfDayAbsenceEndTime={panelShiftEntry?.restOfDayAbsenceEndTime ?? null}
            />
          )}

          {/* ── Shift Request Board (slide-out panel) ── */}
          {showRequestBoard && (
            <ShiftRequestBoard
              orgId={orgId ?? org?.id ?? null}
              staffOptions={requestHistoryStaffOptions}
              focusAreaNameMap={focusAreaNameById}
              focusAreaLabel={org?.focusAreaLabel || undefined}
              openPickups={boardOpenPickups}
              myRequests={shiftRequests.myRequests}
              pendingApproval={shiftRequests.pendingApproval}
              approvalQueue={reviewsEveryRequest ? shiftRequests.requests : undefined}
              approvalRequired={org?.requestsNeedApproval}
              canViewAllRequests={reviewsEveryRequest}
              loading={shiftRequests.loading}
              error={shiftRequests.error}
              onRetry={shiftRequests.refetch}
              timeZone={org?.timezone ?? null}
              canClaimRequest={canClaimBoardPickup}
              currentEmpId={currentEmpId}
              canApprove={canApproveShiftRequests}
              isImpersonating={isImpersonating}
              onClaim={(id) => {
                if (!currentEmpId) return;
                return shiftRequests.claim(id, currentEmpId);
              }}
              onRespond={(id, accept) => {
                if (!currentEmpId) return;
                return shiftRequests.respond(id, currentEmpId, accept);
              }}
              onResolve={(id, approved, note) => shiftRequests.resolve(id, approved, note)}
              onCancel={(id, requesterEmpId, note) =>
                shiftRequests.cancel(id, requesterEmpId, note)
              }
              onClose={() => {
                setShowRequestBoard(false);
                setRequestBoardTab(null);
                setRequestBoardFocusId(null);
              }}
              absenceTypeMap={absenceTypeObjectMap}
              assignmentNameMap={assignmentNameMap}
              initialTab={requestBoardTab ?? undefined}
              focusRequestId={requestBoardFocusId}
              visit={requestBoardVisit}
            />
          )}

          {/* ── Coverage Panel (slide-out) ── */}
          {showCoveragePanel && canViewCoveragePanel && (
            <CoveragePanel
              focusAreaLabel={org?.focusAreaLabel}
              matrix={coverageMatrix}
              publishedDateKeys={publishedDateSet}
              focusAreas={orderedFocusAreas}
              activeFocusArea={activeFocusArea}
              publishedWindowState={canEditShifts ? publishedWindowState : rawPublishedWindowState}
              canEditShifts={canEditShifts}
              hasRequirements={hasCoverageRules}
              todayKey={todayKey}
              getCellFill={getCoverageCellFill}
              describeCellChanges={describeCoverageCell}
              suggestions={preferencesLoaded ? coverageSuggestions : null}
              appliedSuggestions={appliedSuggestions.filter(
                (entry) => entry.periodKey === coveragePeriodKey,
              )}
              busySuggestionId={busySuggestionId}
              onApplySuggestion={applyCoverageSuggestion}
              onUndoSuggestion={undoCoverageSuggestion}
              onApplyAllSuggestions={applyAllCoverageSuggestions}
              build={
                canEditShifts
                  ? {
                      state: buildState,
                      onPreview: previewBuild,
                      onBuild: runBuild,
                      onCancel: () => {
                        stopBuild();
                        setBuildReport(null);
                      },
                      onStop: stopBuild,
                      onDone: () => {
                        stopBuild();
                        setBuildReport(null);
                        setShowCoveragePanel(false);
                      },
                      skippedWords: buildSkippedWords,
                      allowSixthDay,
                      onAllowSixthDayChange: (allow: boolean) => {
                        // A result planned the other way no longer applies.
                        setAllowSixthDay(allow);
                        stopBuild();
                      },
                      excluded: excludedFromBuild,
                      excludeOptions: (rowKeys: string[]) =>
                        employeesInBuildScope(rowKeys)
                          .filter((employee) => employee.status === "active")
                          .map((employee) => ({
                            id: employee.id,
                            name: getEmployeeDisplayName(employee),
                            userId: employee.userId,
                            avatarColor: employee.avatarColor,
                          }))
                          .sort((a, b) => a.name.localeCompare(b.name)),
                      onExcludedChange: (employeeIds: string[]) => {
                        setBuildExclusions({ periodKey: schedulePeriodKey, employeeIds });
                        stopBuild();
                      },
                    }
                  : undefined
              }
              onFillSpot={fillCoverageCell}
              onClose={() => setShowCoveragePanel(false)}
            />
          )}

          <PrintLegend
            assignments={assignments}
            focusAreas={focusAreas}
            shiftDisplayMode={org?.shiftDisplayMode}
            indicators={printedIndicatorTypes}
          />

          {showPrintOptions && (
            <PrintBoundary
              fallback={null}
              onFault={() => {
                setShowPrintOptions(false);
                setActivePrintConfig(printConfigNow());
              }}
            >
              <PrintOptionsModal
                focusAreas={orderedFocusAreas}
                currentSpanWeeks={spanWeeks}
                viewStart={spanWeeks === "month" ? monthStart : weekStart}
                payPeriodStartDate={org?.payPeriodStartDate}
                todayKey={todayKey}
                initialConfig={lastPrintConfig}
                choicesRef={openPrintChoicesRef}
                returnFocus={printTriggerRef}
                onPrint={(config) => {
                  setShowPrintOptions(false);
                  setLastPrintConfig(config);
                  setPrintingNow(false);
                  setActivePrintConfig(config);
                }}
                onClose={() => setShowPrintOptions(false)}
                focusAreaLabel={org?.focusAreaLabel}
                shiftDisplayMode={org?.shiftDisplayMode}
              />
            </PrintBoundary>
          )}

          {printView && (
            <PrintBoundary fallback={<PrintPlainView {...printView} />}>
              <PrintScheduleView {...printView} />
            </PrintBoundary>
          )}

          {showDiscardConfirm && (
            <ConfirmDialog
              icon={Undo2}
              title={`Discard drafts for ${currentPublishWindow.label}?`}
              message={
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 14,
                  }}
                >
                  {showOrganizationDiscardScope ? (
                    <p
                      style={{
                        margin: 0,
                        fontSize: "var(--dg-fs-body-sm)",
                        lineHeight: 1.5,
                        color: "var(--dg-color-text-secondary)",
                      }}
                    >
                      Choose which drafts to discard.
                    </p>
                  ) : null}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: showOrganizationDiscardScope
                        ? "repeat(auto-fit, minmax(220px, 1fr))"
                        : "1fr",
                      gap: 10,
                    }}
                  >
                    <DraftReviewSummary
                      title="Your drafts"
                      breakdown={mineBreakdown}
                      emptyMessage="No drafts to discard"
                    />
                    {showOrganizationDiscardScope ? (
                      <DraftReviewSummary
                        title="All drafts"
                        breakdown={discardAllBreakdown}
                        emptyMessage="No organization drafts"
                      />
                    ) : null}
                  </div>
                </div>
              }
              summary={{
                points: [
                  "The published schedule stays live.",
                  "Drafts in other periods are left alone.",
                  ...(keptStatusDraftsNote ? [keptStatusDraftsNote] : []),
                ],
              }}
              confirmLabel="Discard my drafts"
              cancelLabel="Keep drafts"
              variant="danger"
              maxWidth={560}
              wrapActions
              isLoading={cancelingMode === "mine"}
              confirmDisabled={mineBreakdown.totalChanges === 0}
              onConfirm={() => handleCancelChanges()}
              onCancel={closeDiscardConfirm}
              secondaryConfirmLabel={
                showOrganizationDiscardScope ? "Discard all drafts" : undefined
              }
              isSecondaryLoading={cancelingMode === "all"}
              secondaryConfirmDisabled={discardAllBreakdown.totalChanges === 0}
              onSecondaryConfirm={
                showOrganizationDiscardScope ? () => handleCancelChanges(true) : undefined
              }
            />
          )}

          {showSessionEndedDialog && (
            <ScheduleSessionEndedDialog onClose={() => setShowSessionEndedDialog(false)} />
          )}

          {showPublishConfirm && (
            <ConfirmDialog
              icon={Send}
              title={`Publish ${publishBreakdown.totalChanges} change${
                publishBreakdown.totalChanges === 1 ? "" : "s"
              } for ${PUBLISH_WINDOW_DATE_FORMATTER.format(publishStartDate)} to ${PUBLISH_WINDOW_DATE_FORMATTER.format(currentPublishWindow.endDate)}?`}
              message={
                <PublishChangeSummary
                  editorRows={publishEditorRows}
                  points={publishPoints}
                  workLimits={publishWorkLimits}
                  workLimitWords={publishWorkLimitWords}
                  changed={draftsChangedWhileReviewing}
                  changedDays={changedWhileReviewing}
                />
              }
              summary={publishPoints.length > 1 ? { points: publishPoints } : undefined}
              maxWidth={560}
              wrapActions
              confirmLabel="Publish"
              confirmTourTarget="publish-confirm"
              variant={
                allCoverageGaps.length > 0 || publishWorkLimits.length > 0 ? "warning" : "info"
              }
              isLoading={isPublishing}
              confirmDisabled={!reviewedDrafts || publishBreakdown.totalChanges === 0}
              onConfirm={handlePublish}
              onCancel={() => setShowPublishConfirm(false)}
            />
          )}

          {showAutoFillConfirm && autoFillPreview && (
            <ConfirmDialog
              icon={Repeat}
              title={`Fill ${autoFillPreview.count} empty slot${autoFillPreview.count === 1 ? "" : "s"} from recurring schedules?`}
              message={`This covers ${autoFillPreview.dateRange}. ${
                autoFillPreview.skipped || "Shifts already on the schedule stay as they are."
              }`}
              confirmLabel="Fill"
              variant="info"
              isLoading={isApplyingRecurring}
              onConfirm={handleApplyRecurring}
              onCancel={() => {
                setShowAutoFillConfirm(false);
                setAutoFillPreview(null);
              }}
            />
          )}

          {showImportConfirm && importPreview && (
            <ConfirmDialog
              icon={Import}
              title={`Import ${importPreview.breakdown.imported} shift${
                importPreview.breakdown.imported === 1 ? "" : "s"
              } from ${importPreview.sourceRange}?`}
              message={(() => {
                const { breakdown, targetRange, outcomes, skipsPastDays } = importPreview;
                const copyLine = skipsPastDays
                  ? `They're copied into ${targetRange}. Days before today stay as they are.`
                  : `They're copied into ${targetRange}.`;
                if (breakdown.totalSkipped === 0) return copyLine;
                const description = formatImportPreviousSkipDescription(
                  outcomes,
                  breakdown,
                  employeeNameById,
                );
                return `${copyLine} ${breakdown.totalSkipped} shift${
                  breakdown.totalSkipped === 1 ? "" : "s"
                } will be skipped: ${description}.`;
              })()}
              confirmLabel="Import"
              confirmTourTarget="import-confirm"
              variant="info"
              isLoading={isImportingPrevious}
              onConfirm={handleImportPrevious}
              onCancel={cancelImportConfirm}
            />
          )}
          {showImportResults && importResults && (
            <ImportResultsModal
              sourceRange={importResults.sourceRange}
              targetRange={importResults.targetRange}
              outcomes={importResults.outcomes}
              breakdown={importResults.breakdown}
              nameByEmpId={employeeNameById}
              onClose={closeImportResults}
            />
          )}
          {showPublishHistory && canNavigatePublishHistory && org && (
            <PublishHistoryPanel
              orgId={org.id}
              open={showPublishHistory}
              onClose={() => setShowPublishHistory(false)}
              onSelectEntry={(entry) => {
                // Navigate grid to the publish's date range
                const publishStart = new Date(entry.startDate + "T00:00:00");
                setDayViewDate(null);
                setWeekStart(
                  getScheduleStartForSpan({
                    date: publishStart,
                    span: spanWeeks,
                    payPeriodStartDate,
                  }),
                );
                setPublishHistory([entry]);
                setShowPublishDiff(publishMarksAnything(entry, orgTimeZone));
                setShowPublishHistory(false);
                // Bring the banner back with the overlay — it carries the
                // legend and the only control that turns the overlay off.
                resetPublishBanner();
              }}
              assignments={assignments}
              shiftCategories={shiftCategories}
              jobs={jobs}
              focusAreas={focusAreas}
              employees={employeeDirectory}
              absenceTypes={allAbsenceTypes}
              allAssignmentDefinitions={allAssignmentDefinitions}
            />
          )}
          {activeOperation && (
            <ScheduleOperationModal
              title={activeOperation.title}
              detail={activeOperation.detail}
              progress={activeOperation.progress}
            />
          )}
          <ScrollOverflowCue documentViewport />
          {org && !isLoading && (
            <ScheduleTour
              orgId={org.id}
              view={
                dayViewActive
                  ? "day"
                  : spanWeeks === "month"
                    ? "month"
                    : spanWeeks === 2
                      ? "twoWeeks"
                      : "week"
              }
              hasEntries={hasVisibleScheduleEntries}
              requestsWaiting={shiftRequests.badgeCount}
              approvalRequired={org?.requestsNeedApproval}
              canEditShifts={canEditShifts}
              hasNames={org.shiftDisplayMode === "name"}
              coded={codedShift(shiftCategories)}
              hasTwoWeeks={!shouldAutoUseOneWeek}
              hasPayPeriod={Boolean(payPeriodStartDate)}
              onView={showTourView}
              hasNotes={indicatorTypes.length > 0}
              hasAreas={focusAreas.length > 1}
            />
          )}
          {org?.workspaceKind === "sandbox" && !isLoading && (
            <ScheduleLesson
              orgId={org.id}
              canPublish={canPublishSchedule}
              canAddNotes={canEditNotes && indicatorTypes.length > 0}
            />
          )}
        </>
      )}
    </div>
  );
}

export default function SchedulerPageClient() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const initialDate = parseDateParam(searchParams.get("date"));
  const initialView = searchParams.get("view") === "day" ? ("day" as const) : null;
  const openRequests = parseRequestsParam(searchParams.get("requests"));
  const openRequestId = openRequests && parseRequestIdParam(searchParams.get("requestId"));
  const openShiftRequest = parseShiftRequestParam(searchParams.get("request"));
  const hasDeepLink =
    initialDate !== null ||
    initialView !== null ||
    openRequests !== null ||
    openShiftRequest !== null;
  // Once applied, the parameters leave the URL so a later navigation or a
  // refresh does not replay them.
  const clearDeepLink = useCallback(() => {
    if (hasDeepLink) router.replace(pathname, { scroll: false });
  }, [hasDeepLink, router, pathname]);

  return (
    <ProtectedRoute>
      <SetupGuard>
        <ScheduleArrival initialDate={initialDate} isDay={initialView === "day"}>
          <SchedulerContent
            initialDate={initialDate}
            initialView={initialView}
            openRequests={openRequests}
            openRequestId={openRequestId}
            openShiftRequest={openShiftRequest}
            onDeepLinkHandled={clearDeepLink}
          />
        </ScheduleArrival>
      </SetupGuard>
    </ProtectedRoute>
  );
}
