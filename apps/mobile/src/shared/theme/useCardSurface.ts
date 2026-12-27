import { useMemo } from "react";
import type { ViewStyle } from "react-native";
import { useHasFlatCards } from "../layout/flatCards";
import { useIsInsideSheet } from "../layout/insideSheet";
import { useIsDarkMode, useMobileColors } from "../providers/ThemeModeProvider";
import { mobileElevation, mobileSheetCard } from "./tokens";

const FLAT_CARD: ViewStyle = { borderWidth: 0 };

/**
 * How a card's edge is drawn where it sits: its shadow on a page, a gray
 * outline in a sheet, and its fill alone on a settings page. Spread it after
 * the card's own border, which it replaces.
 */
export function useCardSurface(): ViewStyle {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const insideSheet = useIsInsideSheet();
  const flat = useHasFlatCards();
  return useMemo(() => {
    if (insideSheet) return mobileSheetCard(mobileColors);
    return flat ? FLAT_CARD : mobileElevation("card", isDark);
  }, [flat, insideSheet, isDark, mobileColors]);
}
