import { getScheduleRangeForDate } from "@dubgrid/schedule-core";
import { useNavigation } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler } from "react-native";
import type { CalmHome } from "../lib/calm-home";

/** The week the calm page's pill opened, and its marked day. */
export type CalmReveal = { weekStart: string; markedDate: string | null };

/** The opened week and the calm page it opened from, whose sentence and sky stay over it. */
export type CalmOpenWeek = CalmReveal & { calm: CalmHome };

/**
 * The calm page's pill opens the week holding the next shift over the calm
 * page's own sky, that day marked (owner, 2026-12-14, replacing 2026-12-13's
 * usual week view). It folds back to the calm page with its chevron, the Home
 * tab or Android's Back, or by going back to this week from another one.
 * Folding returns to this week.
 */
export function useCalmOpen(goToThisWeek: () => void) {
  const navigation = useNavigation();
  const [reveal, setReveal] = useState<CalmOpenWeek | null>(null);
  const goToThisWeekRef = useRef(goToThisWeek);
  goToThisWeekRef.current = goToThisWeek;

  const open = useCallback((date: string | null, todayDate: string, calm: CalmHome) => {
    setReveal({ ...calmReveal(date, todayDate), calm });
  }, []);
  const close = useCallback(() => {
    setReveal(null);
    goToThisWeekRef.current();
  }, []);

  const isOpen = reveal != null;
  useEffect(() => {
    if (!isOpen) return;
    const closeHere = () => {
      if (navigation.isFocused()) close();
    };
    const tab = navigation.getParent() ?? navigation;
    const stopTab = tab.addListener("tabPress" as never, closeHere as never);
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!navigation.isFocused()) return false;
      closeHere();
      return true;
    });
    return () => {
      stopTab();
      back.remove();
    };
  }, [close, isOpen, navigation]);

  return { reveal, open, close };
}

/**
 * The week the pill opens and the day it marks. Today is never marked: its
 * blue date already says where you are, and a gray row would bring back the
 * today tint Home dropped (owner, 2026-12-06).
 */
export function calmReveal(date: string | null, todayDate: string): CalmReveal {
  return {
    weekStart: getScheduleRangeForDate(date ?? todayDate).startDate,
    markedDate: date === todayDate ? null : date,
  };
}

/** Whether the week on screen is the one the pill opened, so it shows as the usual week view. */
export function isRevealedWeek(reveal: CalmReveal | null, weekStart: string): boolean {
  return reveal != null && reveal.weekStart === weekStart;
}
