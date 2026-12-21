import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, Mask, Path, Rect } from "react-native-svg";
import {
  BRAND_SYMBOL_COLORS,
  BRAND_SYMBOL_INK,
  brandSymbolGap,
  getBrandSymbolLockupLayout,
  getBrandSymbolPaths,
  type BrandSymbolTone,
} from "@dubgrid/design-tokens";
import { useIsDarkMode } from "../providers/ThemeModeProvider";
import { DubGridWordmark } from "./DubGridWordmark";

const ASPECT = BRAND_SYMBOL_INK.width / BRAND_SYMBOL_INK.height;
const VIEW_BOX = `0 0 ${BRAND_SYMBOL_INK.width} ${BRAND_SYMBOL_INK.height}`;
const MASK_REGION = {
  x: -10,
  y: -10,
  width: BRAND_SYMBOL_INK.width + 20,
  height: BRAND_SYMBOL_INK.height + 20,
};

export function useBrandMarkColors(): Record<BrandSymbolTone, string> {
  return useIsDarkMode() ? BRAND_SYMBOL_COLORS.dark : BRAND_SYMBOL_COLORS.light;
}

/**
 * The three-card symbol, cropped to its ink, `height` tall. Drawn as shapes
 * with fills of their own, never as tinted images: iOS turns a tinted image
 * gray while a sheet is up, which is how the privacy sheet took the blue out
 * of the logo behind it (owner, 2026-12-21).
 */
export function BrandSymbol({
  height,
  style,
  tones,
}: {
  height: number;
  style?: StyleProp<ViewStyle>;
  /** In place of the theme's blues, where the symbol sits on a color. */
  tones?: Record<BrandSymbolTone, string>;
}) {
  const themeColors = useBrandMarkColors();
  const colors = tones ?? themeColors;
  const cards = getBrandSymbolPaths(brandSymbolGap(height));
  return (
    <View
      accessibilityIgnoresInvertColors
      accessibilityLabel="DubGrid logo"
      accessibilityRole="image"
      style={[{ width: height * ASPECT, height }, style]}
    >
      <Svg height={height} viewBox={VIEW_BOX} width={height * ASPECT}>
        <Defs>
          {cards.map((card, index) =>
            card.cut.length > 0 ? (
              <Mask id={`gap${index}`} key={index} maskUnits="userSpaceOnUse" {...MASK_REGION}>
                <Rect {...MASK_REGION} fill="#FFFFFF" />
                {card.cut.map((cut) => (
                  <Path d={cut} fill="#000000" key={cut} />
                ))}
              </Mask>
            ) : null,
          )}
        </Defs>
        {cards.map((card, index) => (
          <Path
            d={card.path}
            fill={colors[card.tone]}
            key={index}
            mask={card.cut.length > 0 ? `url(#gap${index})` : undefined}
          />
        ))}
      </Svg>
    </View>
  );
}

/**
 * How far the lockup's optical center (the middle of the word's lowercase
 * height, where the symbol is centered) sits below the center of its text
 * box, as a share of the font size. Measured on iOS: 2.8 at 30.
 */
const LOCKUP_OPTICAL_DROP_EM = 0.093;

/** Where the lockup's optical center falls, given its box's center. */
export function getLockupOpticalCenter(boxCenter: number, fontSize: number): number {
  return boxCenter + LOCKUP_OPTICAL_DROP_EM * fontSize;
}

/**
 * Symbol and wordmark on one line, the word's optical center level with the
 * visible middle of the symbol's center card.
 */
export function DubGridLockup({
  fontSize = 20,
  color,
  tones,
}: {
  fontSize?: number;
  color?: string;
  tones?: Record<BrandSymbolTone, string>;
}) {
  const layout = getBrandSymbolLockupLayout(fontSize);
  return (
    <View style={styles.row}>
      {/* Baseline alignment sits the symbol's bottom on the text baseline; the
          translate drops it to where its center meets the word's. */}
      <BrandSymbol
        height={layout.height}
        tones={tones}
        style={{
          marginRight: layout.marginRight,
          transform: [{ translateY: layout.belowBaseline }],
        }}
      />
      <DubGridWordmark fontSize={fontSize} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "baseline",
  },
});
