import {
  formatAvatarStackOverflow,
  getAvatarStackGeometry,
  getAvatarTone,
  splitAvatarStack,
} from "@dubgrid/design-tokens";
import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Mask, Rect } from "react-native-svg";
import { useIsDarkMode, useMobileColors } from "../providers/ThemeModeProvider";
import { mobileAvatarText, mobileTypography } from "../theme/tokens";
import { Text } from "./Text";

export type AvatarStackPerson = {
  id: string;
  initials: string;
  avatarColor?: number | null;
};

/**
 * The one way the app draws several people's faces (owner, 2026-12-20): each
 * face tucks over the last, three at most, then the rest as a bold count. On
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
  /** The count's ink, where the ground isn't the page's own. */
  countColor?: string;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const { ring, overlap, countFontSize, countGap } = getAvatarStackGeometry(size);
  const { faces, overflow } = splitAvatarStack(people, total);
  const frame = ground ? size + ring * 2 : size;

  return (
    <View style={styles.row}>
      {faces.map((person, index) => {
        const tone = getAvatarTone(person.id, isDark, person.avatarColor);
        const cut = !ground && index < faces.length - 1;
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
                !cut && { backgroundColor: tone.backgroundColor },
              ]}
            >
              {cut ? (
                <CutCircle color={tone.backgroundColor} gap={ring} overlap={overlap} size={size} />
              ) : null}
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
        <Text
          fit="fixed"
          style={[
            styles.count,
            {
              color: countColor ?? mobileColors.textPrimary,
              fontSize: countFontSize,
              lineHeight: Math.ceil(countFontSize * 1.2),
              marginLeft: countGap,
            },
          ]}
        >
          {formatAvatarStackOverflow(overflow)}
        </Text>
      ) : null}
    </View>
  );
}

/** A face's circle with a bite where the next face sits, plus a ring's gap. */
function CutCircle({
  color,
  size,
  overlap,
  gap,
}: {
  color: string;
  size: number;
  overlap: number;
  gap: number;
}) {
  const id = `face-cut-${useId().replace(/:/g, "")}`;
  const r = size / 2;
  return (
    <Svg height={size} style={StyleSheet.absoluteFill} width={size}>
      <Defs>
        <Mask height={size} id={id} maskUnits="userSpaceOnUse" width={size} x={0} y={0}>
          <Rect fill="#fff" height={size} width={size} />
          <Circle cx={r + size - overlap} cy={r} fill="#000" r={r + gap} />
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
  initialsClip: {
    position: "absolute",
    top: 0,
    left: 0,
    bottom: 0,
    overflow: "hidden",
  },
  count: {
    fontFamily: mobileTypography.fontFamily.semibold,
    letterSpacing: -0.2,
  },
});
