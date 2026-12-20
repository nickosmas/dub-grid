import type { AvatarTone } from "@dubgrid/design-tokens";
import { useId } from "react";
import { StyleSheet } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Mask, Rect, Stop } from "react-native-svg";

/**
 * A person's avatar color, lighter at the top (owner, 2026-12-20). Put it
 * first inside the round avatar view, with the initials after it. `cut`
 * bites out where the next face of an `AvatarStack` sits, plus a gap.
 */
export function AvatarFill({
  tone,
  size,
  cut,
}: {
  tone: AvatarTone;
  size: number;
  cut?: { overlap: number; gap: number };
}) {
  const id = useId().replace(/:/g, "");
  const r = size / 2;
  return (
    <Svg height={size} pointerEvents="none" style={StyleSheet.absoluteFill} width={size}>
      <Defs>
        <LinearGradient id={`fill-${id}`} x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={tone.gradientTop} />
          <Stop offset="1" stopColor={tone.gradientBottom} />
        </LinearGradient>
        {cut ? (
          <Mask height={size} id={`cut-${id}`} maskUnits="userSpaceOnUse" width={size} x={0} y={0}>
            <Rect fill="#fff" height={size} width={size} />
            <Circle cx={r + size - cut.overlap} cy={r} fill="#000" r={r + cut.gap} />
          </Mask>
        ) : null}
      </Defs>
      <Circle
        cx={r}
        cy={r}
        fill={`url(#fill-${id})`}
        mask={cut ? `url(#cut-${id})` : undefined}
        r={r}
      />
    </Svg>
  );
}
