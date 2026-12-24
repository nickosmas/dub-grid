import { useMemo } from "react";
import { useIsInsideSheet } from "../layout/insideSheet";
import { useIsDarkMode, useMobileColors } from "../providers/ThemeModeProvider";
import { mobileElevation, type MobileColors, type MobileElevation } from "./tokens";

/** The palette for what sits on a sheet's card: its fill, its dividers and a pressed row. */
export function sheetCardColors(mobileColors: MobileColors): MobileColors {
  return {
    ...mobileColors,
    surface: mobileColors.sheetCardBg,
    borderSubtle: mobileColors.sheetCardDivider,
    selectedRowBg: mobileColors.sheetCardPressedBg,
  };
}

/**
 * How a card is drawn where it sits: a white card lifted by its shadow on a
 * page, a flat gray fill in a sheet, where nothing casts a shadow (owner,
 * 2026-12-23).
 */
export function useCardSurface(): { cardColors: MobileColors; cardLift: MobileElevation } {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const insideSheet = useIsInsideSheet();
  return useMemo(
    () => ({
      cardColors: insideSheet ? sheetCardColors(mobileColors) : mobileColors,
      cardLift: mobileElevation(insideSheet ? "flat" : "card", isDark),
    }),
    [insideSheet, isDark, mobileColors],
  );
}
