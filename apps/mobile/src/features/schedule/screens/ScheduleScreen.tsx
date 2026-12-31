import { ChromeButtonGroup } from "../../../shared/components/ChromeButtonGroup";
import {
  findPendingRequestOn,
  hasPendingRequestOn,
  pendingRequestDays,
} from "../lib/pending-request-days";
import { PendingRequestNote } from "../components/PendingRequestBadge";
import { ScheduleNoteLabels } from "../../../shared/components/ScheduleNoteLabels";
import { splitSelectedRowStyle } from "../../../shared/layout/splitSelection";
import { useHasSideColumn } from "../../../shared/navigation/useHasSideColumn";
import { FoldFade, useFoldEntering } from "../../../shared/layout/FoldFade";
import { scheduleNotesForRow } from "../lib/scheduleNotes";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from "react-native";
import { Text } from "../../../shared/components/Text";
import { PressableRow } from "../../../shared/components/PressableRow";
import { useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Reanimated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { emptySceneDayFromIso } from "../../../shared/components/empty-scene/day-scene";
import { Screen, type ScreenScrollHandle } from "../../../shared/components/Screen";
import { buildHomeWash } from "../../dashboard/lib/home-wash";
import {
  HomeGlassGreeting,
  HomeGlassHeader,
  DuoHomeWeek,
} from "../../dashboard/components/HomeGlassHeader";
import {
  CalmHomeGround,
  CalmHomePage,
  CalmOpenWeekPage,
} from "../../calm-home/components/CalmHomePage";
import { calmInkHeight } from "../../calm-home/lib/scene";
import { CalmWideBody, CalmWideWords } from "../../calm-home/components/CalmWidePage";
import { useCalmHome } from "../../calm-home/hooks/useCalmHome";
import { isRevealedWeek, useCalmOpen } from "../../calm-home/hooks/useCalmOpen";
import { useCalmPlaced } from "../../calm-home/hooks/useCalmPlaced";
import { useCalmSky } from "../../calm-home/hooks/useCalmSky";
import { useCalmPageMoved } from "../../calm-home/lib/foot";
import { BackdropFade } from "../../../shared/motion/BackdropFade";
import { HomeDayColors } from "../../../shared/layout/HomeDayColors";
import { calmGlassTint, washGlassTint } from "../../../shared/layout/GlassSky";
import { HomeGlassWash, homeWashId } from "../../dashboard/components/HomeGlassWash";
import { HomeTopSkeleton } from "../../dashboard/components/HomeTopSkeleton";
import { useHomeGreeting } from "../../dashboard/hooks/useHomeGreeting";
import { countScheduledShifts } from "../../dashboard/lib/home-glass-header";
import { useScrollToTopOnChange } from "../../../shared/hooks/useScrollToTopOnChange";
import { PageWash } from "../../../shared/components/PageWash";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import {
  ScrollableTabStrip,
  ScrollableTabStripSkeleton,
} from "../../../shared/components/ScrollableTabStrip";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import { ScheduleMeSkeleton, ScheduleTeamSkeleton } from "../components/ScheduleSkeleton";
import {
  MeHeroCard,
  UpcomingShiftsSection,
  JobPill,
  getInitials,
  getSegmentScheduleNotes,
} from "../components/MyScheduleSections";
import {
  AlertsChromeButton,
  headerGlyphButton,
  IconControlButton,
  WeekNavigatorHeader,
} from "../components/WeekNavigatorHeader";
import { ScheduleChangesLine } from "../components/ScheduleChanges";
import { DayOverview } from "../components/DayOverview";
import { HomeSplitPane, useHomeSplit } from "../components/HomeSplit";
import { useHomeDayCalm } from "../components/useHomeDayCalm";
import { hasOwnWeekShift, workingThatWeek } from "../lib/home-day";
import { WhoIsWorkingRow } from "../components/WhoIsWorkingRow";
import { showsWeekCard } from "../lib/home-day";
import { openHomeDay } from "../lib/open-home-day";
import {
  DuoHomeLayout,
  GREETING_HEIGHT,
  addMonthsToIso,
  useHomeMonth,
  useHomeSpan,
} from "../components/DuoHomeLayout";
import { HomeMonthGrid } from "../components/HomeMonthGrid";
import { PUSHED_BY_FOLD_PARAM, shouldPushPickOnClose } from "../../../shared/layout/fold-rule";
import { SplitView, useListPaneBottom, useSplitLayout } from "../../../shared/layout/SplitView";
import { NARROW_LIST_MAX_WIDTH, getStackedListHeight } from "../../../shared/layout/split-layout";
import { useWindowTop } from "../../../shared/layout/useWindowTop";
import ShiftDetailScreen from "./ShiftDetailScreen";
import { getMySchedule, getOrgSchedule, getShiftRequests } from "../../../shared/lib/api";
import { getAvatarTone } from "@dubgrid/design-tokens";
import { hapticImpact, hapticSelection } from "../../../shared/lib/haptics";
import { useHoldStartup } from "../../../shared/lib/startup-hold";
import {
  keepPreviousDataForMobileIdentity,
  mobileQueryKeys,
} from "../../../shared/lib/mobile-query-keys";
import { useMobileContentState } from "../../../shared/hooks/useMobileContentState";
import { useSkeletonGate } from "../../../shared/hooks/useSkeletonGate";
import { usePrefetchNextShiftWeek } from "../../dashboard/hooks/usePrefetchNextShiftWeek";
import { usePrefetchAdjacentHomeWeeks } from "../../dashboard/hooks/usePrefetchAdjacentHomeWeeks";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileEasingCurve,
  mobileMotion,
  mobileSpace,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { useManualRefresh } from "../../../shared/hooks/useManualRefresh";
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useMyNextShift } from "../lib/useMyNextShift";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import {
  addDaysToIsoDate,
  addMonthsToIsoDate,
  buildScheduleMonthDays,
  buildScheduleWeekDays,
  buildTeamScheduleFocusAreaTabs,
  buildUpcomingMeScheduleItems,
  buildWeeklyHoursSummary,
  filterScheduleEntriesByDate,
  filterTeamScheduleEntriesByFocusArea,
  getCalendarMonthTitleParts,
  formatScheduleDayLabel,
  formatScheduleTimeRange,
  getCalendarDotRanges,
  getFeaturedMeScheduleSegment,
  getIsoDateInTimeZone,
  getScheduleEntryAbsenceTypeId,
  getScheduleEntryCustomStartTime,
  getScheduleEntryCustomTimeRange,
  getScheduleEntryEndTime,
  getScheduleEntrySegments,
  getScheduleEntryStartTime,
  getScheduleEntryTitle,
  getScheduleMonthStartDate,
  getScheduleMonthWeekIndexForDate,
  getScheduleRangeForDate,
  getScheduledDates,
  getSplitShiftSegmentsForEntry,
  isDeletedScheduleHistory,
  sortScheduleEntries,
  type FeaturedMeScheduleSegment,
  type MobileScheduleMonthDay,
} from "../lib/schedule";
import {
  WEEK_SWIPE_FALLBACK_WIDTH,
  formatScheduledHours,
  getCurrentTimeValue,
  getSegmentStartTime,
  getSegmentEndTime,
  getHeroTiming,
  getSwipeEventX,
  getSwipeEventTimestamp,
  isCommittedWeekSwipe,
} from "../lib/scheduleScreenHelpers";
import { getCalendarRelease } from "../lib/calendar-release";
import { useSwipeTrack } from "../lib/useSwipeTrack";
import { AbsenceMark } from "../components/AbsenceMark";
import {
  buildAbsenceChip,
  buildJobChip,
  getMeHeroShiftmates,
  buildRestOfDayAbsenceChip,
  getSegmentJobChip,
  hasMentoredSegments,
  isGeneralShiftSegment,
  type JobChip,
} from "../lib/scheduleScreenChips";

import type { MobileScheduleEntry, MobileScheduleEntrySegment } from "@dubgrid/contracts";
import {
  MONTH_GRID_ROW_GAP,
  TEAM_MEMBER_AVATAR_SIZE,
  WEEK_STRIP_ROW_HEIGHT,
  createStyles,
} from "./scheduleScreenStyles";
import { MonthDayCell } from "../components/MonthDayCell";
import { MonthTitle } from "../components/MonthTitle";
import { SideColumnAlertsBar, type SideColumnStepper } from "../components/SideColumnAlertsBar";
import { WashInkProvider } from "../../../shared/layout/WashInk";
import {
  formatSplitDayTitle,
  formatWeekdayDayTitle,
  getWeekHeading,
  whoIsWorkingTitle,
  TODAY_ICON,
  todayLies,
  todayLiesFromMonth,
} from "../lib/week-range-label";
import { DEFAULT_ORGANIZATION_LABELS } from "@dubgrid/domain";
import { showsPastDayChanges } from "../lib/past-day-changes";
import { AvatarFill } from "../../../shared/components/AvatarFill";
const MONTH_WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_EXPAND_TIMING = {
  duration: mobileMotion.duration.base,
  easing: Easing.bezier(...mobileEasingCurve("standard")),
};
/** A let-go month carries the finger's speed to its end, and never past it. */
const MONTH_RELEASE_SPRING = { ...mobileMotion.spring.gentle, overshootClamping: true };
/** How long the month takes to settle, and so when it is cheap to render more of it. */
const MONTH_SETTLE_MS = 450;
/** After the split's fade and the hinge module's 0.35s cover over the resize. */
const MONTH_OPEN_DELAY_MS = 400;
/** Slower when the Duo opens, so the strip is seen stretching into the month. */
const MONTH_OPEN_TIMING = {
  duration: 420,
  easing: Easing.inOut(Easing.cubic),
};
type ScheduleScope = "mine" | "team";
type TeamScheduleShiftRow = {
  alternateShiftTitles: string[];
  entry: MobileScheduleEntry;
  segment: MobileScheduleEntrySegment | null;
};

type TeamScheduleShiftGroup = {
  key: string;
  rows: TeamScheduleShiftRow[];
  sortKey: string;
  timeRange: string | null;
  title: string;
  /** Under the title when another shift in view has the same name. */
  focusArea?: string | null;
};

function normalizeTeamShiftGroupKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function getTeamShiftSegmentTitle(segment: MobileScheduleEntrySegment): string {
  const rawTitle = segment.shiftName?.trim() || segment.label?.trim() || "Shift";
  const jobName = segment.jobName?.trim();

  if (jobName && rawTitle.endsWith(` ${jobName}`)) {
    return rawTitle.slice(0, -jobName.length).trim();
  }

  return rawTitle;
}

function getTeamShiftSegmentGroupKey(segment: MobileScheduleEntrySegment, title: string): string {
  if (segment.shiftId != null) {
    return `shift:${segment.shiftId}`;
  }

  const startTime = segment.shiftStartTime ?? segment.startTime ?? "none";
  const endTime = segment.shiftEndTime ?? segment.endTime ?? "none";
  return `shift-name:${normalizeTeamShiftGroupKey(title)}:${startTime}:${endTime}`;
}

function getTeamShiftSegmentSortKey(
  entry: MobileScheduleEntry,
  segment: MobileScheduleEntrySegment | null,
): string {
  return (
    segment?.shiftStartTime ??
    segment?.startTime ??
    getScheduleEntryStartTime(entry) ??
    getScheduleEntryCustomStartTime(entry) ??
    "99:99:99"
  );
}

/** A shift group's hours on its day; an overnight shift names both days. */
function getTeamShiftSegmentTimeRange(
  segment: MobileScheduleEntrySegment | null,
  date: string,
): string | null {
  if (!segment) {
    return null;
  }

  return formatScheduleTimeRange(
    segment.shiftStartTime ?? segment.startTime ?? null,
    segment.shiftEndTime ?? segment.endTime ?? null,
    date,
  );
}

function getTeamShiftRowTimeRange(
  row: TeamScheduleShiftRow,
  groupTimeRange: string | null,
): string | null {
  const customTimeRange = getScheduleEntryCustomTimeRange(row.entry, { namesDays: true });
  return customTimeRange && customTimeRange !== groupTimeRange ? customTimeRange : null;
}

function getTeamScheduleEntrySegmentsForCards(
  entry: MobileScheduleEntry,
): MobileScheduleEntrySegment[] {
  if (getScheduleEntryAbsenceTypeId(entry) != null) {
    return [];
  }

  const splitSegments = getSplitShiftSegmentsForEntry(entry);
  if (splitSegments.length > 1) {
    return splitSegments;
  }

  return getScheduleEntrySegments(entry);
}

function formatAlternateShiftTitles(titles: readonly string[]): string | null {
  if (titles.length === 0) {
    return null;
  }

  if (titles.length === 1) {
    return `Also working ${titles[0]}`;
  }

  if (titles.length === 2) {
    return `Also working ${titles[0]} and ${titles[1]}`;
  }

  return `Also working ${titles[0]}, ${titles[1]} and ${titles.length - 2} more`;
}

function getTeamShiftRowJobSort(row: TeamScheduleShiftRow): {
  name: string;
  sortOrder: number;
} {
  return {
    name: row.segment?.jobName ?? "",
    sortOrder: row.segment?.jobSortOrder ?? Number.MAX_SAFE_INTEGER,
  };
}

function sortTeamScheduleShiftRows(rows: TeamScheduleShiftRow[]): TeamScheduleShiftRow[] {
  return [...rows].sort((left, right) => {
    const leftJob = getTeamShiftRowJobSort(left);
    const rightJob = getTeamShiftRowJobSort(right);

    if (leftJob.sortOrder !== rightJob.sortOrder) {
      return leftJob.sortOrder - rightJob.sortOrder;
    }

    const jobComparison = leftJob.name.localeCompare(rightJob.name);
    if (jobComparison !== 0) {
      return jobComparison;
    }

    const seniorityComparison =
      (left.entry.employeeSeniority ?? Number.MAX_SAFE_INTEGER) -
      (right.entry.employeeSeniority ?? Number.MAX_SAFE_INTEGER);
    if (seniorityComparison !== 0) {
      return seniorityComparison;
    }

    return left.entry.employeeName.localeCompare(right.entry.employeeName);
  });
}

/**
 * Titles two different shifts share in this view, such as two focus areas'
 * Day Shift; a group with one of them names its focus area.
 */
function getSharedTeamShiftTitles(entries: ReadonlyArray<MobileScheduleEntry>): Set<string> {
  const keysByTitle = new Map<string, Set<string>>();
  for (const entry of entries) {
    for (const segment of getTeamScheduleEntrySegmentsForCards(entry)) {
      const title = getTeamShiftSegmentTitle(segment);
      const keys = keysByTitle.get(title) ?? new Set<string>();
      keys.add(getTeamShiftSegmentGroupKey(segment, title));
      keysByTitle.set(title, keys);
    }
  }
  return new Set([...keysByTitle].filter(([, keys]) => keys.size > 1).map(([title]) => title));
}

/**
 * @param focusAreaId The open tab's area. A day with shifts in two areas
 *   shows each shift under its own area's tab, naming the other as "Also".
 */
function buildTeamScheduleShiftGroupsForView(
  entries: ReadonlyArray<MobileScheduleEntry>,
  focusAreaId: number | null = null,
): TeamScheduleShiftGroup[] {
  const groups = new Map<string, TeamScheduleShiftGroup>();
  const sharedTitles = getSharedTeamShiftTitles(entries);

  for (const entry of sortScheduleEntries(entries)) {
    const segments = getTeamScheduleEntrySegmentsForCards(entry);

    if (segments.length === 0) {
      const title = getScheduleEntryTitle(entry);
      const key = `absence:${getScheduleEntryAbsenceTypeId(entry) ?? "none"}:${title}`;
      const sortKey = getTeamShiftSegmentSortKey(entry, null);
      const group =
        groups.get(key) ??
        ({
          key,
          rows: [],
          sortKey,
          timeRange: null,
          title,
        } satisfies TeamScheduleShiftGroup);

      group.rows.push({
        alternateShiftTitles: [],
        entry,
        segment: null,
      });
      if (sortKey.localeCompare(group.sortKey) < 0) {
        group.sortKey = sortKey;
      }
      groups.set(key, group);
      continue;
    }

    const segmentGroups = segments.map((segment) => {
      const name = getTeamShiftSegmentTitle(segment);
      const area = (sharedTitles.has(name) && segment.displayFocusAreaName?.trim()) || null;
      const inOtherArea =
        focusAreaId != null && segment.focusAreaId != null && segment.focusAreaId !== focusAreaId;
      const inlineArea = area ?? ((inOtherArea && segment.displayFocusAreaName?.trim()) || null);
      return {
        key: getTeamShiftSegmentGroupKey(segment, name),
        segment,
        sortKey: getTeamShiftSegmentSortKey(entry, segment),
        timeRange: getTeamShiftSegmentTimeRange(segment, entry.date),
        title: name,
        focusArea: area,
        inlineTitle: inlineArea ? `${name} in ${inlineArea}` : name,
      };
    });

    for (const segmentGroup of segmentGroups) {
      const segmentFocusAreaId = segmentGroup.segment.focusAreaId;
      if (focusAreaId != null && segmentFocusAreaId != null && segmentFocusAreaId !== focusAreaId) {
        continue;
      }
      const group =
        groups.get(segmentGroup.key) ??
        ({
          key: segmentGroup.key,
          rows: [],
          sortKey: segmentGroup.sortKey,
          timeRange: segmentGroup.timeRange,
          title: segmentGroup.title,
          focusArea: segmentGroup.focusArea,
        } satisfies TeamScheduleShiftGroup);
      const alternateShiftTitles = segmentGroups
        .filter((candidate) => candidate.key !== segmentGroup.key)
        .map((candidate) => candidate.inlineTitle)
        // Kept even when it repeats this group's name: it is another shift.
        .filter((title, index, titles) => titles.indexOf(title) === index);
      const existingRow = group.rows.find((row) => row.entry === entry);

      if (existingRow) {
        existingRow.alternateShiftTitles = Array.from(
          new Set([...existingRow.alternateShiftTitles, ...alternateShiftTitles]),
        );
      } else {
        group.rows.push({
          alternateShiftTitles,
          entry,
          segment: segmentGroup.segment,
        });
      }

      if (segmentGroup.sortKey.localeCompare(group.sortKey) < 0) {
        group.sortKey = segmentGroup.sortKey;
      }
      if (!group.timeRange && segmentGroup.timeRange) {
        group.timeRange = segmentGroup.timeRange;
      }
      groups.set(segmentGroup.key, group);
    }
  }

  return Array.from(groups.values())
    .sort((left, right) => {
      const sortComparison = left.sortKey.localeCompare(right.sortKey);
      if (sortComparison !== 0) {
        return sortComparison;
      }

      return left.title.localeCompare(right.title);
    })
    .map((group) => ({
      ...group,
      rows: sortTeamScheduleShiftRows(group.rows),
    }));
}

export function ScheduleScreen({ scope }: { scope: ScheduleScope }) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const accessToken = useAccessToken();
  const insets = useSafeAreaInsets();
  const { height: viewportHeight, fontScale } = useWindowDimensions();
  // A group's title and time share a row until the reader raises the text
  // size, then the time drops under the title rather than breaking it.
  const stackGroupTime = fontScale > 1;
  const bootstrapQuery = useBootstrap(accessToken);
  const now = useRealtimeNow();
  // A dashboard coverage row opens the team schedule on its focus area. Read
  // as an effect rather than as the state's initial value: the tab screen stays
  // mounted between visits, so a second drill-in arrives as a param change.
  const params = useLocalSearchParams<{
    focusAreaId?: string | string[];
    date?: string | string[];
  }>();
  const requestedFocusAreaId = Array.isArray(params.focusAreaId)
    ? params.focusAreaId[0]
    : params.focusAreaId;
  // An alert about a day lands here with that day; the same rule as the
  // focus area above, since the tab stays mounted between visits.
  const requestedDateParam = Array.isArray(params.date) ? params.date[0] : params.date;
  const requestedDate =
    requestedDateParam && /^\d{4}-\d{2}-\d{2}$/.test(requestedDateParam)
      ? requestedDateParam
      : null;
  const [selectedTeamFocusAreaKey, setSelectedTeamFocusAreaKey] = useState<string | null>(null);
  // Each link param is cleared once applied: the tab stays mounted, so the
  // same link opened again has to change the param to take effect again.
  useEffect(() => {
    if (scope === "team" && requestedFocusAreaId) {
      setSelectedTeamFocusAreaKey(`focus-area:${requestedFocusAreaId}`);
      router.setParams({ focusAreaId: undefined });
    }
  }, [requestedFocusAreaId, scope]);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [selectedDateOverride, setSelectedDateOverride] = useState<string | null>(requestedDate);
  useEffect(() => {
    if (!requestedDate) return;
    setSelectedDateOverride(requestedDate);
    router.setParams({ date: undefined });
  }, [requestedDate]);
  const [weekStripWidth, setWeekStripWidth] = useState(0);
  const [weekStripRowHeight, setWeekStripRowHeight] = useState(WEEK_STRIP_ROW_HEIGHT);
  const [calendarMonthAnchor, setCalendarMonthAnchor] = useState<string | null>(null);
  const calendarExpandProgress = useSharedValue(0);
  const calendarDragStartProgress = useSharedValue(0);
  const scrollViewRef = useRef<ScreenScrollHandle | null>(null);
  const onCalmPageMoved = useCalmPageMoved();
  const swipeStartXRef = useRef<number | null>(null);
  const swipeStartTimestampRef = useRef<number | null>(null);
  const selectedDateRef = useRef<string | null>(null);
  const monthSwipeStartXRef = useRef<number | null>(null);
  const monthSwipeStartTimestampRef = useRef<number | null>(null);
  const timeZone = bootstrapQuery.data?.currentOrg.timezone;
  const todayDate = getIsoDateInTimeZone(now, timeZone);
  const selectedDate = selectedDateOverride ?? todayDate;
  selectedDateRef.current = selectedDate;
  const range = useMemo(() => getScheduleRangeForDate(selectedDate), [selectedDate]);
  const canViewTeamSchedule = bootstrapQuery.data
    ? bootstrapQuery.data.permissions.canViewSchedule
    : false;
  const isTeamScope = scope === "team";
  const isBlockedTeamView = isTeamScope && !canViewTeamSchedule && Boolean(bootstrapQuery.data);
  // Open on the iPhone Duo, the team schedule sits beside the chosen day's
  // overview, or the shift of a person tapped in the list.
  const splitLayout = useSplitLayout();
  const split = isTeamScope && !isBlockedTeamView ? splitLayout : null;
  const [pickedShift, setPickedShift] = useState<{ employeeId: string; date: string } | null>(null);
  const shownShift = pickedShift?.date === selectedDate ? pickedShift : null;
  // Stacked when held tall, both panes are the screen's width.
  const narrowList = split !== null && !split.tall && split.listWidth < NARROW_LIST_MAX_WIDTH;
  // The week is keyed by "today" in the organization's time zone, which
  // bootstrap supplies. Fetching before it arrived keyed the first request
  // by the UTC date, which near the day boundary is the wrong week: a wasted
  // round trip and a skeleton flash on every cold start.
  const hasBootstrap = bootstrapQuery.data !== undefined;
  const canLoadSchedule =
    Boolean(accessToken) && hasBootstrap && (!isTeamScope || canViewTeamSchedule);
  const canLoadRequests = Boolean(accessToken) && hasBootstrap && !isTeamScope;
  const canLoadMeTeamSchedule =
    Boolean(accessToken) && hasBootstrap && !isTeamScope && canViewTeamSchedule;
  // These three are keyed by the visible date range. Without `keepPreviousData`,
  // paging to the next week drops each of them to `isLoading` and flashes a
  // skeleton over a schedule the user was already reading.
  const scheduleQuery = useQuery({
    queryKey: mobileQueryKeys.schedule(accessToken, scope, range),
    queryFn: ({ signal }) =>
      isTeamScope
        ? getOrgSchedule(accessToken!, range, signal)
        : getMySchedule(accessToken!, range, signal),
    enabled: canLoadSchedule,
    placeholderData: (previousData, previousQuery) =>
      keepPreviousDataForMobileIdentity(accessToken, previousData, previousQuery),
  });
  const meTeamScheduleQuery = useQuery({
    queryKey: mobileQueryKeys.schedule(accessToken, "team", range),
    queryFn: ({ signal }) => getOrgSchedule(accessToken!, range, signal),
    enabled: canLoadMeTeamSchedule,
    placeholderData: (previousData, previousQuery) =>
      keepPreviousDataForMobileIdentity(accessToken, previousData, previousQuery),
  });
  const requestsQuery = useQuery({
    queryKey: mobileQueryKeys.shiftRequests(accessToken, range),
    queryFn: ({ signal }) => getShiftRequests(accessToken!, range, signal),
    enabled: canLoadRequests,
    placeholderData: (previousData, previousQuery) =>
      keepPreviousDataForMobileIdentity(accessToken, previousData, previousQuery),
  });
  // The team's view marks each shift that has a waiting request on it. It
  // never holds the page: the badges come in when the requests do.
  const teamRequestsQuery = useQuery({
    queryKey: mobileQueryKeys.shiftRequests(accessToken, range),
    queryFn: ({ signal }) => getShiftRequests(accessToken!, range, signal),
    enabled: canLoadSchedule && isTeamScope,
    placeholderData: (previousData, previousQuery) =>
      keepPreviousDataForMobileIdentity(accessToken, previousData, previousQuery),
  });
  const shownRequests = (isTeamScope ? teamRequestsQuery : requestsQuery).data?.requests;
  const pendingDays = useMemo(() => pendingRequestDays(shownRequests ?? []), [shownRequests]);
  const refetchBootstrap = bootstrapQuery.refetch;
  const refetchSchedule = scheduleQuery.refetch;
  const refetchMeTeamSchedule = meTeamScheduleQuery.refetch;
  const refetchRequests = requestsQuery.refetch;
  const refetchScreenContent = useCallback(async () => {
    const refreshes: Array<Promise<unknown>> = [refetchBootstrap()];

    if (canLoadSchedule) {
      refreshes.push(refetchSchedule());
    }

    if (canLoadRequests) {
      refreshes.push(refetchRequests());
    }

    if (canLoadMeTeamSchedule) {
      refreshes.push(refetchMeTeamSchedule());
    }

    await Promise.all(refreshes);
  }, [
    canLoadMeTeamSchedule,
    canLoadRequests,
    canLoadSchedule,
    isTeamScope,
    refetchBootstrap,
    refetchMeTeamSchedule,
    refetchRequests,
    refetchSchedule,
  ]);
  const manualRefresh = useManualRefresh(refetchScreenContent);

  const activeData = scheduleQuery.data;
  const scheduleEntries = activeData?.entries ?? [];
  // Paging to another week serves the old week's data as a placeholder until
  // the new one arrives. Filtered to the new dates that is an empty week, so
  // every empty state fired for a beat on each page; the skeleton holds the
  // page instead until every read of the week settles, shiftmates included,
  // and the header shows no figure from the week before.
  // Offline, a week that was never saved can't arrive: it reads as offline.
  const isRangeUnreachable =
    scheduleQuery.isPlaceholderData && scheduleQuery.fetchStatus === "paused";
  const isRangeSwitching =
    !isRangeUnreachable &&
    (scheduleQuery.isPlaceholderData ||
      (canLoadRequests &&
        requestsQuery.isPlaceholderData &&
        requestsQuery.fetchStatus !== "paused") ||
      (canLoadMeTeamSchedule &&
        meTeamScheduleQuery.isPlaceholderData &&
        meTeamScheduleQuery.fetchStatus !== "paused"));
  // Either way the entries held are another week's, so no figure is this one's.
  const isWeekUnknown = isRangeSwitching || isRangeUnreachable;
  // The weeks either side of Home's are fetched once it lands, so the stepper
  // finds the whole week in cache.
  usePrefetchAdjacentHomeWeeks({
    accessToken: isTeamScope ? null : accessToken,
    range,
    reads: { mySchedule: true, teamSchedule: canLoadMeTeamSchedule, requests: canLoadRequests },
    ready: hasBootstrap,
    currentLoaded:
      scheduleQuery.data !== undefined &&
      !isRangeSwitching &&
      (!canLoadRequests || requestsQuery.data !== undefined) &&
      (!canLoadMeTeamSchedule || meTeamScheduleQuery.data !== undefined),
  });
  // Gated like a first load, so a quick page holds a blank beat, not a flash.
  const showRangeSkeleton = useSkeletonGate(isRangeSwitching);
  const linkedEmployee = bootstrapQuery.data?.linkedEmployee ?? null;
  const canManageEmployees = Boolean(bootstrapQuery.data?.permissions.canManageEmployees);
  const showPastChanges = showsPastDayChanges(bootstrapQuery.data?.effectiveRole);
  const unreadNotificationCount = bootstrapQuery.data?.unreadNotificationCount ?? 0;
  const currentTimeValue = getCurrentTimeValue(now, timeZone);
  // Collapsed, the strip always shows the selected day's month: an anchor left
  // from browsing would put the selected week outside the grid and blank the
  // strip once a swipe passed the month's edge.
  const visibleCalendarMonth =
    (isCalendarOpen && calendarMonthAnchor) || getScheduleMonthStartDate(selectedDate);
  const isSelectedToday = selectedDate === todayDate;
  const todayLiesFromTeamMonth = todayLiesFromMonth(visibleCalendarMonth, selectedDate, todayDate);
  const previousWeekDate = addDaysToIsoDate(selectedDate, -7);
  const nextWeekDate = addDaysToIsoDate(selectedDate, 7);
  const previousWeekDays = useMemo(
    () =>
      buildScheduleWeekDays(getScheduleRangeForDate(previousWeekDate), previousWeekDate, timeZone),
    [previousWeekDate, timeZone],
  );
  const weekDays = useMemo(
    () => buildScheduleWeekDays(range, selectedDate, timeZone),
    [range, selectedDate, timeZone],
  );
  const nextWeekDays = useMemo(
    () => buildScheduleWeekDays(getScheduleRangeForDate(nextWeekDate), nextWeekDate, timeZone),
    [nextWeekDate, timeZone],
  );
  const monthWeeks = useMemo(
    () => buildScheduleMonthDays(visibleCalendarMonth, selectedDate, timeZone),
    [selectedDate, timeZone, visibleCalendarMonth],
  );
  const previousMonthAnchor = addMonthsToIsoDate(visibleCalendarMonth, -1);
  const nextMonthAnchor = addMonthsToIsoDate(visibleCalendarMonth, 1);
  // Only reachable via month-swipe, which only exists once expanded, and their
  // 84 cells come and go once the month has settled: mounting them while it
  // moves drops its frames.
  const [hasSideMonths, setHasSideMonths] = useState(false);
  useEffect(() => {
    const settled = setTimeout(() => setHasSideMonths(isCalendarOpen), MONTH_SETTLE_MS);
    return () => clearTimeout(settled);
  }, [isCalendarOpen]);
  const previousMonthWeeks = useMemo(
    () =>
      hasSideMonths ? buildScheduleMonthDays(previousMonthAnchor, selectedDate, timeZone) : [],
    [hasSideMonths, previousMonthAnchor, selectedDate, timeZone],
  );
  const nextMonthWeeks = useMemo(
    () => (hasSideMonths ? buildScheduleMonthDays(nextMonthAnchor, selectedDate, timeZone) : []),
    [hasSideMonths, nextMonthAnchor, selectedDate, timeZone],
  );
  const anchorWeekIndex = getScheduleMonthWeekIndexForDate(visibleCalendarMonth, selectedDate);
  // A dot marks each day the person works, from their own schedule in fixed
  // four-week blocks around the month shown (the strip's neighbouring weeks
  // included).
  const dotRanges = useMemo(
    () =>
      getCalendarDotRanges(
        addDaysToIsoDate(monthWeeks[0]?.[0]?.date ?? selectedDate, -7),
        addDaysToIsoDate(monthWeeks.at(-1)?.at(-1)?.date ?? selectedDate, 7),
      ),
    [monthWeeks, selectedDate],
  );
  const scheduledDates = useQueries({
    queries: dotRanges.map((dotRange) => ({
      queryKey: mobileQueryKeys.mySchedule(accessToken, dotRange),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getMySchedule(accessToken!, dotRange, signal),
      enabled: isTeamScope && Boolean(accessToken) && linkedEmployee !== null,
    })),
    combine: combineScheduledDates,
  });
  // Split, the month fills the list pane and the chosen day sits beside it
  // (held tall, under it), as Calendar lays them out; folding closed brings back the week strip.
  const isSplit = split !== null;
  const swipeWidth = weekStripWidth || WEEK_SWIPE_FALLBACK_WIDTH;
  const weekTrack = useSwipeTrack(swipeWidth, isTeamScope && !isSplit);
  const monthTrack = useSwipeTrack(swipeWidth, isTeamScope && !isSplit);
  // On an iPhone Duo, open or closed, the bell stands in the side column.
  const sideColumn = useHasSideColumn();
  // Where the month's dates start in the window, so its weeks can share the
  // height below them down to the bottom of the pane.
  const monthGridRef = useRef<View>(null);
  const [monthGridTop, measureMonthGridTop] = useWindowTop(monthGridRef, isSplit);
  const monthPaneBottom = useListPaneBottom(split);
  const splitRowHeight =
    isSplit && monthGridTop !== null && monthWeeks.length > 0
      ? Math.max(
          WEEK_STRIP_ROW_HEIGHT,
          Math.floor(
            (monthPaneBottom -
              monthGridTop -
              mobileSpace.lg -
              (monthWeeks.length - 1) * MONTH_GRID_ROW_GAP) /
              monthWeeks.length,
          ),
        )
      : undefined;
  // One shared row height for every week row (swipeable or static) so the
  // grid stays perfectly aligned as it slides — no per-row measurement.
  // Split, it's the split's own row height from the start: waiting for the
  // taller rows to be measured put the strip on the wrong week as it opened.
  const monthRowHeight = splitRowHeight ?? weekStripRowHeight;
  const monthGridRowsHeight =
    monthWeeks.length * monthRowHeight + Math.max(0, monthWeeks.length - 1) * MONTH_GRID_ROW_GAP;
  const anchorRowOffsetInStack = anchorWeekIndex * (monthRowHeight + MONTH_GRID_ROW_GAP);
  // The dates panel clips from a single row's height up to the full month
  // grid height, so when fully expanded every week row is visible.
  const calendarOuterClipAnimatedStyle = useAnimatedStyle(
    () => ({
      height: interpolate(
        calendarExpandProgress.value,
        [0, 1],
        [monthRowHeight, monthGridRowsHeight],
        Extrapolation.CLAMP,
      ),
    }),
    [monthRowHeight, monthGridRowsHeight],
  );
  // The dates themselves just slide (no opacity/crossfade): the anchor
  // (selected) week starts exactly where the collapsed row sits and moves
  // south into its true row as the rest of the month is revealed.
  // The closed strip is drawn on its own, over the month: picked out of the
  // month's rows, it showed the old week for a frame each time the week changed,
  // because the offset below reaches the screen after the rows it is for.
  const calendarDatesStackAnimatedStyle = useAnimatedStyle(
    () => ({
      opacity: !isSplit && calendarExpandProgress.value === 0 ? 0 : 1,
      transform: [
        {
          translateY: interpolate(
            calendarExpandProgress.value,
            [0, 1],
            [-anchorRowOffsetInStack, 0],
          ),
        },
      ],
    }),
    [anchorRowOffsetInStack, isSplit],
  );
  const weekStripAnimatedStyle = useAnimatedStyle(() => ({
    opacity: calendarExpandProgress.value === 0 ? 1 : 0,
  }));
  const selectedDayTeamEntries = useMemo(
    () => (isTeamScope ? filterScheduleEntriesByDate(scheduleEntries, selectedDate) : []),
    [isTeamScope, scheduleEntries, selectedDate],
  );
  const teamFocusAreaTabs = useMemo(() => {
    if (isBlockedTeamView) {
      return [];
    }

    // Tabs come from the whole range so they don't appear and vanish as the
    // user moves between days; the badges count only the selected day.
    return buildTeamScheduleFocusAreaTabs(
      bootstrapQuery.data?.focusAreas ?? [],
      scheduleEntries,
      selectedDayTeamEntries,
    );
  }, [bootstrapQuery.data?.focusAreas, isBlockedTeamView, scheduleEntries, selectedDayTeamEntries]);
  const defaultTeamFocusAreaKey = useMemo(() => {
    const homeFocusAreaId = linkedEmployee?.focusAreaIds[0] ?? null;
    if (homeFocusAreaId != null) {
      const homeFocusAreaKey = `focus-area:${homeFocusAreaId}`;
      if (teamFocusAreaTabs.some((tab) => tab.key === homeFocusAreaKey)) {
        return homeFocusAreaKey;
      }
    }

    return teamFocusAreaTabs.length > 0 ? teamFocusAreaTabs[0].key : null;
  }, [linkedEmployee?.focusAreaIds, teamFocusAreaTabs]);
  const activeTeamFocusAreaKey = teamFocusAreaTabs.some(
    (tab) => tab.key === selectedTeamFocusAreaKey,
  )
    ? selectedTeamFocusAreaKey
    : defaultTeamFocusAreaKey;
  const activeTeamFocusAreaTab =
    teamFocusAreaTabs.find((tab) => tab.key === activeTeamFocusAreaKey) ?? null;

  // `activeTeamFocusAreaKey` above already falls back to the default whenever the
  // selected key is missing or no longer in the tab set, so no effect is needed
  // to "fix up" `selectedTeamFocusAreaKey` — the raw state is only written by the
  // user's tab-tap handler below.

  const activeEntries = useMemo(() => {
    if (!isTeamScope) {
      return scheduleEntries;
    }
    if (!activeTeamFocusAreaKey) {
      return selectedDayTeamEntries;
    }

    return filterTeamScheduleEntriesByFocusArea(selectedDayTeamEntries, activeTeamFocusAreaKey);
  }, [activeTeamFocusAreaKey, isTeamScope, scheduleEntries, selectedDayTeamEntries]);
  const selectedEntries = useMemo(
    () => (isTeamScope ? activeEntries : filterScheduleEntriesByDate(activeEntries, selectedDate)),
    [activeEntries, isTeamScope, selectedDate],
  );
  const nextShift = useMyNextShift({ enabled: !isTeamScope });
  const meHeroState = useMemo<FeaturedMeScheduleSegment>(
    () =>
      !isTeamScope
        ? getFeaturedMeScheduleSegment({
            entries: activeEntries,
            nextShift,
            rangeStartDate: range.startDate,
            selectedDate,
            todayDate,
            currentTime: currentTimeValue,
          })
        : {
            item: null,
            status: "empty",
          },
    [
      activeEntries,
      currentTimeValue,
      isTeamScope,
      nextShift,
      range.startDate,
      selectedDate,
      todayDate,
    ],
  );
  const homeSplit = useHomeSplit({
    enabled: !isTeamScope && linkedEmployee !== null,
    range,
    defaultEntry: meHeroState.item?.entry ?? null,
    defaultDate: selectedDate,
  });
  // Open on the iPhone Duo, Home's Week | Month and the month it shows.
  const [homeSpan, setHomeSpan] = useHomeSpan();
  const homeMonth = useHomeMonth(selectedDate);
  const homeMonthView = homeSplit.split !== null && homeSpan === "month";
  const homeSpanControl = {
    value: homeSpan,
    onChange: (next: typeof homeSpan) => {
      if (next === "month") {
        homeMonth.goToMonth(getScheduleMonthStartDate(selectedDate));
      }
      setHomeSpan(next);
    },
  };
  // The page fades into its new layout when the Duo folds or opens.
  const foldEntering = useFoldEntering((isTeamScope ? split : homeSplit.split) !== null);
  const meHeroTiming = useMemo(
    () =>
      !isTeamScope && meHeroState.item
        ? getHeroTiming(
            meHeroState.item.entry,
            getSegmentStartTime(meHeroState.item.segment) ??
              getScheduleEntryStartTime(meHeroState.item.entry),
            getSegmentEndTime(meHeroState.item.segment) ??
              getScheduleEntryEndTime(meHeroState.item.entry),
            meHeroState.status,
            todayDate,
            currentTimeValue,
          )
        : null,
    [currentTimeValue, isTeamScope, meHeroState.item, meHeroState.status, todayDate],
  );
  const meHeroShiftmates = useMemo(
    () =>
      !isTeamScope && canLoadMeTeamSchedule
        ? getMeHeroShiftmates(meHeroState.item, meTeamScheduleQuery.data?.entries ?? [])
        : [],
    [canLoadMeTeamSchedule, isTeamScope, meHeroState.item, meTeamScheduleQuery.data?.entries],
  );
  const meUpcomingItems = useMemo(
    () =>
      !isTeamScope
        ? buildUpcomingMeScheduleItems({
            entries: activeEntries,
            featuredItem: meHeroState.item,
            selectedDate,
          })
        : [],
    [activeEntries, isTeamScope, meHeroState.item, selectedDate],
  );
  const isMeScheduleEmpty = !isTeamScope && !meHeroState.item && meUpcomingItems.length === 0;
  // Your Week lists every day of the week, so with nothing scheduled it is
  // seven "Unscheduled" rows under an empty state saying the same thing. A
  // removed shift is history, not a scheduled day; Alerts already announced it.
  const hasScheduledWeekDay = useMemo(
    () => meUpcomingItems.some((item) => !isDeletedScheduleHistory(item.entry)),
    [meUpcomingItems],
  );
  // Held tall on an iPhone Duo, the page is the half under the month.
  const meEmptyPageMinHeight = homeSplit.split?.tall
    ? viewportHeight - getStackedListHeight(viewportHeight) - insets.bottom - 180
    : Math.max(320, viewportHeight - insets.top - insets.bottom - 180);
  // A week with none of your shifts is one empty state, with who works it as a
  // row under it. Open on the iPhone Duo it runs across the page, not an empty
  // week beside an empty pane.
  const hasNoOwnWeekShift =
    !isTeamScope && scheduleQuery.data !== undefined && !hasOwnWeekShift(activeEntries);
  const homeWeekEmpty = homeSplit.split !== null && hasNoOwnWeekShift;
  const homeWeekWorking = hasNoOwnWeekShift
    ? workingThatWeek(meTeamScheduleQuery.data?.entries ?? [], linkedEmployee?.id ?? null)
    : [];
  const meWeeklyHours = useMemo(
    () => (!isTeamScope ? buildWeeklyHoursSummary(activeEntries, 40, timeZone) : null),
    [activeEntries, isTeamScope, timeZone],
  );
  const shiftGroups = useMemo(
    () =>
      buildTeamScheduleShiftGroupsForView(
        selectedEntries,
        isTeamScope && typeof activeTeamFocusAreaTab?.focusAreaId === "number"
          ? activeTeamFocusAreaTab.focusAreaId
          : null,
      ),
    [selectedEntries, isTeamScope, activeTeamFocusAreaTab?.focusAreaId],
  );
  // Requests are folded in because a shift's card says when a request on it
  // still waits. Left out, that line landed a beat after the card. "Resolved"
  // rather than "succeeded": a failed request fetch must not take the whole
  // schedule to an error screen.
  // A disabled query never resolves: in team scope `canLoadRequests` is false,
  // so without the short-circuit `hasData` stayed false forever and every error
  // or offline moment repainted the whole tab over a schedule already on
  // screen. Same shape as AdminHomeScreen's `managementOnly ||`.
  const requestsResolved =
    !canLoadRequests || requestsQuery.data !== undefined || Boolean(requestsQuery.error);
  // A day with no work in it is Home's calm page on a phone (item 66), and so
  // is any other week with none of your work in it. Whether it shows is
  // decided before the first paint: until it is, Home is still loading. Its
  // pill opens the week holding the next shift over the calm page's sky.
  const calmOpen = useCalmOpen(() => commitSelectedDate(null));
  // Open on the iPhone Duo only a week with none of your shifts is calm, across
  // the whole screen (owner, 2026-12-21); any other is the week beside a day.
  const readsCalm = !isTeamScope;
  const isCalmWide = homeSplit.split !== null;
  const canBeCalm = readsCalm && !homeMonthView && (!isCalmWide || hasNoOwnWeekShift);
  const calmShownWeek = useMemo(
    () =>
      readsCalm
        ? { range, entries: activeEntries, loading: isRangeSwitching || !activeData }
        : null,
    [activeData, activeEntries, isRangeSwitching, range, readsCalm],
  );
  const calmDecision = useCalmHome({
    // Today's week, whichever of its days is picked: the pill's week stepped
    // back from lands on its own weekday, not today.
    enabled:
      readsCalm && !isRangeSwitching && range.startDate <= todayDate && todayDate <= range.endDate,
    todayDate,
    currentTime: currentTimeValue,
    shownWeek: calmShownWeek,
  });
  usePrefetchNextShiftWeek({
    accessToken,
    nextShiftDate: canBeCalm ? (calmDecision.calm?.next?.date ?? null) : null,
    teamSchedule: canLoadMeTeamSchedule,
  });
  const calmDeciding = canBeCalm && calmDecision.deciding;
  const contentState = useMobileContentState({
    hasData:
      Boolean(activeData) &&
      !isRangeUnreachable &&
      Boolean(bootstrapQuery.data) &&
      requestsResolved &&
      !calmDeciding,
    isLoading:
      scheduleQuery.isLoading ||
      bootstrapQuery.isLoading ||
      requestsQuery.isLoading ||
      (calmDeciding && !scheduleQuery.error && !bootstrapQuery.error),
    error: scheduleQuery.error ?? bootstrapQuery.error,
  });
  // Until the reads land it isn't known whether Home's top is the day's wash
  // or the calm page, so neither is drawn: the launch splash holds, or past it
  // a plain skeleton shows (owner, 2026-12-20).
  const isTopUndecided = readsCalm && !homeMonthView && contentState.kind === "loading";
  // The Schedule tab is this screen too, and says nothing of Home.
  const isCalmPlaced = useCalmPlaced(canBeCalm && calmDecision.calm != null);
  useHoldStartup(isTeamScope ? null : isTopUndecided || !isCalmPlaced);
  const calmRevealed = isRevealedWeek(calmOpen.reveal, range.startDate);
  const calm =
    canBeCalm && contentState.kind === "ready" && (isCalmWide || !calmRevealed)
      ? calmDecision.calm
      : null;
  // The opened week keeps the calm page it came from: its sentence and sky.
  const openCalm =
    canBeCalm && contentState.kind === "ready" && !isCalmWide && calmRevealed
      ? (calmOpen.reveal?.calm ?? null)
      : null;
  const calmLook = calm ?? openCalm;
  // Open on the iPhone Duo, a day picked with no shift of yours wears its calm
  // page across the whole screen; the pane beside the week keeps its foot.
  const homeDayCalm = useHomeDayCalm({
    enabled:
      readsCalm &&
      homeSplit.split !== null &&
      !homeWeekEmpty &&
      !homeMonthView &&
      !isRangeSwitching &&
      contentState.kind === "ready",
    date: homeSplit.day,
    entries: activeEntries,
    teamEntries: meTeamScheduleQuery.data?.entries ?? [],
    todayDate,
    timeZone,
    requests: requestsQuery.data?.requests ?? [],
  });
  const skyLook = calmLook ?? homeDayCalm;
  const homeGreeting = useHomeGreeting({
    todayDate,
    hour: Number(currentTimeValue.slice(0, 2)),
    timeZone,
  });
  const calmSky = useCalmSky({
    scene: skyLook?.scene ?? "other",
    holiday: skyLook?.accent,
    seasonDate: skyLook?.seasonDate,
    now,
    timeZone,
    todayDate,
    currentTime: currentTimeValue,
  });
  const rawEmptyStateDateLabel = formatScheduleDayLabel(selectedDate, now, timeZone);
  const emptyStateDateLabel = /^(Today|Yesterday|Tomorrow),/.test(rawEmptyStateDateLabel)
    ? rawEmptyStateDateLabel.charAt(0).toLowerCase() + rawEmptyStateDateLabel.slice(1)
    : rawEmptyStateDateLabel;
  // The calendar's circled day, or the split pane's title, already names the day.
  const emptyStateTitle = isTeamScope
    ? "No shifts published"
    : `No shifts for ${emptyStateDateLabel}`;
  const emptyStateBody =
    isTeamScope && activeTeamFocusAreaTab
      ? activeTeamFocusAreaTab.key === "general"
        ? "General shifts show here once they're published."
        : `Shifts in ${activeTeamFocusAreaTab.label} show here once they're published.`
      : "Shifts show here once they're published.";

  // Opening or folding the week starts the page at its top, so the calm page measures it at rest.

  useScrollToTopOnChange(
    scrollViewRef,
    `${range.startDate}:${selectedDate}:${calmOpen.reveal ? "open" : "calm"}`,
  );

  // The weeks take their full height before the month opens, so it opens in
  // one movement rather than opening and then growing.
  const hasSplitRowHeight = splitRowHeight !== undefined;
  useEffect(() => {
    if (isSplit) {
      if (!hasSplitRowHeight) return;
      setCalendarMonthAnchor(getScheduleMonthStartDate(selectedDateRef.current ?? selectedDate));
      // Once the split has faded in, and the cover the hinge module lays over
      // the resizing window has gone, the week strip stretches down into the
      // month, so the eye follows it from the closed phone.
      calendarExpandProgress.value = withDelay(
        MONTH_OPEN_DELAY_MS,
        withTiming(1, MONTH_OPEN_TIMING),
      );
      setIsCalendarOpen(true);
    } else {
      // At once: the closed phone fades in on its week strip, never the month.
      closeCalendarExpansion({ immediate: true });
    }
    // Only the split's arrival and departure open or close the month.
  }, [isSplit, hasSplitRowHeight]);
  // Folding closed turns a picked shift into its pushed page, marked so it
  // goes back into the split when the Duo opens again; the day overview, a
  // default, gives way to the list. Only on screen: a hidden tab never pushes.
  const isFocused = useIsFocused();
  const wasSplitRef = useRef(isSplit);
  useEffect(() => {
    const wasSplit = wasSplitRef.current;
    wasSplitRef.current = isSplit;
    if (!isFocused || !shownShift) return;
    if (
      shouldPushPickOnClose({
        wasSplit,
        isSplit,
        pickedId: `${shownShift.employeeId}:${shownShift.date}`,
      })
    ) {
      router.push({
        pathname: "/shift/[employeeId]/[date]",
        params: {
          employeeId: shownShift.employeeId,
          date: shownShift.date,
          rangeStart: range.startDate,
          rangeEnd: range.endDate,
          source: scope,
          [PUSHED_BY_FOLD_PARAM]: "1",
        },
      });
    }
  }, [isSplit, isFocused, shownShift, range.startDate, range.endDate, scope]);

  function closeCalendarExpansion({ immediate = false }: { immediate?: boolean } = {}) {
    if (!isCalendarOpen) {
      return;
    }

    calendarExpandProgress.value = immediate ? 0 : withTiming(0, MONTH_EXPAND_TIMING);
    setIsCalendarOpen(false);
    // Browsing months (chevrons or the month swipe) without picking a date
    // leaves calendarMonthAnchor pointed at a month that may not contain
    // selectedDate, which makes anchorWeekIndex resolve out of range and
    // the collapsed week row fail to match any rendered week — a blank
    // strip. Reset so the collapsed view always re-centers on selectedDate.
    setCalendarMonthAnchor(null);
  }

  function getCommittedSelectedDate() {
    return selectedDateRef.current ?? selectedDate;
  }

  function commitSelectedDate(nextDate: string | null) {
    const resolvedNextDate = nextDate ?? todayDate;
    if (selectedDateRef.current !== resolvedNextDate) {
      hapticSelection();
      // Another day opens on its overview, not a shift left from the last one.
      setPickedShift(null);
    }
    selectedDateRef.current = resolvedNextDate;
    setSelectedDateOverride(nextDate);
  }

  function handleSelectDate(nextDate: string) {
    commitSelectedDate(nextDate);
    // The shift pane has no way back of its own: tapping its day again
    // returns to the day's overview.
    setPickedShift(null);
    // Cleared here too: closeCalendarExpansion returns early while collapsed,
    // and a month pinned by a tap would outlive the swipes that leave it.
    setCalendarMonthAnchor(null);
    if (!split) closeCalendarExpansion();
  }
  // One handler for every calendar cell, so a cell only renders when its own
  // day changes.
  const handleSelectDateRef = useRef(handleSelectDate);
  handleSelectDateRef.current = handleSelectDate;
  const selectDate = useCallback((date: string) => handleSelectDateRef.current(date), []);

  function handleOpenShiftDetail(entry: MobileScheduleEntry) {
    if (homeSplit.split) {
      homeSplit.pickShift(entry);
      return;
    }
    if (split) {
      setPickedShift({ employeeId: entry.employeeId, date: entry.date });
      return;
    }
    router.push({
      pathname: "/shift/[employeeId]/[date]",
      params: {
        employeeId: entry.employeeId,
        date: entry.date,
        rangeStart: range.startDate,
        rangeEnd: range.endDate,
        source: scope,
        // Steps back into this page's split if the Duo opens.
        [PUSHED_BY_FOLD_PARAM]: "1",
      },
    });
  }

  function completeWeekSwipe(direction: -1 | 1, releasedAt: number | null) {
    const nextDate = addDaysToIsoDate(getCommittedSelectedDate(), direction * 7);
    closeCalendarExpansion();
    weekTrack.turn(direction, releasedAt);
    commitSelectedDate(nextDate);
  }

  function handleWeekSwipeEnd(releaseX: number, releaseTimestamp: number | null) {
    if (swipeStartXRef.current == null) {
      return;
    }

    const deltaX = releaseX - swipeStartXRef.current;
    const startTimestamp = swipeStartTimestampRef.current;
    swipeStartXRef.current = null;
    swipeStartTimestampRef.current = null;
    const elapsedMs =
      releaseTimestamp != null && startTimestamp != null ? releaseTimestamp - startTimestamp : null;

    if (
      !isCommittedWeekSwipe({
        deltaX,
        elapsedMs,
        width: swipeWidth,
      })
    ) {
      weekTrack.reset(releaseTimestamp);
      return;
    }

    completeWeekSwipe(deltaX < 0 ? 1 : -1, releaseTimestamp);
  }

  function handleWeekSwipeStart(event: GestureResponderEvent) {
    if (isCalendarOpen) {
      return;
    }

    weekTrack.stop();
    swipeStartXRef.current = getSwipeEventX(event);
    swipeStartTimestampRef.current = getSwipeEventTimestamp(event);
  }

  function handleWeekSwipeMove(event: GestureResponderEvent) {
    if (isCalendarOpen || swipeStartXRef.current == null) {
      return;
    }

    const moveX = getSwipeEventX(event);
    if (moveX == null) {
      return;
    }

    weekTrack.drag(moveX - swipeStartXRef.current, getSwipeEventTimestamp(event));
  }

  function handleWeekSwipeRelease(event: GestureResponderEvent) {
    const releaseX = getSwipeEventX(event);
    if (releaseX == null) {
      swipeStartXRef.current = null;
      swipeStartTimestampRef.current = null;
      return;
    }

    handleWeekSwipeEnd(releaseX, getSwipeEventTimestamp(event));
  }

  function handleWeekSwipeCancel() {
    swipeStartXRef.current = null;
    swipeStartTimestampRef.current = null;
    weekTrack.reset();
  }

  /** Split, the arrows move to the 1st of the next or previous month (today in this one). */
  function stepSplitMonth(direction: -1 | 1) {
    const nextMonthStartDate = addMonthsToIsoDate(visibleCalendarMonth, direction);
    const isTargetCurrentMonth = nextMonthStartDate === getScheduleMonthStartDate(todayDate);
    setCalendarMonthAnchor(nextMonthStartDate);
    commitSelectedDate(isTargetCurrentMonth ? todayDate : nextMonthStartDate);
  }

  function completeMonthSwipe(direction: -1 | 1, releasedAt: number | null) {
    monthTrack.turn(direction, releasedAt);
    // visibleCalendarMonth is always the 1st of its month, so this lands
    // exactly on the 1st of the month being swiped to. Selecting it (not
    // just browsing, as the chevrons do) keeps selectedDate inside the
    // visible month, so anchorWeekIndex stays valid once collapsed.
    const nextMonthStartDate = addMonthsToIsoDate(visibleCalendarMonth, direction);
    const isTargetCurrentMonth = nextMonthStartDate === getScheduleMonthStartDate(todayDate);
    setCalendarMonthAnchor(nextMonthStartDate);
    commitSelectedDate(isTargetCurrentMonth ? todayDate : nextMonthStartDate);
  }

  function handleMonthSwipeEnd(releaseX: number, releaseTimestamp: number | null) {
    if (monthSwipeStartXRef.current == null) {
      return;
    }

    const deltaX = releaseX - monthSwipeStartXRef.current;
    const startTimestamp = monthSwipeStartTimestampRef.current;
    monthSwipeStartXRef.current = null;
    monthSwipeStartTimestampRef.current = null;
    const elapsedMs =
      releaseTimestamp != null && startTimestamp != null ? releaseTimestamp - startTimestamp : null;

    if (
      !isCommittedWeekSwipe({
        deltaX,
        elapsedMs,
        width: swipeWidth,
      })
    ) {
      monthTrack.reset(releaseTimestamp);
      return;
    }

    completeMonthSwipe(deltaX < 0 ? 1 : -1, releaseTimestamp);
  }

  function handleMonthSwipeStart(event: GestureResponderEvent) {
    if (!isCalendarOpen) {
      return;
    }

    monthTrack.stop();
    monthSwipeStartXRef.current = getSwipeEventX(event);
    monthSwipeStartTimestampRef.current = getSwipeEventTimestamp(event);
  }

  function handleMonthSwipeMove(event: GestureResponderEvent) {
    if (!isCalendarOpen || monthSwipeStartXRef.current == null) {
      return;
    }

    const moveX = getSwipeEventX(event);
    if (moveX == null) {
      return;
    }

    monthTrack.drag(moveX - monthSwipeStartXRef.current, getSwipeEventTimestamp(event));
  }

  function handleMonthSwipeRelease(event: GestureResponderEvent) {
    const releaseX = getSwipeEventX(event);
    if (releaseX == null) {
      monthSwipeStartXRef.current = null;
      monthSwipeStartTimestampRef.current = null;
      return;
    }

    handleMonthSwipeEnd(releaseX, getSwipeEventTimestamp(event));
  }

  function handleMonthSwipeCancel() {
    monthSwipeStartXRef.current = null;
    monthSwipeStartTimestampRef.current = null;
    monthTrack.reset();
  }

  function handlePreviousWeek() {
    closeCalendarExpansion();
    commitSelectedDate(addDaysToIsoDate(getCommittedSelectedDate(), -7));
  }

  function handleNextWeek() {
    closeCalendarExpansion();
    commitSelectedDate(addDaysToIsoDate(getCommittedSelectedDate(), 7));
  }

  function handleGoToToday() {
    closeCalendarExpansion();
    commitSelectedDate(null);
  }

  function handleCalendarDragStart() {
    if (!isCalendarOpen) {
      setCalendarMonthAnchor(getScheduleMonthStartDate(selectedDate));
    }
  }

  function handleCalendarDragEnd(nextIsOpen: boolean) {
    // The month snapping open or shut is felt; a drag that springs back is not.
    if (nextIsOpen !== isCalendarOpen) hapticImpact("light");
    setIsCalendarOpen(nextIsOpen);
    if (!nextIsOpen) {
      // Same reset as closeCalendarExpansion — dragging the handle closed
      // is the primary way users collapse the calendar, so it needs the
      // same re-centering or a month browsed via swipe/chevrons leaves
      // anchorWeekIndex pointing outside monthWeeks and the strip goes blank.
      setCalendarMonthAnchor(null);
    }
  }

  function handleSelectFocusArea(nextFocusAreaKey: string) {
    setSelectedTeamFocusAreaKey(nextFocusAreaKey);
    if (!split) closeCalendarExpansion();
  }

  const weekStripRows = [
    {
      key: "previous",
      days: previousWeekDays,
    },
    {
      key: "current",
      days: weekDays,
    },
    {
      key: "next",
      days: nextWeekDays,
    },
  ];
  const calendarDragRange = Math.max(1, monthGridRowsHeight - monthRowHeight);
  const calendarDragGesture = Gesture.Pan()
    .onStart(() => {
      "worklet";
      cancelAnimation(calendarExpandProgress);
      calendarDragStartProgress.value = calendarExpandProgress.value;
      runOnJS(handleCalendarDragStart)();
    })
    .onUpdate((event) => {
      "worklet";
      const nextProgress = calendarDragStartProgress.value + event.translationY / calendarDragRange;
      calendarExpandProgress.value = Math.min(1, Math.max(0, nextProgress));
    })
    .onEnd((event) => {
      "worklet";
      const release = getCalendarRelease(
        calendarExpandProgress.value,
        event.velocityY,
        calendarDragRange,
      );
      const { shouldOpen } = release;
      calendarExpandProgress.value = withSpring(shouldOpen ? 1 : 0, {
        ...MONTH_RELEASE_SPRING,
        velocity: release.velocity,
      });
      runOnJS(handleCalendarDragEnd)(shouldOpen);
    });
  // A tap on the handle opens or closes the month too, as a drag would.
  const calendarHandleTapGesture = Gesture.Tap().onEnd(() => {
    "worklet";
    const shouldOpen = calendarExpandProgress.value < 0.5;
    if (shouldOpen) runOnJS(handleCalendarDragStart)();
    calendarExpandProgress.value = withTiming(shouldOpen ? 1 : 0, MONTH_EXPAND_TIMING);
    runOnJS(handleCalendarDragEnd)(shouldOpen);
  });
  const calendarHandleGesture = Gesture.Exclusive(calendarDragGesture, calendarHandleTapGesture);

  const meStickyHeader = !isTeamScope ? (
    <WeekNavigatorHeader
      hoursLabel={isWeekUnknown ? null : formatScheduledHours(meWeeklyHours)}
      loading={isRangeSwitching}
      range={range}
      timeZone={timeZone}
      todayDate={todayDate}
      unreadCount={unreadNotificationCount}
      onNextWeek={handleNextWeek}
      onPreviousWeek={handlePreviousWeek}
      onToday={handleGoToToday}
    />
  ) : undefined;

  function renderWeekStrip() {
    return (
      <View
        accessibilityLabel="Schedule week strip"
        onLayout={(event) => {
          setWeekStripRowHeight(event.nativeEvent.layout.height);
        }}
        onTouchCancel={handleWeekSwipeCancel}
        onTouchEnd={handleWeekSwipeRelease}
        onTouchMove={handleWeekSwipeMove}
        onTouchStart={handleWeekSwipeStart}
        pointerEvents={isCalendarOpen ? "none" : "auto"}
        style={styles.weekSwipeRowClip}
      >
        <Animated.View
          style={[
            styles.weekStripTrack,
            // Sized in percentages of the strip, not a measured width: a
            // measurement trails a resize by a frame, and that frame drew
            // the old week's dates bunched against a wider strip.
            styles.weekStripTrackSized,
            weekTrack.trackLayout,
            weekTrack.trackMotion,
          ]}
        >
          {weekStripRows.map((row, rowIndex) => (
            <View
              key={weekTrack.page + rowIndex}
              style={[styles.monthCalendarWeek, styles.swipeTrackColumn]}
            >
              {row.days.map((day) => (
                <MonthDayCell
                  minHeight={splitRowHeight}
                  key={day.date}
                  day={{
                    ...day,
                    // The strip shows every day at full prominence, whichever
                    // month it belongs to.
                    isCurrentMonth: true,
                  }}
                  accessible={row.key === "current" && !isCalendarOpen}
                  dateLabel={formatScheduleDayLabel(day.date, now, timeZone)}
                  isScheduled={scheduledDates.has(day.date)}
                  onPress={selectDate}
                />
              ))}
            </View>
          ))}
        </Animated.View>
      </View>
    );
  }

  function renderMonthWeeks(weeks: MobileScheduleMonthDay[][], isCenterMonth: boolean) {
    return weeks.map((week, weekIndex) => {
      return (
        <View key={week[0]?.date ?? "week"} style={styles.monthCalendarWeek}>
          {week.map((day) => (
            <MonthDayCell
              minHeight={splitRowHeight}
              key={day.date}
              day={day}
              // The anchor week answers as the strip while the month is closed.
              accessible={isCenterMonth && (isCalendarOpen || weekIndex !== anchorWeekIndex)}
              dateLabel={formatScheduleDayLabel(day.date, now, timeZone)}
              isScheduled={scheduledDates.has(day.date)}
              onPress={selectDate}
            />
          ))}
        </View>
      );
    });
  }

  const stickyHeader = isTeamScope ? (
    <View style={styles.stickyControlsSection}>
      <View style={styles.teamHeaderUtilityRow}>
        <View style={styles.teamHeaderTitleArea}>
          <MonthTitle monthStart={visibleCalendarMonth} style={styles.teamHeaderTitle} />
        </View>
        <View style={styles.teamHeaderActions}>
          {/* Split, the month steps with arrows in one capsule, as Home's
              week does, with Today before them; otherwise Today stands alone. */}
          {isSplit && !sideColumn ? (
            <ChromeButtonGroup
              buttons={[
                ...(isSelectedToday
                  ? []
                  : [
                      headerGlyphButton(
                        "today",
                        "Today",
                        TODAY_ICON[todayLiesFromTeamMonth],
                        handleGoToToday,
                      ),
                    ]),
                headerGlyphButton("previous", "Previous month", "back", () => stepSplitMonth(-1)),
                headerGlyphButton("next", "Next month", "forward", () => stepSplitMonth(1)),
              ]}
            />
          ) : !isSelectedToday && !sideColumn ? (
            <IconControlButton
              accessibilityLabel="Today"
              iconName={TODAY_ICON[todayLiesFromTeamMonth]}
              onPress={handleGoToToday}
            />
          ) : null}
          {/* Split, alerts stand in the side column. */}
          {sideColumn ? null : <AlertsChromeButton unreadCount={unreadNotificationCount} />}
        </View>
      </View>

      <View style={isSplit ? styles.calendarPlain : styles.calendarFlat}>
        {/* Weekday labels: always visible, fixed in place — never move. */}
        <View style={[styles.monthCalendarWeekdays, isSplit && styles.calendarLineUnder]}>
          {MONTH_WEEKDAY_LABELS.map((label, index) => (
            <Text key={index} fit="fixed" style={styles.monthCalendarWeekdayLabel}>
              {label}
            </Text>
          ))}
        </View>

        {/* Dates: the selected week starts at the strip's position and
            moves south into its true row as the full month is revealed —
            a plain slide, no fading. */}
        <Reanimated.View
          accessibilityLabel="Schedule month grid"
          ref={monthGridRef}
          onLayout={(event) => {
            setWeekStripWidth(event.nativeEvent.layout.width);
            if (isSplit) measureMonthGridTop();
          }}
          onTouchCancel={isSplit ? undefined : handleMonthSwipeCancel}
          onTouchEnd={isSplit ? undefined : handleMonthSwipeRelease}
          onTouchMove={isSplit ? undefined : handleMonthSwipeMove}
          onTouchStart={isSplit ? undefined : handleMonthSwipeStart}
          style={[styles.weekStripFrame, calendarOuterClipAnimatedStyle]}
        >
          <Reanimated.View style={[styles.monthCalendarWeeks, calendarDatesStackAnimatedStyle]}>
            {isSplit ? (
              // Split, the month's weeks are plain rows the pane's width: no
              // swipe track sized from a measured width, which trailed the
              // pane as it slid between open and partly folded. The arrows
              // change the month.
              <View style={styles.monthGridColumn}>
                {monthWeeks.map((week, weekIndex) => (
                  <View
                    key={week[0]?.date ?? weekIndex}
                    onLayout={
                      weekIndex === 0
                        ? (event) => setWeekStripRowHeight(event.nativeEvent.layout.height)
                        : undefined
                    }
                    style={[styles.monthCalendarWeek, weekIndex > 0 && styles.calendarLineOver]}
                  >
                    {week.map((day) => (
                      <MonthDayCell
                        key={day.date}
                        day={day}
                        dateLabel={formatScheduleDayLabel(day.date, now, timeZone)}
                        isScheduled={scheduledDates.has(day.date)}
                        minHeight={splitRowHeight}
                        onPress={selectDate}
                      />
                    ))}
                  </View>
                ))}
              </View>
            ) : (
              <Animated.View
                style={[
                  styles.monthSwipeTrack,
                  styles.monthSwipeTrackSized,
                  monthTrack.trackLayout,
                  monthTrack.trackMotion,
                ]}
              >
                <View
                  key={monthTrack.page - 1}
                  style={[styles.monthGridColumn, styles.swipeTrackColumn]}
                >
                  {renderMonthWeeks(previousMonthWeeks, false)}
                </View>
                <View
                  key={monthTrack.page}
                  style={[styles.monthGridColumn, styles.swipeTrackColumn]}
                >
                  {renderMonthWeeks(monthWeeks, true)}
                </View>
                <View
                  key={monthTrack.page + 1}
                  style={[styles.monthGridColumn, styles.swipeTrackColumn]}
                >
                  {renderMonthWeeks(nextMonthWeeks, false)}
                </View>
              </Animated.View>
            )}
          </Reanimated.View>
          {isSplit ? null : (
            <Reanimated.View style={[styles.monthCalendarWeeks, weekStripAnimatedStyle]}>
              {renderWeekStrip()}
            </Reanimated.View>
          )}
        </Reanimated.View>

        {isSplit ? null : (
          <GestureDetector gesture={calendarHandleGesture}>
            <View
              accessibilityLabel={
                isCalendarOpen ? "Collapse month calendar" : "Open month calendar"
              }
              accessibilityActions={[{ name: "activate" }]}
              accessibilityRole="adjustable"
              hitSlop={{ top: 8, bottom: 16, left: 40, right: 40 }}
              onAccessibilityAction={() => {
                const shouldOpen = !isCalendarOpen;
                if (shouldOpen) handleCalendarDragStart();
                calendarExpandProgress.value = withTiming(shouldOpen ? 1 : 0, MONTH_EXPAND_TIMING);
                handleCalendarDragEnd(shouldOpen);
              }}
              style={styles.calendarDragHandleRow}
            >
              <View style={styles.calendarDragHandleTrack}>
                <View style={styles.calendarDragHandleBar} />
                <View pointerEvents="none" style={styles.calendarDragHandleRule} />
              </View>
            </View>
          </GestureDetector>
        )}
      </View>
    </View>
  ) : (
    meStickyHeader
  );

  // Only Home carries the wash, the same blue the admin Home shows at normal
  // coverage (owner, 2026-11-04); the Schedule tab is a plain page (2026-11-21).
  const pageWash = isTeamScope ? undefined : (
    <PageWash colors={buildHomeWash(isDark)} height={viewportHeight} />
  );

  const weekSection = (days: typeof weekDays) => (
    <UpcomingShiftsSection
      showPastChanges={showPastChanges}
      pendingRequestDays={pendingDays}
      items={meUpcomingItems}
      onPressEntry={handleOpenShiftDetail}
      onPressDay={homeSplit.split ? homeSplit.pickDay : undefined}
      onOpenUnscheduledDay={homeSplit.split ? undefined : openHomeDay}
      highlightedDate={homeSplit.highlightedDate}
      todayDate={todayDate}
      weekDays={days}
    />
  );

  // The day under the strip, or, split, in the pane beside the month.
  const dayBody = (
    <>
      {/* The focus-area pills carry per-day counts, so they can't paint before
            the schedule resolves without every badge popping in behind them.
            While loading there is no tab list yet either — it comes from
            bootstrap — so the skeleton stands in at a fixed width. */}
      {isTeamScope && contentState.kind === "loading" ? (
        contentState.showSkeleton ? (
          <ScrollableTabStripSkeleton tabs={4} />
        ) : null
      ) : isTeamScope && teamFocusAreaTabs.length > 0 ? (
        <ScrollableTabStrip
          accessibilityLabel={
            bootstrapQuery.data?.currentOrg.labels.focusArea ??
            DEFAULT_ORGANIZATION_LABELS.focusArea
          }
          activeKey={activeTeamFocusAreaKey}
          onSelect={handleSelectFocusArea}
          tabs={teamFocusAreaTabs}
        />
      ) : null}
      {contentState.kind === "loading" || isRangeSwitching ? (
        showRangeSkeleton || (contentState.kind === "loading" && contentState.showSkeleton) ? (
          isTeamScope ? (
            <ScheduleTeamSkeleton />
          ) : (
            <ScheduleMeSkeleton />
          )
        ) : null
      ) : contentState.kind === "error" ? (
        <StatusBanner
          actionLabel="Try again"
          body={contentState.message}
          cause={contentState.reason}
          fillScreen
          title="Couldn't load schedule"
          variant="centered"
          onAction={() => refetchScreenContent()}
        />
      ) : isBlockedTeamView ? (
        <EmptyStateCard
          fillScreen
          body="Ask an Admin if you need access."
          scene="team-locked"
          title="Team schedule unavailable"
        />
      ) : !isTeamScope && !linkedEmployee ? (
        <EmptyStateCard
          fillScreen
          body={
            canManageEmployees
              ? "Open the People tab to link your account to a staff profile. "
              : "Ask an Admin to finish setting up your account."
          }
          scene="account-not-linked"
          title="Your account isn't linked yet"
        />
      ) : !isTeamScope ? (
        <View
          style={[
            styles.mePage,
            isMeScheduleEmpty &&
              !homeSplit.split && [styles.mePageEmpty, { minHeight: meEmptyPageMinHeight }],
          ]}
        >
          <ScheduleChangesLine />
          {(homeSplit.split && hasScheduledWeekDay) ||
          !showsWeekCard({
            range,
            todayDate,
            featured: meHeroState.item,
            hasItems: hasScheduledWeekDay,
          }) ? null : (
            <MeHeroCard
              currentDate={todayDate}
              currentTime={currentTimeValue}
              featuredItem={meHeroState.item}
              hasWeekItems={hasScheduledWeekDay}
              timing={meHeroTiming}
              weekDays={weekDays}
              shiftmates={meHeroShiftmates}
              status={meHeroState.status}
              showPastChanges={showPastChanges}
              pendingRequest={
                meHeroState.item
                  ? findPendingRequestOn(
                      shownRequests ?? [],
                      meHeroState.item.entry.employeeId,
                      meHeroState.item.date,
                      meHeroState.item.segment,
                    )
                  : null
              }
              surface
              onPress={
                meHeroState.item ? () => handleOpenShiftDetail(meHeroState.item!.entry) : undefined
              }
            />
          )}
          {homeWeekWorking.length > 0 ? (
            <View style={styles.homeWeekWho}>
              <WhoIsWorkingRow
                title={whoIsWorkingTitle(range, todayDate)}
                people={homeWeekWorking}
                date={
                  todayDate >= range.startDate && todayDate <= range.endDate
                    ? todayDate
                    : range.startDate
                }
              />
            </View>
          ) : null}
          {hasScheduledWeekDay ? weekSection(weekDays) : null}
        </View>
      ) : shiftGroups.length === 0 ? (
        <EmptyStateCard
          fillScreen
          body={emptyStateBody}
          scene="team-day-empty"
          sceneDay={emptySceneDayFromIso(selectedDate)}
          title={emptyStateTitle}
        />
      ) : (
        <View style={styles.shiftGroupsList}>
          {shiftGroups.map((group, index) => {
            const groupTimeRange = group.timeRange;

            return (
              <View key={group.key} style={styles.shiftGroupBlock}>
                {/* Grouped lists part their groups with space alone. */}
                {index > 0 && !IS_NATIVE_LIST ? <View style={styles.shiftGroupDivider} /> : null}
                <View
                  style={[
                    styles.shiftGroupHeader,
                    (stackGroupTime || narrowList) && styles.shiftGroupHeaderStacked,
                  ]}
                >
                  {group.focusArea ? (
                    <View style={styles.shiftGroupTitleStack}>
                      <Text style={styles.shiftGroupStackTitle}>{group.title}</Text>
                      <Text style={styles.shiftGroupFocusArea}>{group.focusArea}</Text>
                    </View>
                  ) : (
                    <Text style={styles.shiftGroupTitle}>{group.title}</Text>
                  )}
                  {groupTimeRange ? (
                    <Text
                      style={[
                        styles.shiftGroupTime,
                        (stackGroupTime || narrowList) && styles.shiftGroupTimeStacked,
                      ]}
                    >
                      {groupTimeRange}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.teamGroupCard}>
                  <View style={styles.teamGroupMembers}>
                    {group.rows.map((row, memberIndex) => (
                      <TeamShiftMemberRow
                        key={`${row.entry.employeeId}-${row.entry.date}-${group.key}`}
                        groupTimeRange={groupTimeRange}
                        isFirst={memberIndex === 0}
                        linkedEmployeeId={linkedEmployee?.id ?? null}
                        tabFocusAreaId={
                          typeof activeTeamFocusAreaTab?.focusAreaId === "number"
                            ? activeTeamFocusAreaTab.focusAreaId
                            : undefined
                        }
                        row={row}
                        hasPendingRequest={hasPendingRequestOn(
                          pendingDays,
                          row.entry.employeeId,
                          row.entry.date,
                          row.segment,
                        )}
                        narrow={narrowList}
                        selected={
                          split
                            ? shownShift?.employeeId === row.entry.employeeId &&
                              shownShift.date === row.entry.date
                            : undefined
                        }
                        onPress={() => handleOpenShiftDetail(row.entry)}
                      />
                    ))}
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </>
  );

  // The staff Home on a phone: the glass header on the brand-blue gradient,
  // scrolling with the page (owner, 2026-11-30). Open on an iPhone Duo the
  // date and greeting head both panes and the week's hours top its list
  // (owner, 2026-12-01).
  const homeGlass = !isTeamScope && !homeSplit.split;
  const homeHoliday = {
    art: homeGreeting.art,
    night: homeGreeting.night,
    pick: homeGreeting.drawing,
    year: homeGreeting.year,
  };
  const glassHeader =
    isTopUndecided && homeGlass ? (
      <View style={styles.homeGlassHeader}>
        <HomeTopSkeleton isShown={contentState.kind === "loading" && contentState.showSkeleton} />
      </View>
    ) : homeGlass ? (
      <View style={styles.homeGlassHeader}>
        <HomeGlassHeader
          firstName={
            bootstrapQuery.data?.user?.firstName ||
            bootstrapQuery.data?.linkedEmployee?.firstName ||
            null
          }
          greeting={homeGreeting.greeting}
          holiday={homeDayCalm ? null : homeHoliday}
          look={homeGreeting.look}
          hours={isWeekUnknown ? null : (meWeeklyHours?.scheduledHours ?? 0)}
          loading={isRangeSwitching}
          range={range}
          shiftCount={countScheduledShifts(activeEntries)}
          sideColumn={sideColumn}
          timeZone={timeZone}
          todayDate={todayDate}
          unreadCount={unreadNotificationCount}
          onNextWeek={handleNextWeek}
          onPreviousWeek={handlePreviousWeek}
          onToday={handleGoToToday}
        />
      </View>
    ) : null;
  const homeFirstName =
    bootstrapQuery.data?.user?.firstName || bootstrapQuery.data?.linkedEmployee?.firstName || null;
  const duoWeekFigure =
    !isTeamScope && homeSplit.split && !homeMonthView && !isTopUndecided ? (
      <View style={styles.duoWeekFigure}>
        <DuoHomeWeek
          holiday={homeHoliday}
          hours={isWeekUnknown ? null : (meWeeklyHours?.scheduledHours ?? 0)}
          loading={isRangeSwitching}
          range={range}
          shiftCount={countScheduledShifts(activeEntries)}
          timeZone={timeZone}
          todayDate={todayDate}
        />
      </View>
    ) : null;

  const calmChrome = {
    firstName: homeFirstName,
    todayDate,
    unreadCount: unreadNotificationCount,
    onOpenWeek: (date: string | null) => {
      if (!calm) return;
      // Open on the Duo it is the usual week beside its day, not the phone's reveal.
      if (!isCalmWide) calmOpen.open(date, todayDate, calm);
      if (date) commitSelectedDate(date);
    },
    week: {
      hours: isWeekUnknown ? null : (meWeeklyHours?.scheduledHours ?? 0),
      loading: isRangeSwitching,
      range,
      shiftCount: countScheduledShifts(activeEntries),
      timeZone,
      todayDate,
      steps: sideColumn
        ? undefined
        : {
            onPreviousWeek: handlePreviousWeek,
            onNextWeek: handleNextWeek,
            onToday: handleGoToToday,
          },
    },
  };
  const calmPage =
    calm && isCalmWide ? (
      <CalmWideBody
        calm={calm}
        notices={<ScheduleChangesLine />}
        sky={calmSky}
        week={calmChrome.week}
        onOpenWeek={calmChrome.onOpenWeek}
      />
    ) : calm ? (
      <CalmHomePage
        calm={calm}
        chrome={calmChrome}
        notices={<ScheduleChangesLine />}
        sky={calmSky}
      />
    ) : openCalm ? (
      <CalmOpenWeekPage
        calm={openCalm}
        chrome={{ ...calmChrome, onFold: calmOpen.close }}
        sky={calmSky}
      >
        {dayBody}
      </CalmOpenWeekPage>
    ) : null;

  const listScreenBody = (
    <Screen
      bottomPaddingMode="tabbed"
      // Split, the wash runs behind both panes, with the month floating on it.
      pageBackground={
        isSplit || homeSplit.split ? undefined : homeGlass ? (
          <BackdropFade
            id={calmLook ? calmSky.art.markup : isTopUndecided ? "plain" : homeWashId(homeGreeting)}
          >
            {calmLook ? (
              <CalmHomeGround isVeiled={openCalm != null} sky={calmSky} />
            ) : isTopUndecided ? null : (
              <HomeGlassWash height={viewportHeight} look={homeGreeting.look} />
            )}
          </BackdropFade>
        ) : (
          pageWash
        )
      }
      stickyHeaderBackground={isSplit || homeSplit.split || homeGlass ? undefined : pageWash}
      stickyHeaderShellStyle={isTeamScope && !isSplit ? styles.calendarStickyShell : undefined}
      refreshing={manualRefresh.isRefreshing}
      refreshTint={calmLook ? calmSky.ink.primary : undefined}
      onRefresh={manualRefresh.refresh}
      // A skeleton is a placeholder, not content: it must not scroll, and there
      // is nothing to pull-to-refresh while the thing is already loading.
      // Everything else scrolls — `Screen`'s `flexGrow: 1` gives a `fillScreen`
      // state real space to centre in without leaving scroll mode.
      scrollEnabled={contentState.kind !== "loading"}
      scrollViewRef={scrollViewRef}
      onScroll={skyLook ? onCalmPageMoved : undefined}
      // Open on the iPhone Duo, Home's header spans both panes, above them.
      stickyHeader={homeSplit.split || homeGlass ? undefined : stickyHeader}
    >
      <View>
        {calmPage ?? (
          <>
            {glassHeader}
            {duoWeekFigure}
            {split ? null : dayBody}
          </>
        )}
      </View>
    </Screen>
  );
  // On the phone's blue wash, text over it follows the wash as the page scrolls.
  const listScreen = homeGlass ? (
    <HomeDayColors
      look={
        isTopUndecided || !homeGlass || (skyLook && !calmSky.isHoliday) ? null : homeGreeting.look
      }
    >
      <WashInkProvider
        height={skyLook ? calmInkHeight(calmSky) : isTopUndecided ? 0 : viewportHeight}
        look={skyLook || !homeGlass ? null : homeGreeting.look}
      >
        {listScreenBody}
      </WashInkProvider>
    </HomeDayColors>
  ) : (
    listScreenBody
  );

  // On an iPhone Duo the arrows and Today stand in the side column, but not
  // while a shift is open beside the list: they step the list, not the shift
  // (owner, 2026-12-01).
  const shiftOpenInPane = shownShift !== null || homeSplit.shift !== null;
  const sideColumnStepper: SideColumnStepper | undefined =
    !sideColumn || shiftOpenInPane
      ? undefined
      : isTeamScope
        ? {
            previousLabel: "Previous month",
            nextLabel: "Next month",
            onPrevious: isSplit ? () => stepSplitMonth(-1) : null,
            onNext: isSplit ? () => stepSplitMonth(1) : null,
            onToday: isSelectedToday ? null : handleGoToToday,
            todayLies: todayLiesFromTeamMonth,
          }
        : homeMonthView
          ? {
              previousLabel: "Previous month",
              nextLabel: "Next month",
              vertical: true,
              onPrevious: () => homeMonth.stepToMonth(addMonthsToIso(homeMonth.visibleMonth, -1)),
              onNext: () => homeMonth.stepToMonth(addMonthsToIso(homeMonth.visibleMonth, 1)),
              onToday:
                homeMonth.visibleMonth === getScheduleMonthStartDate(todayDate)
                  ? null
                  : () => homeMonth.stepToMonth(getScheduleMonthStartDate(todayDate)),
              todayLies: todayLies(homeMonth.visibleMonth, todayDate),
            }
          : {
              previousLabel: "Previous week",
              nextLabel: "Next week",
              onPrevious: handlePreviousWeek,
              onNext: handleNextWeek,
              onToday: getWeekHeading(range, todayDate).isThisWeek ? null : handleGoToToday,
              todayLies: todayLies(range.startDate, todayDate),
            };
  const sideColumnBar = (
    <SideColumnAlertsBar
      back={
        shownShift
          ? {
              label: `Back to ${formatWeekdayDayTitle(selectedDate)}`,
              onPress: () => setPickedShift(null),
            }
          : homeSplit.shift
            ? {
                label: `Back to ${formatSplitDayTitle(homeSplit.day, todayDate)}`,
                onPress: homeSplit.closeShift,
              }
            : undefined
      }
      // Only Home has the bell, in the side column unless its glass header
      // shows it (owner, 2026-12-01).
      bell={!isTeamScope && !homeGlass}
      glassTint={
        isTeamScope || homeMonthView || isTopUndecided
          ? null
          : skyLook
            ? calmGlassTint(calmSky)
            : washGlassTint(homeGreeting.look, isDark)
      }
      shown={sideColumn}
      stepper={sideColumnStepper}
      unreadCount={unreadNotificationCount}
    />
  );

  // Open on the iPhone Duo, Home is one header over the week beside a day of
  // it, or over the month.
  if (homeSplit.split) {
    const homeMonthTitle = getCalendarMonthTitleParts(homeMonth.visibleMonth);
    return (
      <>
        {sideColumnBar}
        <FoldFade entering={foldEntering}>
          <DuoHomeLayout
            background={
              homeMonthView ? undefined : (
                <BackdropFade
                  id={calm || homeDayCalm ? calmSky.art.markup : homeWashId(homeGreeting)}
                >
                  {calm || homeDayCalm ? (
                    <CalmHomeGround sky={calmSky} wide />
                  ) : (
                    <HomeGlassWash height={viewportHeight} look={homeGreeting.look} />
                  )}
                </BackdropFade>
              )
            }
            look={homeGreeting.look}
            holiday={calm || homeDayCalm ? null : homeGreeting}
            calmSky={calm || homeDayCalm ? calmSky : null}
            isUndecided={isTopUndecided}
            greeting={
              homeMonthView ? undefined : isTopUndecided ? (
                <HomeTopSkeleton
                  isShown={contentState.kind === "loading" && contentState.showSkeleton}
                />
              ) : calm ? (
                <CalmWideWords
                  calm={calm}
                  firstName={homeFirstName}
                  picturesFrom={GREETING_HEIGHT}
                  sky={calmSky}
                  todayDate={todayDate}
                />
              ) : homeDayCalm ? (
                <CalmWideWords
                  calm={homeDayCalm}
                  firstName={homeFirstName}
                  picturesFrom={GREETING_HEIGHT}
                  sky={calmSky}
                  todayDate={homeSplit.day}
                />
              ) : (
                <HomeGlassGreeting
                  firstName={homeFirstName}
                  greeting={homeGreeting.greeting}
                  oneLine
                  todayDate={todayDate}
                />
              )
            }
            meta={
              homeMonthView
                ? formatScheduledHours(buildWeeklyHoursSummary(homeMonth.entries, 40, timeZone))
                : null
            }
            span={homeSpanControl}
            // Week and Month keep the switches where they are; only their colors change.
            dayPane
            tall={homeSplit.split.tall}
            title={homeMonthView ? homeMonthTitle.month : undefined}
            titleYear={homeMonthView ? homeMonthTitle.year : undefined}
          >
            {homeMonthView ? (
              <View style={styles.homeMonth}>
                <HomeMonthGrid
                  accessToken={accessToken}
                  enabled={linkedEmployee !== null}
                  scrollRequest={homeMonth.request}
                  todayDate={todayDate}
                  visibleMonth={homeMonth.visibleMonth}
                  onEntriesChange={homeMonth.setEntries}
                  onVisibleMonthChange={homeMonth.setVisibleMonth}
                />
              </View>
            ) : homeWeekEmpty || isRangeSwitching ? (
              // The list holds the skeleton while the week switches; no pane
              // beside it showing the week before.
              listScreen
            ) : (
              <SplitView
                layout={homeSplit.split}
                list={listScreen}
                detail={
                  <HomeSplitPane
                    calmTone={homeDayCalm ? calmSky.pill : null}
                    timeZone={timeZone}
                    currentTime={currentTimeValue}
                    entries={activeEntries}
                    home={homeSplit}
                    range={range}
                    teamEntries={meTeamScheduleQuery.data?.entries ?? []}
                    todayDate={todayDate}
                    showPastChanges={showPastChanges}
                    requests={requestsQuery.data?.requests ?? []}
                    viewerId={linkedEmployee?.id ?? null}
                  />
                }
              />
            )}
          </DuoHomeLayout>
        </FoldFade>
      </>
    );
  }

  if (!split)
    return (
      <>
        {sideColumnBar}
        <FoldFade entering={foldEntering}>{listScreen}</FoldFade>
      </>
    );

  const selectedDayTitle = formatWeekdayDayTitle(selectedDate);

  return (
    <>
      {sideColumnBar}
      {/* The month sits flat on the page, as on the phone: no floating card (owner, 2026-11-22). */}
      <SplitView
        entering={foldEntering}
        layout={split}
        sidebar
        stackWhenTall
        list={listScreen}
        detail={
          <View style={styles.splitDetail}>
            {/* Hidden, not unmounted, under an open shift: Back keeps its scroll. */}
            <View
              importantForAccessibility={shownShift ? "no-hide-descendants" : "auto"}
              pointerEvents={shownShift ? "none" : "auto"}
              style={[styles.splitDetail, shownShift ? styles.splitDetailCovered : null]}
            >
              <DayOverview
                date={selectedDate}
                entries={scheduleEntries}
                now={now}
                range={range}
                title={selectedDayTitle}
              >
                <View>{dayBody}</View>
              </DayOverview>
            </View>
            {shownShift ? (
              <View style={StyleSheet.absoluteFill}>
                <ShiftDetailScreen
                  key={`${shownShift.employeeId}:${shownShift.date}`}
                  embedded
                  shift={{
                    employeeId: shownShift.employeeId,
                    date: shownShift.date,
                    rangeStart: range.startDate,
                    rangeEnd: range.endDate,
                    source: "team",
                  }}
                />
              </View>
            ) : null}
          </View>
        }
      />
    </>
  );
}

function combineScheduledDates(
  results: Array<UseQueryResult<Awaited<ReturnType<typeof getMySchedule>>>>,
): Set<string> {
  return getScheduledDates(results.flatMap((result) => result.data?.entries ?? []));
}

export function HomeScheduleScreen() {
  return <ScheduleScreen scope="mine" />;
}

export function TeamScheduleScreen() {
  return <ScheduleScreen scope="team" />;
}

export default TeamScheduleScreen;

function TeamShiftMemberRow({
  groupTimeRange,
  isFirst,
  linkedEmployeeId,
  tabFocusAreaId,
  row,
  selected,
  narrow = false,
  hasPendingRequest = false,
  onPress,
}: {
  groupTimeRange: string | null;
  isFirst: boolean;
  linkedEmployeeId: string | null;
  /** The selected focus-area tab's area, when it names one. */
  tabFocusAreaId?: number;
  row: TeamScheduleShiftRow;
  /** Set only in a split view, true for the shift shown beside the list. */
  selected?: boolean;
  /** A narrow list (the iPhone Duo held tall) puts the role pill under the name. */
  narrow?: boolean;
  /** The shift has a waiting request on it. */
  hasPendingRequest?: boolean;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const { entry, segment } = row;
  const avatarTone = getAvatarTone(entry.employeeId, isDark, entry.employeeAvatarColor);
  const memberName = entry.employeeId === linkedEmployeeId ? "You" : entry.employeeName;
  const memberTimeRange = getTeamShiftRowTimeRange(row, groupTimeRange);
  const alternateShiftLabel = formatAlternateShiftTitles(row.alternateShiftTitles);
  const roleChip = getTeamMemberRoleChip(mobileColors, isDark, entry, segment);
  // No New or Edited beside a name: the team's day reads as it stands, and
  // what changed belongs to the shift's own page.
  const splitChipLabel = alternateShiftLabel;
  const isMentored = segment
    ? segment.isMentored === true
    : hasMentoredSegments(getScheduleEntrySegments(entry));
  // Once the reader raises the text size the role pill moves under the name:
  // the two no longer share a row's width, so neither has to give.
  // A name that doesn't fit beside a long pill ("Supervisor (Mentored)")
  // moves the pill under it, so the name keeps whole words. Measured: a name
  // that breaks beside the pill stacks it, and the name's one-line width
  // then decides whether it can come back.
  const fitKey = `${useWindowDimensions().width}|${memberName}|${roleChip?.label ?? ""}|${isMentored}`;
  const [fit, setFit] = useState<RoleRowFit>(() => knownRoleFits.get(fitKey) ?? { broke: false });
  useEffect(() => {
    knownRoleFits.set(fitKey, fit);
  }, [fit, fitKey]);
  const pillDoesntFit =
    fit.broke ||
    (fit.name != null &&
      fit.pill != null &&
      fit.row != null &&
      fit.name + TEAM_MEMBER_HEADER_GAP + fit.pill > fit.row);
  const stackRolePill = useWindowDimensions().fontScale > 1 || narrow || pillDoesntFit;
  // A double shift gives each note to one half; a single shift in a focus-area
  // tab lists that area's notes, and the all tab every note.
  const isSplitEntry = getScheduleEntrySegments(entry).length > 1;
  const notes = isDeletedScheduleHistory(entry)
    ? []
    : isSplitEntry
      ? getSegmentScheduleNotes(entry, segment)
      : scheduleNotesForRow(entry.indicators, tabFocusAreaId);
  // A worked cell's absence for the rest of the day follows the shift's pill.
  const restOfDayChip = buildRestOfDayAbsenceChip(mobileColors, isDark, entry);
  const rolePill =
    roleChip || isMentored ? (
      <View
        onLayout={(event) => {
          // Stacked, the row stretches to the column; only beside the name is
          // its width the pill's own.
          if (stackRolePill) return;
          const pill = event.nativeEvent.layout.width;
          setFit((current) => (current.pill === pill ? current : { ...current, pill }));
        }}
        style={[styles.teamMemberRoleRow, stackRolePill && styles.teamMemberRoleRowStacked]}
      >
        <JobPill chip={roleChip} compact eyebrowDisplay="outside" isMentored={isMentored} />
      </View>
    ) : null;

  return (
    <View>
      {isFirst ? null : <View style={styles.teamMemberSeparator} />}
      <PressableRow
        onPress={onPress}
        selected={selected}
        style={[styles.teamMemberRow, selected === true && splitSelectedRowStyle(mobileColors)]}
      >
        <View style={styles.teamMemberAvatar}>
          <AvatarFill size={TEAM_MEMBER_AVATAR_SIZE} tone={avatarTone} />
          <Text fit="fixed" style={[styles.teamMemberAvatarText, { color: avatarTone.textColor }]}>
            {getInitials(entry.employeeName)}
          </Text>
        </View>
        <View style={styles.teamMemberCopy}>
          {/* The role pill shares the name's line and the tags take the full
            width beneath, so a split chip is never squeezed into the column
            beside the pill and cut to "Also Day Shift ·…". */}
          <View
            onLayout={(event) => {
              const row = event.nativeEvent.layout.width;
              setFit((current) => (current.row === row ? current : { ...current, row }));
            }}
            style={styles.teamMemberHeaderRow}
          >
            <View style={styles.teamMemberNameRow}>
              <Text
                onTextLayout={(event) => {
                  const { lines } = event.nativeEvent;
                  if (lines.length > 1) {
                    if (!stackRolePill && rolePill) {
                      setFit((current) => ({ ...current, broke: true }));
                    }
                    return;
                  }
                  const name = lines[0]?.width;
                  if (name == null) return;
                  setFit((current) =>
                    current.name === name && !current.broke
                      ? current
                      : { ...current, name, broke: false },
                  );
                }}
                style={styles.teamMemberName}
              >
                {memberName}
              </Text>
            </View>
            {stackRolePill ? null : rolePill}
          </View>
          {memberTimeRange || restOfDayChip ? (
            <View style={styles.teamMemberTimeRow}>
              {memberTimeRange ? (
                <Text style={styles.teamMemberTime}>{memberTimeRange}</Text>
              ) : null}
              {restOfDayChip ? <AbsenceMark label={restOfDayChip.label} /> : null}
            </View>
          ) : null}
          {/* The job keeps the row's one pill; the request and the other
              shift are lines of text, each on its own line so neither is cut
              short beside the pill (owner, 2026-12-06). */}
          {hasPendingRequest ? <PendingRequestNote /> : null}
          <ScheduleNoteLabels notes={notes} />
          {splitChipLabel ? <Text style={styles.teamMemberAlso}>{splitChipLabel}</Text> : null}
          {stackRolePill ? rolePill : null}
        </View>
      </PressableRow>
    </View>
  );
}

/** The role pill's gap from the name, as `teamMemberHeaderRow` sets it. */
const TEAM_MEMBER_HEADER_GAP = 12;

/** Rows already measured, so a pill that sits under its name starts there when the list is drawn again. */
const knownRoleFits = new Map<string, RoleRowFit>();

type RoleRowFit = { name?: number; pill?: number; row?: number; broke: boolean };

function getTeamMemberRoleChip(
  mobileColors: MobileColors,
  isDark: boolean,
  entry: MobileScheduleEntry,
  segment?: MobileScheduleEntrySegment | null,
): JobChip | null {
  // Absent people sit under a heading that names the absence.
  if (getScheduleEntryAbsenceTypeId(entry) != null) return null;

  if (segment) {
    return getSegmentJobChip(mobileColors, isDark, segment);
  }

  const primarySegment = getScheduleEntrySegments(entry)[0] ?? null;
  if (isGeneralShiftSegment(primarySegment)) {
    return null;
  }

  const jobSegment = getScheduleEntrySegments(entry).find((item) => item.jobName) ?? null;
  return buildJobChip(mobileColors, isDark, jobSegment?.jobName ?? null, jobSegment);
}
