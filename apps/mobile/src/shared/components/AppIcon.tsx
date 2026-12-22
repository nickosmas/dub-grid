import { SymbolView } from "expo-symbols";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { appIconSymbol, type AppIconName } from "./app-icons";
import { Text } from "./Text";

const IS_IOS = Platform.OS === "ios";

// A clock then fills about nine tenths of the box, as the app's icons always have.
const IOS_POINT_SCALE = 0.772;
// Material Symbols keep a wider margin inside their box.
const ANDROID_FONT_SCALE = 1.05;

export type AppIconProps = {
  name: AppIconName;
  size: number;
  color: string;
  /** Solid: a selection, a status, or a mark on a colored disc. At rest icons are outlined. */
  filled?: boolean;
  /** Heavier on iOS, for a small mark on a colored disc. */
  strong?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * One of the phone's own icons, by meaning. Decoration to a screen reader:
 * what it stands for is always in words, on the row or the control. Its size
 * never follows the reader's text size.
 */
export function AppIcon({
  name,
  size,
  color,
  filled = false,
  strong = false,
  style,
  testID = `icon-${name}`,
}: AppIconProps) {
  const symbol = appIconSymbol(name);
  const fontSize = size * ANDROID_FONT_SCALE;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.box, { width: size, height: size }, style]}
      testID={testID}
    >
      {IS_IOS ? (
        <SymbolView
          name={filled ? (symbol.iosFilled ?? symbol.ios) : symbol.ios}
          size={size * IOS_POINT_SCALE * symbol.extent}
          tintColor={color}
          weight={strong ? "semibold" : "medium"}
        />
      ) : (
        <Text
          fit="fixed"
          style={{
            color,
            fontFamily: filled ? "MaterialSymbols_400Regular_Filled" : "MaterialSymbols_400Regular",
            fontSize,
            height: fontSize,
            includeFontPadding: false,
            lineHeight: fontSize,
            width: fontSize,
          }}
        >
          {String.fromCodePoint(symbol.codepoint)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // A wide symbol runs past its box rather than shrinking, so rows of icons
  // keep one weight and their centers line up.
  box: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
  },
});
