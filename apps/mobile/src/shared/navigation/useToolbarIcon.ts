import { useEffect, useState } from "react";
import { Platform, type ImageSourcePropType } from "react-native";
import { renderToImageAsync } from "expo-font";
import type { SFSymbol } from "expo-symbols";
import { APP_ICONS, type AppIconName } from "../components/app-icons";
import { useMobileColors } from "../providers/ThemeModeProvider";

/** Material's own size for an icon in a toolbar. */
const TOOLBAR_ICON_SIZE = 24;

/**
 * The icon for a native header button: an SF Symbol on iOS, and on Android a
 * Material Symbol drawn to an image, since Android's toolbar takes an image
 * source rather than a symbol name. Undefined until the Android image exists.
 */
export function useToolbarIcon(name: AppIconName): SFSymbol | ImageSourcePropType | undefined {
  const mobileColors = useMobileColors();
  const [androidSource, setAndroidSource] = useState<ImageSourcePropType | undefined>();

  useEffect(() => {
    if (Platform.OS !== "android") return;
    let cancelled = false;
    void renderToImageAsync(String.fromCodePoint(APP_ICONS[name].codepoint), {
      color: mobileColors.textPrimary,
      fontFamily: "MaterialSymbols_400Regular",
      lineHeight: TOOLBAR_ICON_SIZE,
      size: TOOLBAR_ICON_SIZE,
    }).then((source) => {
      if (!cancelled) setAndroidSource(source);
    });
    return () => {
      cancelled = true;
    };
  }, [name, mobileColors.textPrimary]);

  return Platform.OS === "android" ? androidSource : APP_ICONS[name].ios;
}
