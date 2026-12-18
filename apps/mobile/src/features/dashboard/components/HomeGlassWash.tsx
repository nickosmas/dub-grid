import { StyleSheet, View, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SvgXml } from "react-native-svg";
import type { HolidayArt, HolidayLook } from "@dubgrid/domain";
import { useIsDarkMode } from "../../../shared/providers/ThemeModeProvider";
import { homeWash } from "../../../shared/theme/home-wash";
import { moonAge } from "../../calm-home/art/moon";
import { homeHolidayArt } from "../art/holiday-art";

// The motifs are drawn for a phone's top; an open iPhone Duo's wash spans
// both panes, where they would land under its type.
const ART_MAX_WIDTH = 500;

/**
 * Home's brand-blue top, fading into the page, fixed behind everything like
 * `PageWash`: pass the same element as `pageBackground`, or on the open
 * iPhone Duo as `DuoHomeLayout`'s background behind both panes. On a day
 * worth a word it takes the holiday's colors, and on a phone its drawing.
 */
export function HomeGlassWash({
  height,
  look,
  art,
  night = false,
  pick = 0,
}: {
  height: number;
  look?: HolidayLook | null;
  art?: HolidayArt | null;
  /** The sun is down where the organization is. */
  night?: boolean;
  /** Which of the day's drawings this visit shows. */
  pick?: number;
}) {
  const wash = homeWash(look, useIsDarkMode());
  const { width } = useWindowDimensions();
  if (height <= 0) return null;
  // Tonight's moon: a drawing's moon is drawn in its real phase.
  const drawing =
    art && width <= ART_MAX_WIDTH ? homeHolidayArt(art, night, pick, moonAge(new Date())) : null;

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
      {drawing ? (
        <SvgXml height={(width * 844) / 390} style={styles.art} width={width} xml={drawing} />
      ) : null}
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
  art: {
    position: "absolute",
    top: 0,
    left: 0,
  },
});
