import { PUSHED_BY_FOLD_PARAM } from "../../../shared/layout/fold-rule";
import { hasPendingRequestOn, pendingRequestDays } from "../../schedule/lib/pending-request-days";
import { useMemo, type ComponentProps } from "react";
import { CalmHomePage } from "../../calm-home/components/CalmHomePage";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import type { MobileScheduleEntry, MobileScheduleRange } from "@dubgrid/contracts";
import {
  buildMeShiftRequestSections,
  buildScheduleWeekDays,
  buildUpcomingMeScheduleItems,
  getFeaturedMeScheduleSegment,
  getIsoDateInTimeZone,
  getScheduleEntryEndTime,
  getScheduleEntryStartTime,
  isDeletedScheduleHistory,
} from "@dubgrid/schedule-core";
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";
import { mobileSpacing } from "../../../shared/theme/tokens";
import {
  MeHeroCard,
  OpenShiftsSection,
  ShiftCoverRequestsSection,
  UpcomingShiftsSection,
} from "../../schedule/components/MyScheduleSections";
import { ScheduleChangesLine } from "../../schedule/components/ScheduleChanges";
import { getMeHeroHeading } from "../../schedule/lib/hero-status";
import { getMeHeroShiftmates } from "../../schedule/lib/scheduleScreenChips";
import {
  getCurrentTimeValue,
  getHeroTiming,
  getSegmentEndTime,
  getSegmentStartTime,
} from "../../schedule/lib/scheduleScreenHelpers";
import type { MyHomeSectionsData } from "../hooks/useMyHomeSections";
import { useMyNextShift } from "../../schedule/lib/useMyNextShift";
import { WhoIsWorkingRow } from "../../schedule/components/HomeNeedsSections";
import { showsWeekCard } from "../../schedule/lib/home-day";
import { openHomeDay } from "../../schedule/lib/open-home-day";

function myShiftRequestSections(data: MyHomeSectionsData, now: Date) {
  return buildMeShiftRequestSections({
    linkedEmployeeId: data.linkedEmployeeId,
    requests: data.requests,
    now,
    timeZone: data.timeZone,
  });
}

/** Open shifts to pick up or claims waiting: what the calm page's Open shifts pill opens. */
export function hasMyOpenShifts(data: MyHomeSectionsData, now: Date): boolean {
  return data.openShifts.length + myShiftRequestSections(data, now).openShiftRequests.length > 0;
}

/**
 * The staff Home's personal sections on the admin Home: swaps asked of them,
 * the shift now or next, every gap in the team with Claim where they can
 * work it, then every day of the week.
 */
export function MyHomeSections({
  data,
  range,
  selectedDate,
  split,
  weekWorking = [],
  calm,
}: {
  data: MyHomeSectionsData;
  /** Open on the Duo with a week that's empty for you: who else works it, under the empty state. */
  weekWorking?: readonly MobileScheduleEntry[];
  range: MobileScheduleRange;
  /** The header stepper's day; the hero reads the week from it, as on the staff Home. */
  selectedDate: string;
  /** On a phone, a day with no work in it is the calm page instead. */
  calm?: Pick<
    ComponentProps<typeof CalmHomePage<string>>,
    "calm" | "sky" | "chrome" | "onOpenShift"
  > | null;
  /** Set in a split view: a tapped day shows beside the list, which then needs no hero card. */
  split?: {
    pickShift: (entry: MobileScheduleEntry) => void;
    pickDay: (date: string) => void;
    highlightedDate: string | null;
  };
}) {
  const now = useRealtimeNow();
  const { entries, linkedEmployeeId, timeZone } = data;
  const todayDate = getIsoDateInTimeZone(now, timeZone);
  const currentTime = getCurrentTimeValue(now, timeZone);

  const nextShift = useMyNextShift();
  const hero = useMemo(
    () =>
      getFeaturedMeScheduleSegment({
        entries,
        nextShift,
        rangeStartDate: range.startDate,
        selectedDate,
        todayDate,
        currentTime,
      }),
    [currentTime, entries, nextShift, range.startDate, selectedDate, todayDate],
  );
  const heroTiming = hero.item
    ? getHeroTiming(
        hero.item.entry,
        getSegmentStartTime(hero.item.segment) ?? getScheduleEntryStartTime(hero.item.entry),
        getSegmentEndTime(hero.item.segment) ?? getScheduleEntryEndTime(hero.item.entry),
        hero.status,
        todayDate,
        currentTime,
      )
    : null;
  const shiftmates = useMemo(
    () => getMeHeroShiftmates(hero.item, data.teamEntries),
    [data.teamEntries, hero.item],
  );
  const pendingDays = useMemo(() => pendingRequestDays(data.requests), [data.requests]);
  const { coverRequests, openShiftRequests } = useMemo(
    () => myShiftRequestSections(data, now),
    [data, now],
  );
  const weekDays = useMemo(
    () => buildScheduleWeekDays(range, selectedDate, timeZone, now),
    [now, range, selectedDate, timeZone],
  );
  const upcomingItems = useMemo(
    () => buildUpcomingMeScheduleItems({ entries, featuredItem: hero.item, selectedDate }),
    [entries, hero.item, selectedDate],
  );
  const hasScheduledDay = entries.some((entry) => !isDeletedScheduleHistory(entry));

  const openShiftDetail = (entry: MobileScheduleEntry) => {
    if (split) {
      split.pickShift(entry);
      return;
    }
    router.push({
      pathname: "/shift/[employeeId]/[date]",
      params: {
        employeeId: entry.employeeId,
        date: entry.date,
        rangeStart: range.startDate,
        rangeEnd: range.endDate,
        source: "mine",
        // Steps back into Home's split if the Duo opens.
        [PUSHED_BY_FOLD_PARAM]: "1",
      },
    });
  };

  const coverRequestsSection = (
    <ShiftCoverRequestsSection
      linkedEmployeeId={linkedEmployeeId}
      pendingAction={data.pendingAction}
      requests={coverRequests}
      requestsError={data.requestsError}
      todayDate={todayDate}
      onRespond={(requestId, accept) => {
        if (!linkedEmployeeId) return;
        data.runRequestAction(requestId, { action: "respond", empId: linkedEmployeeId, accept });
      }}
    />
  );
  const openShiftsSection = (
    <OpenShiftsSection
      linkedEmployeeId={linkedEmployeeId}
      now={now}
      openShifts={data.openShifts}
      pendingAction={data.pendingAction}
      requests={openShiftRequests}
      requestsError={data.requestsError}
      scheduleEntries={entries}
      showEveryGap
      timeZone={timeZone}
      onClaim={(requestId) => {
        if (!linkedEmployeeId) return;
        data.runRequestAction(requestId, { action: "claim", claimerEmpId: linkedEmployeeId });
      }}
      onSeeAll={() => router.push("/(tabs)/requests")}
      onVolunteer={(openShift) => {
        if (!linkedEmployeeId) return;
        data.runRequestAction(openShift.id, {
          action: "volunteer_open_shift",
          empId: linkedEmployeeId,
          shiftDate: openShift.date,
          focusAreaId: openShift.focusAreaId,
          state: openShift.state,
        });
      }}
    />
  );
  const weekSection = (days: typeof weekDays) => (
    <UpcomingShiftsSection
      items={upcomingItems}
      showPastChanges={data.showPastChanges}
      pendingRequestDays={pendingDays}
      todayDate={todayDate}
      weekDays={days}
      onPressEntry={openShiftDetail}
      onPressDay={split?.pickDay}
      onOpenUnscheduledDay={split ? undefined : openHomeDay}
      highlightedDate={split?.highlightedDate}
    />
  );

  if (calm) {
    return (
      <CalmHomePage
        {...calm}
        notices={
          <>
            <ScheduleChangesLine />
            {coverRequestsSection}
          </>
        }
        openShifts={hasMyOpenShifts(data, now) ? openShiftsSection : null}
        week={hasScheduledDay ? weekSection : null}
        weekDays={weekDays}
        working={weekWorking}
      />
    );
  }

  return (
    <View style={styles.sections}>
      <ScheduleChangesLine />
      {coverRequestsSection}
      {/* Open, the week beside the day stands in for the card, unless it's a
          week with no shifts at all: then the empty state, not seven bare days. */}
      {(split && hasScheduledDay) ||
      !showsWeekCard({
        range,
        todayDate,
        featured: hero.item,
        hasItems: hasScheduledDay,
      }) ? null : (
        <MeHeroCard
          currentDate={todayDate}
          currentTime={currentTime}
          featuredItem={hero.item}
          hasWeekItems={hasScheduledDay}
          shiftmates={shiftmates}
          weekDays={weekDays}
          status={hero.status}
          showPastChanges={data.showPastChanges}
          hasPendingRequest={
            hero.item
              ? hasPendingRequestOn(
                  pendingDays,
                  hero.item.entry.employeeId,
                  hero.item.date,
                  hero.item.segment,
                )
              : false
          }
          surface
          heading={getMeHeroHeading(hero.status, !data.requestsError && coverRequests.length > 0)}
          timing={heroTiming}
          onPress={hero.item ? () => openShiftDetail(hero.item!.entry) : undefined}
        />
      )}
      {weekWorking.length > 0 ? (
        <View style={styles.weekWho}>
          <WhoIsWorkingRow
            title="Who's working this week"
            people={weekWorking}
            date={
              todayDate >= range.startDate && todayDate <= range.endDate
                ? todayDate
                : range.startDate
            }
          />
        </View>
      ) : null}
      {openShiftsSection}
      {/* A week with nothing in it is the empty state above alone, not that
          and seven Unscheduled days, as the Schedule tab already does. */}
      {hasScheduledDay ? weekSection(weekDays) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  weekWho: {
    alignSelf: "center",
    maxWidth: 380,
    width: "100%",
  },
  // The dashboard's own rhythm between cards, so the two groups read as one page.
  sections: {
    gap: mobileSpacing.sectionGap,
  },
});
