import type { PropsWithChildren } from "react";
import { ThemeScope, useIsDarkMode } from "../providers/ThemeModeProvider";
import { darkSettingsColors, settingsColors } from "../theme/settings-colors";
import { FlatCardsContext } from "./flatCards";

/** Draws a subtree on the settings pages' ground, with cards that cast no shadow. */
export function SettingsGround({ children }: PropsWithChildren) {
  const isDark = useIsDarkMode();
  return (
    <ThemeScope
      colors={isDark ? darkSettingsColors : settingsColors}
      theme={isDark ? "dark" : "light"}
    >
      <FlatCardsContext.Provider value={true}>{children}</FlatCardsContext.Provider>
    </ThemeScope>
  );
}
