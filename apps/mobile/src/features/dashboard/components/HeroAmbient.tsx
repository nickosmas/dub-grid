import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type LayoutRectangle,
} from "react-native";
import Animated from "react-native-reanimated";
import { SvgXml } from "react-native-svg";
import type { HolidayArt } from "@dubgrid/domain";
import { fadeIn } from "../../../shared/motion/entrance";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { mobileMotion, mobileSpace } from "../../../shared/theme/tokens";
import { heroAmbient, type AmbientRect } from "../art/hero-ambient";

// The room over the week, under a header with its own pieces.
const ABOVE_WEEK = mobileSpace.md;

/** The header's parts report over a few frames; once they hold this long, the pieces can be placed. */
const PLACED_MS = 60;

type AmbientPart = "greeting" | "week" | "drawing" | "switch";

/**
 * What falls across Home's top on a holiday: from the screen's edges and top
 * down to the foot of the header, behind everything, faint over the greeting,
 * the week's words and arrows and the switch, full beside the drawing.
 * `underHeader`, it starts just above its own content instead, under a header
 * that has its own.
 */
export function useHeroAmbient(art: HolidayArt | null, night: boolean, underHeader = false) {
  const { width: windowWidth } = useWindowDimensions();
  const rootRef = useRef<View>(null);
  const [origin, setOrigin] = useState<{ width: number; x: number; y: number } | null>(null);
  const [rootHeight, setRootHeight] = useState(0);
  const [parts, setParts] = useState<Partial<Record<AmbientPart, LayoutRectangle>>>({});

  const onRootLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const next = event.nativeEvent.layout.height;
      setRootHeight((current) => (current === next ? current : next));
      // Measured once, at rest, for each width the screen takes as an iPhone
      // Duo folds: the layer reaches from the screen's top-left corner, and
      // scrolls with the header from there.
      if (art) {
        rootRef.current?.measureInWindow((x, y) =>
          setOrigin((current) =>
            current?.width === windowWidth
              ? current
              : { width: windowWidth, x, y: underHeader ? Math.min(y, ABOVE_WEEK) : y },
          ),
        );
      }
    },
    [art, underHeader, windowWidth],
  );
  const track = useMemo(() => {
    const on = (part: AmbientPart) => (event: LayoutChangeEvent) => {
      const next = event.nativeEvent.layout;
      setParts((current) => {
        const was = current[part];
        return was &&
          was.x === next.x &&
          was.y === next.y &&
          was.width === next.width &&
          was.height === next.height
          ? current
          : { ...current, [part]: next };
      });
    };
    return {
      greeting: on("greeting"),
      week: on("week"),
      drawing: on("drawing"),
      switch: on("switch"),
    };
  }, []);

  // Drawn as each part reported, the pieces reshuffled several times in view.
  const [isPlaced, setIsPlaced] = useState(false);
  useEffect(() => {
    if (isPlaced || !art || !origin) return;
    const timer = setTimeout(() => setIsPlaced(true), PLACED_MS);
    return () => clearTimeout(timer);
  }, [art, isPlaced, origin, parts, rootHeight]);
  const { d } = useMotionPreference();

  const text = useMemo(() => {
    if (!origin) return [];
    const { greeting, week, drawing, switch: viewSwitch } = parts;
    const shift = (rect: LayoutRectangle): AmbientRect => ({
      x: rect.x + origin.x,
      y: rect.y + origin.y,
      width: rect.width,
      height: rect.height,
    });
    const rects: AmbientRect[] = [];
    if (greeting) rects.push(shift(greeting));
    if (viewSwitch) rects.push(shift(viewSwitch));
    if (week && drawing) {
      // The week's words stand left of the drawing; its arrows sit under it.
      rects.push(shift({ ...week, width: drawing.x - mobileSpace.md }));
      const below = drawing.y + drawing.height;
      rects.push(shift({ ...week, y: week.y + below, height: week.height - below }));
    } else if (week) {
      rects.push(shift(week));
    }
    return rects;
  }, [origin, parts]);
  const focus = useMemo<AmbientRect | null>(
    () =>
      // The drawing is laid out inside the week.
      origin && parts.week && parts.drawing
        ? {
            ...parts.drawing,
            x: origin.x + parts.week.x + parts.drawing.x,
            y: origin.y + parts.week.y + parts.drawing.y,
          }
        : null,
    [origin, parts.drawing, parts.week],
  );

  const height = origin ? origin.y + rootHeight : 0;
  const xml = useMemo(
    () =>
      isPlaced && art && origin ? heroAmbient(art, night, windowWidth, height, text, focus) : null,
    [art, isPlaced, night, origin, windowWidth, height, text, focus],
  );
  const layer =
    xml && origin ? (
      <Animated.View
        entering={fadeIn(d(mobileMotion.duration.slow))}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={[styles.layer, { left: -origin.x, top: -origin.y, width: windowWidth, height }]}
      >
        <SvgXml height="100%" width="100%" xml={xml} />
      </Animated.View>
    ) : null;
  return { rootRef, onRootLayout, track, layer };
}

const styles = StyleSheet.create({
  layer: {
    position: "absolute",
  },
});
