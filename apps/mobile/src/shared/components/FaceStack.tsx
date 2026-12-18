import { getAvatarTone } from "@dubgrid/design-tokens";
import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Mask, Rect } from "react-native-svg";
import { useIsDarkMode, useMobileColors } from "../providers/ThemeModeProvider";
import { mobileAvatarText, mobileText } from "../theme/tokens";
import { Text } from "./Text";

export type Face = {
  id: string;
  initials: string;
  avatarColor?: number | null;
};

// A ring wide enough that a face tucked behind the next one reads apart from it.
const RING = 2;
// On glass the gap is the glass itself, which reads wider than a ring of the
// card's own color, so it is half as wide (owner, 2026-12-17).
const GLASS_GAP = 1;
// Faces sit this share of a face apart, center to center; past this much
// overlap the centered initials ran into the next face's edge.
const SPACING = 32 / 36;

/**
 * The first faces of a group, the first on top. On a solid `ground` each
 * face wears a ring of that color, so where faces overlap the ring reads as a
 * clean cut of the face behind (owner, 2026-12-05, "Overlapping avatars").
 * On glass there is no one color for a ring to match, so each face is cut
 * where the one before it covers it, and the glass shows through the gap
 * (owner, 2026-12-17).
 */
export function FaceStack({
  faces,
  size,
  ground,
  overflowCount = 0,
}: {
  faces: readonly Face[];
  size: number;
  ground?: string;
  overflowCount?: number;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const frame = ground ? size + RING * 2 : size;
  const spacing = Math.round(size * SPACING);
  const overlap = spacing - frame;
  const frameStyle = {
    width: frame,
    height: frame,
    borderRadius: frame / 2,
    padding: ground ? RING : 0,
    backgroundColor: ground,
  };
  const faceStyle = { width: size, height: size, borderRadius: size / 2 };

  return (
    <View style={styles.row}>
      {faces.map((face, index) => {
        const tone = getAvatarTone(face.id, isDark, face.avatarColor);
        return (
          <View
            key={face.id}
            style={[
              frameStyle,
              index > 0 && { marginLeft: overlap },
              { zIndex: faces.length - index },
            ]}
          >
            <View
              style={[
                styles.face,
                faceStyle,
                (ground || index === 0) && { backgroundColor: tone.backgroundColor },
              ]}
            >
              {ground || index === 0 ? null : (
                <CutCircle color={tone.backgroundColor} size={size} spacing={spacing} />
              )}
              <Text fit="fixed" style={[mobileAvatarText(size), { color: tone.textColor }]}>
                {face.initials}
              </Text>
            </View>
          </View>
        );
      })}
      {overflowCount > 0 ? (
        <View style={[frameStyle, faces.length > 0 && { marginLeft: overlap }]}>
          <View
            style={[
              styles.face,
              faceStyle,
              // Outlined, so "+3" reads apart from a pale ground.
              {
                borderWidth: 1,
                borderColor: mobileColors.border,
                backgroundColor: mobileColors.surface,
              },
            ]}
          >
            <Text
              fit="fixed"
              style={[mobileText.bodyStrong, { color: mobileColors.textSecondary }]}
            >
              +{overflowCount}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** A face's circle with a bite where the face in front of it sits, plus a ring's gap. */
function CutCircle({ color, size, spacing }: { color: string; size: number; spacing: number }) {
  const id = `face-cut-${useId().replace(/:/g, "")}`;
  const r = size / 2;
  return (
    <Svg height={size} style={StyleSheet.absoluteFill} width={size}>
      <Defs>
        <Mask height={size} id={id} maskUnits="userSpaceOnUse" width={size} x={0} y={0}>
          <Rect fill="#fff" height={size} width={size} />
          <Circle cx={r - spacing} cy={r} fill="#000" r={r + GLASS_GAP} />
        </Mask>
      </Defs>
      <Circle cx={r} cy={r} fill={color} mask={`url(#${id})`} r={r} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
  },
  face: {
    alignItems: "center",
    justifyContent: "center",
  },
});
