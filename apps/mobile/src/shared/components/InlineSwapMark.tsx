import { REQUEST_GLYPH_PATHS } from "@dubgrid/design-tokens";
import { View } from "react-native";
import Svg, { G, Path } from "react-native-svg";
import { inlineViewOffset } from "./inline-view-offset";
import { resolveTextScale, useFontScale } from "./text-scale";

/** How far under the baseline the symbol's box ends for it to center on the capitals, in ems. */
const DROP = 0.19;

/**
 * The swap symbol between two names, inside their text and growing with it.
 * Decoration: whatever holds the names says "swaps with" in its label.
 */
export function InlineSwapMark({
  color,
  textStyle,
}: {
  color: string;
  textStyle: { fontSize: number; lineHeight: number };
}) {
  const scale = resolveTextScale(textStyle.fontSize, useFontScale());
  const em = textStyle.fontSize * scale;
  const translateY = em * DROP - inlineViewOffset(textStyle) * scale;
  const size = { width: em * 1.02, height: em * 1.1 };
  return (
    <View testID="inline-swap-mark" style={[size, { transform: [{ translateY }] }]}>
      <Svg {...size} viewBox="6 5.5 12 13">
        <G
          fill="none"
          stroke={color}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {REQUEST_GLYPH_PATHS.arrows.map((d) => (
            <Path key={d} d={d} />
          ))}
        </G>
      </Svg>
    </View>
  );
}
