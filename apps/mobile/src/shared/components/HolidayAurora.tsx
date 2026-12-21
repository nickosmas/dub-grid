import { useState } from "react";
import { StyleSheet } from "react-native";
import Animated from "react-native-reanimated";
import { pickHomeGreeting } from "@dubgrid/domain";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { useIsConsentSheetOpen } from "../../features/consent/hooks/useIsConsentSheetOpen";
import { fadeIn, fadeOut } from "../motion/entrance";
import { useMotionPreference } from "../motion/useMotionPreference";
import { useIsDarkMode } from "../providers/ThemeModeProvider";
import { SHADED_HALO_OPACITY, auroraStops } from "../theme/home-wash";
import { mobileMotion } from "../theme/tokens";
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
  const { d } = useMotionPreference();
  const shaded = useIsConsentSheetOpen();
  const colors = auroraStops(look, isDark);
  return (
    <>
      <GradientBackdrop colors={colors} height="100%" kind="aurora" />
      {shaded ? (
        <Animated.View
          entering={fadeIn(d(mobileMotion.duration.base))}
          exiting={fadeOut(d(mobileMotion.duration.base))}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        >
          <GradientBackdrop
            colors={colors}
            height="100%"
            kind="aurora"
            style={{ opacity: SHADED_HALO_OPACITY }}
          />
        </Animated.View>
      ) : null}
    </>
  );
}
