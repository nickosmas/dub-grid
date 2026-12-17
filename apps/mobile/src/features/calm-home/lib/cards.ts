import { darkMobileColors, mobileColors, type MobileColors } from "../../../shared/theme/tokens";
import type { CalmCardTint } from "./scene";

function alpha(hex: string, opacity: number): string {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

/**
 * The colors the open week's cards draw with over the calm sky: the theme
 * whose words match the tint (dark for white words), with the tint's fill,
 * words and label, and rules and chips in the words' own color.
 */
export function calmCardColors(tint: CalmCardTint): MobileColors {
  const base = tint.lightInk ? darkMobileColors : mobileColors;
  const rule = alpha(tint.primary, 0.16);
  const chip = alpha(tint.primary, 0.12);
  return {
    ...base,
    surface: tint.card,
    sidebarBackground: tint.card,
    cardBorder: "transparent",
    border: rule,
    borderSubtle: rule,
    textPrimary: tint.primary,
    textSecondary: tint.secondary,
    textMuted: tint.secondary,
    textSubtle: tint.secondary,
    ...(tint.lightInk ? { brandLight: tint.label } : { brand: tint.label }),
    surfaceSecondary: chip,
    surfaceMuted: chip,
    controlNeutralBg: chip,
    controlNeutralBorder: rule,
    selectedRowBg: chip,
  };
}
