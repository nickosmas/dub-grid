import type { PropsWithChildren } from "react";
import type { HolidayLook } from "@dubgrid/domain";
import { ThemeScope, useIsDarkMode } from "../providers/ThemeModeProvider";
import { homeDayColors } from "../theme/home-colors";

/** Home's own buttons and links in the day's color on a holiday (owner, 2026-12-26). */
export function HomeDayColors({
  look,
  children,
}: PropsWithChildren<{ look: HolidayLook | null | undefined }>) {
  const isDark = useIsDarkMode();
  return (
    <ThemeScope colors={homeDayColors(look, isDark)} theme={isDark ? "dark" : "light"}>
      {children}
    </ThemeScope>
  );
}
