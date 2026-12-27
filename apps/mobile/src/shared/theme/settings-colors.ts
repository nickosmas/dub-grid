import { setRaised } from "./raised-colors";
import {
  darkMobileColors,
  mobileColors,
  raisedDarkMobileColors,
  type MobileColors,
} from "./tokens";

/**
 * Profile and its settings pages (owner, 2026-12-27): a soft gray page under
 * white cards, or black under cards a step lighter than elsewhere, so the
 * fills alone part them and no card casts a shadow.
 */
export const settingsColors: MobileColors = {
  ...mobileColors,
  background: "#F2F2F4",
  borderSubtle: "#E0E0E5",
};

export const darkSettingsColors: MobileColors = {
  ...darkMobileColors,
  surface: "#1C1C1F",
  // What sits on the lighter card steps up with it, as it does in a sheet.
  surfaceSecondary: "#2E2E33",
  surfaceMuted: "#2E2E33",
  inputBackground: "#2E2E33",
  controlNeutralBg: "#2E2E33",
  controlNeutralBorder: "#3E3E44",
  selectedRowBg: "#2E2E33",
  skeletonBase: "#36363C",
  border: "#404046",
  borderSubtle: "#333338",
  textMuted: "#B0B0B8",
  textSubtle: "#A0A0A9",
  placeholderText: "#A0A0A9",
  brandSoft: "#213A66",
  brandText: "#5FA6FF",
  brandBorder: "#2A4A82",
  controlSecondaryBg: "#213A66",
  controlSecondaryFg: "#9CC3FF",
  successSoft: "#1B4A2D",
  successBorder: "#225A37",
  warningSoft: "#46360D",
  warningBorder: "#574511",
  dangerSoft: "#5E2727",
  dangerBorder: "#733131",
  inputBackgroundError: "#5E2727",
  dangerText: "#FF9A9A",
};

// A sheet over a settings page is the same sheet as anywhere else.
setRaised(settingsColors, mobileColors);
setRaised(darkSettingsColors, raisedDarkMobileColors);
