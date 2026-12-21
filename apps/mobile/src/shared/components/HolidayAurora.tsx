import { useState } from "react";
import { pickHomeGreeting } from "@dubgrid/domain";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { useIsDarkMode } from "../providers/ThemeModeProvider";
import { auroraStops } from "../theme/home-wash";
import { GradientBackdrop } from "./GradientBackdrop";

/**
 * The halo behind signing in, recovery and the first run, in the day's colors.
 * No organization is known here, so the day is the phone's own.
 */
export function HolidayAurora() {
  const isDark = useIsDarkMode();
  const [look] = useState(() => {
    const now = new Date();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return pickHomeGreeting({
      isoDate: getIsoDateInTimeZone(now, timeZone),
      hour: now.getHours(),
      timeZone,
      // Two names on one day give one look here, the same on every screen.
      random: () => 0,
    }).look;
  });
  return <GradientBackdrop colors={auroraStops(look, isDark)} height="100%" kind="aurora" />;
}
