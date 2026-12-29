import { DEFAULT_ORGANIZATION_LABELS, singularLabelNoun } from "@dubgrid/domain";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useHasSideColumn } from "../../../shared/navigation/useHasSideColumn";
import { FoldFade, useFoldEntering } from "../../../shared/layout/FoldFade";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { AnimatedListItem } from "../../../shared/motion/AnimatedListItem";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { Screen, type ScreenScrollHandle } from "../../../shared/components/Screen";
import { useScrollToTopOnChange } from "../../../shared/hooks/useScrollToTopOnChange";
import { useSkeletonGate } from "../../../shared/hooks/useSkeletonGate";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import { useManualRefresh } from "../../../shared/hooks/useManualRefresh";
import { queryClient } from "../../../shared/lib/query-client";
import { useHoldStartup } from "../../../shared/lib/startup-hold";
import { getMobileQueryContentState } from "../../../shared/lib/query-state";
import { useMobileContentState } from "../../../shared/hooks/useMobileContentState";
import { useSessionState } from "../../../shared/providers/AuthSessionProvider";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { isManagementOnly } from "../../auth/hooks/employmentStatus";
import {
  addDaysToIsoDate,
  buildWeeklyHoursSummary,
  getFeaturedMeScheduleSegment,
  getIsoDateInTimeZone,
  getScheduleMonthStartDate,
  getScheduleRangeForDate,
} from "@dubgrid/schedule-core";
import {
  DuoHomeLayout,
  GREETING_HEIGHT,
  addMonthsToIso,
  useHomeMonth,
  useHomeSpan,
} from "../../schedule/components/DuoHomeLayout";
import { ScheduleChangesLine } from "../../schedule/components/ScheduleChanges";
import { HomeMonthGrid } from "../../schedule/components/HomeMonthGrid";
import { getCalendarMonthTitleParts } from "../../schedule/lib/schedule";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";
import { mobileSpace, mobileSpacing } from "../../../shared/theme/tokens";
import { useAdminDashboard } from "../hooks/useAdminDashboard";
import { CalmHomeGround, CalmOpenWeekPage } from "../../calm-home/components/CalmHomePage";
import { calmInkHeight } from "../../calm-home/lib/scene";
import { CalmWideBody, CalmWideWords } from "../../calm-home/components/CalmWidePage";
import { useCalmHome } from "../../calm-home/hooks/useCalmHome";
import { isRevealedWeek, useCalmOpen } from "../../calm-home/hooks/useCalmOpen";
import { useCalmPlaced } from "../../calm-home/hooks/useCalmPlaced";
import { useCalmSky } from "../../calm-home/hooks/useCalmSky";
import { useCalmPageMoved } from "../../calm-home/lib/foot";
import { useMyHomeSections } from "../hooks/useMyHomeSections";
import { usePrefetchNextShiftWeek } from "../hooks/usePrefetchNextShiftWeek";
import { usePrefetchAdjacentHomeWeeks } from "../hooks/usePrefetchAdjacentHomeWeeks";
import { WeekNavigatorHeader } from "../../schedule/components/WeekNavigatorHeader";
import { DashboardSkeleton } from "../components/DashboardSkeleton";
import { DuoHomeWeek, HomeGlassGreeting, HomeGlassHeader } from "../components/HomeGlassHeader";
import { BackdropFade } from "../../../shared/motion/BackdropFade";
import { HomeDayColors } from "../../../shared/layout/HomeDayColors";
import { calmGlassTint, washGlassTint } from "../../../shared/layout/GlassSky";
import { HomeGlassWash, homeWashId } from "../components/HomeGlassWash";
import { HomeTopSkeleton } from "../components/HomeTopSkeleton";
import { useHomeGreeting } from "../hooks/useHomeGreeting";
import { countScheduledShifts } from "../lib/home-glass-header";
import { MyHomeSections } from "../components/MyHomeSections";
import { SegmentedSwitch } from "../../../shared/components/SegmentedSwitch";
import { SplitView, useSplitLayout } from "../../../shared/layout/SplitView";
import { SideColumnAlertsBar } from "../../schedule/components/SideColumnAlertsBar";
import { WashInkProvider } from "../../../shared/layout/WashInk";
import {
  formatSplitDayTitle,
  getWeekHeading,
  todayLies,
} from "../../schedule/lib/week-range-label";
import { HomeSplitPane, useHomeSplit } from "../../schedule/components/HomeSplit";
import { useHomeDayCalm } from "../../schedule/components/useHomeDayCalm";
import { hasOwnWeekShift, offersTeamView, workingThatWeek } from "../../schedule/lib/home-day";
import {
  formatScheduledHours,
  getCurrentTimeValue,
} from "../../schedule/lib/scheduleScreenHelpers";
import {
  LastPublishedLine,
  UnpublishedCard,
  CoverageWeekCard,
  ShortWeekCard,
  TeamHoursCard,
} from "../components/TeamCards";
import { describeUnpublished, formatLastPublished } from "../lib/team-week";
import { hapticSelection } from "../../../shared/lib/haptics";

type HomeView = "mine" | "team";

const HOME_VIEW_OPTIONS = [
  { value: "mine", label: "My schedule" },
  { value: "team", label: "Team" },
] as const satisfies ReadonlyArray<{ value: HomeView; label: string }>;

// Kept for as long as the app runs, so leaving Home and coming back lands on
// the view the admin last chose.
let lastHomeView: HomeView = "mine";

export function AdminHomeScreen() {
  const { accessToken } = useSessionState();
  const bootstrapQuery = useBootstrap(accessToken);
  // The header's week stepper drives the whole page, as on the staff Home:
  // one week, one fetch, the same week on every card. Null is today.
  const now = useRealtimeNow();
  const timeZone = bootstrapQuery.data?.currentOrg?.timezone ?? null;
  const todayDate = getIsoDateInTimeZone(now, timeZone);
  const [selectedDateOverride, setSelectedDateOverride] = useState<string | null>(null);
  const stepToDate = (next: string | null) => {
    hapticSelection();
    setSelectedDateOverride(next);
  };
  const selectedDate = selectedDateOverride ?? todayDate;
  const range = useMemo(() => getScheduleRangeForDate(selectedDate), [selectedDate]);
  const dashboardQuery = useAdminDashboard(accessToken, range);
  const linkedEmployee = bootstrapQuery.data?.linkedEmployee ?? null;
  const managementOnly = isManagementOnly(
    linkedEmployee?.focusAreaIds ?? [],
    linkedEmployee?.departmentIds ?? [],
  );
  // The admin's own day, for the same week as the rest of the page. Skipped
  // for management-only admins, who have no schedule of their own.
  const mine = useMyHomeSections({ accessToken, range, enabled: !managementOnly });
  const refetchMine = mine.refetch;
  // Someone who works shifts switches between their own week and the team's;
  // a management-only admin, or one with no staff profile, has only the team.
  const hasOwnView = !managementOnly && (mine.isOn || bootstrapQuery.isLoading);
  const [chosenView, setChosenView] = useState<HomeView>(lastHomeView);
  const view: HomeView = hasOwnView ? chosenView : "team";
  // With nothing to fall back on, an empty week would say there are no shifts.
  const mineFailed =
    mine.isOn && Boolean(mine.scheduleError) && mine.scheduleResponse === undefined;
  // A week nobody works offers no Team to switch to (owner, 2026-12-13).
  const teamOffered = offersTeamView({
    entries: mine.entries,
    teamEntries: mine.teamEntries,
    known: mine.canViewTeam && mine.isResolved && !mineFailed && !mine.isSwitchingWeek,
  });
  // Open on the iPhone Duo, My schedule sits beside the shift now or next
  // (or a picked shift or day), and Team beside the day's overview.
  const homeDefaultEntry = useMemo(() => {
    if (view !== "mine") return null;
    return (
      getFeaturedMeScheduleSegment({
        entries: mine.entries,
        rangeStartDate: range.startDate,
        selectedDate,
        todayDate,
        currentTime: getCurrentTimeValue(now, timeZone),
      }).item?.entry ?? null
    );
  }, [view, mine.entries, range.startDate, selectedDate, todayDate, now, timeZone]);
  const mobileColors = useMobileColors();
  const homeSplit = useHomeSplit({
    enabled: view === "mine",
    range,
    defaultEntry: homeDefaultEntry,
    defaultDate: selectedDate,
  });
  // A week with none of your shifts is one empty state, with who works it under it.
  const hasNoOwnWeekShift = !managementOnly && mine.isResolved && !hasOwnWeekShift(mine.entries);
  const mineWeekEmpty = homeSplit.split !== null && hasNoOwnWeekShift;
  const mineWeekWorking = hasNoOwnWeekShift
    ? workingThatWeek(mine.teamEntries, mine.linkedEmployeeId)
    : [];
  // Open on the iPhone Duo, My schedule is the week beside one day of it;
  // Team is its analytics across the whole width.
  // Held tall, the open Duo is a tall phone: Home lays out as it does on one
  // (owner, 2026-12-01), with no split.
  const layout = useSplitLayout();
  const splitLayout = layout && !layout.tall ? layout : null;
  const inSplit = splitLayout !== null;
  // Week | Month, and the month the grid shows, for My schedule.
  const [span, setSpan] = useHomeSpan();
  const isDark = useIsDarkMode();
  const monthView = inSplit && view === "mine" && span === "month";
  const month = useHomeMonth(selectedDate);
  const spanControl = {
    value: span,
    onChange: (next: typeof span) => {
      if (next === "month") month.goToMonth(getScheduleMonthStartDate(selectedDate));
      setSpan(next);
    },
  };
  // Open on an iPhone Duo, Home's blue wash runs behind both panes under the
  // date and greeting, with the week's hours or the team's coverage topping
  // the page (owner, 2026-12-01). The month stays on its plain page.
  const duoGlass = inSplit && !monthView;
  // On an iPhone Duo, open or closed, the bell stands in the side column.
  const sideColumn = useHasSideColumn();
  const foldEntering = useFoldEntering(splitLayout !== null);
  const scrollViewRef = useRef<ScreenScrollHandle | null>(null);
  const onCalmPageMoved = useCalmPageMoved();
  const chooseView = (next: HomeView) => {
    lastHomeView = next;
    setChosenView(next);
  };
  const manualRefresh = useManualRefresh(() =>
    Promise.all([
      dashboardQuery.refetch(),
      bootstrapQuery.refetch(),
      refetchMine(),
      queryClient.invalidateQueries({ queryKey: ["mobile", "dashboard"] }),
    ]),
  );

  // A week change holds the previous week's data as a placeholder until every
  // read of the new one lands. None of it is shown: the old week's shifts
  // under the new week's dates read as this week's, and reads landing one by
  // one flashed an empty state beside a week list. The view's cards give way
  // to a blank beat, then a skeleton, and the week appears whole; the header
  // keeps its dates with a spinner. A background refetch of the week already
  // shown, from a pull or a realtime nudge, is not a switch.
  const isSwitchingWeek = view === "mine" ? mine.isSwitchingWeek : dashboardQuery.isPlaceholderData;
  const showSwitchSkeleton = useSkeletonGate(isSwitchingWeek);
  // The weeks either side are fetched once this one lands, every read the
  // view draws, so the stepper finds the whole week in cache.
  usePrefetchAdjacentHomeWeeks({
    accessToken,
    range,
    reads:
      view === "mine"
        ? { mySchedule: true, teamSchedule: mine.canViewTeam, requests: true }
        : { dashboard: true },
    ready: bootstrapQuery.data !== undefined,
    currentLoaded:
      view === "mine"
        ? mine.isResolved && !mine.isSwitchingWeek
        : dashboardQuery.data !== undefined && !dashboardQuery.isPlaceholderData,
  });
  // A day with no work in it is My schedule's calm page on a phone (item 66).
  const currentTime = getCurrentTimeValue(now, timeZone);
  // Its pill opens the week holding the next shift over the calm page's sky.
  const calmOpen = useCalmOpen(() => {
    setSelectedDateOverride(null);
    // Folded from Team's side of the opened week, it comes back to the page it opened from.
    chooseView("mine");
  });
  // Team keeps the calm page's sentence, sky and switch, open, on a day with no
  // work in it (owner, 2026-12-11).
  const isCalmTeam = hasOwnView && view === "team";
  // Any other week with none of your work in it is calm too, on Team as well.
  // Whether it shows is decided before the first paint: until it is, Home is
  // still loading.
  // Open on the iPhone Duo only a week with none of your shifts is calm, across
  // the whole screen (owner, 2026-12-21); any other is the week beside a day.
  const readsCalm = view === "mine" || isCalmTeam;
  const canBeCalm =
    readsCalm && !mineFailed && !monthView && (!inSplit || (mine.isOn && hasNoOwnWeekShift));
  const calmShownWeek = useMemo(
    () =>
      readsCalm && mine.isOn
        ? {
            range,
            entries: mine.entries,
            loading: isSwitchingWeek || mine.isSwitchingWeek || !mine.isResolved,
          }
        : null,
    [
      isSwitchingWeek,
      mine.entries,
      mine.isOn,
      mine.isResolved,
      mine.isSwitchingWeek,
      range,
      readsCalm,
    ],
  );
  const calmDecision = useCalmHome({
    // Today's week, whichever of its days is picked: the pill's week stepped
    // back from lands on its own weekday, not today.
    enabled:
      readsCalm && !isSwitchingWeek && range.startDate <= todayDate && todayDate <= range.endDate,
    todayDate,
    currentTime,
    shownWeek: calmShownWeek,
  });
  usePrefetchNextShiftWeek({
    accessToken,
    nextShiftDate: canBeCalm ? (calmDecision.calm?.next?.date ?? null) : null,
    teamSchedule: mine.canViewTeam,
  });
  const calmDeciding = canBeCalm && calmDecision.deciding;
  const contentState = useMobileContentState({
    // Every part of the first paint, so the page shows one skeleton once
    // rather than clearing it and then filling the You group in underneath,
    // or showing the usual Home before the calm page replaces it.
    hasData:
      dashboardQuery.data !== undefined &&
      bootstrapQuery.data !== undefined &&
      mine.isResolved &&
      !calmDeciding,
    isLoading:
      dashboardQuery.isLoading ||
      bootstrapQuery.isLoading ||
      mine.isLoading ||
      (calmDeciding && !dashboardQuery.error && !bootstrapQuery.error),
    error: dashboardQuery.error ?? bootstrapQuery.error,
  });
  const mineFailedState = getMobileQueryContentState({
    hasData: false,
    isLoading: false,
    error: mineFailed ? mine.scheduleError : null,
  });
  // Until the reads land it isn't known whether the top is the day's wash or
  // the calm page, so neither is drawn: the launch splash holds, or past it a
  // plain skeleton shows (owner, 2026-12-20).
  const isTopUndecided = readsCalm && !monthView && contentState.kind === "loading";
  const isCalmPlaced = useCalmPlaced(canBeCalm && calmDecision.calm != null);
  useHoldStartup(isTopUndecided || !isCalmPlaced);
  const calmRevealed = isRevealedWeek(calmOpen.reveal, range.startDate);
  const calm =
    canBeCalm && contentState.kind === "ready" && (inSplit || !calmRevealed)
      ? calmDecision.calm
      : null;
  // The opened week keeps the calm page it came from, its sentence and
  // picture, on Team as on My schedule (owner, 2026-12-20).
  const openCalm =
    canBeCalm && contentState.kind === "ready" && !inSplit && calmRevealed
      ? (calmOpen.reveal?.calm ?? null)
      : null;
  const calmLook = calm ?? openCalm;
  // Open on the iPhone Duo, a day picked with no shift of yours wears its calm
  // page across the whole screen; the pane beside the week keeps its foot.
  const homeDayCalm = useHomeDayCalm({
    enabled:
      inSplit &&
      view === "mine" &&
      mine.isOn &&
      !mineWeekEmpty &&
      !mineFailed &&
      !monthView &&
      !isSwitchingWeek &&
      contentState.kind === "ready",
    date: homeSplit.day,
    entries: mine.entries,
    teamEntries: mine.teamEntries,
    todayDate,
    timeZone,
    requests: mine.requests,
  });
  const skyLook = calmLook ?? homeDayCalm;
  // A week nobody has published, or nobody works, offers no My schedule |
  // Team, so Team gives way to yours.
  const hasViewSwitch = hasOwnView && teamOffered && !calmLook?.isUnpublished;
  const isTeamWithoutSwitch = hasOwnView && view === "team" && !hasViewSwitch;
  useEffect(() => {
    if (isTeamWithoutSwitch) setChosenView("mine");
  }, [isTeamWithoutSwitch]);
  // The page's first content rises in; another week or view then fades in place.
  const [hasRevealed, setHasRevealed] = useState(false);
  useEffect(() => {
    if (contentState.kind === "ready" && !isSwitchingWeek) setHasRevealed(true);
  }, [contentState.kind, isSwitchingWeek]);
  // Opening or folding the week starts the page at its top, so the calm page measures it at rest.
  useScrollToTopOnChange(
    scrollViewRef,
    `${view}:${range.startDate}:${calmOpen.reveal ? "open" : "calm"}`,
  );
  const calmSky = useCalmSky({
    scene: skyLook?.scene ?? "other",
    holiday: skyLook?.accent,
    seasonDate: skyLook?.seasonDate,
    now,
    timeZone,
    todayDate,
    currentTime,
  });
  // The web build keeps the login page's aurora in the period's coverage
  // colour behind everything; on device the page is the plain grouped gray.
  const { height: windowHeight } = useWindowDimensions();
  const weeklyHours = useMemo(
    () => buildWeeklyHoursSummary(mine.entries, 40, timeZone),
    [mine.entries, timeZone],
  );
  const header = (
    <View style={styles.header}>
      <WeekNavigatorHeader
        controls={splitLayout === null}
        loading={isSwitchingWeek}
        hoursLabel={
          view === "mine" && !isSwitchingWeek && !mineFailed
            ? formatScheduledHours(weeklyHours)
            : null
        }
        range={range}
        timeZone={timeZone}
        todayDate={todayDate}
        unreadCount={bootstrapQuery.data?.unreadNotificationCount ?? 0}
        onNextWeek={() => stepToDate(addDaysToIsoDate(selectedDate, 7))}
        onPreviousWeek={() => stepToDate(addDaysToIsoDate(selectedDate, -7))}
        onToday={() => stepToDate(null)}
      />
      {hasViewSwitch ? (
        <SegmentedSwitch
          accessibilityLabel="Home view"
          options={HOME_VIEW_OPTIONS}
          value={view}
          onChange={chooseView}
        />
      ) : null}
    </View>
  );

  // On a phone, Home's top is the glass header on the brand-blue gradient,
  // scrolling with the page (owner, 2026-11-30).
  const firstName =
    bootstrapQuery.data?.user?.firstName || bootstrapQuery.data?.linkedEmployee?.firstName || null;
  const homeGreeting = useHomeGreeting({
    todayDate,
    hour: Number(currentTime.slice(0, 2)),
    timeZone,
  });
  // While the week switches the figure is the new week's dates alone: the
  // old week's hours or coverage would read as this week's.
  const weekFigure = {
    hours: view === "mine" && !isSwitchingWeek && !mineFailed ? weeklyHours.scheduledHours : null,
    coverage:
      view === "team" && dashboardQuery.data && !isSwitchingWeek
        ? {
            percent:
              dashboardQuery.data.metrics.coverageWindow === "unpublished"
                ? null
                : dashboardQuery.data.metrics.coveragePct,
            openGaps: dashboardQuery.data.metrics.openGapCount,
            onOpen:
              dashboardQuery.data.coverageBySection.length > 0
                ? () =>
                    router.push({
                      pathname: "/(tabs)/home/coverage",
                      params: { weekOf: range.startDate },
                    })
                : undefined,
          }
        : null,
    loading: isSwitchingWeek,
    range,
    shiftCount: countScheduledShifts(mine.entries),
    timeZone,
    todayDate,
  };
  const holiday = {
    art: homeGreeting.art,
    night: homeGreeting.night,
    pick: homeGreeting.drawing,
    year: homeGreeting.year,
  };
  const glassHeader = (
    <HomeGlassHeader
      {...weekFigure}
      firstName={firstName}
      greeting={homeGreeting.greeting}
      holiday={holiday}
      look={homeGreeting.look}
      sideColumn={sideColumn}
      unreadCount={bootstrapQuery.data?.unreadNotificationCount ?? 0}
      viewSwitch={
        hasViewSwitch
          ? { options: HOME_VIEW_OPTIONS, value: view, onChange: chooseView }
          : undefined
      }
      onNextWeek={() => stepToDate(addDaysToIsoDate(selectedDate, 7))}
      onPreviousWeek={() => stepToDate(addDaysToIsoDate(selectedDate, -7))}
      onToday={() => stepToDate(null)}
    />
  );
  const calmChrome = {
    hasSwitchSomeWeeks: hasOwnView,
    firstName,
    todayDate,
    unreadCount: bootstrapQuery.data?.unreadNotificationCount ?? 0,
    viewSwitch: hasViewSwitch
      ? {
          options: HOME_VIEW_OPTIONS,
          value: view,
          onChange: (next: string) => chooseView(next as HomeView),
        }
      : undefined,
    onOpenWeek: (date: string | null) => {
      if (!calm) return;
      chooseView("mine");
      // Open on the Duo it is the usual week beside its day, not the phone's reveal.
      if (!inSplit) calmOpen.open(date, todayDate, calm);
      if (date) stepToDate(date);
    },
    week: {
      ...weekFigure,
      steps: sideColumn
        ? undefined
        : {
            onNextWeek: () => stepToDate(addDaysToIsoDate(selectedDate, 7)),
            onPreviousWeek: () => stepToDate(addDaysToIsoDate(selectedDate, -7)),
            onToday: () => stepToDate(null),
          },
    },
  };
  const duoGreeting = calm ? (
    <CalmWideWords
      calm={calm}
      firstName={firstName}
      picturesFrom={GREETING_HEIGHT}
      sky={calmSky}
      todayDate={todayDate}
    />
  ) : homeDayCalm ? (
    <CalmWideWords
      calm={homeDayCalm}
      firstName={firstName}
      picturesFrom={GREETING_HEIGHT}
      sky={calmSky}
      todayDate={homeSplit.day}
    />
  ) : (
    <HomeGlassGreeting
      firstName={firstName}
      greeting={homeGreeting.greeting}
      oneLine
      todayDate={todayDate}
    />
  );
  const duoFigure = <DuoHomeWeek {...weekFigure} holiday={homeDayCalm ? null : holiday} />;

  const glassWash = <HomeGlassWash height={windowHeight} look={homeGreeting.look} />;

  if (contentState.kind === "loading") {
    return (
      <HomeDayColors
        look={
          monthView || isTopUndecided || (calmLook && !calmSky.isHoliday) ? null : homeGreeting.look
        }
      >
        <WashInkProvider
          height={inSplit || isTopUndecided ? 0 : windowHeight}
          look={homeGreeting.look}
        >
          <Screen
            bottomPaddingMode="tabbed"
            pageBackground={!isTopUndecided && (!inSplit || duoGlass) ? glassWash : undefined}
            scrollViewRef={scrollViewRef}
            // A skeleton stands in for content; it must not scroll.
            scrollEnabled={false}
            stickyHeader={inSplit && !duoGlass ? header : undefined}
          >
            <View style={styles.cards}>
              {isTopUndecided ? (
                <HomeTopSkeleton isShown={contentState.showSkeleton} />
              ) : !inSplit ? (
                glassHeader
              ) : duoGlass ? (
                <>
                  {duoGreeting}
                  {duoFigure}
                </>
              ) : null}
              {contentState.showSkeleton ? <DashboardSkeleton view={view} /> : null}
            </View>
          </Screen>
        </WashInkProvider>
      </HomeDayColors>
    );
  }

  if (contentState.kind === "error") {
    return (
      <Screen
        bottomPaddingMode="tabbed"
        scrollViewRef={scrollViewRef}
        refreshing={manualRefresh.isRefreshing}
        onRefresh={manualRefresh.refresh}
      >
        <StatusBanner
          actionLabel="Try again"
          body={contentState.message}
          cause={contentState.reason}
          fillScreen
          title="Couldn't load page"
          variant="centered"
          onAction={() => {
            void dashboardQuery.refetch();
          }}
        />
      </Screen>
    );
  }

  // `contentState` covers loading and error, so this is the "resolved but
  // empty" case. Rendering null here left a genuinely blank screen with no way
  // to retry.
  if (!dashboardQuery.data) {
    return (
      <Screen
        bottomPaddingMode="tabbed"
        scrollViewRef={scrollViewRef}
        refreshing={manualRefresh.isRefreshing}
        onRefresh={manualRefresh.refresh}
      >
        <EmptyStateCard
          body="Your numbers show here once the schedule is set up."
          fillScreen
          scene="dashboard-empty"
          title="No dashboard data yet"
        />
      </Screen>
    );
  }

  const data = dashboardQuery.data;
  const openExpanded = (pathname: `/(tabs)/home/${string}`) => () =>
    router.push({ pathname, params: { weekOf: range.startDate } });

  // Each card shows only with something in it, about the week on screen and
  // no other. Requests stay on the Requests tab, one tap away (owner, 2026-12-21).
  const weekTitle = getWeekHeading(range, todayDate).title;
  const unpublishedLabel = describeUnpublished(data.metrics.draftSummary?.total);
  const shortCard = (
    <ShortWeekCard
      openShifts={data.openShifts}
      todayDate={todayDate}
      onOpenShifts={openExpanded("/(tabs)/home/open-shifts")}
    />
  );
  const hoursCard = (
    <TeamHoursCard
      teamHours={data.teamHours}
      weekTitle={weekTitle}
      weekStart={range.startDate}
      todayDate={todayDate}
      onSeeAll={openExpanded("/(tabs)/home/staff-hours")}
    />
  );
  const coverageTitle = `Coverage by ${singularLabelNoun(
    bootstrapQuery.data?.currentOrg?.labels?.focusArea ?? DEFAULT_ORGANIZATION_LABELS.focusArea,
  ).toLowerCase()}`;
  const coverageCard = <CoverageWeekCard sections={data.coverageBySection} title={coverageTitle} />;
  const hasCoverage = data.coverageBySection.length > 0;
  const unpublishedCard = unpublishedLabel ? <UnpublishedCard label={unpublishedLabel} /> : null;
  const hasShort = data.openShifts.length > 0;
  const published = formatLastPublished(data.lastPublished, timeZone);
  const teamSections: Array<{ key: string; node: ReactNode }> = [
    ...(unpublishedCard ? [{ key: "unpublished", node: unpublishedCard }] : []),
    ...(hasCoverage ? [{ key: "coverage", node: coverageCard }] : []),
    ...(hasShort ? [{ key: "short", node: shortCard }] : []),
    ...(data.teamHours.some((entry) => entry.totalHours > 0)
      ? [{ key: "hours", node: hoursCard }]
      : []),
    ...(published ? [{ key: "published", node: <LastPublishedLine text={published} /> }] : []),
  ];
  // Open on an iPhone Duo, the same cards stand in two columns: what isn't
  // published and the hours beside what is short.
  const teamCards = teamSections.map((section) => <View key={section.key}>{section.node}</View>);
  const teamColumns: Array<{ key: string; node: ReactNode }> =
    inSplit && (unpublishedCard || hasShort || hasCoverage)
      ? [
          {
            key: "columns",
            node: (
              <View style={styles.columns}>
                <View style={styles.column}>
                  {unpublishedCard}
                  {hoursCard}
                </View>
                <View style={styles.column}>
                  {hasCoverage ? coverageCard : null}
                  {hasShort ? shortCard : null}
                </View>
              </View>
            ),
          },
          ...(published
            ? [{ key: "published", node: <LastPublishedLine text={published} /> }]
            : []),
        ]
      : teamSections;
  const sections: Array<{ key: string; node: ReactNode }> =
    isSwitchingWeek && !calmLook
      ? showSwitchSkeleton
        ? [{ key: "switching", node: <DashboardSkeleton view={view} /> }]
        : []
      : view === "mine" && mineFailed
        ? [
            {
              // Under the header, so another week or Team is still a tap away.
              key: "mine-failed",
              node: (
                <StatusBanner
                  actionLabel="Try again"
                  {...(mineFailedState.kind === "error"
                    ? { body: mineFailedState.message, cause: mineFailedState.reason }
                    : {})}
                  title="Couldn't load your schedule"
                  variant="centered"
                  onAction={() => void mine.refetch()}
                />
              ),
            },
          ]
        : calm && inSplit
          ? [
              {
                key: "calm-wide",
                node: (
                  <CalmWideBody
                    calm={calm}
                    notices={<ScheduleChangesLine />}
                    sky={calmSky}
                    team={
                      isCalmTeam ? (
                        <View style={styles.cards}>
                          {teamColumns.map((section) => (
                            <View key={section.key}>{section.node}</View>
                          ))}
                        </View>
                      ) : undefined
                    }
                    week={calmChrome.week}
                    onOpenWeek={calmChrome.onOpenWeek}
                  />
                ),
              },
            ]
          : openCalm
            ? [
                {
                  key: "calm-open",
                  // One element for both views, so switching keeps its top.
                  node: (
                    <CalmOpenWeekPage
                      calm={openCalm}
                      chrome={{ ...calmChrome, onFold: calmOpen.close }}
                      sky={calmSky}
                      team={isCalmTeam ? teamCards : undefined}
                    >
                      <MyHomeSections
                        data={mine}
                        range={range}
                        selectedDate={selectedDate}
                        weekWorking={mineWeekWorking}
                      />
                    </CalmOpenWeekPage>
                  ),
                },
              ]
            : view === "mine"
              ? [
                  {
                    // The calm page draws its own top, where every other page sits
                    // under the header: a new key, so neither slides into the other's
                    // place and stops there.
                    key: calm ? "calm" : "mine",
                    node: (
                      <MyHomeSections
                        data={mine}
                        range={range}
                        selectedDate={selectedDate}
                        split={homeSplit.split ? homeSplit : undefined}
                        weekWorking={mineWeekWorking}
                        calm={calm ? { calm, sky: calmSky, chrome: calmChrome } : null}
                      />
                    ),
                  },
                ]
              : calm
                ? [
                    {
                      key: "calm",
                      // The same element as My schedule's calm page, so switching
                      // keeps its top and slides the switch's thumb.
                      node: (
                        <MyHomeSections
                          data={mine}
                          range={range}
                          selectedDate={selectedDate}
                          weekWorking={mineWeekWorking}
                          calm={{
                            calm,
                            sky: calmSky,
                            chrome: calmChrome,
                            team: teamCards,
                          }}
                        />
                      ),
                    },
                  ]
                : teamColumns.length > 0
                  ? teamColumns
                  : [
                      {
                        key: "nothing",
                        node: (
                          <EmptyStateCard
                            body="Shifts, hours and coverage show here once the schedule is built."
                            fillScreen
                            scene="dashboard-empty"
                            title={`Nothing scheduled ${weekTitle.charAt(0).toLowerCase()}${weekTitle.slice(1)}`}
                          />
                        ),
                      },
                    ];

  // Split, the wash runs once behind both panes.
  const page = (
    <Screen
      bottomPaddingMode="tabbed"
      scrollViewRef={scrollViewRef}
      onScroll={skyLook ? onCalmPageMoved : undefined}
      pageBackground={
        inSplit ? undefined : (
          <BackdropFade id={calmLook ? calmSky.art.markup : homeWashId(homeGreeting)}>
            {calmLook ? (
              <CalmHomeGround isVeiled={isCalmTeam || openCalm != null} sky={calmSky} />
            ) : (
              glassWash
            )}
          </BackdropFade>
        )
      }
      refreshing={manualRefresh.isRefreshing}
      refreshTint={calmLook ? calmSky.ink.primary : undefined}
      onRefresh={manualRefresh.refresh}
    >
      <View style={styles.cards}>
        {calmLook ? null : inSplit ? (duoGlass ? duoFigure : null) : glassHeader}
        {sections.map((section, index) =>
          calmLook ? (
            // Both calm pages share one key, so switching view keeps the header
            // still. They fade their own parts in: a fade over the whole page
            // starts at zero opacity, where Liquid Glass never draws.
            <View key={section.key}>{section.node}</View>
          ) : (
            <AnimatedListItem
              entrance={hasRevealed ? "fade" : "rise"}
              index={index}
              key={`${view}-${section.key}`}
            >
              {section.node}
            </AnimatedListItem>
          ),
        )}
      </View>
    </Screen>
  );

  // On an iPhone Duo the arrows and Today stand in the side column, and in
  // Month they scroll the grid a month up or down. Closed, the bell stays
  // beside the greeting; open, it joins them.
  const todayMonth = getScheduleMonthStartDate(todayDate);
  const alertsBar = (
    <SideColumnAlertsBar
      back={
        homeSplit.shift
          ? {
              label: `Back to ${formatSplitDayTitle(homeSplit.day, todayDate)}`,
              onPress: homeSplit.closeShift,
            }
          : undefined
      }
      bell={inSplit}
      glassTint={
        monthView || isTopUndecided
          ? null
          : calmLook || homeDayCalm
            ? calmGlassTint(calmSky)
            : washGlassTint(homeGreeting.look, isDark)
      }
      shown={sideColumn}
      stepper={
        // Not while a shift is open beside the week: they step the week.
        homeSplit.shift
          ? undefined
          : monthView
            ? {
                previousLabel: "Previous month",
                nextLabel: "Next month",
                vertical: true,
                onPrevious: () => month.stepToMonth(addMonthsToIso(month.visibleMonth, -1)),
                onNext: () => month.stepToMonth(addMonthsToIso(month.visibleMonth, 1)),
                onToday:
                  month.visibleMonth === todayMonth ? null : () => month.stepToMonth(todayMonth),
                todayLies: todayLies(month.visibleMonth, todayDate),
              }
            : sideColumn
              ? {
                  previousLabel: "Previous week",
                  nextLabel: "Next week",
                  onPrevious: () => stepToDate(addDaysToIsoDate(selectedDate, -7)),
                  onNext: () => stepToDate(addDaysToIsoDate(selectedDate, 7)),
                  onToday: getWeekHeading(range, todayDate).isThisWeek
                    ? null
                    : () => stepToDate(null),
                  todayLies: todayLies(range.startDate, todayDate),
                }
              : undefined
      }
      unreadCount={bootstrapQuery.data?.unreadNotificationCount ?? 0}
    />
  );
  if (!inSplit || !splitLayout) {
    return (
      <>
        {alertsBar}
        <HomeDayColors
          look={
            monthView || isTopUndecided || (calmLook && !calmSky.isHoliday)
              ? null
              : homeGreeting.look
          }
        >
          <WashInkProvider
            look={calmLook ? null : homeGreeting.look}
            {...(!calmLook ? { height: windowHeight } : { height: calmInkHeight(calmSky) })}
          >
            <FoldFade entering={foldEntering}>{page}</FoldFade>
          </WashInkProvider>
        </HomeDayColors>
      </>
    );
  }
  const heading = getWeekHeading(range, todayDate);
  const monthTitle = getCalendarMonthTitleParts(month.visibleMonth);
  const duoMeta = monthView
    ? formatScheduledHours(buildWeeklyHoursSummary(month.entries, 40, timeZone))
    : heading.dates;
  return (
    <>
      {alertsBar}
      <FoldFade entering={foldEntering}>
        <DuoHomeLayout
          background={
            monthView ? undefined : (
              <BackdropFade
                id={calm || homeDayCalm ? calmSky.art.markup : homeWashId(homeGreeting)}
              >
                {calm || homeDayCalm ? (
                  <CalmHomeGround isVeiled={calm != null && isCalmTeam} sky={calmSky} wide />
                ) : (
                  glassWash
                )}
              </BackdropFade>
            )
          }
          calmSky={calm || homeDayCalm ? calmSky : null}
          look={homeGreeting.look}
          holiday={homeGreeting}
          greeting={duoGlass ? duoGreeting : undefined}
          loading={isSwitchingWeek}
          meta={duoMeta}
          span={hasOwnView || calm ? spanControl : undefined}
          isSpanHeld={view === "team"}
          // Week, Month and Team keep the switches where they are.
          dayPane={hasOwnView || calm != null}
          tall={splitLayout.tall}
          title={monthView ? monthTitle.month : heading.title}
          titleYear={monthView ? monthTitle.year : undefined}
          view={
            calm && hasOwnView && !hasViewSwitch
              ? null
              : hasOwnView
                ? { value: view, options: HOME_VIEW_OPTIONS, onChange: chooseView }
                : undefined
          }
        >
          {view === "team" ? (
            page
          ) : monthView ? (
            <View style={styles.month}>
              <HomeMonthGrid
                accessToken={accessToken}
                enabled={!managementOnly}
                scrollRequest={month.request}
                todayDate={todayDate}
                visibleMonth={month.visibleMonth}
                onEntriesChange={month.setEntries}
                onVisibleMonthChange={month.setVisibleMonth}
              />
            </View>
          ) : isSwitchingWeek || calm ? (
            // Calm, the page runs across the whole width. Switching, the page holds the skeleton; no pane beside it until the week lands.
            page
          ) : mineWeekEmpty ? (
            // No shifts of yours: one empty state across the page, not an empty week beside an empty pane.
            page
          ) : (
            <SplitView
              layout={splitLayout}
              list={page}
              detail={
                <HomeSplitPane
                  calmTone={homeDayCalm ? calmSky.pill : null}
                  timeZone={timeZone}
                  currentTime={getCurrentTimeValue(now, timeZone)}
                  entries={mine.entries}
                  home={homeSplit}
                  range={range}
                  teamEntries={mine.teamEntries}
                  todayDate={todayDate}
                  showPastChanges={mine.showPastChanges}
                  requests={mine.requests}
                  viewerId={mine.linkedEmployeeId}
                />
              }
            />
          )}
        </DuoHomeLayout>
      </FoldFade>
    </>
  );
}

const styles = StyleSheet.create({
  // The page's own section rhythm: each card is a titled group.
  cards: {
    gap: mobileSpacing.sectionGap,
  },
  header: {
    gap: mobileSpace.md,
  },
  columns: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: mobileSpacing.sectionGap,
  },
  column: {
    flex: 1,
    gap: mobileSpacing.sectionGap,
  },
  // Room for the month grid, which insets itself from the edges.
  month: {
    flex: 1,
  },
});
