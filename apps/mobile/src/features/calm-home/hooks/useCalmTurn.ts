import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { LayoutChangeEvent } from "react-native";
import {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { useCalmMarks } from "../lib/foot";
import { PILL_BACK_AT, TURN_SPRING, weekAt } from "../lib/turn";

/** Far enough for a first look, before the page has measured itself. */
const FIRST_TRAVEL = 380;

/**
 * The calm Home turning between its picture, the opened week and Team's. The
 * week stays drawn as it folds, until it has landed on the pill, so letting go
 * of it, or opening it again halfway down, carries on from where it is.
 */
export function useCalmTurn(kind: "calm" | "week" | "team", week: ReactNode) {
  const { scrolled, turn } = useCalmMarks();
  const { enabled } = useMotionPreference();
  const travel = useSharedValue(FIRST_TRAVEL);
  const lift = useSharedValue(0);
  const pillTop = useRef<number | null>(null);
  const weekTop = useRef(0);

  const [last, setLast] = useState({ kind, from: kind, isFolding: false, hasPill: true });
  if (last.kind !== kind) {
    const folds = enabled && kind === "calm" && last.kind === "week";
    setLast({ kind, from: last.kind, isFolding: folds, hasPill: !folds });
  }
  const isFolding = last.isFolding && kind === "calm";
  const lastWeek = useRef<ReactNode>(null);
  useLayoutEffect(() => {
    if (kind === "week") lastWeek.current = week;
  });
  const landed = useCallback(
    () => setLast((now) => ({ ...now, isFolding: false, hasPill: true })),
    [],
  );
  const bringPill = useCallback(
    () => setLast((now) => (now.hasPill ? now : { ...now, hasPill: true })),
    [],
  );
  // The pill is drawn anew once the week has cleared its place: Liquid Glass
  // held at almost no opacity under the week kept a flat gray for good.
  useAnimatedReaction(
    () => turn.value < PILL_BACK_AT,
    (isClear, wasClear) => {
      if (isClear && !wasClear) runOnJS(bringPill)();
    },
    [bringPill, turn],
  );

  const target = kind === "calm" ? 0 : 1;
  const isFirst = useRef(true);
  useLayoutEffect(() => {
    if (isFirst.current || !enabled) {
      isFirst.current = false;
      turn.value = target;
      return;
    }
    lift.value = target === 0 ? Math.max(scrolled.value, 0) : 0;
    const go = () => {
      turn.value = withSpring(target, TURN_SPRING, (isDone) => {
        "worklet";
        if (isDone && target === 0) runOnJS(landed)();
      });
    };
    if (target === 0) {
      go();
      return;
    }
    // Drawing the week takes a moment, and a turn begun before it is on screen
    // would have it appear part of the way up.
    const frame = requestAnimationFrame(go);
    return () => cancelAnimationFrame(frame);
  }, [enabled, landed, lift, scrolled, target, turn]);

  // A page that opens scrolls from its own top.
  useEffect(() => {
    if (kind === "week") scrolled.value = 0;
  }, [kind, scrolled]);

  const measureTravel = () => {
    if (pillTop.current != null && weekTop.current > 0) {
      travel.value = Math.max(pillTop.current - weekTop.current, 0);
    }
  };

  const weekStyle = useAnimatedStyle(() => {
    const { opacity, translateY, scale } = weekAt(turn.value, travel.value, lift.value);
    return { opacity, transform: [{ translateY }, { scale }] };
  });

  return {
    /** The week to draw: the open one, or the last one on its way back down. */
    week: kind === "week" ? week : isFolding ? lastWeek.current : null,
    /** Where a folding week started, out of the page's flow. */
    foldingTop: isFolding ? weekTop.current : null,
    travel,
    weekStyle,
    /** The week comes back from Team, which already has the picture soft behind it. */
    isFromTeam: kind === "week" && last.from === "team",
    hasPill: last.hasPill,
    /** The week's place in the page. */
    onWeekLayout: (event: LayoutChangeEvent) => {
      if (kind !== "week") return;
      weekTop.current = event.nativeEvent.layout.y;
      measureTravel();
    },
    /** The calm page's own layout, whose foot is the pill. */
    onPageLayout: (event: LayoutChangeEvent, pillHeight: number) => {
      if (kind !== "calm") return;
      pillTop.current = event.nativeEvent.layout.height - pillHeight;
      measureTravel();
    },
  };
}
