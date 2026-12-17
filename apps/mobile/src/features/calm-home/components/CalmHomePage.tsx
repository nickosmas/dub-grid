import Ionicons from "@expo/vector-icons/Ionicons";
import type { HolidayId } from "@dubgrid/domain";
import { router, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from "react";
import {
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ChromeButtonGroundProvider,
  ChromeIconButton,
} from "../../../shared/components/ChromeIconButton";
import { NumericBadge } from "../../../shared/components/NumericBadge";
import { useScreenVisibleBottom } from "../../../shared/components/ScreenVisibleBottom";
import {
  getScreenBottomPadding,
  getSideColumnTopOffset,
} from "../../../shared/components/screen-layout";
import { SegmentedControl } from "../../../shared/components/SegmentedControl";
import { Text } from "../../../shared/components/Text";
import { ThemeScope } from "../../../shared/providers/ThemeModeProvider";
import { WashInkFixed } from "../../../shared/layout/WashInk";
import { fadeIn, riseIn } from "../../../shared/motion/entrance";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { useTabBarFollowsScene } from "../../../shared/navigation/scene-tab-bar";
import { useWindowInsets } from "../../../shared/navigation/useHasSideColumn";
import {
  calmFrostColors,
  calmFrostSolidColors,
  calmGlassColors,
  calmGlassSolidColors,
  mobileHomeGlass,
  mobileMotion,
  mobileSpace,
  mobileSpacing,
  mobileTextWeighted,
} from "../../../shared/theme/tokens";
import { HomeGlassWeek, type HomeViewSwitch } from "../../dashboard/components/HomeGlassHeader";
import { formatHomeDateLine } from "../../dashboard/lib/home-glass-header";
import type { CalmSky } from "../hooks/useCalmSky";
import { usePullToFold } from "../hooks/usePullToFold";
import { CALM_DISABLED } from "../lib/calm-disabled";
import type { CalmHome } from "../lib/calm-home";
import { homeMarks, useCalmMarks } from "../lib/foot";
import { sceneTone } from "../lib/scene-tone";
import { foldIntoPill, growFromPill, slideFrom } from "../lib/pill-motion";
import { dealSaid } from "../lib/absence-words";
import { addressHeadline } from "../lib/headline";
import { calmPillWords, isCalmPillWeek } from "../lib/pill-words";
import { CALM_BUTTON, CALM_BUTTON_SOLID } from "../lib/scene";
import { CalmBackdrop } from "./CalmBackdrop";
import { CALM_PILL_HEIGHT, CalmPill } from "./CalmPill";
import { FitLines } from "../../../shared/components/FitLines";

type CalmHeaderProps = {
  firstName: string | null;
  todayDate: string;
  unreadCount: number;
};

type WeekFigure = ComponentProps<typeof HomeGlassWeek>;

/** What the two Homes hand the calm page about its top: shared by the staff and manager Home. */
export type CalmPageChrome<Value extends string> = CalmHeaderProps & {
  viewSwitch?: HomeViewSwitch<Value>;
  /** The week on screen; no steps where the iPhone Duo's side column holds the arrows. */
  week: WeekFigure;
  /** The pill: opens the week holding the next shift (its date), or this week. */
  onOpenWeek: (date: string | null) => void;
  /** Set while the pill's week is open: its chevron folds it back to the calm page. */
  onFold?: () => void;
};

/** The `WashInkProvider` height that keeps section titles white all the way down a deep sky. */
export function calmInkHeight(sky: CalmSky): number {
  return sky.ink.isLight ? Number.MAX_SAFE_INTEGER : 0;
}

/** Home's scroll, which tells a pull on the open week from a page scrolling back up. */
export function keepCalmScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
  homeMarks.scrolled.value = event.nativeEvent.contentOffset.y;
}

/** The calm Home's picture, still behind the page as it scrolls, and gone soft behind a week's cards. */
export function CalmHomeGround({
  sky,
  isPlain = false,
  accent = null,
}: {
  sky: CalmSky;
  /** Team's week, or the opened week, runs down the page, so the picture goes soft. */
  isPlain?: boolean;
  /** The holiday's touch, beside a sentence that enjoys it. */
  accent?: HolidayId | null;
}) {
  return <CalmBackdrop accent={accent} centered isPlain={isPlain} sky={sky} />;
}

/**
 * Home on a phone for a day or week with no work in it: one sentence over a
 * picture of the sky, the week under it as on every Home, and at the foot only
 * the pill naming the next shift, which opens the week holding it (owner,
 * 2026-12-13). `CalmHomeGround` goes behind the `Screen` it sits in.
 *
 * Team on such a day is this same page with the team's week under the switch
 * (owner, 2026-12-11). One page for both, so switching keeps the top in place
 * and the switch's thumb slides rather than the whole top being drawn anew.
 */
export function CalmHomePage<Value extends string>({
  calm,
  sky,
  chrome,
  notices,
  team,
}: {
  calm: CalmHome;
  sky: CalmSky;
  chrome: CalmPageChrome<Value>;
  /** What needs you first: a changed schedule, a swap asked of you. */
  notices: ReactNode;
  /** The team's cards for the week on screen, when Team is chosen. */
  team?: ReactNode;
}) {
  const { minHeight, pull } = useCalmPageHeight();
  const { d } = useMotionPreference();
  const { todayDate, onOpenWeek, week } = chrome;
  const pill: { label: string; detail?: string | null } | null = !isCalmPillWeek(
    week.range,
    todayDate,
  )
    ? null
    : calm.next
      ? calmPillWords(calm.next, todayDate, sky.deal)
      : !calm.isWeekEmpty
        ? { label: "Your week" }
        : null;
  const open = useRef<View>(null);
  const foot = useRef<View>(null);
  const noticesRef = useRef<View>(null);
  const marks = useCalmMarks();
  // Cleared as the page goes, never after the next one has measured itself.
  useLayoutEffect(
    () => () => {
      marks.foot.set(null);
      marks.open.set(null);
      marks.notices.set(null);
    },
    [marks],
  );

  if (team != null) {
    return (
      <View style={[styles.front, { minHeight }]}>
        <CalmHeader calm={calm} chrome={chrome} sky={sky} />
        <Animated.View
          key="team"
          entering={riseIn(d(mobileMotion.duration.base))}
          style={styles.open}
        >
          <WeekRows isLoading={chrome.week.loading ?? false}>
            <CardsOverSky sky={sky}>
              <View style={styles.cards}>{team}</View>
            </CardsOverSky>
          </WeekRows>
        </Animated.View>
      </View>
    );
  }

  return (
    <View style={[styles.front, { minHeight: minHeight + pull, marginBottom: -pull }]}>
      <CalmHeader calm={calm} chrome={chrome} sky={sky} />
      <Animated.View
        key="mine"
        entering={fadeIn(d(mobileMotion.duration.base))}
        style={styles.rest}
      >
        {notices ? (
          <View
            ref={noticesRef}
            onLayout={(event) => {
              // The sections may draw nothing, and then the header alone holds the cover.
              if (event.nativeEvent.layout.height === 0) marks.notices.set(null);
              else measureBottom(noticesRef, marks.notices.set);
            }}
            style={styles.notices}
          >
            <CardsOverSky sky={sky}>{notices}</CardsOverSky>
          </View>
        ) : null}
        {/* Where the page is open: the picture centers what goes on in it here. */}
        <View
          ref={open}
          onLayout={() =>
            open.current?.measureInWindow((_x, y) => marks.open.set(Number.isFinite(y) ? y : null))
          }
          style={styles.foot}
        >
          {/* Held in place without the pill, so the picture ends where it does on this week. */}
          <View
            ref={foot}
            onLayout={() =>
              foot.current?.measureInWindow((_x, y) =>
                marks.foot.set(Number.isFinite(y) ? y : null),
              )
            }
            style={pillStyles.place}
          >
            {pill ? (
              <CalmPill
                {...pill}
                tone={sky.pill}
                onPress={() => {
                  // The opened week grows out of the pill, and folds back into it.
                  marks.pill.set(marks.foot.get());
                  onOpenWeek(calm.next?.date ?? null);
                }}
              />
            ) : null}
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

/** The window coordinate a view ends at, handed to `set`. */
function measureBottom(ref: RefObject<View | null>, set: (bottom: number | null) => void) {
  ref.current?.measureInWindow((_x, y, _width, height) =>
    set(Number.isFinite(y + height) ? y + height : null),
  );
}

/**
 * The week the pill opened, over the calm page's own picture gone soft, its
 * sentence still on top: the usual week's cards under it, and two ways back,
 * a chevron by the bell (owner, 2026-12-14) and pulling the week down from the
 * top (owner, 2026-12-17).
 */
export function CalmOpenWeekPage<Value extends string>({
  calm,
  sky,
  chrome,
  children,
}: {
  calm: CalmHome;
  sky: CalmSky;
  chrome: CalmPageChrome<Value> & { onFold: () => void };
  /** The week's own sections, as the usual Home draws them. */
  children: ReactNode;
}) {
  const { minHeight } = useCalmPageHeight();
  const { d } = useMotionPreference();
  const marks = useCalmMarks();
  const pillTop = marks.pill.get();
  const { gesture, style: pullStyle } = usePullToFold(chrome.onFold);
  useEffect(() => {
    marks.scrolled.value = 0;
  }, [marks]);
  return (
    <GestureDetector gesture={gesture}>
      <View collapsable={false} style={[styles.front, { minHeight }]}>
        <CalmHeader calm={calm} chrome={chrome} sky={sky} />
        <Animated.View
          entering={growFromPill(pillTop, d(mobileMotion.duration.slow))}
          exiting={foldIntoPill(pillTop, d(mobileMotion.duration.base))}
          style={[styles.open, styles.fromTop]}
        >
          <WeekRows isLoading={chrome.week.loading ?? false}>
            <Animated.View style={pullStyle}>
              <CardsOverSky sky={sky}>{children}</CardsOverSky>
            </Animated.View>
          </WeekRows>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const CARD_COLORS = {
  deep: { theme: "dark", glass: calmGlassColors, solid: calmGlassSolidColors },
  pale: { theme: "light", glass: calmFrostColors, solid: calmFrostSolidColors },
} as const;

/**
 * The cards follow the picture, not the app's theme: smoky blue glass over a
 * deep one, frosted white over a pale one, neither with an outline (owner,
 * 2026-12-17).
 */
function CardsOverSky({ sky, children }: { sky: CalmSky; children: ReactNode }) {
  const { theme, glass, solid } = CARD_COLORS[sky.tone];
  return (
    <ThemeScope colors={sky.isSolid ? solid : glass} disabledOpacity={CALM_DISABLED} theme={theme}>
      {children}
    </ThemeScope>
  );
}

/**
 * The height that fills the page down to the tab bar, as `Screen` pads a page
 * that draws its own top, and `pull`: how far the page's foot reaches into the
 * bottom padding so the pill sits just above the tab bar, clear of the
 * picture's subject, without the page scrolling.
 */
export function useCalmPageHeight(): { minHeight: number; pull: number } {
  const insets = useSafeAreaInsets();
  const windowInsets = useWindowInsets();
  const { height: windowHeight } = useWindowDimensions();
  const visibleBottom = useScreenVisibleBottom();
  const topInset = Math.max(insets.top, 8) + getSideColumnTopOffset(windowInsets);
  const footInset = insets.bottom + mobileSpace["2xl"];
  const spare = Math.max(getScreenBottomPadding("tabbed", insets.bottom) - footInset, 0);
  return {
    minHeight: (visibleBottom ?? windowHeight - footInset) - topInset - spare,
    pull: spare + mobileSpace["2xl"] - mobileSpace.md,
  };
}

/** The week's rows, keeping the last week's height while the next one loads so the page holds still. */
function WeekRows({ isLoading, children }: { isLoading: boolean; children: ReactNode }) {
  const [height, setHeight] = useState(0);
  return (
    <View
      style={isLoading ? { minHeight: height } : undefined}
      onLayout={isLoading ? undefined : (event) => setHeight(event.nativeEvent.layout.height)}
    >
      {isLoading ? null : children}
    </View>
  );
}

/**
 * The top, in the order of every Home week: today and the bell, the sentence
 * with its line, the week's name, dates and arrows, then My schedule | Team.
 */
function CalmHeader<Value extends string>({
  calm,
  chrome,
  sky,
}: {
  calm: CalmHome;
  chrome: CalmPageChrome<Value>;
  sky: CalmSky;
}) {
  const focused = useIsFocused();
  const { firstName, todayDate, unreadCount, viewSwitch, week, onFold } = chrome;
  const dealt = dealSaid(calm, sky.deal);
  const { d } = useMotionPreference();
  const marks = useCalmMarks();
  const header = useRef<View>(null);
  const switchRef = useRef<View>(null);
  const lastSwitchTop = marks.switch.get();
  const buttons = sky.isSolid ? CALM_BUTTON_SOLID : CALM_BUTTON;
  useTabBarFollowsScene(focused ? sky.tone : null);
  return (
    <ChromeButtonGroundProvider value={buttons[sky.ink.isLight ? "onDeep" : "onPale"]}>
      <View ref={header} onLayout={() => measureBottom(header, marks.header.set)}>
        {focused ? <StatusBar style={sky.ink.isLight ? "light" : "dark"} /> : null}
        <View style={styles.greetingRow}>
          <View style={styles.greetingCopy}>
            <Text fit="fixed" style={[styles.date, { color: sky.ink.secondary }]}>
              {formatHomeDateLine(todayDate)}
            </Text>
            <FitLines
              accessibilityRole="header"
              allowFontScaling={false}
              maxLines={2}
              style={[styles.headline, { color: sky.ink.primary }]}
            >
              {addressHeadline(dealt.headline, firstName)}
            </FitLines>
            {dealt.line ? (
              <Text style={[styles.line, { color: sky.ink.secondary }]}>{dealt.line}</Text>
            ) : null}
          </View>
          <View style={styles.bell}>
            <ChromeIconButton
              accessibilityLabel="Open alerts"
              badge={
                <NumericBadge
                  count={unreadCount}
                  label={`${unreadCount} new alerts`}
                  max={9}
                  size="sm"
                  style={[styles.badge, { borderColor: sky.ink.primary }]}
                  tone="danger"
                />
              }
              onPress={() => router.push("/alerts")}
              onTint={sky.ink.isLight}
            >
              <Ionicons color={sky.ink.primary} name="notifications" size={19} />
            </ChromeIconButton>
            {onFold ? (
              <ChromeIconButton
                accessibilityLabel="Hide your week"
                onPress={onFold}
                onTint={sky.ink.isLight}
              >
                <Ionicons color={sky.ink.primary} name="chevron-down" size={19} />
              </ChromeIconButton>
            ) : null}
          </View>
        </View>
        <Animated.View entering={fadeIn(d(mobileMotion.duration.base))} style={styles.week}>
          <WashInkFixed ink={sky.ink} tone={sky.ink.isLight ? "blue" : "light"}>
            {onFold ? (
              // Open, the week tells its hours as on every scheduled week.
              <HomeGlassWeek {...week} coverage={null} />
            ) : (
              // Team keeps its coverage figure; My schedule has none to show.
              <HomeGlassWeek {...week} hours={0} shiftCount={0} />
            )}
          </WashInkFixed>
        </Animated.View>
        {viewSwitch && !calm.isUnpublished ? (
          <Animated.View
            ref={switchRef}
            entering={slideFrom(lastSwitchTop, d(mobileMotion.duration.slow))}
            onLayout={() =>
              switchRef.current?.measureInWindow((_x, y) =>
                marks.switch.set(Number.isFinite(y) ? y : null),
              )
            }
            style={styles.viewSwitch}
          >
            <SegmentedControl
              accessibilityLabel="Home view"
              fixedLabels
              options={viewSwitch.options}
              stretch
              track={sceneTone(sky.ink)}
              value={viewSwitch.value}
              onChange={viewSwitch.onChange}
            />
          </Animated.View>
        ) : null}
      </View>
    </ChromeButtonGroundProvider>
  );
}

const pillStyles = StyleSheet.create({
  place: {
    minHeight: CALM_PILL_HEIGHT,
  },
});

const styles = StyleSheet.create({
  front: {
    paddingTop: mobileSpace.sm,
  },
  greetingRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: mobileSpace.lg,
  },
  // Today sits right over the sentence, and the line just under it: their
  // own line heights leave the little room between them.
  greetingCopy: {
    flex: 1,
    minWidth: 0,
  },
  date: mobileHomeGlass.type.date,
  bell: {
    gap: mobileSpace.md,
    marginTop: mobileSpace.lg,
  },
  badge: {
    position: "absolute",
    top: -3,
    right: -3,
    // A ring in the words' color, so the red shows on any sky.
    borderWidth: 1.5,
  },
  headline: mobileHomeGlass.type.headline,
  line: {
    ...mobileTextWeighted("bodyStrong", "regular"),
    marginTop: mobileSpace.xs,
  },
  week: {
    marginTop: mobileSpace.lg,
  },
  viewSwitch: {
    marginTop: mobileSpace.xl,
  },
  notices: {
    gap: mobileSpace.lg,
    marginTop: mobileSpace.lg,
  },
  fromTop: {
    transformOrigin: "top",
  },
  open: {
    gap: mobileSpace["2xl"],
    marginTop: mobileSpace["2xl"],
  },
  cards: {
    gap: mobileSpacing.sectionGap,
  },
  rest: {
    flexGrow: 1,
  },
  foot: {
    flexGrow: 1,
    justifyContent: "flex-end",
    paddingTop: mobileSpace["4xl"],
  },
});
