import { useContext, useMemo } from "react";
import { StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import { PreviewGroundContext, type PreviewGround } from "./preview-ground";

const STEPS = 24;
// Gone a little above the foot, so no edge shows there.
const GONE = 0.9;

/** Stops from the preview showing whole to only the page's own colors, `height` points tall. */
export function previewFadeColors(ground: PreviewGround, height: number): string[] {
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS;
    const s = Math.min(1, t / GONE);
    const alpha = s * s * (3 - 2 * s);
    const hex = ground(height * (1 - t));
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
    return `rgba(${r}, ${g}, ${b}, ${Number(alpha.toFixed(3))})`;
  });
}

/** Where a device's foot melts into the page behind it. */
export function PreviewFade({ height, bezel }: { height: number; bezel: number }) {
  const { background } = useMobileColors();
  const ground = useContext(PreviewGroundContext);
  const colors = useMemo(
    () => previewFadeColors(ground ?? (() => background), height),
    [background, ground, height],
  );
  return (
    <LinearGradient
      colors={colors as [string, string, ...string[]]}
      end={{ x: 0.5, y: 1 }}
      start={{ x: 0.5, y: 0 }}
      style={[styles.fade, { left: -bezel, right: -bezel, height }]}
    />
  );
}

const styles = StyleSheet.create({
  fade: {
    position: "absolute",
    bottom: 0,
  },
});
