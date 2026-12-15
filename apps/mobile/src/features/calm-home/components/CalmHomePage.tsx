import Ionicons from "@expo/vector-icons/Ionicons";
import type { HolidayId } from "@dubgrid/domain";
import { router, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ChromeButtonGroundProvider,
  ChromeIconButton,
} from "../../../shared/components/ChromeIconButton";
import { NumericBadge } from "../../../shared/components/NumericBadge";
import { Pressable } from "../../../shared/components/Pressable";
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
import { useWindowInsets } from "../../../shared/navigation/useHasSideColumn";
import {
  mobileHomeGlass,
  mobileMotion,
  mobileRadii,
  mobileSpace,
  mobileSpacing,
  mobileText,
  mobileTextWeighted,
} from "../../../shared/theme/tokens";
import { HomeGlassWeek, type HomeViewSwitch } from "../../dashboard/components/HomeGlassHeader";
import { formatHomeDateLine } from "../../dashboard/lib/home-glass-header";
import type { CalmSky } from "../hooks/useCalmSky";
import type { CalmHome } from "../lib/calm-home";
import { setCalmFootTop, setCalmOpenTop, setCalmTeamTop } from "../lib/foot";
import { dealSaid } from "../lib/absence-words";
import { addressHeadline } from "../lib/headline";
import { calmPillWords, isCalmPillWeek } from "../lib/pill-words";
import { CALM_BUTTON, type CalmPillTone } from "../lib/scene";
import { CalmBackdrop } from "./CalmBackdrop";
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

/**
 * Team's `WashInkProvider` height and turn: in the light theme its section
 * titles turn dark where its cards meet the page's own ground.
 */
export function calmTeamInk(
  sky: CalmSky,
  teamTop: number | null,
): { height: number; turn?: number } {
  if (!sky.ink.isLight) return { height: 0 };
  return teamTop != null && sky.dark == null
    ? { height: teamTop, turn: 1 }
    : { height: Number.MAX_SAFE_INTEGER };
}

/** The calm Home's picture, still behind the page as it scrolls, and just its sky behind a week's cards. */
export function CalmHomeGround({
  sky,
  isPlain = false,
  isTeam = false,
  accent = null,
}: {
  sky: CalmSky;
  /** Team's cards sit on the page's own ground under the switch. */
  isTeam?: boolean;
  /** Team's week, or the opened week, runs down the page, so only the sky stays. */
  isPlain?: boolean;
  /** The holiday's touch, beside a sentence that enjoys it. */
  accent?: HolidayId | null;
}) {
  return <CalmBackdrop accent={accent} centered isPlain={isPlain} isTeam={isTeam} sky={sky} />;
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
  const switchFoot = useRef<View>(null);
  useEffect(
    () => () => {
      setCalmFootTop(null);
      setCalmOpenTop(null);
      setCalmTeamTop(null);
    },
    [],
  );

  if (team != null) {
    return (
      <View style={[styles.front, { minHeight }]}>
        <CalmHeader calm={calm} chrome={chrome} sky={sky} />
        <View
          ref={switchFoot}
          collapsable={false}
          onLayout={() =>
            switchFoot.current?.measureInWindow((_x, y) => setCalmTeamTop(y + mobileSpace["2xl"]))
          }
        />
        <Animated.View
          key="team"
          entering={riseIn(d(mobileMotion.duration.base))}
          style={styles.open}
        >
          <WeekRows isLoading={chrome.week.loading ?? false}>
            <View style={styles.cards}>{team}</View>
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
        {notices ? <View style={styles.notices}>{notices}</View> : null}
        {/* Where the page is open: the picture centers what goes on in it here. */}
        <View
          ref={open}
          onLayout={() =>
            open.current?.measureInWindow((_x, y) => setCalmOpenTop(Number.isFinite(y) ? y : null))
          }
          style={styles.foot}
        >
          {/* Held in place without the pill, so the picture ends where it does on this week. */}
          <View
            ref={foot}
            onLayout={() =>
              foot.current?.measureInWindow((_x, y) =>
                setCalmFootTop(Number.isFinite(y) ? y : null),
              )
            }
            style={pillStyles.place}
          >
            {pill ? (
              <CalmPill
                {...pill}
                tone={sky.pill}
                onPress={() => onOpenWeek(calm.next?.date ?? null)}
              />
            ) : null}
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

/**
 * The week the pill opened, over the calm page's sky with its sentence still
 * on top: the usual week's cards under it, darkened under them in the dark
 * theme but never to black, and a chevron by the bell that folds it back
 * (owner, 2026-12-14).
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
  return (
    <View style={[styles.front, { minHeight }]}>
      <CalmHeader calm={calm} chrome={chrome} sky={sky} />
      <Animated.View entering={riseIn(d(mobileMotion.duration.base))} style={styles.open}>
        <WeekRows isLoading={chrome.week.loading ?? false}>
          <CardsOverSky sky={sky}>{children}</CardsOverSky>
        </WeekRows>
      </Animated.View>
    </View>
  );
}

/**
 * Over a deep sky (light words on it) the cards take the dark theme's
 * surfaces, so a white card never glares against the night or a deep blue;
 * a pale sky keeps them as the app's theme draws them (owner, 2026-12-14).
 */
function CardsOverSky({ sky, children }: { sky: CalmSky; children: ReactNode }) {
  return sky.ink.isLight ? <ThemeScope theme="dark">{children}</ThemeScope> : <>{children}</>;
}

/**
 * The height that fills the page down to the tab bar, as `Screen` pads a page
 * that draws its own top, and `pull`: how far the page's foot reaches into the
 * bottom padding so the pill sits just above the tab bar, clear of the
 * picture's subject, without the page scrolling.
 */
function useCalmPageHeight(): { minHeight: number; pull: number } {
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
  return (
    <ChromeButtonGroundProvider value={CALM_BUTTON[sky.ink.isLight ? "onDeep" : "onPale"]}>
      <View>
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
                  style={styles.badge}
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
        <View style={styles.week}>
          <WashInkFixed tone={sky.ink.isLight ? "blue" : "light"}>
            {onFold ? (
              // Open, the week tells its hours as on every scheduled week.
              <HomeGlassWeek {...week} coverage={null} />
            ) : (
              // Team keeps its coverage figure; My schedule has none to show.
              <HomeGlassWeek {...week} hours={0} shiftCount={0} />
            )}
          </WashInkFixed>
        </View>
        {viewSwitch && !calm.isUnpublished ? (
          <View style={styles.viewSwitch}>
            <SegmentedControl
              accessibilityLabel="Home view"
              fixedLabels
              options={viewSwitch.options}
              stretch
              track={sky.ink.isLight ? "tint" : "pale"}
              value={viewSwitch.value}
              onChange={viewSwitch.onChange}
            />
          </View>
        ) : null}
      </View>
    </ChromeButtonGroundProvider>
  );
}

// Fixed for the app's run: the glass APIs are a property of the OS version.
const HAS_LIQUID_GLASS = isLiquidGlassAvailable();

/**
 * The next shift, at the foot: see-through like the round buttons, Liquid
 * Glass over their frost where the OS has it, in the ink the ground under it
 * reads with (owner, 2026-12-13).
 */
function CalmPill({
  label,
  detail,
  tone,
  onPress,
}: {
  label: string;
  detail?: string | null;
  tone: CalmPillTone;
  onPress: () => void;
}) {
  const content = (
    <>
      <Text fit="compact" style={[pillStyles.label, { color: tone.primary }]}>
        {label}
      </Text>
      {detail ? (
        <Text fit="compact" style={[pillStyles.detail, { color: tone.secondary }]}>
          {detail}
        </Text>
      ) : null}
      <View style={pillStyles.space} />
      <Ionicons color={tone.secondary} name="chevron-forward" size={18} />
    </>
  );
  return (
    <Pressable
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        pillStyles.pill,
        { backgroundColor: tone.fill, borderColor: tone.edge },
        pressed && pillStyles.pillPressed,
      ]}
    >
      {HAS_LIQUID_GLASS ? (
        <GlassView
          // A new scheme is a new glass: the view doesn't redraw for a changed one.
          key={tone.isLight ? "dark" : "light"}
          colorScheme={tone.isLight ? "dark" : "light"}
          glassEffectStyle="regular"
          isInteractive
          style={[pillStyles.row, pillStyles.glass]}
        >
          {content}
        </GlassView>
      ) : (
        <View style={[pillStyles.row, pillStyles.plain]}>{content}</View>
      )}
    </Pressable>
  );
}

const PILL_HEIGHT = 48;

const pillStyles = StyleSheet.create({
  place: {
    minHeight: PILL_HEIGHT,
  },
  pill: {
    minHeight: PILL_HEIGHT,
    borderRadius: mobileRadii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  row: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: mobileSpace.sm,
    paddingLeft: mobileSpace.xl,
    paddingRight: mobileSpace.lg,
  },
  plain: {
    minHeight: PILL_HEIGHT,
  },
  glass: {
    minHeight: PILL_HEIGHT,
    borderRadius: mobileRadii.pill,
  },
  pillPressed: {
    opacity: 0.8,
  },
  label: {
    ...mobileTextWeighted("body", "semibold"),
  },
  detail: {
    ...mobileText.body,
    flexShrink: 1,
  },
  space: {
    flex: 1,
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
    top: -2,
    right: -2,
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
