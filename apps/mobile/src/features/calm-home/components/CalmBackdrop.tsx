import { memo, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop, SvgXml } from "react-native-svg";
import type { HolidayId } from "@dubgrid/domain";
import { calmHolidayArt } from "../../dashboard/art/holiday-art";
import type { CalmSky } from "../hooks/useCalmSky";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { mobileColors, mobileMotion, mobileSpace } from "../../../shared/theme/tokens";
import {
  FOOT_CLEARANCE,
  bottomRowOf,
  liftedFrame,
  roomBand,
  roomDrop,
  useCalmFootTop,
  useCalmOpenTop,
  useCalmTeamTop,
} from "../lib/foot";
import {
  DARK_DIM,
  DARK_SHADE,
  OPEN_SHADE,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  SHADE_END,
  WORDS_END,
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
  isTeam = false,
}: {
  sky: CalmSky;
  isPlain?: boolean;
  /**
   * Team's cards are the page's own: in the light theme the sky ends under the
   * switch and they sit on the page's gray, as on every other Home, rather
   * than white on a deep sky (owner, 2026-12-14).
   */
  isTeam?: boolean;
  /** The holiday whose touch the picture's sky carries, beside a sentence that enjoys it. */
  accent?: HolidayId | null;
  /**
   * Home's own page, which measures where it opens up under the switch: a
   * room's drawing moves down to sit in the middle of that open space rather
   * than behind the words (owner, 2026-12-14).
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
  const footTop = useCalmFootTop();
  const openTop = useCalmOpenTop();
  const teamTop = useCalmTeamTop();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const bottom = footTop == null ? null : footTop - FOOT_CLEARANCE;
  const lifted =
    bottom != null && size != null && bottom < size.height ? liftedFrame(size, bottom) : null;
  const band = centered && typeof art.top === "string" ? roomBand(art.name) : null;
  const drop =
    lifted && band && openTop != null && size && bottom != null
      ? roomDrop(size, bottom, openTop, band)
      : 0;

  const shown = useSharedValue(isPlain ? 0 : 1);
  const fade = d(mobileMotion.duration.base);
  useEffect(() => {
    shown.value = withTiming(isPlain ? 0 : 1, { duration: fade });
  }, [fade, isPlain, shown]);
  // The plain sky fades over the picture rather than the picture fading out:
  // a picture left at no opacity isn't drawn, so it popped in when it came back.
  const plainStyle = useAnimatedStyle(() => ({ opacity: 1 - shown.value }));
  const teamShown = useSharedValue(isTeam ? 1 : 0);
  useEffect(() => {
    teamShown.value = withTiming(isTeam ? 1 : 0, { duration: fade });
  }, [fade, isTeam, teamShown]);
  const groundStyle = useAnimatedStyle(() => ({ opacity: teamShown.value }));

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
        {lifted ? (
          <>
            {drop > 0 && typeof art.top === "string" ? (
              <View style={[styles.wall, { height: drop + 1, backgroundColor: art.top }]} />
            ) : null}
            <View style={[styles.picture, { top: drop, height: lifted.pictureHeight }]}>
              <SvgXml
                height="100%"
                preserveAspectRatio="xMidYMax slice"
                width="100%"
                xml={art.markup}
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
            </View>
            <SvgXml
              height={lifted.groundHeight}
              preserveAspectRatio="none"
              style={[styles.ground, { top: lifted.pictureHeight, left: lifted.left }]}
              testID="calm-ground"
              width={lifted.width}
              xml={bottomRowOf(art.markup)}
            />
          </>
        ) : (
          <>
            <SvgXml
              height="100%"
              preserveAspectRatio="xMidYMax slice"
              width="100%"
              xml={art.markup}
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
      {!dark && teamTop != null ? (
        <Animated.View style={[StyleSheet.absoluteFill, groundStyle]} testID="calm-team-ground">
          <Svg
            height={GROUND_FADE}
            style={[styles.edge, { top: teamTop - GROUND_FADE }]}
            width="100%"
          >
            <Defs>
              <LinearGradient id="calm-page" x1="0" x2="0" y1="0" y2="1">
                <Stop offset={0} stopColor={mobileColors.background} stopOpacity={0} />
                <Stop offset={1} stopColor={mobileColors.background} stopOpacity={1} />
              </LinearGradient>
            </Defs>
            <Rect fill="url(#calm-page)" height="100%" width="100%" />
          </Svg>
          <View
            style={[
              styles.edge,
              { top: teamTop - 1, bottom: 0, backgroundColor: mobileColors.background },
            ]}
          />
        </Animated.View>
      ) : null}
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

/** How far above Team's cards the sky gives way to the page: the gap under the switch. */
const GROUND_FADE = mobileSpace["2xl"];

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
  },
  ground: {
    position: "absolute",
  },
});
