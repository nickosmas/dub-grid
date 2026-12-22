import { useMemo, useState, type PropsWithChildren, type ReactNode } from "react";
import {
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutRectangle,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, RadialGradient, Rect, Stop, SvgXml } from "react-native-svg";
import { pickHomeGreeting, type HolidayArt, type HolidayLook } from "@dubgrid/domain";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { moonAge } from "../../features/calm-home/art/moon";
import { isSunDown } from "../../features/calm-home/lib/sun";
import { heroAmbient, type AmbientRect } from "../../features/dashboard/art/hero-ambient";
import { homeHolidayArt } from "../../features/dashboard/art/holiday-art";
import { useSplitLayout } from "../layout/SplitView";
import { ThemeScope, useIsDarkMode } from "../providers/ThemeModeProvider";
import {
  DAY_PAGE_BELOW_FORM,
  DAY_PAGE_FALL,
  DAY_PAGE_FOLD_GUTTER,
  DAY_PAGE_FORM_GUTTER,
  dayPageFormColors,
  dayPageHeadColors,
  DAY_PAGE_CARD,
  dayPageCardColors,
  dayPagePool,
  dayPagePoolCentre,
  dayPagePoolPale,
  dayPageWash,
  drawnIn,
  type DayPagePool,
} from "../theme/day-page";
import { mobileElevation, mobileRadii, mobileSpace } from "../theme/tokens";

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
  fold = null,
  centred = false,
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
  /** Opened out on an iPhone Duo, where the form's half starts (`useDayPageFold`). */
  fold?: number | null;
  /** Opened out with the words centered across both halves, as in the first run. */
  centred?: boolean;
  scrollY?: SharedValue<number>;
}) {
  const isDark = useIsDarkMode();
  const { width, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const height =
    fold === null ? Math.max(windowHeight, formTop + DAY_PAGE_BELOW_FORM) : windowHeight;
  const { look, art, night } = day;
  const wash = fold === null ? dayPageWash(look, isDark, formTop, height) : null;
  const pool = useMemo(
    () =>
      fold === null
        ? null
        : dayPagePool(
            look,
            isDark,
            fold,
            width,
            height,
            centred ? dayPagePoolCentre(width, height) : undefined,
          ),
    [centred, fold, height, isDark, look, width],
  );

  const top = Math.round(formTop / STEP) * STEP;
  const foot = Math.ceil(formFoot / STEP) * STEP;
  const xml = useMemo(
    () =>
      art && look
        ? heroAmbient(art, night, width, height, text, focus, {
            // The light ground turns pale just under the first field.
            from: fold ?? (isDark ? top : top + 60),
            across: fold !== null,
            pale:
              pool && centred
                ? (x, y) =>
                    Math.hypot((x - pool.cx) / pool.rx, (y - pool.cy) / pool.ry) >
                    dayPagePoolPale(isDark)
                : undefined,
            formFoot: foot,
            colors: isDark ? null : DAY_PAGE_FALL[look],
          })
        : null,
    [art, centred, focus, fold, foot, height, isDark, look, night, pool, text, top, width],
  );
  const moving = useAnimatedStyle(() => ({
    transform: [{ translateY: scrollY ? -scrollY.value : 0 }],
  }));

  return (
    <>
      {/* Opened out, the status bar stands in a column at the side, on the pale
          half unless the Duo is turned the other way up or the color is centered. */}
      <StatusBar style={pool && !centred && !isDark && insets.right > 0 ? "dark" : "light"} />
      <Animated.View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={[styles.page, { height }, moving]}
      >
        {wash ? (
          <>
            <View style={[styles.above, { backgroundColor: wash.colors[0] }]} />
            <LinearGradient
              colors={wash.colors as [string, string, ...string[]]}
              end={{ x: 0.5, y: 1 }}
              locations={wash.locations as [number, number, ...number[]]}
              start={{ x: 0.5, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          </>
        ) : null}
        {pool ? <Pool height={height} pool={pool} width={width} /> : null}
        {xml ? (
          <View style={StyleSheet.absoluteFill}>
            <SvgXml height="100%" width="100%" xml={xml} />
          </View>
        ) : null}
      </Animated.View>
    </>
  );
}

/** The pool behind a page opened out, in opaque stops (react-native-svg drops a stop's alpha). */
function Pool({ pool, width, height }: { pool: DayPagePool; width: number; height: number }) {
  return (
    <Svg height={height} style={StyleSheet.absoluteFill} width={width}>
      <Defs>
        <RadialGradient
          cx={pool.cx}
          cy={pool.cy}
          gradientUnits="userSpaceOnUse"
          id="day-page-pool"
          rx={pool.rx}
          ry={pool.ry}
        >
          {pool.colors.map((color, index) => (
            <Stop key={index} offset={pool.locations[index]} stopColor={color} />
          ))}
        </RadialGradient>
      </Defs>
      <Rect fill="url(#day-page-pool)" height={height} width={width} x={0} y={0} />
    </Svg>
  );
}

/**
 * The form's half of a page opened out, on a card of its own: the app's white
 * page in light, a glass over the color in dark. Its form takes the app's own
 * colors with the day's button and links.
 */
export function DayPageCard({
  look,
  style,
  children,
}: PropsWithChildren<{ look: HolidayLook | null; style?: StyleProp<ViewStyle> }>) {
  const isDark = useIsDarkMode();
  const colors = useMemo(() => dayPageCardColors(look, isDark), [look, isDark]);
  return (
    <View style={[styles.card, isDark ? styles.cardDark : styles.cardLight, style]}>
      <ThemeScope colors={colors} theme={isDark ? "dark" : "light"}>
        {children}
      </ThemeScope>
    </View>
  );
}

/**
 * Where the page splits in two on an iPhone Duo open wide or partly folded:
 * the day's words and drawing left of it, the form or preview right of it, and
 * nothing in the fold. Null on a phone, and on the Duo closed or held tall.
 */
export function useDayPageFold(): number | null {
  const split = useSplitLayout();
  const { width } = useWindowDimensions();
  return split && !split.tall ? Math.round(width / 2) : null;
}

// Under the logo's row, until it is measured.
const SIDE_COPY_TOP = 78;

/** Where the left half's words and drawing sit, for the backdrop's pieces. */
export function useDayPageSideRects(fold: number | null, drawing: string | null) {
  const [parts, setParts] = useState<{ copy?: AmbientRect; drawing?: AmbientRect }>({});
  return useMemo(() => {
    const track = (part: "copy" | "drawing") => (next: LayoutRectangle) =>
      setParts((current) => {
        const was = current[part];
        return was && (["x", "y", "width", "height"] as const).every((k) => was[k] === next[k])
          ? current
          : { ...current, [part]: next };
      });
    return {
      onCopy: track("copy"),
      /** Where the words start, which the other half's first field lines up with. */
      copyTop: (parts.copy?.y ?? SIDE_COPY_TOP) + mobileSpace["2xl"],
      onDrawing: track("drawing"),
      text:
        fold !== null && parts.copy
          ? [{ x: 0, y: 0, width: fold, height: parts.copy.y + parts.copy.height }]
          : NO_TEXT,
      focus: fold !== null && parts.drawing ? drawnIn(parts.drawing, drawing) : null,
    };
  }, [drawing, fold, parts]);
}

/**
 * The left half of a page opened out: the logo's row, the words under it, and
 * the day's drawing filling the rest. It stays still while the form's half
 * scrolls, and the words sit at the top, clear of a raised keyboard.
 */
export function DayPageSide({
  fold,
  drawing,
  top,
  hasKeyboard = false,
  rects,
  brand,
  children,
}: {
  fold: number;
  drawing: string | null;
  /** Room above the logo's row, so it lines up with the camera. */
  top: number;
  /** A keyboard opens over the page, so the drawing ends above it. */
  hasKeyboard?: boolean;
  rects: Pick<ReturnType<typeof useDayPageSideRects>, "onCopy" | "onDrawing">;
  brand?: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const foot = hasKeyboard ? height * KEYBOARD_SHARE : insets.bottom + mobileSpace["3xl"];
  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.side,
        { width: fold, paddingTop: insets.top + top, paddingBottom: foot },
        { paddingLeft: insets.left + SIDE_GUTTER },
      ]}
    >
      {brand}
      <View
        style={styles.sideCopy}
        onLayout={({ nativeEvent: { layout } }) => rects.onCopy(layout)}
      >
        <DayPageHead>{children}</DayPageHead>
      </View>
      {drawing ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          style={styles.sideDrawing}
          onLayout={({ nativeEvent: { layout } }) => rects.onDrawing(layout)}
        >
          <SvgXml height="100%" width="100%" xml={drawing} />
        </View>
      ) : null}
    </View>
  );
}

// What the keyboard and its Passwords bar take of an open Duo's height.
const KEYBOARD_SHARE = 0.41;

// Clear of the open Duo's rounded corner.
const SIDE_GUTTER = mobileSpace["4xl"];

/** The right half's own padding: past the fold, and clear of the side column. */
export function dayPagePanePadding(insets: { right: number }) {
  return { paddingLeft: DAY_PAGE_FORM_GUTTER, paddingRight: insets.right + mobileSpace["2xl"] };
}

const styles = StyleSheet.create({
  card: {
    borderRadius: mobileRadii.card,
    borderCurve: "continuous",
    padding: mobileSpace.lg,
  },
  cardLight: {
    ...mobileElevation("card", false),
    backgroundColor: DAY_PAGE_CARD.light,
  },
  cardDark: {
    backgroundColor: DAY_PAGE_CARD.dark,
  },
  side: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    paddingRight: DAY_PAGE_FOLD_GUTTER,
  },
  sideCopy: {
    gap: mobileSpace.sm,
    paddingTop: mobileSpace["2xl"],
  },
  sideDrawing: {
    flex: 1,
    minHeight: 0,
    marginTop: mobileSpace.lg,
  },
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
