import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { hasSideColumn } from "../../../shared/components/screen-layout";
import { useNativeTabBarPresence } from "../../../shared/navigation/NativeTabBarPresence";
import { useWindowInsets } from "../../../shared/navigation/useHasSideColumn";
import { useCalmMarks } from "../lib/foot";

/** The page measures itself over a few frames; once its marks hold this long, they are done. */
const SETTLED_MS = 60;
/** The picture draws in the frames after it is placed, before the splash lifts off it. */
const DRAWN_MS = 100;
/** The tab bar has surely taken its room by now; a page without one waits no longer. */
const TAB_BAR_MS = 2_000;
/** No phone's home indicator is this tall, so more than this under a page is the tab bar. */
const HOME_INDICATOR_MAX = 40;

/**
 * Whether the tab bar has taken its room at the page's foot. iOS adds it to the
 * safe area some frames after the page is laid out, which moved the calm
 * page's foot, and its picture with it, up by the bar's height in full view.
 */
export function isTabBarRoomTaken(bottomInset: number): boolean {
  return bottomInset > HOME_INDICATOR_MAX;
}

function useTabBarRoomTaken(): boolean {
  const insets = useSafeAreaInsets();
  const hasTabBar = useNativeTabBarPresence();
  const isInColumn = hasSideColumn(useWindowInsets());
  const [isOverdue, setIsOverdue] = useState(false);
  const isTaken =
    Platform.OS !== "ios" || !hasTabBar || isInColumn || isTabBarRoomTaken(insets.bottom);
  useEffect(() => {
    if (isTaken) return;
    const timer = setTimeout(() => setIsOverdue(true), TAB_BAR_MS);
    return () => clearTimeout(timer);
  }, [isTaken]);
  return isTaken || isOverdue;
}

/**
 * Whether the page has measured where its picture goes, and held still. Kept
 * with the marks, so a picture drawn again over a page already measured shows
 * at once.
 */
export function useCalmSettled(isCalm = true): boolean {
  const marks = useCalmMarks();
  const foot = marks.foot.use();
  const open = marks.open.use();
  const isSettled = marks.settled.use() != null;
  const isRoomTaken = useTabBarRoomTaken();
  useEffect(() => {
    if (isSettled || !isCalm || !isRoomTaken || foot == null || open == null) return;
    const timer = setTimeout(() => marks.settled.set(1), SETTLED_MS);
    return () => clearTimeout(timer);
  }, [foot, isCalm, isRoomTaken, isSettled, marks, open]);
  return isSettled;
}

/**
 * Whether the calm page's picture has taken its place. It centers itself from
 * what the page measures once it is laid out, so the launch splash stays until
 * then and nobody sees it move into place. True for a Home that isn't calm.
 */
export function useCalmPlaced(isCalm: boolean): boolean {
  const isSettled = useCalmSettled(isCalm);
  const [isPlaced, setIsPlaced] = useState(false);
  useEffect(() => {
    if (isPlaced || !isCalm || !isSettled) return;
    const timer = setTimeout(() => setIsPlaced(true), DRAWN_MS);
    return () => clearTimeout(timer);
  }, [isCalm, isPlaced, isSettled]);
  return isPlaced || !isCalm;
}
