import { StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useIsDarkMode } from "../../../shared/providers/ThemeModeProvider";
import { mobileHomeGlass } from "../../../shared/theme/tokens";

/**
 * Home's brand-blue top on a phone, fading into the page, fixed behind
 * everything like `PageWash`: pass the same element as `pageBackground`.
 * The open iPhone Duo keeps the softer `HomeWash`.
 */
export function HomeGlassWash({ height }: { height: number }) {
  const glass = mobileHomeGlass[useIsDarkMode() ? "dark" : "light"];
  if (height <= 0) return null;

  return (
    <LinearGradient
      accessibilityElementsHidden
      colors={glass.gradient}
      end={{ x: 0.5, y: 1 }}
      importantForAccessibility="no-hide-descendants"
      locations={glass.gradientLocations}
      start={{ x: 0.5, y: 0 }}
      style={[styles.wash, { height }]}
    />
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
