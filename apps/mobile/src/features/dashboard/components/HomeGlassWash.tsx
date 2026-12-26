import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import type { HolidayLook } from "@dubgrid/domain";
import { useIsDarkMode } from "../../../shared/providers/ThemeModeProvider";
import { homeWash } from "../../../shared/theme/home-wash";

/** Names the wash for `BackdropFade`: one a look. */
export function homeWashId({ look }: { look?: HolidayLook | null }): string {
  return `wash-${look ?? "blue"}`;
}

/**
 * Home's brand-blue top, fading into the page, fixed behind everything like
 * `PageWash`: pass the same element as `pageBackground`, or on the open
 * iPhone Duo as `DuoHomeLayout`'s background behind both panes. On a day
 * worth a word it takes the holiday's colors; its drawing sits in the header
 * (`HomeGlassHeader`), in the open space above the week's arrows.
 */
export function HomeGlassWash({ height, look }: { height: number; look?: HolidayLook | null }) {
  const wash = homeWash(look, useIsDarkMode());
  if (height <= 0) return null;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.wash, { height }]}
    >
      <LinearGradient
        colors={wash.colors as [string, string, ...string[]]}
        end={{ x: 0.5, y: 1 }}
        locations={wash.locations as [number, number, ...number[]]}
        start={{ x: 0.5, y: 0 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wash: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    pointerEvents: "none",
  },
});
