import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useStartupHold } from "../lib/startup-hold";
import { mobileMotion } from "../theme/tokens";
import { useMotionPreference } from "./useMotionPreference";

type Leaving = { seq: number; node: ReactNode };

/**
 * What stands behind a page, melting from one look to the next. `id` names the
 * look: while it stays the same the background only updates in place, and when
 * it changes the new one fades in over the old, which stays whole beneath it,
 * so the page never shows through between them. Nothing fades under the
 * launch splash, which lifts on a page already drawn.
 */
export function BackdropFade({
  id,
  isArriving = false,
  children,
}: {
  id: string;
  /** Fades the first look in too, for a page that was plain until now. */
  isArriving?: boolean;
  children: ReactNode;
}) {
  const { d } = useMotionPreference();
  const isUnderSplash = useStartupHold() === "held";
  const duration = isUnderSplash ? 0 : d(mobileMotion.duration.slow);
  const [shown, setShown] = useState({ id, seq: 0 });
  const [leaving, setLeaving] = useState<Leaving[]>([]);
  const last = useRef<ReactNode>(children);

  if (shown.id !== id) {
    setLeaving((below) => [...below, { seq: shown.seq, node: last.current }]);
    setShown({ id, seq: shown.seq + 1 });
  }
  useEffect(() => {
    last.current = children;
  });
  useEffect(() => {
    if (leaving.length === 0) return;
    const timer = setTimeout(() => setLeaving([]), duration + CLEAR_AFTER_MS);
    return () => clearTimeout(timer);
  }, [duration, leaving]);

  return (
    <>
      {leaving.map((layer) => (
        <Layer key={layer.seq} duration={0}>
          {layer.node}
        </Layer>
      ))}
      <Layer key={shown.seq} duration={shown.seq > 0 || isArriving ? duration : 0}>
        {children}
      </Layer>
    </>
  );
}

/** The old look goes once the new one has surely covered it. */
const CLEAR_AFTER_MS = 80;

function Layer({ duration, children }: { duration: number; children: ReactNode }) {
  const [fadesFor] = useState(duration);
  const opacity = useSharedValue(fadesFor > 0 ? 0 : 1);
  useEffect(() => {
    if (fadesFor > 0) opacity.value = withTiming(1, { duration: fadesFor });
  }, [fadesFor, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      {children}
    </Animated.View>
  );
}
