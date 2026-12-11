import { memo } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop, SvgXml } from "react-native-svg";
import type { CalmSky } from "../hooks/useCalmSky";
import { SCENE_HEIGHT, SCENE_WIDTH, WORDS_END, dimAt, groundUnderWords } from "../lib/scene";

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
 * down the whole page, only its sky stays, held from where the sentence ends.
 * Decorative.
 */
export const CalmBackdrop = memo(function CalmBackdrop({
  sky,
  isPlain = false,
}: {
  sky: CalmSky;
  isPlain?: boolean;
}) {
  const { art, dim } = sky;
  const sky8 = groundUnderWords(art.top, null);
  const steps = sky8.map((color, step) => ({ at: (WORDS_END * step) / (sky8.length - 1), color }));
  const dims = dim
    ? (isPlain ? [0, WORDS_END, 1] : [0, 1]).map((at) => ({
        at,
        color: dim.color,
        opacity: dimAt(dim, Math.min(at, isPlain ? WORDS_END : 1)),
      }))
    : [];
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    >
      {isPlain ? (
        <Layer id="calm-sky" stops={[...steps, { at: 1, color: sky8[sky8.length - 1] }]} />
      ) : (
        <SvgXml height="100%" preserveAspectRatio="xMidYMax slice" width="100%" xml={art.markup} />
      )}
      {dim ? <Layer id="calm-dim" stops={dims} /> : null}
    </View>
  );
});
