import { getAvatarTone } from "@dubgrid/design-tokens";
import { StyleSheet, View } from "react-native";
import { useIsDarkMode, useMobileColors } from "../providers/ThemeModeProvider";
import { mobileAvatarText, mobileSpace, mobileText } from "../theme/tokens";
import { Text } from "./Text";

export type Face = {
  id: string;
  initials: string;
  avatarColor?: number | null;
};

// A ring wide enough that a face tucked behind the next one reads apart from it.
const RING = 2;
// Faces sit this share of a face apart, center to center; past this much
// overlap the centered initials ran into the next face's edge.
const SPACING = 32 / 36;

/**
 * The first faces of a group, the first on top. On a solid `ground` each
 * face wears a ring of that color, so where faces overlap the ring reads as a
 * clean cut of the face behind (owner, 2026-12-05, "Overlapping avatars").
 * On glass there is no one color for a ring to match, so faces stand apart
 * with no ring (owner, 2026-12-17).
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
  const overlap = ground ? Math.round(size * SPACING) - frame : mobileSpace.xs;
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
            <View style={[styles.face, faceStyle, { backgroundColor: tone.backgroundColor }]}>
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
