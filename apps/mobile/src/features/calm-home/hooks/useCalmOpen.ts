import { getScheduleRangeForDate } from "@dubgrid/schedule-core";
import { useNavigation } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler } from "react-native";

/** The week the calm page's pill opened as the usual week view, and its marked day. */
export type CalmReveal = { weekStart: string; markedDate: string | null };

/**
 * The calm page's pill opens the week holding the next shift as the usual
 * week view, that day marked (owner, 2026-12-13). That week stays the week
 * view until Home closes it: with the Home tab, Android's Back, or by going
 * back to this week from another one. Closing returns to this week.
 */
export function useCalmOpen(goToThisWeek: () => void) {
  const navigation = useNavigation();
  const [reveal, setReveal] = useState<CalmReveal | null>(null);
  const goToThisWeekRef = useRef(goToThisWeek);
  goToThisWeekRef.current = goToThisWeek;

  const open = useCallback((date: string | null, todayDate: string) => {
    setReveal({
      weekStart: getScheduleRangeForDate(date ?? todayDate).startDate,
      markedDate: date,
    });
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

/** Whether the week on screen is the one the pill opened, so it shows as the usual week view. */
export function isRevealedWeek(reveal: CalmReveal | null, weekStart: string): boolean {
  return reveal != null && reveal.weekStart === weekStart;
}
