import { useEffect, useMemo, useRef, useState } from "react";
import { Animated } from "react-native";
import { glideVelocity } from "../../../shared/motion/glideVelocity";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import type { MobileSpringName } from "../../../shared/theme/tokens";
import { clampWeekSwipeDelta } from "./scheduleScreenHelpers";

/** Where the track was at a moment of the drag, in points and milliseconds. */
export type SwipeSample = { x: number; at: number };

/**
 * How much of the drag's end measures the finger's speed: its last stretch,
 * not its average, since a drag often starts slow and ends in a flick.
 */
const VELOCITY_WINDOW_MS = 100;
/** A ceiling on a measured flick, so one noisy pair of samples can't fling the page. */
const MAX_RELEASE_VELOCITY = 5000;

/**
 * The finger's speed as it lifted, in points per second: the travel across
 * the last `VELOCITY_WINDOW_MS` of samples. A finger that came to rest before
 * lifting throws nothing.
 */
export function releaseVelocity(
  samples: readonly SwipeSample[],
  releasedAt: number | null,
): number {
  const last = samples.at(-1);
  if (!last || samples.length < 2) return 0;
  if (releasedAt != null && releasedAt - last.at > VELOCITY_WINDOW_MS) return 0;
  const first = samples.find((sample) => last.at - sample.at <= VELOCITY_WINDOW_MS) ?? last;
  const elapsed = last.at - first.at;
  if (elapsed <= 0) return 0;
  const velocity = ((last.x - first.x) / elapsed) * 1000;
  return Math.max(-MAX_RELEASE_VELOCITY, Math.min(MAX_RELEASE_VELOCITY, velocity));
}

/**
 * A strip of three pages (previous, current, next) the finger slides. Each page
 * keeps its own place on the track for good, so turning the page changes what
 * is drawn and nothing on screen: the slide carries straight on, however long
 * the new page takes to render. Moving the track back to the middle instead
 * showed the old page sliding in again until React caught up.
 *
 * Letting go hands the finger's speed to the spring, so a flick carries on
 * into the turn rather than stalling at the moment of release and starting
 * again from rest.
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
  const samplesRef = useRef<SwipeSample[]>([]);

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

  function settle(name: MobileSpringName, releasedAt: number | null, clamp: boolean) {
    const spring = motion.spring(name);
    const toValue = 0 - pageRef.current * width;
    const samples = samplesRef.current;
    samplesRef.current = [];
    const from = samples.at(-1)?.x;
    const velocity =
      motion.enabled && from != null
        ? glideVelocity(releaseVelocity(samples, releasedAt), from, toValue, spring)
        : 0;
    slideRef.current?.stop();
    slideRef.current = Animated.spring(translateX, {
      toValue,
      ...spring,
      velocity,
      overshootClamping: clamp,
      useNativeDriver: true,
    });
    slideRef.current.start();
  }

  return {
    page,
    trackLayout: { marginLeft: `${(page - 1) * 100}%` } as const,
    trackMotion,
    stop: () => {
      slideRef.current?.stop();
      samplesRef.current = [];
    },
    /** `at` is the touch's timestamp, which measures the speed the release carries on. */
    drag: (deltaX: number, at: number | null = null) => {
      const x = clampWeekSwipeDelta(deltaX, width) - pageRef.current * width;
      translateX.setValue(x);
      const samples = samplesRef.current;
      samples.push({ x, at: at ?? Date.now() });
      if (samples.length > 12) samples.shift();
    },
    reset: (releasedAt: number | null = null) => settle("gentle", releasedAt, false),
    /** Call beside the state change that draws the new page, so both land together. */
    turn: (direction: -1 | 1, releasedAt: number | null = null) => {
      pageRef.current += direction;
      setPage(pageRef.current);
      settle("snappy", releasedAt, true);
    },
  };
}
