import { memo, useEffect, useMemo, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop, SvgXml } from "react-native-svg";
import type { HolidayId } from "@dubgrid/domain";
import { calmHolidayArt } from "../../dashboard/art/holiday-art";
import type { CalmSky } from "../hooks/useCalmSky";
import { useSoftPicture } from "../hooks/useSoftPicture";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { fadeIn } from "../../../shared/motion/entrance";
import { mobileMotion } from "../../../shared/theme/tokens";
import {
  FOOT_CLEARANCE,
  bottomRowOf,
  liftedFrame,
  pictureBand,
  pictureDrop,
  useCalmMarks,
} from "../lib/foot";
import {
  DARK_DIM,
  DARK_SHADE,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  SHADE_END,
  WORDS_END,
} from "../lib/scene";
import { wordsCover, type CoverStop } from "../lib/scene-tone";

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

/** A cover's stops as a gradient down the page. */
const coverStops = (cover: readonly CoverStop[], height: number) =>
  cover
    .map(({ y, color, opacity }) => ({ at: y / height, color, opacity }))
    .filter(({ at }) => at <= 1);

type Place = Record<"foot" | "open" | "header" | "notices", number | null>;
const UNMEASURED: Place = { foot: null, open: null, header: null, notices: null };

/**
 * The picture behind the calm Home: the kind of day, the season and the hour
 * pick it, and each open deals the next. Behind the header lies the picture's
 * own sky or wall, with nothing drifting through the words. Under the open
 * week and Team's, the same picture goes soft in the same place, settled just
 * enough for everything on it to read (owner, 2026-12-17). Over the
 * closed page the picture ends a little above the pill, so the pill never
 * covers what is going on in it, and its own ground runs on under the pill
 * and the tab bar (owner, 2026-12-13). It softens and sharpens with the
 * page's own turn between the two, under the finger when the week is pulled down.
 * Decorative.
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
  accent?: HolidayId | null;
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
  const marks = useCalmMarks();
  const { turn } = marks;
  // Behind cards the picture stays as the calm page left it, whose taller top
  // would otherwise cover more of it at once, before it has gone soft.
  const [kept, setKept] = useState(UNMEASURED);
  const foot = marks.foot.use();
  const open = marks.open.use();
  const header = marks.header.use();
  const notices = marks.notices.use();
  useEffect(() => {
    if (!isPlain && foot != null && open != null) setKept({ foot, open, header, notices });
  }, [foot, header, isPlain, notices, open]);
  const at = isPlain && kept.foot != null ? kept : { foot, open, header, notices };
  const { foot: footTop, open: openTop, header: headerEnd, notices: noticesEnd } = at;
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const bottom = footTop == null ? null : footTop - FOOT_CLEARANCE;
  const lifted =
    bottom != null && size != null && bottom < size.height ? liftedFrame(size, bottom) : null;
  // A fraction of a point is dropped, which left a strip of bare page at the edge.
  const groundWidth = lifted ? Math.ceil(lifted.width) + 1 : 0;
  const band = centered ? pictureBand(art) : null;
  const drop =
    lifted && band && openTop != null && size && bottom != null
      ? pictureDrop(size, bottom, openTop, band)
      : 0;
  // What the picture leaves above it as it moves down: its wall, or the top of its sky.
  const above = typeof art.top === "string" ? art.top : art.top[0];

  const place = useMemo(
    () => (size ? { size, bottom: lifted ? bottom! : size.height, drop } : null),
    [bottom, drop, lifted, size],
  );
  const soft = useSoftPicture(sky, holidayArt, place, isPlain);
  const covers = useMemo(() => {
    if (!place) return null;
    const { height } = place.size;
    const words = Math.max(headerEnd ?? openTop ?? height * WORDS_END, noticesEnd ?? 0);
    const cover = (ends: Parameters<typeof wordsCover>[4]) =>
      coverStops(wordsCover(art.top, dark, sky.tone, place, ends), height);
    return {
      words: cover({
        words,
        open: Math.max(openTop ?? 0, words),
        under: noticesEnd == null ? "words" : "cards",
      }),
      page: cover({ words: height, open: height, under: "cards" }),
    };
  }, [art.top, dark, headerEnd, noticesEnd, openTop, place, sky.tone]);

  // The soft copy fades over the picture rather than the picture fading out:
  // a picture left at no opacity isn't drawn, so it popped in when it came back.
  const softStyle = useAnimatedStyle(() => ({
    opacity: turn.value,
  }));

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
            {lifted.sceneTop + drop > 0 ? (
              <View
                style={[
                  styles.wall,
                  { height: lifted.sceneTop + drop + 1, backgroundColor: above },
                ]}
              />
            ) : null}
            <View style={[styles.picture, { height: lifted.pictureHeight }]}>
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
                <SvgXml height="100%" width="100%" xml={art.markup} />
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
            <SvgXml
              height={lifted.groundHeight}
              preserveAspectRatio="none"
              style={[styles.ground, { top: lifted.pictureHeight, left: lifted.left }]}
              testID="calm-ground"
              width={groundWidth}
              xml={bottomRowOf(
                art.markup,
                SCENE_HEIGHT - 1 - drop / lifted.scale,
                groundWidth / lifted.scale,
              )}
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
      {covers ? <Layer id="calm-words" stops={covers.words} /> : null}
      <Animated.View style={[StyleSheet.absoluteFill, softStyle]}>
        {/* The plain sky, settled the same, until the soft copy is painted. */}
        {covers ? <Layer id="calm-sky" stops={covers.page} /> : null}
        {soft ? (
          // Painted late, it comes in over the plain sky rather than popping.
          <Animated.View
            entering={fadeIn(d(mobileMotion.duration.base))}
            style={StyleSheet.absoluteFill}
          >
            <Image
              fadeDuration={0}
              resizeMode="stretch"
              source={{ uri: soft }}
              style={styles.soft}
              testID="calm-soft"
            />
          </Animated.View>
        ) : null}
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  soft: {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: "100%",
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
