import { memo, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop, SvgXml } from "react-native-svg";
import type { HolidayArt } from "@dubgrid/domain";
import { calmHolidayArt } from "../../dashboard/art/holiday-art";
import type { CalmSky } from "../hooks/useCalmSky";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { mobileColors, mobileMotion, mobileSpace } from "../../../shared/theme/tokens";
import {
  FOOT_CLEARANCE,
  SKY_TOP,
  groundFrom,
  groundStart,
  liftedFrame,
  pictureBand,
  pictureDrop,
  skyFloor,
  useCalmMarks,
} from "../lib/foot";
import { calmPicture } from "../lib/picture";
import {
  DARK_DIM,
  DARK_SHADE,
  OPEN_SHADE,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  SHADE_END,
  WORDS_END,
  deepenMarkup,
  groundUnderWords,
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
 * pick it, and each open deals the next. Under the open week, whose words run
 * down the whole page, only its sky stays, held from where the sentence ends;
 * in the dark theme it darkens under the cards, never to black. Over the
 * closed page the picture ends a little above the pill, so the pill never
 * covers what is going on in it, and its own ground runs on under the pill
 * and the tab bar (owner, 2026-12-13). The picture fades as the page turns
 * between the two, rather than going at once. Decorative.
 */
export const CalmBackdrop = memo(function CalmBackdrop({
  sky,
  isPlain = false,
  accent = null,
  centered = false,
}: {
  sky: CalmSky;
  isPlain?: boolean;
  /** The holiday whose touch the picture's sky carries, beside a sentence that enjoys it. */
  accent?: HolidayArt | null;
  /**
   * A page that measures where it opens up under its words: what goes on in
   * the picture, a room's drawing or the sun and what stands under it, moves
   * down to sit in the middle of that open space rather than behind the words
   * (owner, 2026-12-14, every calm page 2026-12-16).
   */
  centered?: boolean;
}) {
  const { art, dark, time } = sky;
  const { d } = useMotionPreference();
  // A room's wall has no sky for fireworks or a sleigh, and they wait for night.
  const holidayArt =
    accent && typeof art.top !== "string"
      ? calmHolidayArt(accent, time === "night", art.warm)
      : null;
  const sky8 = groundUnderWords(art.top, null);
  const steps = sky8.map((color, step) => ({ at: (WORDS_END * step) / (sky8.length - 1), color }));
  const marks = useCalmMarks();
  const footTop = marks.foot.use();
  const openTop = marks.open.use();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const bottom = footTop == null ? null : footTop - FOOT_CLEARANCE;
  const lifted =
    bottom != null && size != null && bottom < size.height ? liftedFrame(size, bottom) : null;
  // Where the open page is too short for the sky and the ground together, the
  // sun or moon comes down to fit rather than sit behind the switch.
  const floor =
    centered && lifted && size && bottom != null && openTop != null && typeof art.top !== "string"
      ? skyFloor(size, bottom, openTop, SKY_TOP[time])
      : null;
  const fitted = useMemo(() => {
    if (floor == null) return art;
    const drawn = calmPicture(sky.scene, sky.season, time, sky.deal, sky.bare, sky.moon, floor);
    return { ...art, markup: deepenMarkup(drawn.markup, drawn.top, dark), focus: drawn.focus };
  }, [art, dark, floor, sky.bare, sky.deal, sky.moon, sky.scene, sky.season, time]);
  const band = centered ? pictureBand(fitted, floor ?? SKY_TOP[time]) : null;
  const drop =
    lifted && band && openTop != null && size && bottom != null
      ? pictureDrop(size, bottom, openTop, band)
      : 0;
  const ground = lifted ? groundStart(lifted, drop, band) : null;
  // What the picture leaves above it as it moves down: its wall, or the top of its sky.
  const above = typeof art.top === "string" ? art.top : art.top[0];

  const shown = useSharedValue(isPlain ? 0 : 1);
  const fade = d(mobileMotion.duration.base);
  useEffect(() => {
    shown.value = withTiming(isPlain ? 0 : 1, { duration: fade });
  }, [fade, isPlain, shown]);
  // The plain sky fades over the picture rather than the picture fading out:
  // a picture left at no opacity isn't drawn, so it popped in when it came back.
  const plainStyle = useAnimatedStyle(() => ({ opacity: 1 - shown.value }));

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID={isPlain ? "calm-sky" : "calm-picture"}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setSize((last) =>
          last?.width === width && last.height === height ? last : { width, height },
        );
      }}
    >
      <View style={StyleSheet.absoluteFill}>
        {lifted && ground ? (
          <>
            {lifted.sceneTop + drop > 0 ? (
              <View
                style={[
                  styles.wall,
                  { height: lifted.sceneTop + drop + 1, backgroundColor: above },
                ]}
              />
            ) : null}
            {/* One point past the ground's start, which covers it, so no seam shows. */}
            <View style={[styles.picture, { height: ground.y + 1 }]}>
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
                <SvgXml height="100%" width="100%" xml={fitted.markup} />
                {holidayArt ? (
                  <SvgXml
                    height="100%"
                    style={StyleSheet.absoluteFill}
                    width="100%"
                    xml={holidayArt}
                  />
                ) : null}
              </View>
            </View>
            {size && ground.y < size.height ? (
              <SvgXml
                height={size.height - ground.y}
                preserveAspectRatio="none"
                style={[styles.ground, { top: ground.y, left: lifted.left }]}
                testID="calm-ground"
                width={lifted.width}
                xml={groundFrom(fitted.markup, ground.row)}
              />
            ) : null}
          </>
        ) : (
          <>
            <SvgXml
              height="100%"
              preserveAspectRatio="xMidYMax slice"
              width="100%"
              xml={fitted.markup}
            />
            {holidayArt ? (
              <SvgXml
                height="100%"
                preserveAspectRatio="xMidYMax slice"
                style={StyleSheet.absoluteFill}
                width="100%"
                xml={holidayArt}
              />
            ) : null}
          </>
        )}
      </View>
      <Animated.View style={[StyleSheet.absoluteFill, plainStyle]}>
        <Layer id="calm-sky" stops={[...steps, { at: 1, color: sky8[sky8.length - 1] }]} />
      </Animated.View>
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
          <Animated.View style={[StyleSheet.absoluteFill, plainStyle]}>
            <Layer
              id="calm-night"
              stops={OPEN_SHADE.stops.map((stop) => ({ ...stop, color: OPEN_SHADE.color }))}
            />
          </Animated.View>
        </>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  edge: {
    position: "absolute",
    left: 0,
    right: 0,
  },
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
