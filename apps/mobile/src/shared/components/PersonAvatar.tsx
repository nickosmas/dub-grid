import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { getAvatarTone } from "../lib/avatar-tone";
import { getNameInitials } from "../lib/name-initials";
import { useIsDarkMode } from "../providers/ThemeModeProvider";
import { mobileAvatarText } from "../theme/tokens";
import { AvatarFill } from "./AvatarFill";
import { Text } from "./Text";

/**
 * One person's face beside their name: every list of staff leads its rows with
 * it (owner, 2026-12-22). Pass their stored color, or they get a different one
 * here than elsewhere. Several overlapped faces are `AvatarStack`.
 */
export function PersonAvatar({
  id,
  name,
  avatarColor,
  size,
  children,
}: {
  id: string;
  name: string;
  avatarColor: number | null | undefined;
  size: number;
  /** A badge on the face's corner. */
  children?: ReactNode;
}) {
  const isDark = useIsDarkMode();
  const tone = getAvatarTone(id, isDark, avatarColor);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.face, { width: size, height: size, borderRadius: size / 2 }]}
    >
      <AvatarFill size={size} tone={tone} />
      <Text fit="fixed" style={[mobileAvatarText(size), { color: tone.textColor }]}>
        {getNameInitials(name)}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  face: { alignItems: "center", justifyContent: "center", flexShrink: 0 },
});
