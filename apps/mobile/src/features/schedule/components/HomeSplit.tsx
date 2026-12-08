import type { MobileScheduleEntry, MobileScheduleRange } from "@dubgrid/contracts";
import { router, useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { PUSHED_BY_FOLD_PARAM, shouldPushPickOnClose } from "../../../shared/layout/fold-rule";
import { useSplitLayout } from "../../../shared/layout/SplitView";
import type { SplitLayout } from "../../../shared/layout/split-layout";
import ShiftDetailScreen from "../screens/ShiftDetailScreen";
import { HomeDayPane, HomeWeekPane } from "./HomeDayPane";
import { hasOwnWeekShift, type HomeNeedsInput } from "../lib/home-day";
import { takeHomePick } from "../lib/home-pick";

type OpenShift = { employeeId: string; date: string };

/**
 * My schedule as a split view on an open iPhone Duo (both Homes): the week
 * beside one day of it, the day picked or, before a pick, the shift now or
 * next, else today. A shift opened from the day sits over it with Back;
 * folding closed with one open pushes its page, and a day gives way to the list.
 */
export function useHomeSplit({
  enabled,
  range,
  defaultEntry,
  defaultDate,
}: {
  enabled: boolean;
  range: MobileScheduleRange;
  defaultEntry: MobileScheduleEntry | null;
  defaultDate: string;
}): {
  split: SplitLayout | null;
  /** The day beside the week. */
  day: string;
  /** A shift opened from that day, shown over it. */
  shift: OpenShift | null;
  highlightedDate: string | null;
  pickDay: (date: string) => void;
  /** A row of the week: its day, beside the list. */
  pickShift: (entry: MobileScheduleEntry) => void;
  openShift: (entry: MobileScheduleEntry) => void;
  closeShift: () => void;
} {
  const layout = useSplitLayout();
  // Held tall, the open Duo is a tall phone: Home lays out as it does on one
  // (owner, 2026-12-01), with no split.
  const split = enabled && layout && !layout.tall ? layout : null;
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [openShift, setOpenShift] = useState<OpenShift | null>(null);
  const inRange = (date: string) => date >= range.startDate && date <= range.endDate;
  const day =
    pickedDate && inRange(pickedDate)
      ? pickedDate
      : (defaultEntry?.date ?? (inRange(defaultDate) ? defaultDate : range.startDate));
  const shift = openShift && openShift.date === day ? openShift : null;

  const isSplit = split !== null;
  const isFocused = useIsFocused();
  const wasSplitRef = useRef(isSplit);
  useEffect(() => {
    const wasSplit = wasSplitRef.current;
    wasSplitRef.current = isSplit;
    if (!isFocused || !shift) return;
    const pickedId = `${shift.employeeId}:${shift.date}`;
    if (shouldPushPickOnClose({ wasSplit, isSplit, pickedId })) {
      router.push({
        pathname: "/shift/[employeeId]/[date]",
        params: {
          employeeId: shift.employeeId,
          date: shift.date,
          rangeStart: range.startDate,
          rangeEnd: range.endDate,
          source: "mine",
          [PUSHED_BY_FOLD_PARAM]: "1",
        },
      });
    }
  }, [isSplit, isFocused, shift, range.startDate, range.endDate]);

  // A shift page from the closed Duo steps back here as it opens (see
  // `ShiftDetailScreen`): its day is picked, with the card, not the page.
  useEffect(() => {
    if (!isSplit || !isFocused) return;
    const pick = takeHomePick();
    if (pick && pick.date >= range.startDate && pick.date <= range.endDate) {
      setPickedDate(pick.date);
      setOpenShift(null);
    }
  }, [isSplit, isFocused, range.startDate, range.endDate]);

  const pickDay = (date: string) => {
    setPickedDate(date);
    setOpenShift(null);
  };
  return {
    split,
    day,
    shift: split ? shift : null,
    highlightedDate: split ? day : null,
    pickDay,
    pickShift: (entry) => pickDay(entry.date),
    openShift: (entry) => {
      setPickedDate(entry.date);
      setOpenShift({ employeeId: entry.employeeId, date: entry.date });
    },
    closeShift: () => setOpenShift(null),
  };
}

/**
 * The right pane for `useHomeSplit`: the day, or a shift opened from it. A
 * week with none of your shifts has no day to pick, so the pane is the week's.
 */
export function HomeSplitPane({
  home,
  range,
  todayDate,
  currentTime,
  entries,
  teamEntries,
  showPastChanges = false,
  pendingRequestDays,
  needs,
}: {
  home: ReturnType<typeof useHomeSplit>;
  range: MobileScheduleRange;
  todayDate: string;
  /** "HH:MM" in the organization's zone. */
  currentTime: string;
  entries: readonly MobileScheduleEntry[];
  teamEntries: MobileScheduleEntry[];
  /** An Admin still sees a past day's change tags. */
  showPastChanges?: boolean;
  /** Days with a waiting request on their shift. */
  pendingRequestDays?: ReadonlySet<string>;
  /** The requests and open shifts the pane's sections read; null until they load. */
  needs: HomeNeedsInput | null;
}) {
  const shift = home.shift;
  if (needs && !hasOwnWeekShift(entries)) {
    return (
      <HomeWeekPane needs={needs} range={range} teamEntries={teamEntries} todayDate={todayDate} />
    );
  }
  return (
    <View style={styles.fill}>
      {/* Kept mounted under an open shift, so Back keeps its scroll, but
          hidden: the shift page is see-through over Home's wash. */}
      <View
        importantForAccessibility={shift ? "no-hide-descendants" : "auto"}
        pointerEvents={shift ? "none" : "auto"}
        style={[styles.fill, shift ? styles.covered : null]}
      >
        <HomeDayPane
          key={home.day}
          date={home.day}
          entries={entries}
          teamEntries={teamEntries}
          currentTime={currentTime}
          todayDate={todayDate}
          showPastChanges={showPastChanges}
          pendingRequestDays={pendingRequestDays}
          needs={needs}
          onOpenEntry={home.openShift}
        />
      </View>
      {shift ? (
        <View style={StyleSheet.absoluteFill}>
          <ShiftDetailScreen
            key={`${shift.employeeId}:${shift.date}`}
            embedded
            shift={{
              employeeId: shift.employeeId,
              date: shift.date,
              rangeStart: range.startDate,
              rangeEnd: range.endDate,
              source: "mine",
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  covered: { opacity: 0 },
});
