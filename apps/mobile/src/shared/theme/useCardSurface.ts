import { useMemo } from "react";
import type { ViewStyle } from "react-native";
import { useIsInsideSheet } from "../layout/insideSheet";
import { useIsDarkMode, useMobileColors } from "../providers/ThemeModeProvider";
import { mobileElevation, mobileSheetCard } from "./tokens";

/**
 * How a card's edge is drawn where it sits: its shadow on a page, a gray
 * outline in a sheet. Spread it after the card's own border, which it replaces.
 */
export function useCardSurface(): ViewStyle {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const insideSheet = useIsInsideSheet();
  return useMemo(
    () => (insideSheet ? mobileSheetCard(mobileColors) : mobileElevation("card", isDark)),
    [insideSheet, isDark, mobileColors],
  );
}
