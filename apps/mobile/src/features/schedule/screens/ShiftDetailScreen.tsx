import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { Text } from "../../../shared/components/Text";
import { Pressable } from "../../../shared/components/Pressable";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  MAX_MOBILE_SCHEDULE_RANGE_DAYS,
  type MobileScheduleEntry,
  type MobileScheduleEntrySegment,
  type MobileShiftRequest,
} from "@dubgrid/contracts";
import {
  capitalizeFirst,
  describeShiftRequestSubmitted,
  singularLabelNoun,
  DEFAULT_ORGANIZATION_LABELS,
  formatShiftRequestNote,
} from "@dubgrid/domain";
import { getAvatarTone } from "@dubgrid/design-tokens";
import {
  getSegmentScheduleNotes,
  HeroProgressBar,
  HeroStatusBadge,
  HeroTimeAndProgress,
} from "../components/MyScheduleSections";
import {
  getHeroTiming,
  getSegmentEndTime,
  getSegmentStartTime,
} from "../lib/scheduleScreenHelpers";
import { formatDayShiftSummary } from "../lib/dayShiftSummary";
import {
  getHeroStatus,
  getSegmentHeroStatuses,
  showsHeroStatus,
  type HeroStatus,
} from "../lib/hero-status";
import { useMyNextShift } from "../lib/useMyNextShift";
import { requestHomePick } from "../lib/home-pick";
import {
  BottomSheetModal,
  SheetActions,
  SheetHeader,
} from "../../../shared/components/BottomSheetModal";
import { ActionButtons } from "../../../shared/components/ActionButtons";
import { Button } from "../../../shared/components/Button";
import { ScheduleNoteLabels } from "../../../shared/components/ScheduleNoteLabels";
import { PressableRow } from "../../../shared/components/PressableRow";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { FullPageSheet } from "../../../shared/components/FullPageSheet";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { SelectionRow, SelectionSection } from "../../../shared/components/FilterSheet";
import { InlineError } from "../../../shared/components/InlineError";
import { Card, Screen } from "../../../shared/components/Screen";
import { AppText } from "../../../shared/components/AppText";
import { PUSHED_BY_FOLD_PARAM, shouldReturnToSplit } from "../../../shared/layout/fold-rule";
import { useSplitLayout } from "../../../shared/layout/SplitView";
import { SkeletonCardSurface, SkeletonLine } from "../../../shared/components/skeleton";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import { CardRowListSkeleton } from "../../../shared/components/skeleton/CardRowListSkeleton";
import { ShiftDetailSkeleton } from "../components/ShiftDetailSkeleton";
import { useSkeletonGate } from "../../../shared/hooks/useSkeletonGate";
import { AbsenceMark } from "../components/AbsenceMark";
import { CallOffBar } from "../components/CallOffBar";
import { SplitShiftSegmentList } from "../components/SplitShift";
import { ShiftChangeButton } from "../components/ShiftChangeView";
import { useManualRefresh } from "../../../shared/hooks/useManualRefresh";
import {
  createShiftRequest,
  getPeople,
  getMySchedule,
  getOrgSchedule,
  getShiftRequests,
  getShiftSwapOptions,
} from "../../../shared/lib/api";
import {
  getClientFriendlyErrorMessage,
  pushClientFriendlyErrorToast,
} from "../../../shared/lib/errors";
import { getQueryErrorMessage } from "../../../shared/lib/query-state";
import {
  keepPreviousDataForMobileIdentity,
  mobileQueryKeys,
} from "../../../shared/lib/mobile-query-keys";
import { useMobileContentState } from "../../../shared/hooks/useMobileContentState";
import { useUnsavedChangesGuard } from "../../../shared/hooks/useUnsavedChangesGuard";
import {
  useIsDarkMode,
  useMobileColors,
  useThemeMode,
} from "../../../shared/providers/ThemeModeProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import {
  MAX_FONT_SCALE,
  mobileBorderColorFromText,
  mobileDarkenTone,
  mobileRadii,
  mobileText,
  mobileVisiblePillBorder,
  type MobileColors,
  mobileSpace,
} from "../../../shared/theme/tokens";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import {
  buildScheduleSections,
  buildScheduleShiftGroups,
  doScheduleEntrySegmentsShareShiftAndFocusArea,
  formatCompactScheduleDate,
  formatScheduleTimeRange,
  getCompactScheduleDateParts,
  getScheduleEntrySegmentTimeRange,
  getScheduleEntrySegments,
  isDeletedScheduleHistory,
  getScheduleEntryCategoryKey,
  getScheduleEntryCustomEndTime,
  getScheduleEntryCustomStartTime,
  getScheduleEntryEndTime,
  getScheduleEntryTimeRange,
  getScheduleEntryStartTime,
  getScheduleEntryAbsenceTypeId,
  getMobileScheduleEntryDisplayFocusAreaName,
  getMobileScheduleEntrySegmentFocusAreaName,
  getScheduleWeekStartDate,
  getSplitShiftSegmentsForEntry,
  getScheduleEntryTitle,
} from "../lib/schedule";
import { sortShiftmateEntries } from "@dubgrid/schedule-core";
import { scheduleNoteGroups } from "../lib/scheduleNotes";
import {
  buildRestOfDayAbsenceChip,
  doScheduleSegmentsMatch,
  getSegmentCallOff,
  restOfDayAbsenceTimeLabel,
  describeScheduleEntryChanges,
  getScheduleEntrySegmentChange,
} from "../lib/scheduleScreenChips";
import { ShiftChangeBadge } from "../components/ShiftChangeBadge";
import {
  addDaysIso,
  buildShiftmateSegmentGroups,
  canWorkRequiredFocusAreas,
  entriesHaveMatchingShiftAndFocusArea,
  entriesHaveOverlappingTimes,
  formatPublishedAt,
  formatPublishedSummary,
  formatShiftDate,
  formatShiftRequestStatus,
  formatShiftRequestType,
  formatWeekRangeLabel,
  getAbsenceTypeLabelForEntry,
  getAbsenceTypeOptionLabel,
  getActionSegmentLabel,
  getActionSegmentOptions,
  getCurrentDateTimeParts,
  getDateRange,
  getInitials,
  getRequestModeTitle,
  getScheduleEntryIdentityKey,
  getScheduleEntryRequiredFocusAreaIds,
  getWeekDates,
  hasAnyRequestableScheduleEntrySegment,
  hasScheduleEntrySegmentStarted,
  hasScheduledWorkedAssignment,
  isGeneralDetailEntry,
  isGeneralDetailSegment,
  readOptionalColor,
  readOptionalStyleColor,
  readParam,
  type RequestMode,
  type ShiftmateSegmentGroup,
} from "../lib/shiftDetailHelpers";
// The chip vocabulary is shared with the schedule home card rather than
// re-derived here. The two had drifted: the local copies dropped the
// supervisor/nurse/mentor tone heuristics, so the same job rendered coloured on
// the home card and flat grey on this one.
import {
  buildAbsenceChip,
  buildGeneralShiftChip,
  buildJobChip,
  hasMentoredSegments,
  shouldShowMePrimaryTitle,
  type JobChip,
} from "../lib/scheduleScreenChips";
import { getShiftRequestAvailability } from "../lib/shiftRequestAvailability";
import { useShiftRequestActionFlow } from "../../shift-requests/hooks/useShiftRequestActionFlow";
import {
  ACTION_SEGMENT_OPTION_RADIUS,
  ACTION_SEGMENT_PANEL_PADDING,
  ACTION_SEGMENT_PANEL_RADIUS,
  createStyles,
} from "./shiftDetailScreenStyles";
import { showsPastDayChanges, visibleDayChange } from "../lib/past-day-changes";

type CoverageRequestType = "pickup" | "calloff" | null;
type ShiftDetailConfirmation = {
  title: string;
  body: string;
  confirmLabel: string;
  confirmTone?: "primary" | "danger";
  onConfirm: () => void;
} | null;
const SWAP_SCHEDULE_LOOKAHEAD_DAYS = MAX_MOBILE_SCHEDULE_RANGE_DAYS;
const ACTIVE_SHIFT_REQUEST_STATUSES = new Set<MobileShiftRequest["status"]>([
  "open",
  "pending_approval",
]);
type EyebrowDisplay = "inside" | "outside";

function getEntryJobChip(
  mobileColors: MobileColors,
  isDark: boolean,
  entry: MobileScheduleEntry,
): JobChip | null {
  if (getScheduleEntryAbsenceTypeId(entry) != null) {
    return buildAbsenceChip(mobileColors, isDark, getScheduleEntryTitle(entry), entry.presentation);
  }

  const primarySegment = getScheduleEntrySegments(entry)[0] ?? null;

  if (isGeneralDetailSegment(primarySegment)) {
    return buildGeneralShiftChip(
      mobileColors,
      isDark,
      getScheduleEntryTitle(entry),
      primarySegment,
    );
  }

  const segment = getScheduleEntrySegments(entry).find((item) => item.jobName) ?? null;
  const label = segment?.jobName?.trim() ?? "";

  if (!label) {
    return null;
  }

  return buildJobChip(mobileColors, isDark, label, segment);
}

function buildSegmentJobChip(
  mobileColors: MobileColors,
  isDark: boolean,
  segment: MobileScheduleEntrySegment,
): JobChip | null {
  if (isGeneralDetailSegment(segment)) {
    return buildGeneralShiftChip(
      mobileColors,
      isDark,
      segment.shiftName ?? segment.label ?? null,
      segment,
    );
  }

  const label = segment.jobName?.trim() ?? "";

  if (!label) {
    return null;
  }

  return buildJobChip(mobileColors, isDark, label, segment);
}

function MentoredPill() {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <View accessibilityLabel="Mentored assignment" style={styles.mentoredPill}>
      <Text fit="compact" style={styles.mentoredPillText}>
        Mentored
      </Text>
    </View>
  );
}

export type ShiftDetailTarget = {
  employeeId: string;
  date: string;
  rangeStart: string;
  rangeEnd: string;
  source: "team" | "mine";
};

/**
 * A shift's page. On its own route it reads the shift from the URL;
 * `embedded` in a split view's detail pane (iPhone Duo open) it takes the
 * shift from the list beside it, which already names its day; Back stands in
 * the side column, so the card opens at the pane's top, level with the list's
 * title (owner, 2026-12-01).
 */
export default function ShiftDetailScreen({
  shift,
  embedded = false,
}: {
  shift?: ShiftDetailTarget;
  embedded?: boolean;
} = {}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const routeParams = useLocalSearchParams<{
    employeeId?: string;
    date?: string;
    rangeStart?: string;
    rangeEnd?: string;
    source?: string;
    [PUSHED_BY_FOLD_PARAM]?: string;
  }>();
  const params = shift ?? routeParams;
  // Opened from Home or Schedule on a closed iPhone Duo (or pushed as it
  // folded closed): opening it goes back to that page's split, which shows
  // the shift there, never this page across the open screen (owner,
  // 2026-12-01). Home picks the shift's day beside the week.
  const split = useSplitLayout();
  const pushedByFold = !embedded && routeParams[PUSHED_BY_FOLD_PARAM] === "1";
  useEffect(() => {
    if (shouldReturnToSplit({ isSplit: split !== null, pushedByFold }) && router.canGoBack()) {
      if (routeParams.employeeId && routeParams.date) {
        requestHomePick({ employeeId: routeParams.employeeId, date: routeParams.date });
      }
      router.back();
    }
  }, [split, pushedByFold, routeParams.employeeId, routeParams.date]);
  const accessToken = useAccessToken();
  const bootstrapQuery = useBootstrap(accessToken);
  const focusAreaFieldLabel = capitalizeFirst(
    singularLabelNoun(
      bootstrapQuery.data?.currentOrg.labels.focusArea ?? DEFAULT_ORGANIZATION_LABELS.focusArea,
    ),
  );
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [requestMode, setRequestMode] = useState<RequestMode>(null);
  const [coverageRequestType, setCoverageRequestType] = useState<CoverageRequestType>(null);
  const [selectedTargetShift, setSelectedTargetShift] = useState<{
    employeeId: string;
    date: string;
    segmentIndex?: number;
  } | null>(null);
  const [selectedRequesterSegmentIndex, setSelectedRequesterSegmentIndex] = useState(0);
  const [selectedSwapDate, setSelectedSwapDate] = useState<string | null>(null);
  const [swapWeekStartDate, setSwapWeekStartDate] = useState<string | null>(null);
  const [selectedTargetedPickupEmployeeId, setSelectedTargetedPickupEmployeeId] = useState<
    string | null
  >(null);
  const [selectedCalloffAbsenceTypeId, setSelectedCalloffAbsenceTypeId] = useState<number | null>(
    null,
  );
  const [pendingConfirmation, setPendingConfirmation] = useState<ShiftDetailConfirmation>(null);

  const employeeId = readParam(params.employeeId);
  const shiftDate = readParam(params.date);
  const range = {
    startDate: readParam(params.rangeStart) ?? shiftDate ?? "",
    endDate: readParam(params.rangeEnd) ?? shiftDate ?? "",
  };
  const activeSwapWeekStart =
    swapWeekStartDate ??
    (range.startDate
      ? getScheduleWeekStartDate(range.startDate)
      : shiftDate
        ? getScheduleWeekStartDate(shiftDate)
        : null);
  const source = readParam(params.source) === "team" ? "team" : "mine";
  const linkedEmployeeId = bootstrapQuery.data?.linkedEmployee?.id ?? null;
  const canApproveShiftRequests = Boolean(bootstrapQuery.data?.permissions.canApproveShiftRequests);
  const linkedEmployeeFocusAreaIds = bootstrapQuery.data?.linkedEmployee?.focusAreaIds ?? [];
  const timeZone = bootstrapQuery.data?.currentOrg.timezone;
  const todayDateKey = getCurrentDateTimeParts(timeZone).dateKey;
  const canViewTeamSchedule = bootstrapQuery.data
    ? bootstrapQuery.data.permissions.canViewSchedule
    : false;
  const absenceTypes = bootstrapQuery.data?.absenceTypes ?? [];
  const activeAbsenceTypes = absenceTypes;
  const needsTeamScheduleForShift = source === "team" || employeeId !== linkedEmployeeId;
  const myScheduleRange = range;
  const teamScheduleRange = useMemo(() => {
    if (requestMode !== "swap") {
      return range;
    }

    return {
      startDate: range.startDate,
      endDate: addDaysIso(range.startDate, SWAP_SCHEDULE_LOOKAHEAD_DAYS - 1),
    };
  }, [range, requestMode]);

  const myScheduleQuery = useQuery({
    queryKey: mobileQueryKeys.mySchedule(accessToken, myScheduleRange),
    queryFn: ({ signal }) => getMySchedule(accessToken!, myScheduleRange, signal),
    enabled:
      Boolean(accessToken) &&
      Boolean(myScheduleRange.startDate) &&
      Boolean(myScheduleRange.endDate),
  });
  // Named rather than inline so the content-state gate below can ask the same
  // question: a query that is never enabled is also never "resolved".
  const canLoadTeamSchedule =
    Boolean(accessToken) &&
    Boolean(teamScheduleRange.startDate) &&
    Boolean(teamScheduleRange.endDate) &&
    (canViewTeamSchedule || needsTeamScheduleForShift);
  // Opening Swap widens the range, which re-keys this query. Without the
  // previous data the page dropped to `loading` behind the sheet it had just
  // presented: its content blanked, scrolling locked, and the whole tree
  // remounted once the wider range landed. The narrow range is a prefix of
  // the wide one, so the shift and its shiftmates read the same from either.
  const teamScheduleQuery = useQuery({
    queryKey: mobileQueryKeys.schedule(accessToken, "team", teamScheduleRange),
    queryFn: ({ signal }) => getOrgSchedule(accessToken!, teamScheduleRange, signal),
    enabled: canLoadTeamSchedule,
    placeholderData: (previousData, previousQuery) =>
      keepPreviousDataForMobileIdentity(accessToken, previousData, previousQuery),
  });
  useEffect(() => {
    if (teamScheduleQuery.error) {
      pushClientFriendlyErrorToast(pushToast, {
        error: teamScheduleQuery.error,
        title: "Couldn't load who you're working with",
        fallbackMessage: "We couldn't load who is working with you right now.",
      });
    }
  }, [teamScheduleQuery.error, pushToast]);
  const swapOptionsQuery = useQuery({
    queryKey: mobileQueryKeys.shiftSwapOptions(accessToken, {
      requesterEmpId: linkedEmployeeId,
      requesterShiftDate: shiftDate,
      startDate: teamScheduleRange.startDate,
      endDate: teamScheduleRange.endDate,
    }),
    queryFn: ({ signal }) =>
      getShiftSwapOptions(
        accessToken!,
        {
          requesterEmpId: linkedEmployeeId!,
          requesterShiftDate: shiftDate!,
          startDate: teamScheduleRange.startDate,
          endDate: teamScheduleRange.endDate,
        },
        signal,
      ),
    enabled:
      Boolean(accessToken) &&
      Boolean(linkedEmployeeId) &&
      Boolean(shiftDate) &&
      Boolean(teamScheduleRange.startDate) &&
      Boolean(teamScheduleRange.endDate) &&
      requestMode === "swap",
  });
  const requestsQuery = useQuery({
    queryKey: mobileQueryKeys.shiftRequests(accessToken, range),
    queryFn: ({ signal }) => getShiftRequests(accessToken!, range, signal),
    enabled:
      Boolean(accessToken) &&
      Boolean(linkedEmployeeId) &&
      Boolean(range.startDate) &&
      Boolean(range.endDate),
  });
  const peopleQuery = useQuery({
    queryKey: mobileQueryKeys.people(accessToken),
    queryFn: ({ signal }) => getPeople(accessToken!, signal),
    enabled: Boolean(accessToken) && requestMode === "coverage" && coverageRequestType === "pickup",
  });
  const createRequestMutation = useMutation({
    mutationFn: (input: {
      type: "pickup" | "swap" | "calloff";
      requesterEmpId: string;
      requesterShiftDate: string;
      requesterSegmentIndex?: number;
      targetEmpId?: string;
      targetShiftDate?: string;
      targetSegmentIndex?: number;
      absenceTypeId?: number;
    }) => createShiftRequest(accessToken!, input),
    // No `onError` toast: the request is sent from inside the sheet, which is
    // its own native window, and a toast lands in the root window behind it
    // where nobody sees it. The error renders in the sheet's footer instead.
    onSuccess: async (data, variables) => {
      pushToast({
        tone: "success",
        ...describeShiftRequestSubmitted(
          { action: "created", type: variables.type, targeted: variables.targetEmpId != null },
          { autoApproved: data.autoApproved, viewerCanApprove: canApproveShiftRequests },
        ),
      });
      setRequestMode(null);
      setCoverageRequestType(null);
      setSelectedTargetShift(null);
      setSelectedRequesterSegmentIndex(0);
      setSelectedSwapDate(null);
      setSwapWeekStartDate(null);
      setSelectedTargetedPickupEmployeeId(null);
      setSelectedCalloffAbsenceTypeId(null);
      await queryClient.invalidateQueries({ queryKey: ["mobile", "requests"] });
    },
  });

  const scheduleEntries = useMemo(() => {
    const entries = [
      ...(myScheduleQuery.data?.entries ?? []),
      ...(teamScheduleQuery.data?.entries ?? []),
      ...(swapOptionsQuery.data?.entries ?? []),
    ];

    return entries.filter((entry, index, collection) => {
      const entryKey = getScheduleEntryIdentityKey(entry);

      return (
        collection.findIndex((candidate) => getScheduleEntryIdentityKey(candidate) === entryKey) ===
        index
      );
    });
  }, [
    myScheduleQuery.data?.entries,
    swapOptionsQuery.data?.entries,
    teamScheduleQuery.data?.entries,
  ]);

  const shiftEntry =
    scheduleEntries.find((entry) => {
      return entry.employeeId === employeeId && entry.date === shiftDate;
    }) ?? null;
  // A past day's shift is done: never New, and to staff not edited either.
  // What changed below still keeps the record.
  const pastDayRule = {
    today: todayDateKey,
    showPastChanges: showsPastDayChanges(bootstrapQuery.data?.effectiveRole),
  };
  const shiftTagChange = shiftEntry
    ? visibleDayChange(shiftEntry.change, { date: shiftEntry.date, ...pastDayRule })
    : null;
  const isOwnShift = Boolean(
    shiftEntry && linkedEmployeeId && shiftEntry.employeeId === linkedEmployeeId,
  );
  const shouldCheckExistingRequests = isOwnShift;
  const nextShift = useMyNextShift({ enabled: isOwnShift });
  const activeShiftRequest = useMemo(() => {
    if (!shouldCheckExistingRequests || !shiftEntry || !linkedEmployeeId) {
      return null;
    }

    return (
      (requestsQuery.data?.requests ?? []).find(
        (request) =>
          request.requesterEmpId === linkedEmployeeId &&
          request.requesterShiftDate === shiftEntry.date &&
          ACTIVE_SHIFT_REQUEST_STATUSES.has(request.status),
      ) ?? null
    );
  }, [linkedEmployeeId, requestsQuery.data?.requests, shiftEntry, shouldCheckExistingRequests]);
  const isCheckingExistingRequests = shouldCheckExistingRequests && requestsQuery.isLoading;
  const showExistingRequestsSkeleton = useSkeletonGate(isCheckingExistingRequests);
  const showSwapOptionsSkeleton = useSkeletonGate(swapOptionsQuery.isLoading);
  // Said once, beside the actions it turns off (see `requestAvailability`),
  // with a Try again there rather than a toast that leaves no way back.
  const hasShiftRequestCheckError = shouldCheckExistingRequests && Boolean(requestsQuery.error);
  const cancelRequestFlow = useShiftRequestActionFlow({
    accessToken,
    viewerCanApprove: canApproveShiftRequests,
    requests: requestsQuery.data?.requests,
    onSucceeded: () => requestsQuery.refetch(),
  });
  const shiftmates = useMemo(() => {
    if (!shiftEntry) {
      return [];
    }

    const matchingEntries = scheduleEntries.filter((entry) => {
      return (
        entry.date === shiftEntry.date &&
        entry.employeeId !== shiftEntry.employeeId &&
        getScheduleEntryAbsenceTypeId(entry) == null &&
        entriesHaveMatchingShiftAndFocusArea(shiftEntry, entry)
      );
    });
    const activeCategoryKey = getScheduleEntryCategoryKey(shiftEntry);
    const matchingGroup = buildScheduleShiftGroups(matchingEntries).find(
      (group) => group.key === activeCategoryKey,
    );

    return matchingGroup?.entries ?? sortShiftmateEntries(matchingEntries);
  }, [scheduleEntries, shiftEntry]);
  const employeeSeniorityById = useMemo(() => {
    const seniorityById = new Map<string, number>();

    for (const person of peopleQuery.data?.people ?? []) {
      seniorityById.set(person.id, person.seniority);
    }

    for (const entry of teamScheduleQuery.data?.entries ?? []) {
      if (entry.employeeSeniority == null) {
        continue;
      }

      const existing = seniorityById.get(entry.employeeId);
      if (existing == null || entry.employeeSeniority < existing) {
        seniorityById.set(entry.employeeId, entry.employeeSeniority);
      }
    }

    return seniorityById;
  }, [peopleQuery.data?.people, teamScheduleQuery.data?.entries]);
  const swapTargetOptions = useMemo(() => {
    if (!shiftEntry || !linkedEmployeeId) {
      return [];
    }

    const requesterCategoryKey = getScheduleEntryCategoryKey(shiftEntry);
    const requesterRequiredFocusAreaIds = getScheduleEntryRequiredFocusAreaIds(shiftEntry);

    return (swapOptionsQuery.data?.entries ?? []).filter((entry) => {
      if (
        entry.employeeId === linkedEmployeeId ||
        !hasAnyRequestableScheduleEntrySegment(entry, timeZone) ||
        getScheduleEntryAbsenceTypeId(entry) != null ||
        !hasScheduledWorkedAssignment(entry)
      ) {
        return false;
      }

      if (
        !canWorkRequiredFocusAreas(
          linkedEmployeeFocusAreaIds,
          getScheduleEntryRequiredFocusAreaIds(entry),
        )
      ) {
        return false;
      }

      if (!canWorkRequiredFocusAreas(entry.employeeFocusAreaIds, requesterRequiredFocusAreaIds)) {
        return false;
      }

      if (entry.date === shiftEntry.date) {
        if (getScheduleEntryCategoryKey(entry) === requesterCategoryKey) {
          return false;
        }

        return !entriesHaveOverlappingTimes(shiftEntry, entry);
      }

      const requesterExistingShift =
        scheduleEntries.find(
          (candidate) => candidate.employeeId === linkedEmployeeId && candidate.date === entry.date,
        ) ?? null;
      if (entriesHaveOverlappingTimes(requesterExistingShift, entry)) {
        return false;
      }

      const targetExistingShift =
        scheduleEntries.find(
          (candidate) =>
            candidate.employeeId === entry.employeeId && candidate.date === shiftEntry.date,
        ) ?? null;

      return !entriesHaveOverlappingTimes(targetExistingShift, shiftEntry);
    });
  }, [
    linkedEmployeeId,
    linkedEmployeeFocusAreaIds,
    scheduleEntries,
    shiftEntry,
    swapOptionsQuery.data?.entries,
    timeZone,
  ]);
  const swapSections = useMemo(
    () => buildScheduleSections(swapTargetOptions, "team", timeZone),
    [swapTargetOptions, timeZone],
  );
  const swapCountsByDate = useMemo(
    () => new Map(swapSections.map((section) => [section.date, section.entries.length])),
    [swapSections],
  );
  const swapNavigationDates = useMemo(
    () =>
      getDateRange(teamScheduleRange.startDate, teamScheduleRange.endDate).filter(
        (date) => date >= todayDateKey,
      ),
    [teamScheduleRange.endDate, teamScheduleRange.startDate, todayDateKey],
  );
  const eligibleSwapWeekStarts = useMemo(() => {
    const seen = new Set<string>();
    const weekStarts: string[] = [];

    for (const date of swapNavigationDates) {
      if ((swapCountsByDate.get(date) ?? 0) === 0) {
        continue;
      }

      const weekStart = getScheduleWeekStartDate(date);
      if (!seen.has(weekStart)) {
        seen.add(weekStart);
        weekStarts.push(weekStart);
      }
    }

    return weekStarts.sort();
  }, [swapCountsByDate, swapNavigationDates]);
  const previousEligibleSwapWeekStart =
    activeSwapWeekStart == null
      ? null
      : ([...eligibleSwapWeekStarts]
          .reverse()
          .find((weekStart) => weekStart < activeSwapWeekStart) ?? null);
  const nextEligibleSwapWeekStart =
    activeSwapWeekStart == null
      ? null
      : (eligibleSwapWeekStarts.find((weekStart) => weekStart > activeSwapWeekStart) ?? null);
  const swapWeekDates = useMemo(
    () => (activeSwapWeekStart ? getWeekDates(activeSwapWeekStart) : []),
    [activeSwapWeekStart],
  );
  const swapSectionsByDate = useMemo(
    () => new Map(swapSections.map((section) => [section.date, section])),
    [swapSections],
  );
  const selectedTargetEntry =
    selectedTargetShift == null
      ? null
      : (swapTargetOptions.find((entry) => {
          return (
            entry.employeeId === selectedTargetShift.employeeId &&
            entry.date === selectedTargetShift.date
          );
        }) ?? null);
  const selectedSwapDateIsAvailable = selectedSwapDate
    ? swapWeekDates.includes(selectedSwapDate)
    : false;
  const firstEligibleSwapDate =
    swapWeekDates.find((date) => swapSectionsByDate.has(date)) ?? swapWeekDates[0] ?? null;
  const activeSwapDate =
    selectedTargetEntry?.date ??
    (selectedSwapDateIsAvailable ? selectedSwapDate : null) ??
    firstEligibleSwapDate ??
    null;
  const activeSwapSection =
    activeSwapDate == null ? null : (swapSectionsByDate.get(activeSwapDate) ?? null);
  const visibleSwapTargetOptions = activeSwapSection?.entries ?? [];
  const targetedPickupOptions = useMemo(() => {
    if (!shiftEntry || !linkedEmployeeId) {
      return [];
    }

    const requesterRequiredFocusAreaIds = getScheduleEntryRequiredFocusAreaIds(shiftEntry);

    return (teamScheduleQuery.data?.entries ?? [])
      .filter((entry) => {
        return (
          entry.date === shiftEntry.date &&
          entry.employeeId !== linkedEmployeeId &&
          entry.publishedAt != null &&
          getScheduleEntryAbsenceTypeId(entry) != null &&
          canWorkRequiredFocusAreas(entry.employeeFocusAreaIds, requesterRequiredFocusAreaIds)
        );
      })
      .sort((left, right) => {
        const seniorityComparison =
          (employeeSeniorityById.get(left.employeeId) ??
            left.employeeSeniority ??
            Number.MAX_SAFE_INTEGER) -
          (employeeSeniorityById.get(right.employeeId) ??
            right.employeeSeniority ??
            Number.MAX_SAFE_INTEGER);

        if (seniorityComparison !== 0) {
          return seniorityComparison;
        }

        return left.employeeName.localeCompare(right.employeeName);
      });
  }, [employeeSeniorityById, linkedEmployeeId, shiftEntry, teamScheduleQuery.data?.entries]);
  const selectedTargetedPickupEntry = selectedTargetedPickupEmployeeId
    ? (targetedPickupOptions.find(
        (entry) => entry.employeeId === selectedTargetedPickupEmployeeId,
      ) ?? null)
    : null;
  const selectedCalloffAbsenceType =
    selectedCalloffAbsenceTypeId == null
      ? null
      : (activeAbsenceTypes.find(
          (absenceType) => absenceType.id === selectedCalloffAbsenceTypeId,
        ) ?? null);
  const requestAvailability = getShiftRequestAvailability({
    entry: shiftEntry,
    linkedEmployeeId,
    timeZone,
    isCheckingExistingRequests,
    hasExistingRequestCheckError: hasShiftRequestCheckError,
    hasActiveRequest: activeShiftRequest != null,
  });
  const canCreateRequestsForShift = requestAvailability.canDrop;
  const canCreateSwapForShift = requestAvailability.canSwap;
  const canSubmitRequest = Boolean(
    linkedEmployeeId && shiftEntry && requestMode === "swap" && selectedTargetEntry,
  );
  // The team schedule counts even when it isn't strictly needed to resolve
  // *this* shift: the "Working with" section reads from it, so leaving it out
  // cleared the page skeleton and then painted a second one inside that
  // section — on your own shift, every single time. Its error is "resolved"
  // too, because that section renders its own banner for it.
  // `!canLoadTeamSchedule` first: the query is disabled for a user viewing
  // their own shift without team-schedule permission, and a disabled query
  // never resolves, so `hasData` would stay false forever and hand the error
  // and offline branches a page that had actually loaded fine.
  const teamScheduleResolved =
    !canLoadTeamSchedule ||
    teamScheduleQuery.data !== undefined ||
    Boolean(teamScheduleQuery.error);
  const contentState = useMobileContentState({
    hasData: Boolean(shiftEntry) && Boolean(bootstrapQuery.data) && teamScheduleResolved,
    isLoading: bootstrapQuery.isLoading || myScheduleQuery.isLoading || teamScheduleQuery.isLoading,
    error:
      bootstrapQuery.error ??
      myScheduleQuery.error ??
      (needsTeamScheduleForShift ? teamScheduleQuery.error : null),
  });
  const timeRange = shiftEntry ? getScheduleEntryTimeRange(shiftEntry) : null;
  // The same status line as Home's shift card, so the card reads the same here.
  const detailStatus = shiftEntry
    ? getHeroStatus({
        nextShift: isOwnShift ? nextShift : undefined,
        isAbsence: getScheduleEntryAbsenceTypeId(shiftEntry) != null,
        date: shiftEntry.date,
        start: getScheduleEntryStartTime(shiftEntry),
        end: getScheduleEntryEndTime(shiftEntry),
        todayDate: todayDateKey,
        now: getCurrentDateTimeParts(timeZone).timeKey,
      })
    : null;
  const detailTiming =
    shiftEntry && detailStatus
      ? getHeroTiming(
          shiftEntry,
          getScheduleEntryStartTime(shiftEntry),
          getScheduleEntryEndTime(shiftEntry),
          detailStatus,
          todayDateKey,
          getCurrentDateTimeParts(timeZone).timeKey,
        )
      : null;
  const shiftSegments = shiftEntry ? getScheduleEntrySegments(shiftEntry) : [];
  const actionSegmentOptions = shiftEntry ? getActionSegmentOptions(shiftEntry) : [];
  const firstRequestableRequesterSegmentIndex =
    shiftEntry == null
      ? 0
      : (actionSegmentOptions.find(
          (option) => !hasScheduleEntrySegmentStarted(shiftEntry, timeZone, option.segmentIndex),
        )?.segmentIndex ?? 0);
  const requesterSegmentIndexForRequest =
    actionSegmentOptions.length > 1 ? selectedRequesterSegmentIndex : undefined;
  const selectedRequesterShiftLabel = shiftEntry
    ? getActionSegmentLabel(shiftEntry, selectedRequesterSegmentIndex)
    : "";
  const splitSegments = shiftEntry ? getSplitShiftSegmentsForEntry(shiftEntry) : [];
  const hasSplitShift = splitSegments.length > 1;
  // Two shifts each carry their own status, so the card says which is on duty.
  const segmentStatuses =
    shiftEntry && hasSplitShift
      ? getSegmentHeroStatuses({
          segments: shiftSegments.map((segment) => ({
            start: getSegmentStartTime(segment),
            end: getSegmentEndTime(segment),
          })),
          date: shiftEntry.date,
          todayDate: todayDateKey,
          now: getCurrentDateTimeParts(timeZone).timeKey,
          nextShift: isOwnShift ? nextShift : undefined,
        })
      : [];
  const shiftmateSegmentGroups = useMemo(
    () => (hasSplitShift ? buildShiftmateSegmentGroups(shiftEntry, scheduleEntries) : []),
    [hasSplitShift, scheduleEntries, shiftEntry],
  );
  const hasGroupedShiftmates = shiftmateSegmentGroups.some((group) => group.entries.length > 0);
  const hasMultipleSegments = shiftSegments.length > 1;
  const primarySegment = shiftSegments[0] ?? null;
  const primarySegmentTimeRange = primarySegment
    ? getScheduleEntrySegmentTimeRange(primarySegment)
    : null;
  const publishedAtLabel = shiftEntry ? formatPublishedAt(shiftEntry.publishedAt, timeZone) : null;
  const publishedSummary = shiftEntry
    ? formatPublishedSummary(shiftEntry.publishedByName, publishedAtLabel)
    : null;
  const focusAreaName = shiftEntry ? getMobileScheduleEntryDisplayFocusAreaName(shiftEntry) : null;
  const jobChip = shiftEntry ? getEntryJobChip(mobileColors, isDark, shiftEntry) : null;
  const detailCardTitle = hasSplitShift
    ? `${splitSegments.length} shifts`
    : shiftEntry
      ? getScheduleEntryTitle(shiftEntry)
      : "";
  const daySummary = shiftEntry ? formatDayShiftSummary(shiftEntry.date, splitSegments) : null;
  const isViewingOtherEmployee = Boolean(shiftEntry && shiftEntry.employeeId !== linkedEmployeeId);
  const detailTitleChip = !hasMultipleSegments ? jobChip : null;
  // A worked cell's absence for the rest of the day (item 45), after its shifts.
  const restOfDayChip = buildRestOfDayAbsenceChip(mobileColors, isDark, shiftEntry);
  // Part of the shift called off: the bar names and times the absence, so its row goes.
  const detailCallOff = shiftEntry ? getSegmentCallOff(shiftEntry, null) : null;
  // The bar names the absence too, so its pill would only repeat it.
  const restOfDayPill = detailCallOff ? null : restOfDayChip;
  // Same rule the home card applies: when the chip already names the thing (an
  // absence type, a general shift), the heading above it would only repeat the
  // word, so the eyebrow and the pill carry it alone.
  const shouldShowDetailTitle =
    hasSplitShift || shouldShowMePrimaryTitle(detailCardTitle, detailTitleChip);
  const shouldRenderTitlePills = Boolean(
    !hasSplitShift && (detailTitleChip || primarySegment?.isMentored),
  );

  const shouldShowShiftmates = Boolean(
    canViewTeamSchedule &&
    shiftEntry &&
    getScheduleEntryAbsenceTypeId(shiftEntry) == null &&
    !isGeneralDetailEntry(shiftEntry),
  );
  // No `isLoading` term: the screen's own gate now waits on the team schedule,
  // so by the time this renders the list is either populated or the load
  // failure has already been toasted (see the effect near `teamScheduleQuery`)
  // and there is nothing left for this section to show.
  const shouldRenderShiftmatesSection = Boolean(
    shouldShowShiftmates && (shiftmates.length > 0 || hasGroupedShiftmates),
  );
  const manualRefresh = useManualRefresh(() =>
    Promise.all([
      bootstrapQuery.refetch(),
      myScheduleQuery.refetch(),
      teamScheduleQuery.refetch(),
      requestsQuery.refetch(),
      swapOptionsQuery.refetch(),
    ]),
  );

  // Selections only, never the mode: the unsaved-changes guard runs this on
  // every exit, and closing the sheet from inside it would tear the sheet and
  // the discard confirmation down in one commit. UIKit drops the second of two
  // simultaneous modal dismissals and the sheet stays on screen.
  function resetRequestSelections() {
    setCoverageRequestType(null);
    setSelectedTargetShift(null);
    setSelectedRequesterSegmentIndex(firstRequestableRequesterSegmentIndex);
    setSelectedSwapDate(null);
    setSelectedTargetedPickupEmployeeId(null);
    setSelectedCalloffAbsenceTypeId(null);
  }

  // Two shifts each carry their own Drop shift | Swap, so the request opens on
  // the shift it was asked from and the sheet doesn't ask again.
  function openRequestForSegment(nextMode: RequestMode, segment: MobileScheduleEntrySegment) {
    resetRequestMode(nextMode);
    const option = actionSegmentOptions.find((candidate) =>
      doScheduleSegmentsMatch(candidate.segment, segment),
    );
    if (option) setSelectedRequesterSegmentIndex(option.segmentIndex);
  }

  function resetRequestMode(nextMode: RequestMode) {
    setRequestMode(nextMode);
    resetRequestSelections();
    createRequestMutation.reset();
    setSwapWeekStartDate(
      nextMode === "swap"
        ? range.startDate
          ? getScheduleWeekStartDate(range.startDate)
          : shiftDate
            ? getScheduleWeekStartDate(shiftDate)
            : null
        : null,
    );
  }

  // A request that is one tap from being sent is the thing worth a discard
  // question, and it is the same moment the footer offers Submit: a swap
  // target, an absence reason, or the teammate a pickup names. The steps
  // before it (drop or pick up, which segment) are one tap to redo, and asking
  // "Discard this request?" after those read as the close button being broken.
  const hasSubmittableRequest =
    (requestMode === "swap" && !!selectedTargetEntry && !!shiftEntry) ||
    (requestMode === "coverage" &&
      !!shiftEntry &&
      ((coverageRequestType === "pickup" && !!selectedTargetedPickupEntry) ||
        (coverageRequestType === "calloff" && !!selectedCalloffAbsenceType)));

  // Leaving the sheet open is what makes this a guard: a dragged sheet settles
  // back into place while the confirmation sits on top of it. `onClose` is
  // what closes the sheet, kept apart from `onDiscard` so the guard can
  // sequence the confirmation's dismissal before the sheet's.
  const requestGuard = useUnsavedChangesGuard({
    isDirty: hasSubmittableRequest,
    disabled: createRequestMutation.isPending,
    title: "Discard this request?",
    body: "Your selections won't be saved.",
    onDiscard: resetRequestSelections,
    onClose: () => resetRequestMode(null),
  });
  const createRequestError = createRequestMutation.error
    ? getClientFriendlyErrorMessage(createRequestMutation.error, "We couldn't create that request.")
    : null;

  function submitSwapRequest() {
    if (!linkedEmployeeId || !shiftEntry || requestMode !== "swap") {
      return;
    }

    if (!selectedTargetShift) {
      return;
    }

    createRequestMutation.mutate({
      type: "swap",
      requesterEmpId: linkedEmployeeId,
      requesterShiftDate: shiftEntry.date,
      requesterSegmentIndex: requesterSegmentIndexForRequest,
      targetEmpId: selectedTargetShift?.employeeId,
      targetShiftDate: selectedTargetShift?.date,
      targetSegmentIndex: selectedTargetShift?.segmentIndex,
    });
  }

  function submitCoverageRequest(
    type: "pickup" | "calloff",
    options?: {
      absenceTypeId?: number;
      targetEmpId?: string;
      targetShiftDate?: string;
    },
  ) {
    if (!linkedEmployeeId || !shiftEntry) {
      return;
    }

    if (type === "calloff" && options?.absenceTypeId == null) {
      return;
    }

    createRequestMutation.mutate({
      type,
      requesterEmpId: linkedEmployeeId,
      requesterShiftDate: shiftEntry.date,
      requesterSegmentIndex: requesterSegmentIndexForRequest,
      targetEmpId: options?.targetEmpId,
      targetShiftDate: options?.targetShiftDate,
      absenceTypeId: options?.absenceTypeId,
    });
  }

  // Only a call-off asks twice: it takes the requester off the roster, and
  // the absence is what a manager sees. A pickup offer or a swap is a request
  // the other party still has to accept, so its Submit is the commitment.
  function confirmCoverageRequest(
    type: "pickup" | "calloff",
    options?: { absenceTypeId?: number; absenceTypeLabel?: string },
  ) {
    if (!shiftEntry) {
      return;
    }

    if (type === "pickup") {
      submitCoverageRequest("pickup", { absenceTypeId: options?.absenceTypeId });
      return;
    }

    const shiftLabel = selectedRequesterShiftLabel;
    const shiftDateLabel = formatShiftDate(shiftEntry.date);
    const absenceTypeLabel = options?.absenceTypeLabel ?? "selected";

    setPendingConfirmation({
      title: "Submit this call-off?",
      body: canApproveShiftRequests
        ? `You'll be marked ${absenceTypeLabel} for your ${shiftLabel} shift on ${shiftDateLabel}. You can approve requests, so it goes on the schedule right away.`
        : `If it's approved, you'll be marked ${absenceTypeLabel} for your ${shiftLabel} shift on ${shiftDateLabel}.`,
      confirmLabel: "Call off",
      confirmTone: "danger",
      onConfirm: () =>
        submitCoverageRequest("calloff", {
          absenceTypeId: options?.absenceTypeId,
        }),
    });
  }

  function confirmTargetedPickupRequest(entry: MobileScheduleEntry) {
    if (!shiftEntry) {
      return;
    }

    const absenceTypeId = getScheduleEntryAbsenceTypeId(entry);

    if (absenceTypeId == null) {
      return;
    }

    submitCoverageRequest("pickup", {
      targetEmpId: entry.employeeId,
      targetShiftDate: shiftEntry.date,
      absenceTypeId,
    });
  }

  // An offer is ready as soon as it is one, since Everyone is already picked;
  // a call-off still needs its reason.
  const canSubmitCoverageRequest =
    coverageRequestType === "pickup" ||
    (coverageRequestType === "calloff" && selectedCalloffAbsenceType != null);

  function handleSubmitCoverageRequest() {
    if (coverageRequestType === "pickup") {
      if (selectedTargetedPickupEntry) confirmTargetedPickupRequest(selectedTargetedPickupEntry);
      else confirmCoverageRequest("pickup");
      return;
    }
    if (coverageRequestType === "calloff" && selectedCalloffAbsenceType) {
      confirmCoverageRequest("calloff", {
        absenceTypeId: selectedCalloffAbsenceType.id,
        absenceTypeLabel: getAbsenceTypeOptionLabel(selectedCalloffAbsenceType),
      });
    }
  }

  function handleSubmitRequest() {
    if (!shiftEntry || !selectedTargetShift || !selectedTargetEntry) {
      return;
    }

    submitSwapRequest();
  }

  function handleSwapWeek(delta: 1 | -1) {
    const nextWeekStart = delta < 0 ? previousEligibleSwapWeekStart : nextEligibleSwapWeekStart;

    if (!nextWeekStart) {
      return;
    }

    const firstEligibleDate =
      getWeekDates(nextWeekStart).find((date) => swapSectionsByDate.has(date)) ?? nextWeekStart;

    setSwapWeekStartDate(nextWeekStart);
    setSelectedSwapDate(firstEligibleDate);
    setSelectedTargetShift(null);
  }

  // The sheets draw a footer shell (hairline, padding) whenever a footer is
  // passed, so an always-truthy fragment left an empty band under the body
  // until a choice was made. Only hand the footer over when it has content.
  const hasRequestSheetFooter =
    !!createRequestError ||
    hasSubmittableRequest ||
    (requestMode === "coverage" && coverageRequestType != null && !!shiftEntry);
  // Both confirmations a request sheet can raise: the descriptor one from
  // its Submit (call-off), the guard one from Close with a choice made. As
  // an overlay inside the sheet's own Modal, because UIKit refuses to
  // present a second controller while the sheet is up ("already
  // presenting"), so a root-level Modal never appeared and the button did
  // nothing.
  const requestConfirmations = (presentation: "modal" | "inline") => (
    <>
      <ConfirmationModal
        body={pendingConfirmation?.body}
        confirmLabel={pendingConfirmation?.confirmLabel ?? "Confirm"}
        confirmTone={pendingConfirmation?.confirmTone ?? "primary"}
        loading={createRequestMutation.isPending}
        onCancel={() => setPendingConfirmation(null)}
        onConfirm={() => {
          const action = pendingConfirmation?.onConfirm;
          setPendingConfirmation(null);
          action?.();
        }}
        presentation={presentation}
        title={pendingConfirmation?.title ?? "Confirm action?"}
        visible={pendingConfirmation != null}
      />
      <ConfirmationModal presentation={presentation} {...requestGuard.confirmationProps} />
    </>
  );
  const requestSheetOverlay = requestConfirmations("inline");

  const requestSheetFooter = hasRequestSheetFooter ? (
    <>
      {createRequestError ? <InlineError message={createRequestError} /> : null}
      {requestMode === "swap" && selectedTargetEntry && shiftEntry ? (
        <SheetActions
          primaryAction={
            <Button
              disabled={!canSubmitRequest || createRequestMutation.isPending}
              label="Submit"
              loading={createRequestMutation.isPending}
              onPress={handleSubmitRequest}
            />
          }
        >
          <Button
            disabled={createRequestMutation.isPending}
            label="Back"
            onPress={() => {
              setSelectedSwapDate(selectedTargetEntry.date);
              setSelectedTargetShift(null);
            }}
            tone="neutral"
          />
        </SheetActions>
      ) : null}

      {requestMode === "coverage" && coverageRequestType && shiftEntry ? (
        <SheetActions
          primaryAction={
            <Button
              disabled={!canSubmitCoverageRequest || createRequestMutation.isPending}
              label="Submit"
              loading={createRequestMutation.isPending}
              onPress={handleSubmitCoverageRequest}
            />
          }
        >
          <Button
            disabled={createRequestMutation.isPending}
            label="Back"
            onPress={() => {
              setCoverageRequestType(null);
              setSelectedTargetedPickupEmployeeId(null);
              setSelectedCalloffAbsenceTypeId(null);
            }}
            tone="neutral"
          />
        </SheetActions>
      ) : null}
    </>
  ) : undefined;
  const requestSheetBody = (
    <View style={styles.modalContent}>
      {actionSegmentOptions.length > 1 && !hasSplitShift && shiftEntry ? (
        <ActionSegmentSelector
          disabled={createRequestMutation.isPending}
          entry={shiftEntry}
          isOptionDisabled={(segmentIndex) =>
            hasScheduleEntrySegmentStarted(shiftEntry, timeZone, segmentIndex)
          }
          options={actionSegmentOptions}
          selectedIndex={selectedRequesterSegmentIndex}
          onSelect={setSelectedRequesterSegmentIndex}
        />
      ) : null}
      {requestMode === "coverage" ? (
        <View style={styles.subsection}>
          {/* Once one is picked the other steps aside, so the sheet holds
              only what that choice still asks; Back brings both back. */}
          <View style={styles.coverageOptionList}>
            {coverageRequestType !== "calloff" ? (
              <CoverageOptionCard
                active={coverageRequestType === "pickup"}
                body="Stays yours until a claim is approved."
                disabled={createRequestMutation.isPending}
                onPress={() => {
                  setCoverageRequestType("pickup");
                  setSelectedCalloffAbsenceTypeId(null);
                }}
                title="Offer for pickup"
                tone="neutral"
              />
            ) : null}
            {coverageRequestType !== "pickup" ? (
              <CoverageOptionCard
                active={coverageRequestType === "calloff"}
                body="You're marked absent once approved, and the shift opens for pickup."
                disabled={createRequestMutation.isPending || activeAbsenceTypes.length === 0}
                onPress={() => {
                  setCoverageRequestType("calloff");
                  setSelectedTargetedPickupEmployeeId(null);
                }}
                title="Call off"
                tone="danger"
              />
            ) : null}
          </View>
          {coverageRequestType == null && activeAbsenceTypes.length === 0 ? (
            <Text style={styles.coverageNotice}>
              {"Calling off isn't set up for your organization yet. Ask an Admin."}
            </Text>
          ) : null}
          {coverageRequestType === "pickup" ? (
            // One pick-one list: anyone, or a teammate who is off that day
            // and so free to take it. It used to be a button and a second
            // list under two headings, two ways to send from one card.
            <SelectionSection label="Offer it to">
              <SelectionRow
                detail="Anyone who can work it can claim it."
                disabled={createRequestMutation.isPending}
                label="Everyone"
                onPress={() => setSelectedTargetedPickupEmployeeId(null)}
                selected={selectedTargetedPickupEmployeeId == null}
              />
              {targetedPickupOptions.map((entry) => (
                <SelectionRow
                  detail={getPickupTargetDetailLabel(activeAbsenceTypes, entry)}
                  disabled={createRequestMutation.isPending}
                  key={`${entry.employeeId}-${entry.date}`}
                  label={entry.employeeName}
                  onPress={() => setSelectedTargetedPickupEmployeeId(entry.employeeId)}
                  selected={selectedTargetedPickupEmployeeId === entry.employeeId}
                />
              ))}
            </SelectionSection>
          ) : null}
          {coverageRequestType === "calloff" ? (
            // The same ring-and-check list every other pick-one uses. Tapping
            // the chosen reason again clears it.
            <SelectionSection label="Absence reason">
              {activeAbsenceTypes.map((absenceType) => (
                <SelectionRow
                  disabled={createRequestMutation.isPending}
                  key={absenceType.id}
                  label={getAbsenceTypeOptionLabel(absenceType)}
                  onPress={() =>
                    setSelectedCalloffAbsenceTypeId(
                      selectedCalloffAbsenceTypeId === absenceType.id ? null : absenceType.id,
                    )
                  }
                  selected={selectedCalloffAbsenceTypeId === absenceType.id}
                />
              ))}
            </SelectionSection>
          ) : null}
        </View>
      ) : null}

      {requestMode === "swap" ? (
        <View style={styles.subsection}>
          {shiftEntry ? (
            <>
              <View style={styles.swapSummaryList}>
                <SwapSummaryCard
                  entry={shiftEntry}
                  label={selectedTargetEntry ? "You give" : "Your shift"}
                  segmentIndex={selectedRequesterSegmentIndex}
                />
                {selectedTargetEntry ? (
                  <SwapSummaryCard
                    entry={selectedTargetEntry}
                    label="You get"
                    segmentIndex={selectedTargetShift?.segmentIndex ?? 0}
                    summaryNote={`From ${selectedTargetEntry.employeeName}`}
                  />
                ) : null}
              </View>
              {/* Once a teammate's shift is picked, the trade above says it
                  all; Back reopens the list. */}
              {selectedTargetEntry ? null : (
                <View style={styles.modalInlinePanel}>
                  <Text style={styles.subsectionLabel}>Eligible teammates</Text>
                  {/* The app's only text-based loading state and only
                    icon-less, retry-less error lived here. Both now read
                    like every other surface. */}
                  {swapOptionsQuery.isLoading ? (
                    showSwapOptionsSkeleton ? (
                      <CardRowListSkeleton rows={2} />
                    ) : null
                  ) : swapOptionsQuery.error ? (
                    <StatusBanner
                      actionLabel="Try again"
                      body={getQueryErrorMessage(
                        swapOptionsQuery.error,
                        "We couldn't load teammate shifts.",
                      )}
                      title="Couldn't load teammate shifts"
                      onAction={() => {
                        void swapOptionsQuery.refetch();
                      }}
                    />
                  ) : swapTargetOptions.length === 0 ? (
                    <EmptyStateCard
                      compact
                      title="No shifts to swap with"
                      body="Teammates' shifts you could swap with show here once published."
                    />
                  ) : (
                    <View style={styles.swapDateFilteredList}>
                      <View style={styles.swapWeekNav}>
                        <Button
                          accessibilityLabel="Go to previous week"
                          disabled={previousEligibleSwapWeekStart == null}
                          icon="chevron-back"
                          iconOnly
                          shape="squircle"
                          tone="secondary"
                          onPress={() => handleSwapWeek(-1)}
                        />
                        <Text style={styles.swapWeekRangeLabel}>
                          {activeSwapWeekStart ? formatWeekRangeLabel(activeSwapWeekStart) : ""}
                        </Text>
                        <Button
                          accessibilityLabel="Go to next week"
                          disabled={nextEligibleSwapWeekStart == null}
                          icon="chevron-forward"
                          iconOnly
                          shape="squircle"
                          tone="secondary"
                          onPress={() => handleSwapWeek(1)}
                        />
                      </View>
                      <View accessibilityLabel="Eligible swap dates" style={styles.swapDateGrid}>
                        {swapWeekDates.map((date) => (
                          <SwapDateChip
                            key={date}
                            active={date === activeSwapDate}
                            count={swapSectionsByDate.get(date)?.entries.length ?? 0}
                            date={date}
                            onPress={() => {
                              setSelectedSwapDate(date);
                              setSelectedTargetShift(null);
                            }}
                          />
                        ))}
                      </View>
                      {activeSwapSection ? (
                        <View style={styles.swapOptions}>
                          {visibleSwapTargetOptions
                            .flatMap((entry) => {
                              const options = getActionSegmentOptions(entry);
                              const targetOptions =
                                options.length > 1
                                  ? options.filter(
                                      (option) =>
                                        !hasScheduleEntrySegmentStarted(
                                          entry,
                                          timeZone,
                                          option.segmentIndex,
                                        ),
                                    )
                                  : options[0]
                                    ? hasScheduleEntrySegmentStarted(
                                        entry,
                                        timeZone,
                                        options[0].segmentIndex,
                                      )
                                      ? []
                                      : [options[0]]
                                    : [];
                              return targetOptions.map((option) => ({
                                entry,
                                segmentIndex: option.segmentIndex,
                                split: options.length > 1,
                              }));
                            })
                            .map(({ entry, segmentIndex, split }, index) => (
                              <SwapOptionCard
                                key={`${entry.employeeId}-${entry.date}-${segmentIndex}`}
                                first={index === 0}
                                active={
                                  selectedTargetShift?.employeeId === entry.employeeId &&
                                  selectedTargetShift?.date === entry.date &&
                                  (selectedTargetShift.segmentIndex ?? 0) === segmentIndex
                                }
                                entry={entry}
                                segmentIndex={segmentIndex}
                                onPress={() =>
                                  setSelectedTargetShift({
                                    employeeId: entry.employeeId,
                                    date: entry.date,
                                    segmentIndex: split ? segmentIndex : undefined,
                                  })
                                }
                              />
                            ))}
                        </View>
                      ) : null}
                    </View>
                  )}
                </View>
              )}
            </>
          ) : (
            <Text style={styles.subsectionBody}>Refreshing shift details.</Text>
          )}
        </View>
      ) : null}
    </View>
  );
  return (
    <Screen
      bottomPaddingMode="stack"
      refreshing={manualRefresh.isRefreshing}
      onRefresh={manualRefresh.refresh}
      // A skeleton is a placeholder, not content: it must not scroll, and there
      // is nothing to pull-to-refresh while the thing is already loading.
      // Everything else scrolls — `Screen`'s `flexGrow: 1` gives a `fillScreen`
      // state real space to centre in without leaving scroll mode.
      scrollEnabled={contentState.kind !== "loading"}
    >
      {contentState.kind === "loading" ? (
        contentState.showSkeleton ? (
          // Drop and Swap belong to the viewer's own shift, and "Working
          // with" to a viewer who may see the team schedule; both are known
          // from bootstrap before the shift arrives. Unknown reads as absent,
          // the smaller page being the safer guess.
          <ShiftDetailSkeleton
            showActions={Boolean(linkedEmployeeId) && employeeId === linkedEmployeeId}
            showShiftmates={canViewTeamSchedule}
          />
        ) : null
      ) : contentState.kind === "error" ? (
        <StatusBanner
          actionLabel="Try again"
          body={contentState.message}
          cause={contentState.reason}
          fillScreen
          title="Couldn't load shift"
          variant="centered"
          onAction={() => {
            void Promise.all([
              bootstrapQuery.refetch(),
              myScheduleQuery.refetch(),
              teamScheduleQuery.refetch(),
            ]);
          }}
        />
      ) : !employeeId || !shiftDate || !shiftEntry ? (
        <EmptyStateCard
          fillScreen
          body="This shift isn't in the week you're viewing."
          scene="shift-not-found"
          title="Shift not found"
        />
      ) : (
        <>
          <View
            style={[styles.shiftDetailCard, embedded && styles.shiftDetailCardFlush]}
            testID="shift-detail-card"
          >
            <View style={styles.detailSummaryRow}>
              <View style={styles.detailSummaryContent}>
                <View style={styles.detailHeroHeader}>
                  <View style={styles.detailHeroCopy}>
                    {detailStatus &&
                    !hasSplitShift &&
                    showsHeroStatus(detailStatus, shiftEntry.date, todayDateKey) ? (
                      <HeroStatusBadge status={detailStatus} />
                    ) : null}
                    {shouldShowDetailTitle ? (
                      // Wraps rather than truncating, its badge after it, as on Home.
                      <View style={styles.detailHeroTitleRow}>
                        <Text
                          maxFontSizeMultiplier={MAX_FONT_SCALE}
                          style={[styles.detailHeroTitle, styles.detailHeroTitleInline]}
                        >
                          {detailCardTitle}
                        </Text>
                        <ShiftChangeBadge change={hasSplitShift ? null : shiftTagChange} />
                      </View>
                    ) : null}
                    {hasSplitShift && daySummary ? (
                      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.detailDaySummary}>
                        {daySummary}
                      </Text>
                    ) : null}
                    {!hasSplitShift &&
                    (shouldRenderTitlePills || shiftTagChange || restOfDayPill) ? (
                      <View style={styles.detailHeroPillRow}>
                        {detailTitleChip || primarySegment?.isMentored ? (
                          <DetailHeaderJobPill
                            chip={detailTitleChip}
                            isMentored={primarySegment?.isMentored === true}
                          />
                        ) : null}
                        {restOfDayPill ? <AbsenceMark label={restOfDayPill.label} /> : null}
                        {!shouldShowDetailTitle ? (
                          <ShiftChangeBadge change={hasSplitShift ? null : shiftTagChange} />
                        ) : null}
                      </View>
                    ) : null}
                    {isViewingOtherEmployee && shiftEntry.employeeName ? (
                      <Text style={styles.detailEmployeeName}>{shiftEntry.employeeName}</Text>
                    ) : null}
                  </View>
                </View>
              </View>
              <DetailDateTile date={shiftEntry.date} />
            </View>

            <View style={styles.detailInfoStack}>
              {hasSplitShift ? <View style={styles.detailHeaderRule} /> : null}
              {hasSplitShift ? (
                <ShiftEntrySegmentList
                  entry={shiftEntry}
                  getSegmentStatus={(_segment, index) => {
                    const status = segmentStatuses[index];
                    return status && showsHeroStatus(status, shiftEntry.date, todayDateKey)
                      ? status
                      : null;
                  }}
                  now={{ date: todayDateKey, time: getCurrentDateTimeParts(timeZone).timeKey }}
                  renderSegmentActions={
                    canCreateRequestsForShift
                      ? (segment) => {
                          const option = actionSegmentOptions.find((candidate) =>
                            doScheduleSegmentsMatch(candidate.segment, segment),
                          );
                          if (
                            !option ||
                            hasScheduleEntrySegmentStarted(
                              shiftEntry,
                              timeZone,
                              option.segmentIndex,
                            )
                          ) {
                            return null;
                          }
                          return (
                            <View style={styles.detailActionsRow}>
                              <View style={styles.detailActionButtonWrap}>
                                <Button
                                  accessibilityLabel={`Drop ${segment.shiftName ?? "shift"}`}
                                  disabled={createRequestMutation.isPending}
                                  fullWidth
                                  label="Drop shift"
                                  onPress={() => openRequestForSegment("coverage", segment)}
                                  shape="pill"
                                  size="sm"
                                  tone="neutral"
                                />
                              </View>
                              {canCreateSwapForShift ? (
                                <View style={styles.detailActionButtonWrap}>
                                  <Button
                                    accessibilityLabel={`Swap ${segment.shiftName ?? "shift"}`}
                                    disabled={createRequestMutation.isPending}
                                    fullWidth
                                    label="Swap"
                                    onPress={() => openRequestForSegment("swap", segment)}
                                    shape="pill"
                                    size="sm"
                                    tone="primary"
                                  />
                                </View>
                              ) : null}
                            </View>
                          );
                        }
                      : undefined
                  }
                  pastDayRule={pastDayRule}
                  suppressCountAccessibilityLabel
                  variant="detail"
                />
              ) : null}
              {!hasMultipleSegments && focusAreaName ? (
                <DetailInfoRow
                  iconName="location-outline"
                  label={focusAreaFieldLabel}
                  tone="green"
                  value={focusAreaName}
                />
              ) : null}
              {!hasMultipleSegments && timeRange ? (
                // Home's shift card's own row: the time, its countdown or time
                // left, and the progress bar while it runs.
                <View accessibilityLabel={`Shift time ${timeRange}`}>
                  <HeroTimeAndProgress surface timeRange={timeRange} timing={detailTiming} />
                </View>
              ) : null}
              {!hasMultipleSegments && detailCallOff ? (
                <CallOffBar live={detailTiming?.progress != null} stretches={detailCallOff} />
              ) : null}
              {restOfDayChip && !detailCallOff ? (
                <DetailInfoRow
                  iconName="calendar-clear-outline"
                  label={restOfDayAbsenceTimeLabel(shiftEntry) ? "Absence" : "Part of the day"}
                  tone="green"
                  value={
                    restOfDayAbsenceTimeLabel(shiftEntry)
                      ? `${restOfDayChip.label}, ${restOfDayAbsenceTimeLabel(shiftEntry)}, not worked`
                      : restOfDayChip.label
                  }
                />
              ) : null}
              {/* Two shifts carry their notes each under its own shift. */}
              {hasSplitShift ? null : <ScheduleNotesDetailRow entry={shiftEntry} />}
            </View>

            {canCreateRequestsForShift && !hasSplitShift ? (
              <View style={styles.detailActionsRow}>
                <View style={styles.detailActionButtonWrap}>
                  <Button
                    accessibilityLabel="Drop shift"
                    disabled={createRequestMutation.isPending}
                    fullWidth
                    icon="exit-outline"
                    label="Drop shift"
                    onPress={() => resetRequestMode("coverage")}
                    shape="pill"
                    size="md"
                    tone="neutral"
                  />
                </View>
                {canCreateSwapForShift ? (
                  <View style={styles.detailActionButtonWrap}>
                    <Button
                      accessibilityLabel="Swap"
                      disabled={createRequestMutation.isPending}
                      fullWidth
                      icon="swap-horizontal-outline"
                      label="Swap"
                      onPress={() => resetRequestMode("swap")}
                      shape="pill"
                      size="md"
                      tone="primary"
                    />
                  </View>
                ) : null}
              </View>
            ) : null}
            {requestAvailability.notice ? (
              <View style={styles.detailActionNotice}>
                <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.detailActionNoticeText}>
                  {requestAvailability.notice}
                </Text>
                {requestAvailability.canRetry ? (
                  <Button
                    fullWidth={false}
                    label="Try again"
                    loading={requestsQuery.isFetching}
                    onPress={() => requestsQuery.refetch()}
                    size="sm"
                    tone="secondary"
                  />
                ) : null}
              </View>
            ) : null}

            <PreviousShiftFooter entry={shiftEntry} focusAreaFieldLabel={focusAreaFieldLabel} />

            {publishedSummary ? (
              <DetailPublishedFooter
                publishedAtLabel={publishedAtLabel}
                publishedByName={shiftEntry.publishedByName}
                summary={publishedSummary}
              />
            ) : null}
          </View>

          {shouldRenderShiftmatesSection ? (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionTitle}>Working with</Text>
              {hasSplitShift ? (
                <ShiftmateSegmentGroups
                  groups={shiftmateSegmentGroups}
                  linkedEmployeeId={linkedEmployeeId}
                />
              ) : (
                <View style={styles.shiftmatesList}>
                  {shiftmates.map((entry, index) => (
                    <ShiftmateRow
                      key={`${entry.employeeId}-${entry.date}`}
                      entry={entry}
                      groupFocusAreaName={focusAreaName}
                      groupTimeRange={timeRange}
                      isFirst={index === 0}
                      linkedEmployeeId={linkedEmployeeId}
                    />
                  ))}
                </View>
              )}
            </View>
          ) : null}

          {showExistingRequestsSkeleton ? (
            <SkeletonCardSurface>
              <SkeletonLine
                style={{ marginBottom: mobileSpace.sm }}
                variant="screenTitle"
                width="60%"
              />
              <SkeletonLine variant="body" width="90%" />
            </SkeletonCardSurface>
          ) : null}
          {activeShiftRequest ? (
            <Card
              title="You already asked about this shift"
              body={`Your ${formatShiftRequestType(activeShiftRequest.type).toLowerCase()} request is ${formatShiftRequestStatus(activeShiftRequest.status).toLowerCase()}.`}
              detail={
                <View style={styles.activeRequestDetail}>
                  {formatShiftRequestNote(activeShiftRequest.adminNote) ? (
                    <Text style={styles.detailFootnote}>
                      {formatShiftRequestNote(activeShiftRequest.adminNote)}
                    </Text>
                  ) : null}
                  <ActionButtons
                    primaryAction={
                      <Button
                        label="View in Requests"
                        onPress={() =>
                          router.push({
                            pathname: "/(tabs)/requests",
                            params: { tab: "mine", requestId: activeShiftRequest.id },
                          })
                        }
                        size="sm"
                      />
                    }
                  >
                    <Button
                      label="Cancel request"
                      loading={cancelRequestFlow.pendingAction != null}
                      onPress={() =>
                        cancelRequestFlow.runRequestAction(activeShiftRequest.id, {
                          action: "cancel",
                          empId: activeShiftRequest.requesterEmpId,
                        })
                      }
                      size="sm"
                      tone="secondary"
                    />
                  </ActionButtons>
                </View>
              }
            />
          ) : null}
          {cancelRequestFlow.confirmationModal}
        </>
      )}
      {/* Drop and pickup are a short choice and stay in the bottom sheet.
          Swap browses weeks of teammates' shifts, which is a page's worth of
          task, so it takes the full-page sheet. Both read the same body and
          footer and exit through the same guard. */}
      <FullPageSheet
        dismissDisabled={createRequestMutation.isPending}
        footer={requestSheetFooter}
        hasUnsavedChanges={requestGuard.isDirty}
        title={getRequestModeTitle("swap")}
        visible={requestMode === "swap"}
        onDismiss={requestGuard.requestClose}
        overlay={requestSheetOverlay}
      >
        {requestSheetBody}
      </FullPageSheet>
      <BottomSheetModal
        // A request in flight can't be dragged, tapped or backed away from —
        // the same rule the old close button enforced on its own.
        dismissDisabled={createRequestMutation.isPending}
        footer={requestSheetFooter}
        hasUnsavedChanges={requestGuard.isDirty}
        header={<SheetHeader title={getRequestModeTitle(requestMode)} />}
        overlay={requestSheetOverlay}
        scrollable
        visible={requestMode === "coverage"}
        onDismiss={requestGuard.requestClose}
      >
        {requestSheetBody}
      </BottomSheetModal>
      {/* With no sheet up, the two confirmations are ordinary modals: the
          descriptor one routes the request list's own buttons, the guard one
          is only ever raised by a dismissal. While a sheet is up they ride
          inside it as overlays (see `requestSheetOverlay`). */}
      {requestMode == null ? requestConfirmations("modal") : null}
    </Screen>
  );
}

function getPickupTargetDetailLabel(
  absenceTypes: Array<{ id: number; label: string; name?: string | null }>,
  entry: MobileScheduleEntry,
) {
  return getAbsenceTypeLabelForEntry(absenceTypes, entry);
}

function DetailDateTile({ date }: { date: string }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const dateLabel = formatCompactScheduleDate(date);
  const dateParts = getCompactScheduleDateParts(date);

  return (
    <View accessibilityLabel={dateLabel} style={styles.detailDateTile}>
      <Text fit="fixed" style={styles.detailDateWeekday}>
        {dateParts.weekdayLabel}
      </Text>
      <Text fit="fixed" style={styles.detailDateDay}>
        {dateParts.dayLabel}
      </Text>
    </View>
  );
}

function DetailHeaderJobPill({
  chip,
  isMentored = false,
}: {
  chip: JobChip | null;
  isMentored?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  if (!chip) {
    return isMentored ? <MentoredPill /> : null;
  }

  // Absences use the category as the main heading and keep the specific
  // absence name in its compact pill. General shifts emphasize their name.
  if (!chip.eyebrowLabel) {
    return <DetailJobPill chip={chip} isMentored={isMentored} />;
  }

  return (
    <View style={styles.detailHeaderJobPillStack}>
      <Text
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        style={chip.kind === "absence" ? styles.detailHeroTitle : styles.detailHeaderJobPillEyebrow}
      >
        {chip.eyebrowLabel}
      </Text>
      <DetailJobPill
        chip={chip}
        eyebrowDisplay="outside"
        isMentored={isMentored}
        prominent={chip.kind !== "absence"}
      />
    </View>
  );
}

type DetailIconTone = "blue" | "green";

// Home's shift card draws its row icons at 20.
const DETAIL_ROW_ICON_SIZE = 20;

/**
 * A detail-card row's icon, drawn as Home's shift card draws its rows: a plain
 * glyph in the secondary ink, no tile, at a fixed size.
 */
function DetailIconTile({
  iconName,
  materialIconName,
}: {
  iconName?: keyof typeof Ionicons.glyphMap;
  /** A glyph Ionicons lacks, such as the schedule notes' sticky note. */
  materialIconName?: keyof typeof MaterialCommunityIcons.glyphMap;
  tone?: DetailIconTone;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <View style={styles.detailIconTile}>
      {materialIconName ? (
        <MaterialCommunityIcons
          color={mobileColors.textSecondary}
          name={materialIconName}
          size={DETAIL_ROW_ICON_SIZE}
        />
      ) : (
        <Ionicons color={mobileColors.textSecondary} name={iconName} size={DETAIL_ROW_ICON_SIZE} />
      )}
    </View>
  );
}

/**
 * The shift's schedule notes, spelled out. A double shift lists each half's
 * notes under that half's shift.
 */
function ScheduleNotesDetailRow({ entry }: { entry: MobileScheduleEntry }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const groups = isDeletedScheduleHistory(entry)
    ? []
    : scheduleNoteGroups(entry.indicators, getScheduleEntrySegments(entry));
  if (groups.length === 0) return null;

  return (
    <View style={styles.detailInfoRow} testID="shift-detail-schedule-notes">
      <DetailIconTile materialIconName="note-outline" tone="blue" />
      <View style={styles.detailInfoCopy}>
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.detailInfoLabel}>
          Schedule notes
        </Text>
        <View style={styles.detailNoteGroups}>
          {groups.map((group) => (
            <View key={group.key} style={styles.detailNoteGroup}>
              {group.title ? (
                <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.detailNoteGroupTitle}>
                  {group.title}
                </Text>
              ) : null}
              <ScheduleNoteLabels notes={group.notes} showIcon={false} textVariant="body" />
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

function DetailInfoRow({
  iconName,
  label,
  tone,
  value,
  prominent = false,
}: {
  iconName: keyof typeof Ionicons.glyphMap;
  label: string;
  tone: DetailIconTone;
  value: string;
  prominent?: boolean;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    // As on Home's shift card, the glyph says what the row is; the label is
    // still read aloud.
    <View accessibilityLabel={`${label} ${value}`} style={styles.detailInfoRow}>
      <DetailIconTile iconName={iconName} tone={tone} />
      <View style={styles.detailInfoCopy}>
        <Text
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          style={[styles.detailInfoValue, prominent && styles.detailTimeValue]}
        >
          {value}
        </Text>
      </View>
    </View>
  );
}

function getPreviousPresentationTitle(
  presentation: NonNullable<MobileScheduleEntry["change"]>["previousPresentation"],
): string {
  return presentation?.shiftName?.trim() || presentation?.label?.trim() || "Shift";
}

function getPreviousSegmentTitle(segment: MobileScheduleEntrySegment): string {
  return segment.shiftName?.trim() || segment.label?.trim() || "Shift";
}

function getPreviousPresentationFocusAreaName(
  presentation: NonNullable<MobileScheduleEntry["change"]>["previousPresentation"],
): string | null {
  if (!presentation) {
    return null;
  }

  // A general-shift segment deliberately has no focus area. Keeping this
  // guard at the display boundary prevents an older cached payload from
  // putting the focus "wings" back on a general shift in the history sheet.
  const hasRegularSegment = presentation.segments.some((segment) => segment.shiftId !== null);
  if (presentation.segments.length > 0 && !hasRegularSegment) {
    return null;
  }

  return presentation.displayFocusAreaName?.trim() || null;
}

function PreviousShiftFooter({
  entry,
  focusAreaFieldLabel,
}: {
  entry: MobileScheduleEntry;
  focusAreaFieldLabel: string;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const [showPreviousShift, setShowPreviousShift] = useState(false);
  const previous = entry.change?.previousPresentation ?? null;
  const shiftChange = entry.change?.shiftChange ?? null;
  const changeLines = useMemo(() => describeScheduleEntryChanges(entry), [entry]);

  // The whole day Before and After (item 46d); older servers send only the
  // previous presentation, which keeps the sheet below.
  if (shiftChange && shiftChange.kind !== "none") {
    return <ShiftChangeButton change={shiftChange} />;
  }

  if (!previous) {
    return null;
  }

  const previousSegments = previous.segments;
  const hasMultiplePreviousSegments = previousSegments.length > 1;
  const previousTimeRange = formatScheduleTimeRange(previous.startTime, previous.endTime);
  const previousFocusAreaName = getPreviousPresentationFocusAreaName(previous);

  return (
    <>
      <PressableRow
        accessibilityLabel="View previous shift"
        onPress={() => setShowPreviousShift(true)}
        style={styles.detailPreviousShiftFooter}
      >
        <Ionicons color={mobileColors.textSubtle} name="arrow-undo-outline" size={16} />
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.detailPreviousShiftText}>
          View previous shift
        </Text>
        <Ionicons color={mobileColors.textSubtle} name="chevron-forward" size={18} />
      </PressableRow>
      <BottomSheetModal
        accessibilityLabel="Dismiss previous shift details"
        debugName="Previous shift details"
        header={
          <SheetHeader title={hasMultiplePreviousSegments ? "Previous shifts" : "Previous shift"} />
        }
        visible={showPreviousShift}
        onDismiss={() => setShowPreviousShift(false)}
      >
        {changeLines.length > 0 ? (
          <View
            accessibilityLabel={`What changed: ${changeLines.join("; ")}`}
            style={styles.previousShiftChangeSummary}
          >
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.previousShiftChangeLabel}>
              What changed
            </Text>
            {changeLines.map((line, index) => (
              <Text
                key={`${index}-${line}`}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={styles.previousShiftChangeLine}
              >
                {line}
              </Text>
            ))}
          </View>
        ) : null}
        {hasMultiplePreviousSegments ? (
          <View style={styles.previousShiftSegmentList}>
            {previousSegments.map((segment, index) => {
              const segmentTimeRange = formatScheduleTimeRange(segment.startTime, segment.endTime);
              const segmentFocusAreaName =
                segment.shiftId === null ? null : segment.displayFocusAreaName?.trim() || null;
              const detailParts = [segmentFocusAreaName, segmentTimeRange].filter(
                (part): part is string => Boolean(part),
              );

              return (
                <View
                  key={`${index}-${segment.shiftName ?? segment.label ?? "shift"}`}
                  accessibilityLabel={`Previous shift ${getPreviousSegmentTitle(segment)}`}
                  style={[
                    styles.previousShiftSegment,
                    index > 0 && styles.previousShiftSegmentDivider,
                  ]}
                >
                  <Text
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                    style={styles.previousShiftSegmentTitle}
                  >
                    {getPreviousSegmentTitle(segment)}
                  </Text>
                  {detailParts.length > 0 ? (
                    <Text
                      maxFontSizeMultiplier={MAX_FONT_SCALE}
                      style={styles.previousShiftSegmentMeta}
                    >
                      {detailParts.join(" · ")}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : (
          <View style={styles.previousShiftSheetDetails}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.previousShiftSegmentTitle}>
              {getPreviousPresentationTitle(previous)}
            </Text>
            {previousFocusAreaName ? (
              <DetailInfoRow
                iconName="location-outline"
                label={focusAreaFieldLabel}
                tone="green"
                value={previousFocusAreaName}
              />
            ) : null}
            {previousTimeRange ? (
              <DetailInfoRow
                iconName="time-outline"
                label="Shift time"
                tone="blue"
                value={previousTimeRange}
              />
            ) : null}
          </View>
        )}
      </BottomSheetModal>
    </>
  );
}

function DetailPublishedFooter({
  publishedAtLabel,
  publishedByName,
  summary,
}: {
  publishedAtLabel: string | null;
  publishedByName: string | null;
  summary: string;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const [showPublication, setShowPublication] = useState(false);

  return (
    <>
      <PressableRow
        accessibilityLabel={summary}
        onPress={() => setShowPublication(true)}
        style={styles.detailPublishedFooter}
      >
        {/* The solid glyph is its own gray disc, so no tile: a tinted tile
            around a filled circle would read as two badges. */}
        <Ionicons color={mobileColors.textSubtle} name="information-circle" size={20} />
        {/* Two lines: one cut "Published Sep 18, 2026 at 3:3…" at a raised
            text size, and the time is the part worth reading. */}
        <Text
          numberOfLines={2}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          style={styles.detailPublishedText}
        >
          {publishedAtLabel ? `Published ${publishedAtLabel}` : "Published"}
          {publishedByName ? (
            <>
              {" by "}
              <Text style={styles.detailPublishedName}>{publishedByName}</Text>
            </>
          ) : null}
        </Text>
      </PressableRow>
      <BottomSheetModal
        visible={showPublication}
        onDismiss={() => setShowPublication(false)}
        header={<SheetHeader title="Publication details" />}
      >
        <Text style={styles.detailPublicationSummary}>{summary}</Text>
      </BottomSheetModal>
    </>
  );
}

function ActionSegmentSelector({
  disabled,
  entry,
  isOptionDisabled,
  options,
  selectedIndex,
  onSelect,
}: {
  disabled?: boolean;
  entry: MobileScheduleEntry;
  isOptionDisabled?: (segmentIndex: number) => boolean;
  options: ReturnType<typeof getActionSegmentOptions>;
  selectedIndex: number;
  onSelect: (index: number) => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <View style={styles.actionSegmentPanel}>
      <Text style={styles.subsectionLabel}>Choose shift</Text>
      <View style={styles.actionSegmentOptions}>
        {options.map((option) => {
          const optionDisabled = disabled || isOptionDisabled?.(option.segmentIndex) === true;

          return (
            <SelectorChip
              key={option.segmentIndex}
              active={selectedIndex === option.segmentIndex}
              disabled={optionDisabled}
              label={`${getActionSegmentLabel(
                entry,
                option.segmentIndex,
              )}${optionDisabled && !disabled ? " · In progress" : ""}`}
              onPress={() => onSelect(option.segmentIndex)}
              showCheck={selectedIndex === option.segmentIndex}
              variant="segment"
            />
          );
        })}
      </View>
    </View>
  );
}

function DetailJobPill({
  chip,
  eyebrowDisplay = "inside",
  isMentored = false,
  prominent = false,
}: {
  chip: JobChip | null;
  eyebrowDisplay?: EyebrowDisplay;
  isMentored?: boolean;
  prominent?: boolean;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  if (!chip) {
    return isMentored ? <MentoredPill /> : null;
  }

  const accessibilityLabel = chip.eyebrowLabel
    ? `${chip.eyebrowLabel} ${chip.label}${isMentored ? " mentored assignment" : ""}`
    : `Job ${chip.label}${isMentored ? " mentored assignment" : ""}`;
  const shouldRenderEyebrowInsidePill = eyebrowDisplay === "inside" && chip.eyebrowLabel;
  const shouldRenderSingleLinePill = !chip.eyebrowLabel || eyebrowDisplay === "outside";
  const chipBorderColor =
    chip.kind === "general" ? mobileBorderColorFromText(chip.textColor) : chip.borderColor;

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.detailJobChip,
        prominent && styles.detailHeaderNameChip,
        {
          backgroundColor: chip.backgroundColor,
          borderColor: chipBorderColor,
        },
      ]}
    >
      {shouldRenderSingleLinePill ? (
        <View style={styles.detailJobChipInlineTextRow}>
          <Text
            fit="compact"
            style={[
              styles.detailJobChipText,
              prominent && styles.detailHeroTitle,
              prominent && styles.detailHeaderName,
              { color: chip.textColor },
            ]}
          >
            {chip.label}
          </Text>
          {isMentored ? (
            <Text
              fit="compact"
              style={[styles.detailJobChipMentoredInlineText, { color: chip.textColor }]}
            >
              (Mentored)
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.detailJobChipTextStack}>
          {shouldRenderEyebrowInsidePill ? (
            <Text
              fit="compact"
              style={[styles.detailJobChipEyebrowText, { color: chip.textColor }]}
            >
              {chip.eyebrowLabel}
            </Text>
          ) : null}
          <Text fit="compact" style={[styles.detailJobChipValueText, { color: chip.textColor }]}>
            {chip.label}
            {isMentored ? (
              <Text style={[styles.detailJobChipMentoredText, { color: chip.textColor }]}>
                {" "}
                (Mentored)
              </Text>
            ) : null}
          </Text>
        </View>
      )}
    </View>
  );
}

function ShiftmateSegmentGroups({
  groups,
  linkedEmployeeId,
}: {
  groups: ShiftmateSegmentGroup[];
  linkedEmployeeId: string | null;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <View style={styles.shiftmateSegmentGroups}>
      {groups.map((group) => (
        <View key={group.key} style={styles.shiftmateSegmentGroup}>
          <View style={styles.shiftmateSegmentHeader}>
            <View style={styles.shiftmateSegmentHeaderCopy}>
              <View style={styles.shiftmateSegmentTitleRow}>
                <View style={styles.shiftmateSegmentTitleMeta}>
                  <Text style={styles.shiftmateSegmentTitle}>{group.title}</Text>
                </View>
                {group.timeRange ? (
                  <Text style={styles.shiftmateSegmentTime}>{group.timeRange}</Text>
                ) : null}
              </View>
              {group.focusArea ? (
                <Text style={styles.shiftmateSegmentFocusArea}>{group.focusArea}</Text>
              ) : null}
            </View>
          </View>
          {group.entries.length > 0 ? (
            <View style={styles.shiftmatesList}>
              {group.entries.map(({ entry, segment }, index) => (
                <ShiftmateRow
                  key={`${group.key}-${entry.employeeId}-${index}`}
                  entry={entry}
                  groupFocusAreaName={null}
                  groupTimeRange={group.timeRange}
                  isFirst={index === 0}
                  linkedEmployeeId={linkedEmployeeId}
                  matchedSegment={segment}
                />
              ))}
            </View>
          ) : (
            <EmptyStateCard compact title={`No one on ${group.title} yet`} />
          )}
        </View>
      ))}
    </View>
  );
}

function ShiftmateRow({
  entry,
  groupFocusAreaName,
  groupTimeRange,
  isFirst,
  linkedEmployeeId,
  matchedSegment,
}: {
  entry: MobileScheduleEntry;
  groupFocusAreaName: string | null;
  groupTimeRange: string | null;
  isFirst: boolean;
  linkedEmployeeId: string | null;
  matchedSegment?: MobileScheduleEntrySegment | null;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { resolvedTheme } = useThemeMode();
  const stackJobPill = useWindowDimensions().fontScale > 1;
  const avatarTone = getAvatarTone(
    entry.employeeId,
    resolvedTheme === "dark",
    entry.employeeAvatarColor,
  );
  const displayName = entry.employeeId === linkedEmployeeId ? "You" : entry.employeeName;
  const jobChip = matchedSegment
    ? buildSegmentJobChip(mobileColors, resolvedTheme === "dark", matchedSegment)
    : getEntryJobChip(mobileColors, resolvedTheme === "dark", entry);
  const entryTimeRange = matchedSegment
    ? getScheduleEntrySegmentTimeRange(matchedSegment)
    : getScheduleEntryTimeRange(entry);
  const entryFocusAreaName = matchedSegment
    ? getMobileScheduleEntrySegmentFocusAreaName(entry, matchedSegment)
    : getMobileScheduleEntryDisplayFocusAreaName(entry);
  const segments = getScheduleEntrySegments(entry);
  const shouldShowSegments = !matchedSegment && segments.length > 1;
  const isMentored = matchedSegment
    ? matchedSegment.isMentored === true
    : hasMentoredSegments(segments);
  const metaItems = [
    entryFocusAreaName && entryFocusAreaName !== groupFocusAreaName ? entryFocusAreaName : null,
    entryTimeRange && entryTimeRange !== groupTimeRange ? entryTimeRange : null,
  ].filter(Boolean);

  return (
    <View style={[styles.shiftmateRow, !isFirst && styles.shiftmateRowBorder]}>
      <View
        style={[
          styles.shiftmateAvatar,
          {
            backgroundColor: avatarTone.backgroundColor,
            borderColor: avatarTone.borderColor,
          },
        ]}
      >
        <Text fit="fixed" style={[styles.shiftmateAvatarText, { color: avatarTone.textColor }]}>
          {getInitials(entry.employeeName)}
        </Text>
      </View>
      <View style={styles.shiftmateContent}>
        {/* At a raised text size the pill moves under the name, the same
            way the Schedule tab's team rows do, so neither squeezes the other. */}
        <View style={[styles.shiftmateHeader, stackJobPill && styles.shiftmateHeaderStacked]}>
          <Text style={styles.shiftmateName}>{displayName}</Text>
          {jobChip || isMentored ? (
            <View style={[styles.shiftmateChipRow, stackJobPill && styles.shiftmateChipRowStacked]}>
              <DetailJobPill chip={jobChip} eyebrowDisplay="outside" isMentored={isMentored} />
            </View>
          ) : null}
        </View>
        {shouldShowSegments ? (
          <ShiftEntrySegmentList entry={entry} showChangeLabels={false} variant="supporting" />
        ) : metaItems.length > 0 ? (
          <Text style={styles.shiftmateMeta}>{metaItems.join(" · ")}</Text>
        ) : null}
      </View>
    </View>
  );
}

function SelectorChip({
  label,
  active,
  disabled = false,
  onPress,
  showCheck = false,
  variant = "chip",
}: {
  label: string;
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
  showCheck?: boolean;
  variant?: "chip" | "segment";
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const isSegment = variant === "segment";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: active }}
      android_ripple={disabled ? undefined : { color: mobileColors.rippleNeutral }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.selectorChip,
        isSegment && styles.selectorSegment,
        active && styles.selectorChipActive,
        isSegment && active && styles.selectorSegmentActive,
        disabled && !isSegment && styles.selectorChipDisabled,
        disabled && isSegment && styles.selectorSegmentDisabled,
      ]}
    >
      <View style={isSegment ? styles.selectorSegmentContent : undefined}>
        <Text
          style={[
            styles.selectorChipText,
            isSegment && styles.selectorSegmentText,
            active && styles.selectorChipTextActive,
            disabled && isSegment && styles.selectorSegmentTextDisabled,
          ]}
        >
          {label}
        </Text>
        {showCheck ? (
          <View style={styles.selectorSegmentCheckmark}>
            <Ionicons color={mobileColors.surface} name="checkmark" size={15} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function CoverageOptionCard({
  title,
  body,
  tone,
  active = false,
  disabled = false,
  onPress,
}: {
  title: string;
  body: string;
  tone: "neutral" | "danger";
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: active }}
      android_ripple={disabled ? undefined : { color: mobileColors.rippleNeutral }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.coverageOptionCard,
        tone === "danger" && styles.coverageOptionCardDanger,
        active &&
          (tone === "danger"
            ? styles.coverageOptionCardActiveDanger
            : styles.coverageOptionCardActive),
        disabled && styles.coverageOptionCardDisabled,
      ]}
    >
      {active ? (
        <View
          style={[
            styles.coverageOptionCheckmark,
            tone === "danger" && styles.coverageOptionCheckmarkDanger,
          ]}
        >
          <Ionicons color={mobileColors.textInverse} name="checkmark" size={14} />
        </View>
      ) : null}
      <Text
        style={[
          styles.coverageOptionTitle,
          tone === "danger" && styles.coverageOptionTitleDanger,
          active && styles.coverageOptionTitleWithCheck,
        ]}
      >
        {title}
      </Text>
      <Text style={styles.coverageOptionBody}>{body}</Text>
    </Pressable>
  );
}

function SwapSummaryCard({
  entry,
  label,
  segmentIndex,
  summaryNote,
}: {
  entry: MobileScheduleEntry;
  label: string;
  segmentIndex?: number;
  summaryNote?: string;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const isDark = useIsDarkMode();
  const segments = getScheduleEntrySegments(entry);
  const primarySegment =
    segmentIndex != null
      ? (getActionSegmentOptions(entry)[segmentIndex]?.segment ?? null)
      : (segments[0] ?? null);
  const primarySegmentTimeRange = primarySegment
    ? getScheduleEntrySegmentTimeRange(primarySegment)
    : null;
  const timeRange = getScheduleEntryTimeRange(entry);
  const focusAreaName = primarySegment
    ? getMobileScheduleEntrySegmentFocusAreaName(entry, primarySegment)
    : getMobileScheduleEntryDisplayFocusAreaName(entry);
  const jobChip = getEntryJobChip(mobileColors, isDark, entry);
  const summaryMeta = [focusAreaName, primarySegmentTimeRange ?? timeRange ?? "Time unavailable"]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={styles.swapSummaryCard}>
      <Text style={styles.swapSummaryLabel}>{label}</Text>
      <Text style={styles.swapSummaryTitle}>
        {segmentIndex != null
          ? getActionSegmentLabel(entry, segmentIndex)
          : getScheduleEntryTitle(entry)}
      </Text>
      {jobChip || primarySegment?.isMentored ? (
        <View style={styles.detailJobPillRow}>
          <DetailJobPill chip={jobChip} isMentored={primarySegment?.isMentored === true} />
        </View>
      ) : null}
      <Text style={styles.swapSummaryDate}>{formatShiftDate(entry.date)}</Text>
      {summaryNote ? <Text style={styles.swapSummaryNote}>{summaryNote}</Text> : null}
      <Text style={styles.swapSummaryMeta}>{summaryMeta}</Text>
    </View>
  );
}

function SwapDateChip({
  active,
  count,
  date,
  disabled = false,
  onPress,
}: {
  active: boolean;
  count: number;
  date: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const dateParts = getCompactScheduleDateParts(date);
  const countColor = active ? mobileColors.brand : mobileColors.textMuted;

  // The count sits under the tile rather than inside it: seven tiles share
  // the row, and a pill squeezed into one of them cut "12" to "1..". Under
  // the tile the figure has the column's full width.
  return (
    <Pressable
      accessibilityLabel={`Show eligible teammates for ${formatShiftDate(date)}`}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: active }}
      accessibilityValue={{ text: `${count} eligible teammate${count === 1 ? "" : "s"}` }}
      android_ripple={disabled ? undefined : { color: mobileColors.rippleNeutral }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.swapDateColumn, disabled && styles.swapDateColumnDisabled]}
    >
      <View style={[styles.swapDateChip, active && styles.swapDateChipActive]}>
        <Text
          fit="fixed"
          style={[styles.swapDateChipWeekday, active && styles.swapDateChipTextActive]}
        >
          {dateParts.weekdayLabel}
        </Text>
        <Text fit="fixed" style={[styles.swapDateChipDay, active && styles.swapDateChipTextActive]}>
          {dateParts.dayLabel}
        </Text>
      </View>
      <View style={styles.swapDateCount}>
        <Ionicons color={countColor} name="person-outline" size={11} />
        <Text
          fit="fixed"
          style={[styles.swapDateCountText, active && styles.swapDateCountTextActive]}
        >
          {count}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * A teammate in a swap or pickup list: their name, then the shift and its
 * time, then the focus area, as rows of one list rather than cards in a card.
 */
function SwapOptionCard({
  entry,
  active,
  disabled = false,
  detailLabel,
  first,
  onPress,
  segmentIndex = 0,
}: {
  entry: MobileScheduleEntry;
  active: boolean;
  disabled?: boolean;
  /** Stands in for the shift line, such as a pickup target's absence. */
  detailLabel?: string | null;
  first: boolean;
  onPress: () => void;
  segmentIndex?: number;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const segment = getActionSegmentOptions(entry)[segmentIndex]?.segment ?? null;
  const shiftName = segment
    ? segment.shiftName?.trim() || segment.label?.trim() || getScheduleEntryTitle(entry)
    : getScheduleEntryTitle(entry);
  const shiftLine =
    detailLabel ??
    [shiftName, segment ? getScheduleEntrySegmentTimeRange(segment) : null]
      .filter(Boolean)
      .join(" · ");
  const focusArea = detailLabel ? null : segment?.displayFocusAreaName?.trim() || null;

  return (
    <PressableRow
      accessibilityLabel={[entry.employeeName, shiftLine, focusArea].filter(Boolean).join(", ")}
      disabled={disabled}
      onPress={onPress}
      selected={active}
      style={[
        styles.swapOptionRow,
        !first && styles.swapOptionRowDivider,
        active && styles.swapOptionRowActive,
      ]}
    >
      <View style={styles.swapOptionCopy}>
        <Text numberOfLines={1} style={styles.swapOptionName}>
          {entry.employeeName}
        </Text>
        {shiftLine ? <Text style={styles.swapOptionShift}>{shiftLine}</Text> : null}
        {focusArea ? (
          <Text numberOfLines={1} style={styles.swapOptionArea}>
            {focusArea}
          </Text>
        ) : null}
      </View>
      {active ? (
        <Ionicons color={mobileColors.brand} name="checkmark" size={20} />
      ) : (
        <Ionicons color={mobileColors.textSubtle} name="chevron-forward" size={18} />
      )}
    </PressableRow>
  );
}

function ShiftEntrySegmentList({
  entry,
  getSegmentStatus,
  now,
  renderSegmentActions,
  /**
   * Off for someone else's shifts listed as context (a swap candidate, a
   * shiftmate): what matters there is what they work, not what changed.
   */
  showChangeLabels = true,
  pastDayRule,
  suppressCountAccessibilityLabel = false,
  variant,
}: {
  entry: MobileScheduleEntry;
  /** A shift's own On duty or Upcoming above its name; its bar runs while on duty. */
  getSegmentStatus?: (segment: MobileScheduleEntrySegment, index: number) => HeroStatus | null;
  /** The org's date and time: each shift of the day counts down to its own start. */
  now?: { date: string; time: string };
  /** A shift's own Drop shift | Swap, under its lines. */
  renderSegmentActions?: (segment: MobileScheduleEntrySegment) => ReactNode;
  showChangeLabels?: boolean;
  /** Today and whether this viewer sees a past day's changes. */
  pastDayRule?: { today: string; showPastChanges: boolean };
  suppressCountAccessibilityLabel?: boolean;
  variant: "detail" | "supporting";
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const segments = getScheduleEntrySegments(entry);

  return (
    <SplitShiftSegmentList
      dashedDividers={variant === "detail"}
      getSegmentTimingLabel={
        now
          ? (segment) =>
              getHeroTiming(
                entry,
                getSegmentStartTime(segment),
                getSegmentEndTime(segment),
                "scheduled",
                now.date,
                now.time,
              )?.label ?? null
          : undefined
      }
      getSegmentChange={
        showChangeLabels
          ? (segment) => {
              const change = getScheduleEntrySegmentChange(entry, segment);
              return pastDayRule
                ? visibleDayChange(change, { date: entry.date, ...pastDayRule })
                : change;
            }
          : undefined
      }
      renderSegmentChip={(segment) => (
        <DetailJobPill
          chip={buildSegmentJobChip(mobileColors, isDark, segment)}
          isMentored={segment.isMentored === true}
        />
      )}
      renderSegmentHeader={(segment, index) => {
        const status = getSegmentStatus?.(segment, index) ?? null;
        return status ? <HeroStatusBadge status={status} /> : null;
      }}
      renderSegmentFooter={(segment, index) => {
        const stretches = getSegmentCallOff(entry, segment);
        const notes = variant === "detail" ? getSegmentScheduleNotes(entry, segment) : [];
        const actions = renderSegmentActions?.(segment) ?? null;
        const progress =
          now && getSegmentStatus?.(segment, index) === "active"
            ? (getHeroTiming(
                entry,
                getSegmentStartTime(segment),
                getSegmentEndTime(segment),
                "active",
                now.date,
                now.time,
              )?.progress ?? null)
            : null;
        return progress != null || stretches || notes.length > 0 || actions ? (
          <>
            {progress != null ? <HeroProgressBar progress={progress} surface /> : null}
            {stretches ? <CallOffBar live={progress != null} stretches={stretches} /> : null}
            {notes.length > 0 ? <ScheduleNoteLabels notes={notes} textVariant="body" /> : null}
            {actions}
          </>
        ) : null;
      }}
      segments={segments}
      showWhenSingle={variant === "supporting"}
      suppressCountAccessibilityLabel={suppressCountAccessibilityLabel}
      variant={variant}
    />
  );
}
