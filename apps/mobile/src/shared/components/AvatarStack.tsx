import {
  formatAvatarStackOverflow,
  getAvatarStackCountFontSize,
  getAvatarStackGeometry,
  getAvatarTone,
  splitAvatarStack,
} from "@dubgrid/design-tokens";
import { StyleSheet, View } from "react-native";
import { useIsDarkMode, useMobileColors } from "../providers/ThemeModeProvider";
import { mobileAvatarText, mobileTypography } from "../theme/tokens";
import { AvatarFill } from "./AvatarFill";
import { Text } from "./Text";

export type AvatarStackPerson = {
  id: string;
  initials: string;
  avatarColor?: number | null;
};

/**
 * The one way the app draws several people's faces (owner, 2026-12-20): each
 * face tucks over the last, three at most, then the rest counted in a last
 * face of their own, tinted with the count's ink. On
 * a solid `ground` a ring of that color parts each face from the one it
 * covers. On glass there is no one color for a ring, so the covered face is
 * cut where the next sits and the glass shows through the gap.
 */
export function AvatarStack({
  people,
  total,
  size,
  ground,
  countColor,
}: {
  people: readonly AvatarStackPerson[];
  /** How many in all, when `people` holds only the first few. */
  total?: number;
  size: number;
  /** The solid fill under the stack; leave it out on glass. */
  ground?: string;
  /** The count's ink, and its face's tint, where the ground isn't the page's own. */
  countColor?: string;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const { ring, overlap } = getAvatarStackGeometry(size);
  const { faces, overflow } = splitAvatarStack(people, total);
  const frame = ground ? size + ring * 2 : size;
  const ink = countColor ?? mobileColors.textPrimary;
  const countFontSize = getAvatarStackCountFontSize(size, overflow);

  return (
    <View style={styles.row}>
      {faces.map((person, index) => {
        const tone = getAvatarTone(person.id, isDark, person.avatarColor);
        const cut = !ground && (index < faces.length - 1 || overflow > 0);
        return (
          <View
            key={person.id}
            style={[
              {
                width: frame,
                height: frame,
                borderRadius: frame / 2,
                padding: ground ? ring : 0,
                backgroundColor: ground,
                zIndex: index + 1,
              },
              // Rings overlap too, so faces sit `overlap` apart either way.
              index > 0 && { marginLeft: -(overlap + (frame - size)) },
            ]}
          >
            <View
              style={[
                styles.face,
                {
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                },
              ]}
            >
              <AvatarFill cut={cut ? { overlap, gap: ring } : undefined} size={size} tone={tone} />
              {/* Centered on the whole face; on glass, clipped where the cut begins. */}
              <View style={[styles.initialsClip, { width: cut ? size - overlap - ring : size }]}>
                <View style={[styles.face, { width: size, height: size }]}>
                  <Text fit="fixed" style={[mobileAvatarText(size), { color: tone.textColor }]}>
                    {person.initials}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        );
      })}
      {overflow > 0 ? (
        <View
          style={[
            styles.face,
            {
              width: frame,
              height: frame,
              borderRadius: frame / 2,
              backgroundColor: ground,
              marginLeft: -(overlap + (frame - size)),
              zIndex: faces.length + 1,
            },
          ]}
        >
          <View
            style={[
              styles.face,
              styles.countFace,
              { width: size, height: size, borderRadius: size / 2 },
            ]}
          >
            <View style={[StyleSheet.absoluteFill, styles.countTint, { backgroundColor: ink }]} />
            <Text
              fit="fixed"
              style={[
                styles.count,
                {
                  color: ink,
                  fontSize: countFontSize,
                  lineHeight: Math.ceil(countFontSize * 1.2),
                },
              ]}
            >
              {formatAvatarStackOverflow(overflow)}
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
  initialsClip: {
    position: "absolute",
    top: 0,
    left: 0,
    bottom: 0,
    overflow: "hidden",
  },
  countFace: {
    overflow: "hidden",
  },
  countTint: {
    opacity: 0.14,
  },
  count: {
    fontFamily: mobileTypography.fontFamily.semibold,
    letterSpacing: -0.3,
    textAlign: "center",
  },
});
