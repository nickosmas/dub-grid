import { memo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop, SvgXml } from "react-native-svg";
import type { HolidayId } from "@dubgrid/domain";
import { calmHolidayArt } from "../../dashboard/art/holiday-art";
import type { CalmSky } from "../hooks/useCalmSky";
import { FOOT_CLEARANCE, bottomRowOf, liftedFrame, useCalmFootTop } from "../lib/foot";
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
 * and the tab bar (owner, 2026-12-13). Decorative.
 */
export const CalmBackdrop = memo(function CalmBackdrop({
  sky,
  isPlain = false,
  accent = null,
}: {
  sky: CalmSky;
  isPlain?: boolean;
  /** The holiday whose touch the picture's sky carries, beside a sentence that enjoys it. */
  accent?: HolidayId | null;
}) {
  const { art, dark, time } = sky;
  // A room's wall has no sky for fireworks or a sleigh, and they wait for night.
  const holidayArt =
    accent && !isPlain && typeof art.top !== "string"
      ? calmHolidayArt(accent, time === "night", art.warm)
      : null;
  const sky8 = groundUnderWords(art.top, null);
  const steps = sky8.map((color, step) => ({ at: (WORDS_END * step) / (sky8.length - 1), color }));
  const footTop = useCalmFootTop();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const lifted =
    !isPlain && footTop != null && size != null && footTop - FOOT_CLEARANCE < size.height
      ? liftedFrame(size, footTop - FOOT_CLEARANCE)
      : null;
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
      {isPlain ? (
        <Layer id="calm-sky" stops={[...steps, { at: 1, color: sky8[sky8.length - 1] }]} />
      ) : lifted ? (
        <>
          <View style={[styles.picture, { height: lifted.pictureHeight }]}>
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
        <SvgXml height="100%" preserveAspectRatio="xMidYMax slice" width="100%" xml={art.markup} />
      )}
      {holidayArt && !lifted ? (
        <SvgXml
          height="100%"
          preserveAspectRatio="xMidYMax slice"
          style={StyleSheet.absoluteFill}
          width="100%"
          xml={holidayArt}
        />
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
          {isPlain ? (
            <Layer
              id="calm-night"
              stops={OPEN_SHADE.stops.map((stop) => ({ ...stop, color: OPEN_SHADE.color }))}
            />
          ) : null}
        </>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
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
