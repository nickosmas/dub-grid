import { memo, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop, SvgXml } from "react-native-svg";
import type { HolidayArt } from "@dubgrid/domain";
import { calmHolidayArt } from "../../dashboard/art/holiday-art";
import type { CalmSky } from "../hooks/useCalmSky";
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
  touchDrop,
  useCalmMarks,
  wideFrame,
} from "../lib/foot";
import { calmPicture } from "../lib/picture";
import {
  DARK_DIM,
  DARK_SHADE,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  SHADE_END,
  VEIL_STOPS,
  deepenMarkup,
  veilColor,
} from "../lib/scene";

/** Behind a week's cards the holiday's touch falls back, so no flake reads as part of a word. */
const VEILED_TOUCH_OPACITY = 0.4;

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
  accent = null,
  centered = false,
  wide = false,
}: {
  sky: CalmSky;
  /** A week's cards run down the page over the picture. */
  isVeiled?: boolean;
  /** The holiday whose touch the picture's sky carries, beside a sentence that enjoys it. */
  accent?: HolidayArt | null;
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
  const sideInset = useWindowInsets().right;
  const { art, dark, time } = sky;
  const { d } = useMotionPreference();
  const veil = veilColor(art.top, sky.ink.isLight);
  const marks = useCalmMarks();
  const root = useRef<View>(null);
  // The marks are window positions; a picture that starts lower, as the open
  // iPhone Duo's day pane does under Home's header, reads them from its own top.
  const [originY, setOriginY] = useState<number | null>(null);
  const footMark = marks.foot.use();
  const openMark = marks.open.use();
  const footTop = footMark == null || originY == null ? null : footMark - originY;
  const openTop = openMark == null || originY == null ? null : openMark - originY;
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const bottom = footTop == null ? null : footTop - FOOT_CLEARANCE;
  const lifted =
    bottom != null && size != null && bottom < size.height
      ? wide
        ? wideFrame(size, bottom, sideInset)
        : liftedFrame(size, bottom)
      : null;
  // Where the open page is too short for the sky and the ground together, the
  // sun or moon comes down to fit rather than sit behind the switch.
  const floor =
    centered && lifted && size && bottom != null && openTop != null && typeof art.top !== "string"
      ? skyFloor(size, bottom, openTop, SKY_TOP[time], lifted)
      : null;
  const fitted = useMemo(() => {
    if (floor == null && !wide) return art;
    const drawn = calmPicture(
      sky.scene,
      sky.season,
      time,
      sky.pictureDeal,
      sky.bare,
      sky.moon,
      floor ?? undefined,
      wide,
    );
    return {
      ...art,
      markup: deepenMarkup(drawn.markup, drawn.top, dark),
      focus: drawn.focus,
      disc: drawn.disc,
    };
  }, [art, dark, floor, sky.bare, sky.pictureDeal, sky.moon, sky.scene, sky.season, time, wide]);
  // A room's wall has no sky for fireworks or a sleigh, and they wait for night.
  const { disc } = fitted;
  const { holidayArt, touchDown } = useMemo(() => {
    if (!accent || typeof art.top === "string") return { holidayArt: null, touchDown: 0 };
    const isNight = time === "night";
    const down = touchDrop(floor, calmHolidayArt(accent, isNight, art.warm));
    return {
      holidayArt: calmHolidayArt(
        accent,
        isNight,
        art.warm,
        disc && [disc[0], disc[1] - down, disc[2]],
      ),
      touchDown: down,
    };
  }, [accent, art, disc, floor, time]);
  const band = centered ? pictureBand(fitted, floor ?? SKY_TOP[time]) : null;
  const drop =
    lifted && band && openTop != null && size && bottom != null
      ? pictureDrop(size, bottom, openTop, band, lifted)
      : 0;
  const ground = lifted ? groundStart(lifted, drop, band) : null;
  const layers = lifted && ground && size ? pictureLayers(size, lifted, drop, ground, wide) : null;
  // What the picture leaves above it as it moves down: its wall, or the top of its sky.
  const above = typeof art.top === "string" ? art.top : art.top[0];

  const veiled = useSharedValue(isVeiled ? 1 : 0);
  const fade = d(mobileMotion.duration.base);
  useEffect(() => {
    veiled.value = withTiming(isVeiled ? 1 : 0, { duration: fade });
  }, [fade, isVeiled, veiled]);
  const veilStyle = useAnimatedStyle(() => ({ opacity: veiled.value }));
  const touchStyle = useAnimatedStyle(() => ({
    opacity: 1 - veiled.value * (1 - VEILED_TOUCH_OPACITY),
  }));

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
        root.current?.measureInWindow((_x, y) => setOriginY(Number.isFinite(y) ? y : 0));
      }}
    >
      <View style={StyleSheet.absoluteFill}>
        {lifted && ground && layers ? (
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
                <SvgXml
                  height="100%"
                  style={wide ? { left: -lifted.width } : undefined}
                  width={wide ? lifted.width * 3 : "100%"}
                  xml={fitted.markup}
                />
                {holidayArt ? (
                  <Animated.View
                    style={[
                      StyleSheet.absoluteFill,
                      { top: touchDown * lifted.scale, bottom: -touchDown * lifted.scale },
                      touchStyle,
                    ]}
                  >
                    <SvgXml height="100%" width="100%" xml={holidayArt} />
                  </Animated.View>
                ) : null}
              </View>
            </View>
            {layers.ground ? (
              <SvgXml
                height={layers.ground.height}
                preserveAspectRatio="none"
                style={[styles.ground, { top: layers.ground.top, left: layers.ground.left }]}
                testID="calm-ground"
                width={layers.ground.width}
                xml={groundFrom(fitted.markup, ground.row, GROUND_BLEED / lifted.scale)}
              />
            ) : null}
          </>
        ) : wide ? (
          // Only its sky until the page has its measure, never the picture cut to a wide screen.
          <View style={[StyleSheet.absoluteFill, { backgroundColor: above }]} />
        ) : (
          <>
            <SvgXml
              height="100%"
              preserveAspectRatio="xMidYMax slice"
              width="100%"
              xml={fitted.markup}
            />
            {holidayArt ? (
              <Animated.View style={[StyleSheet.absoluteFill, touchStyle]}>
                <SvgXml
                  height="100%"
                  preserveAspectRatio="xMidYMax slice"
                  width="100%"
                  xml={holidayArt}
                />
              </Animated.View>
            ) : null}
          </>
        )}
      </View>
      {dark ? (
        <>
          <Layer
            id="calm-dim"
            stops={[
              { at: 0, color: "#000000", opacity: DARK_DIM },
              { at: 1, color: "#000000", opacity: DARK_DIM },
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
