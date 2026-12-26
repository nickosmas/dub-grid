import { memo, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop, SvgXml } from "react-native-svg";
import type { CalmSky } from "../hooks/useCalmSky";
import { useCalmSettled } from "../hooks/useCalmPlaced";
import { BackdropFade } from "../../../shared/motion/BackdropFade";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { useWindowInsets } from "../../../shared/navigation/useHasSideColumn";
import { mobileColors, mobileMotion, mobileSpace } from "../../../shared/theme/tokens";
import {
  FOOT_CLEARANCE,
  SKY_TOP,
  GROUND_BLEED,
  groundFrom,
  groundStart,
  liftedFrame,
  pictureBand,
  pictureLayers,
  pictureDrop,
  skyFloor,
  useCalmMarks,
  wideFrame,
} from "../lib/foot";
import {
  DARK_SHADE,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  SHADE_END,
  VEIL_STOPS,
  clearStars,
  deepenMarkup,
  veilColor,
} from "../lib/scene";

function Layer({
  id,
  stops,
}: {
  id: string;
  stops: { at: number; color: string; opacity?: number }[];
}) {
  return (
    <Svg
      height="100%"
      preserveAspectRatio="none"
      style={StyleSheet.absoluteFill}
      viewBox={`0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`}
      width="100%"
    >
      <Defs>
        <LinearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          {stops.map((stop) => (
            <Stop
              key={stop.at}
              offset={stop.at}
              stopColor={stop.color}
              stopOpacity={stop.opacity ?? 1}
            />
          ))}
        </LinearGradient>
      </Defs>
      <Rect fill={`url(#${id})`} height={SCENE_HEIGHT} width={SCENE_WIDTH} />
    </Svg>
  );
}

/**
 * The picture behind the calm Home: the kind of day, the season and the hour
 * pick it, and each open deals the next. It is one picture for every view of
 * the page: behind a week's cards, Team's or the opened week's, it holds where
 * it is under a veil in its sky's tone (owner, 2026-12-20). The picture ends a
 * little above the pill, so the pill never covers what is going on in it, and
 * its own ground runs on under the pill and the tab bar (owner, 2026-12-13).
 * Decorative.
 */
export const CalmBackdrop = memo(function CalmBackdrop({
  sky,
  isVeiled = false,
  centered = false,
  wide = false,
}: {
  sky: CalmSky;
  /** A week's cards run down the page over the picture. */
  isVeiled?: boolean;
  /**
   * A page that measures where it opens up under its words: what goes on in
   * the picture, a room's drawing or the sun and what stands under it, moves
   * down to sit in the middle of that open space rather than behind the words
   * (owner, 2026-12-14, every calm page 2026-12-16).
   */
  centered?: boolean;
  /**
   * Open on the iPhone Duo: the picture stands in the half past the fold,
   * whole, and its land runs on under the words (owner, 2026-12-21).
   */
  wide?: boolean;
}) {
  const { right: sideInset, top: insetTop } = useWindowInsets();
  const { art, dark, time } = sky;
  const { d } = useMotionPreference();
  const veil = veilColor(art.top, sky.ink.isLight);
  const marks = useCalmMarks();
  const isSettled = useCalmSettled();
  const root = useRef<View>(null);
  // The marks are window positions; a picture that starts lower, as the open
  // iPhone Duo's day pane does under Home's header, reads them from its own top.
  const [originY, setOriginY] = useState<number | null>(() => marks.frame.current?.y ?? null);
  const footMark = marks.foot.use();
  const openMark = marks.open.use();
  const footTop = footMark == null || originY == null ? null : footMark - originY;
  const openTop = openMark == null || originY == null ? null : openMark - originY;
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    () => marks.frame.current,
  );
  const bottom = footTop == null ? null : footTop - FOOT_CLEARANCE;
  const lifted =
    bottom != null && size != null && bottom < size.height
      ? wide
        ? wideFrame(size, bottom, sideInset)
        : liftedFrame(size, bottom)
      : null;
  // Never lower than the picture's own top, which on a holiday is its scene's.
  const skyTop = Math.min(SKY_TOP[time], art.focus ?? Infinity);
  // Where the open page is too short for the sky and the ground together, the
  // sun or moon comes down to fit, and a holiday's scene is drawn smaller,
  // rather than sit behind the switch.
  const floor =
    centered && lifted && size && bottom != null && openTop != null && typeof art.top !== "string"
      ? skyFloor(size, bottom, openTop, skyTop, lifted)
      : null;
  const fitted = useMemo(() => {
    if (floor == null && !wide) return art;
    const drawn = sky.draw(floor ?? undefined, wide);
    return { ...art, markup: deepenMarkup(drawn.markup, drawn.top, dark), focus: drawn.focus };
  }, [art, dark, floor, sky, wide]);
  const band = centered ? pictureBand(fitted, floor ?? skyTop) : null;
  const drop =
    lifted && band && openTop != null && size && bottom != null
      ? pictureDrop(size, bottom, openTop, band, lifted)
      : 0;
  // By night, no star behind the words, from under the status bar to the open page.
  const picture =
    time !== "night" || !lifted || openTop == null || wide
      ? fitted.markup
      : clearStars(
          fitted.markup,
          (insetTop - lifted.sceneTop - drop) / lifted.scale,
          (openTop - lifted.sceneTop - drop) / lifted.scale,
        );
  const ground = lifted ? groundStart(lifted, drop, band) : null;
  const layers = lifted && ground && size ? pictureLayers(size, lifted, drop, ground, wide) : null;
  const isPlaced = isSettled && lifted != null && ground != null && layers != null;
  // What the picture leaves above it as it moves down: its wall, or the top of its sky.
  const above = typeof art.top === "string" ? art.top : art.top[0];

  const veiled = useSharedValue(isVeiled ? 1 : 0);
  const fade = d(mobileMotion.duration.base);
  useEffect(() => {
    veiled.value = withTiming(isVeiled ? 1 : 0, { duration: fade });
  }, [fade, isVeiled, veiled]);
  const veilStyle = useAnimatedStyle(() => ({ opacity: veiled.value }));

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      ref={root}
      testID="calm-picture"
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setSize((last) =>
          last?.width === width && last.height === height ? last : { width, height },
        );
        root.current?.measureInWindow((_x, y) => {
          const top = Number.isFinite(y) ? y : 0;
          setOriginY(top);
          marks.frame.current = { width, height, y: top };
        });
      }}
    >
      {/* Only its sky until the page has its measure, then the picture where it
          belongs: never drawn cut to the screen, nor seen moving into place. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: above }]} />
      <BackdropFade id={isPlaced ? "picture" : "sky"}>
        {isPlaced && lifted && ground && layers ? (
          <>
            {layers.wall ? (
              <View style={[styles.wall, { height: layers.wall.height, backgroundColor: above }]} />
            ) : null}
            {/* One point past the ground's start, which covers it, so no seam shows. */}
            <View style={[styles.picture, { height: layers.scene.clip }]}>
              <View
                style={[
                  styles.scene,
                  {
                    top: lifted.sceneTop + drop,
                    left: lifted.left,
                    width: lifted.width,
                    height: lifted.sceneHeight,
                  },
                ]}
              >
                {/* Keyed by its drawing: patched in place from one size to
                    another, the native renderer loses shapes (a house its wall). */}
                <SvgXml
                  key={picture}
                  height="100%"
                  style={wide ? { left: -lifted.width } : undefined}
                  width={wide ? lifted.width * 3 : "100%"}
                  xml={picture}
                />
              </View>
            </View>
            {layers.ground ? (
              <SvgXml
                key={`ground ${fitted.markup}`}
                height={layers.ground.height}
                preserveAspectRatio="none"
                style={[styles.ground, { top: layers.ground.top, left: layers.ground.left }]}
                testID="calm-ground"
                width={layers.ground.width}
                xml={groundFrom(fitted.markup, ground.row, GROUND_BLEED / lifted.scale)}
              />
            ) : null}
          </>
        ) : null}
      </BackdropFade>
      {dark ? (
        <>
          <Layer
            id="calm-dim"
            stops={[
              { at: 0, color: dark.dim.color, opacity: dark.dim.opacity },
              { at: 1, color: dark.dim.color, opacity: dark.dim.opacity },
            ]}
          />
          <Layer
            id="calm-shade"
            stops={[
              { at: 0, color: dark.deep, opacity: DARK_SHADE },
              { at: SHADE_END, color: dark.deep, opacity: 0 },
            ]}
          />
        </>
      ) : null}
      <Animated.View
        style={[StyleSheet.absoluteFill, veilStyle]}
        testID={isVeiled ? "calm-veil" : undefined}
      >
        <Layer id="calm-veil" stops={VEIL_STOPS.map((stop) => ({ ...stop, color: veil }))} />
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  wall: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  picture: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    overflow: "hidden",
  },
  scene: {
    position: "absolute",
  },
  ground: {
    position: "absolute",
  },
});
