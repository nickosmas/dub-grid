import { View } from "react-native";
import Svg, { Circle, G, Path } from "react-native-svg";
import { REQUEST_GLYPH_PATHS } from "@dubgrid/design-tokens";
import type { ShiftRequestMark } from "@dubgrid/domain";
import { requestToneFill } from "./RequestStatusBanner";

const RING = 2;

/**
 * What a request asks for, or did, on the corner of its asker's face: the
 * request's own symbol, colored only once it changed a shift. A ring of the
 * ground it sits on parts it from the face.
 */
export function RequestMarkBadge({
  mark,
  faceSize,
  ground,
}: {
  mark: ShiftRequestMark;
  faceSize: number;
  ground: string;
}) {
  const size = Math.round(faceSize / 2);
  const outer = size + RING * 2;
  return (
    <View
      testID={`request-mark-${mark.glyph}-${mark.tone}`}
      pointerEvents="none"
      style={{
        position: "absolute",
        right: -4 - RING,
        bottom: -4 - RING,
        width: outer,
        height: outer,
        borderRadius: outer / 2,
        backgroundColor: ground,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle cx={12} cy={12} r={12} fill={requestToneFill(mark.tone)} />
        <G
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {REQUEST_GLYPH_PATHS[mark.glyph].map((d) => (
            <Path key={d} d={d} />
          ))}
        </G>
      </Svg>
    </View>
  );
}
