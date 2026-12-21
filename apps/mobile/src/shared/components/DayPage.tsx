import { useMemo, useState, type PropsWithChildren } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { StatusBar } from "expo-status-bar";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { SvgXml } from "react-native-svg";
import { pickHomeGreeting, type HolidayArt, type HolidayLook } from "@dubgrid/domain";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { moonAge } from "../../features/calm-home/art/moon";
import { isSunDown } from "../../features/calm-home/lib/sun";
import { heroAmbient, type AmbientRect } from "../../features/dashboard/art/hero-ambient";
import { homeHolidayArt } from "../../features/dashboard/art/holiday-art";
import { ThemeScope, useIsDarkMode } from "../providers/ThemeModeProvider";
import {
  DAY_PAGE_BELOW_FORM,
  DAY_PAGE_FALL,
  dayPageFormColors,
  dayPageHeadColors,
  dayPageWash,
} from "../theme/day-page";

export type PhoneDay = {
  look: HolidayLook | null;
  art: HolidayArt | null;
  night: boolean;
  /** The day's drawing, whole, or null on an ordinary day. */
  drawing: string | null;
};

// One of the day's drawings, held for as long as the app is open, so signing
// in and recovery show the same one.
const DRAWING = Math.floor(Math.random() * 1000);

/**
 * Today as Home would wear it, for the pages shown before anyone is signed in.
 * No organization is known there, so the day and the hour are the phone's own.
 */
export function usePhoneDay(): PhoneDay {
  const [day] = useState((): PhoneDay => {
    const now = new Date();
    const hour = now.getHours();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const isoDate = getIsoDateInTimeZone(now, timeZone);
    // Two names on one day give one look here, the same on every screen.
    const { look, art } = pickHomeGreeting({ isoDate, hour, timeZone, random: () => 0 });
    const night = isSunDown(isoDate, hour, timeZone);
    const year = Number(isoDate.slice(0, 4));
    return {
      look,
      art,
      night,
      drawing: art ? homeHolidayArt(art, night, DRAWING, moonAge(now), year) : null,
    };
  });
  return day;
}

/** Words above the form, white on the day's color. */
export function DayPageHead({ children }: PropsWithChildren) {
  const isDark = useIsDarkMode();
  const colors = useMemo(() => dayPageHeadColors(isDark), [isDark]);
  return (
    <ThemeScope colors={colors} theme={isDark ? "dark" : "light"}>
      {children}
    </ThemeScope>
  );
}

/** Fields, buttons and links on the page, in the day's color. */
export function DayPageForm({ look, children }: PropsWithChildren<{ look: HolidayLook | null }>) {
  const isDark = useIsDarkMode();
  const colors = useMemo(() => dayPageFormColors(look, isDark), [look, isDark]);
  return (
    <ThemeScope colors={colors} theme={isDark ? "dark" : "light"}>
      {children}
    </ThemeScope>
  );
}

/** The app's own colors again, for a sheet opened from the form. */
export function AppColors({ children }: PropsWithChildren) {
  return <ThemeScope theme={useIsDarkMode() ? "dark" : "light"}>{children}</ThemeScope>;
}

// What falls is drawn again only when the page changes by more than this, so a
// step to a stage a line taller leaves every piece where it was.
const STEP = 48;
// Room for a pull past either end of the page.
const OVERSCROLL = 400;
const NO_TEXT: readonly AmbientRect[] = [];

/**
 * The page behind signing in, recovery and the first run: Home's own colors
 * from the top to the foot, with what falls or drifts on a holiday the whole
 * way down. It moves with the page when the page scrolls, so the words keep the
 * colors they are read against.
 */
export function DayPageBackdrop({
  day,
  formTop,
  formFoot,
  text = NO_TEXT,
  focus = null,
  scrollY,
}: {
  day: PhoneDay;
  /** Where the form starts and ends, from the top of the screen. */
  formTop: number;
  formFoot: number;
  /** Where words sit on the color, which pieces turn faint behind. */
  text?: readonly AmbientRect[];
  /** The drawing's place, which pieces keep clear of. */
  focus?: AmbientRect | null;
  scrollY?: SharedValue<number>;
}) {
  const isDark = useIsDarkMode();
  const { width, height: windowHeight } = useWindowDimensions();
  const height = Math.max(windowHeight, formTop + DAY_PAGE_BELOW_FORM);
  const { look, art, night } = day;
  const wash = dayPageWash(look, isDark, formTop, height);

  const top = Math.round(formTop / STEP) * STEP;
  const foot = Math.ceil(formFoot / STEP) * STEP;
  const xml = useMemo(
    () =>
      art && look
        ? heroAmbient(art, night, width, height, text, focus, {
            // The light ground turns pale just under the first field.
            from: isDark ? top : top + 60,
            formFoot: foot,
            colors: isDark ? null : DAY_PAGE_FALL[look],
          })
        : null,
    [art, focus, foot, height, isDark, look, night, text, top, width],
  );
  const moving = useAnimatedStyle(() => ({
    transform: [{ translateY: scrollY ? -scrollY.value : 0 }],
  }));

  return (
    <>
      <StatusBar style="light" />
      <Animated.View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={[styles.page, { height }, moving]}
      >
        <View style={[styles.above, { backgroundColor: wash.colors[0] }]} />
        <LinearGradient
          colors={wash.colors as [string, string, ...string[]]}
          locations={wash.locations as [number, number, ...number[]]}
          style={StyleSheet.absoluteFill}
        />
        {xml ? (
          <View style={StyleSheet.absoluteFill}>
            <SvgXml height="100%" width="100%" xml={xml} />
          </View>
        ) : null}
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  page: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  above: {
    position: "absolute",
    top: -OVERSCROLL,
    left: 0,
    right: 0,
    height: OVERSCROLL,
  },
});
