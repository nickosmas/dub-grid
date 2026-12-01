import type { MobileScheduleEntry, MobileScheduleRange } from "@dubgrid/contracts";
import { router, useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { PUSHED_BY_FOLD_PARAM, shouldPushPickOnClose } from "../../../shared/layout/fold-rule";
import { PanePushOverlay } from "../../../shared/layout/PaneStack";
import { useSplitLayout } from "../../../shared/layout/SplitView";
import type { SplitLayout } from "../../../shared/layout/split-layout";
import ShiftDetailScreen from "../screens/ShiftDetailScreen";
import { HomeDayPane } from "./HomeDayPane";
import { takeHomePick } from "../lib/home-pick";
import { formatSplitDayTitle } from "../lib/week-range-label";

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

/** The right pane for `useHomeSplit`: the day, or a shift opened from it. */
export function HomeSplitPane({
  home,
  range,
  todayDate,
  currentTime,
  entries,
  teamEntries,
}: {
  home: ReturnType<typeof useHomeSplit>;
  range: MobileScheduleRange;
  todayDate: string;
  /** "HH:MM" in the organization's zone. */
  currentTime: string;
  entries: readonly MobileScheduleEntry[];
  teamEntries: MobileScheduleEntry[];
}) {
  const shift = home.shift;
  return (
    <View style={styles.fill}>
      {/* Kept mounted under a pushed shift, so going back keeps its scroll,
          but hidden: the pushed page is see-through over Home's wash. */}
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
          onOpenEntry={home.openShift}
        />
      </View>
      {shift ? (
        <PanePushOverlay
          id="home-day"
          push={{
            id: `${shift.employeeId}:${shift.date}`,
            title: "Shift detail",
            backTitle: formatSplitDayTitle(home.day, todayDate),
            onDismissed: home.closeShift,
            children: (
              <ShiftDetailScreen
                embedded
                shift={{
                  employeeId: shift.employeeId,
                  date: shift.date,
                  rangeStart: range.startDate,
                  rangeEnd: range.endDate,
                  source: "mine",
                }}
              />
            ),
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  covered: { opacity: 0 },
});
