import { useEffect, useMemo, useRef, useState } from "react";
import { Animated } from "react-native";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import type { MobileSpringName } from "../../../shared/theme/tokens";
import { clampWeekSwipeDelta } from "./scheduleScreenHelpers";

/**
 * A strip of three pages (previous, current, next) the finger slides. Each page
 * keeps its own place on the track for good, so turning the page changes what
 * is drawn and nothing on screen: the slide carries straight on, however long
 * the new page takes to render. Moving the track back to the middle instead
 * showed the old page sliding in again until React caught up.
 *
 * `page` counts the turns, `trackLayout` places the three pages and
 * `trackMotion` is the slide.
 */
export function useSwipeTrack(width: number, isMounted: boolean) {
  const motion = useMotionPreference();
  const [page, setPage] = useState(0);
  const pageRef = useRef(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const slideRef = useRef<Animated.CompositeAnimation | null>(null);

  // Off screen the count starts over, so a track that comes back at another
  // width rests at zero and never has to wait for its measurement.
  useEffect(() => {
    if (!isMounted) {
      pageRef.current = 0;
      setPage(0);
    }
    translateX.setValue(0 - pageRef.current * width);
  }, [isMounted, width, translateX]);

  const trackMotion = useMemo(() => ({ transform: [{ translateX }] }), [translateX]);

  function settle(spring: MobileSpringName) {
    slideRef.current?.stop();
    slideRef.current = Animated.spring(translateX, {
      toValue: 0 - pageRef.current * width,
      ...motion.spring(spring),
      useNativeDriver: true,
    });
    slideRef.current.start();
  }

  return {
    page,
    trackLayout: { marginLeft: `${(page - 1) * 100}%` } as const,
    trackMotion,
    stop: () => slideRef.current?.stop(),
    drag: (deltaX: number) =>
      translateX.setValue(clampWeekSwipeDelta(deltaX, width) - pageRef.current * width),
    reset: () => settle("gentle"),
    /** Call beside the state change that draws the new page, so both land together. */
    turn: (direction: -1 | 1) => {
      pageRef.current += direction;
      setPage(pageRef.current);
      settle("snappy");
    },
  };
}
