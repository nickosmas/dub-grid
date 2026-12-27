import { router, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GlassSkyProvider, calmGlassTint } from "../../../shared/layout/GlassSky";
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ChromeButtonGroundProvider,
  ChromeIconButton,
} from "../../../shared/components/ChromeIconButton";
import { NumericBadge } from "../../../shared/components/NumericBadge";
import { useScreenVisibleBottom } from "../../../shared/components/ScreenVisibleBottom";
import {
  getFootPillInset,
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
  calmGlassColors,
  mobileControl,
  mobileHomeGlass,
  mobileMotion,
  mobileSpace,
  mobileSpacing,
  mobileTextWeighted,
} from "../../../shared/theme/tokens";
import { HomeGlassWeek, type HomeViewSwitch } from "../../dashboard/components/HomeGlassHeader";
import { formatHomeDateLine } from "../../dashboard/lib/home-glass-header";
import type { CalmSky } from "../hooks/useCalmSky";
import type { CalmHome } from "../lib/calm-home";
import { headerSlack, useCalmMarks } from "../lib/foot";
import { foldIntoPill, growFromPill } from "../lib/pill-motion";
import { dealSaid } from "../lib/absence-words";
import { addressHeadline } from "../lib/headline";
import { calmPillWords, isCalmPillWeek } from "../lib/pill-words";
import { CALM_BUTTON } from "../lib/scene";
import { CalmBackdrop } from "./CalmBackdrop";
import { CALM_PILL_HEIGHT, CALM_PILL_ICON_SIZE, CalmPill } from "./CalmPill";
import { FitLines } from "../../../shared/components/FitLines";
import { AppIcon } from "../../../shared/components/AppIcon";

type CalmHeaderProps = {
  firstName: string | null;
  todayDate: string;
  unreadCount: number;
};

type WeekFigure = ComponentProps<typeof HomeGlassWeek>;

/** What the two Homes hand the calm page about its top: shared by the staff and manager Home. */
export type CalmPageChrome<Value extends string> = CalmHeaderProps & {
  viewSwitch?: HomeViewSwitch<Value>;
  /**
   * Some weeks of this Home show My schedule | Team: on those that don't, the
   * picture still centers as though it were there, so it holds still.
   */
  hasSwitchSomeWeeks?: boolean;
  /** The week on screen; no steps where the iPhone Duo's side column holds the arrows. */
  week: WeekFigure;
  /** The pill: opens the week holding the next shift (its date), or this week. */
  onOpenWeek: (date: string | null) => void;
  /** Set while the pill's week is open: its chevron folds it back to the calm page. */
  onFold?: () => void;
};

/** The calm Home's picture, still behind the page as it scrolls, veiled behind a week's cards. */
export function CalmHomeGround({
  sky,
  isVeiled = false,
  wide = false,
}: {
  sky: CalmSky;
  /** Team's week, or the opened week, runs down the page over the picture. */
  isVeiled?: boolean;
  /** Open on the iPhone Duo (`CalmWideWords`). */
  wide?: boolean;
}) {
  return <CalmBackdrop centered isVeiled={isVeiled} sky={sky} wide={wide} />;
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
  /** A schedule that changed since your last look. */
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
  const marks = useCalmMarks();
  // The picture centers under the top's tallest form, so a shorter sentence
  // on another week leaves it where it was (owner, 2026-12-19).
  const slack = useRef(0);
  const markOpen = () =>
    measureSettled(open, (y) => marks.open.set(y == null ? null : y + slack.current));
  const onSlack = (next: number) => {
    if (next === slack.current) return;
    slack.current = next;
    markOpen();
  };
  // The page can move with no layout of its own: scrolled back as it comes to
  // rest, or laid out while the iPhone Duo's window is still turning. Marks
  // read then drew the picture many times too big, so they are read again.
  const remeasure = useRef(() => {});
  remeasure.current = () => {
    markOpen();
    measureSettled(foot, marks.foot.set);
  };
  const moved = marks.moved.use();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  useEffect(() => {
    remeasure.current();
  }, [moved, windowWidth, windowHeight]);

  if (team != null) {
    return (
      <View style={[styles.front, { minHeight }]}>
        <CalmHeader calm={calm} chrome={chrome} sky={sky} />
        <UnseenMarks height={minHeight + pull} />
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
      <CalmHeader calm={calm} chrome={chrome} sky={sky} onSlack={onSlack} />
      {/* Only the notices fade in: Liquid Glass that starts at zero opacity never draws. */}
      <View key="mine" style={styles.rest}>
        {notices ? (
          <Animated.View entering={fadeIn(d(mobileMotion.duration.base))} style={styles.notices}>
            {notices}
          </Animated.View>
        ) : null}
        {/* Where the page is open: the picture centers what goes on in it here. */}
        <View ref={open} onLayout={markOpen} style={styles.foot}>
          {/* Held in place without the pill, so the picture ends where it does on this week. */}
          <View
            ref={foot}
            onLayout={() => measureSettled(foot, marks.foot.set)}
            style={[pillStyles.place, { marginHorizontal: getFootPillInset() }]}
          >
            {pill ? (
              <CalmPill
                {...pill}
                icon={(color) => (
                  <AppIcon color={color} name="calendar" size={CALM_PILL_ICON_SIZE} />
                )}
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
      </View>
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
  team,
}: {
  calm: CalmHome;
  sky: CalmSky;
  chrome: CalmPageChrome<Value> & { onFold: () => void };
  /** The week's own sections, as the usual Home draws them. */
  children: ReactNode;
  /** The team's cards for the same week, when Team is chosen: the same top over them. */
  team?: ReactNode;
}) {
  const { minHeight } = useCalmPageHeight();
  const { d } = useMotionPreference();
  const pillTop = useCalmMarks().pill.get();
  const content = team == null ? "mine" : "team";
  // The week grows out of the pill; only switching view after that fades.
  const [firstContent] = useState(content);
  const hasSwitched = useRef(false);
  if (content !== firstContent) hasSwitched.current = true;
  return (
    <View style={[styles.front, { minHeight }]}>
      <CalmHeader calm={calm} chrome={chrome} sky={sky} />
      <Animated.View
        entering={growFromPill(pillTop, d(mobileMotion.duration.slow))}
        exiting={foldIntoPill(pillTop, d(mobileMotion.duration.base))}
        style={[styles.open, styles.fromTop]}
      >
        <WeekRows isLoading={chrome.week.loading ?? false}>
          <CardsOverSky sky={sky}>
            <Animated.View
              key={content}
              entering={hasSwitched.current ? fadeIn(d(mobileMotion.duration.base)) : undefined}
            >
              {team == null ? children : <View style={styles.cards}>{team}</View>}
            </Animated.View>
          </CardsOverSky>
        </WeekRows>
      </Animated.View>
    </View>
  );
}

/**
 * Over a deep sky (light words on it) the week's cards are smoky glass that
 * takes on the sky's color; over a pale one they keep the app's theme (owner,
 * 2026-12-16).
 */
export function CardsOverSky({ sky, children }: { sky: CalmSky; children: ReactNode }) {
  if (!sky.ink.isLight) return <>{children}</>;
  return (
    <ThemeScope theme="dark" colors={calmGlassColors}>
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

/**
 * Opened straight onto Team, nothing has measured where My schedule's page
 * opens up and ends yet, so the picture couldn't take the place it has there.
 * Stands in for both until My schedule measures its own, and never moves a
 * picture that already has its place.
 */
function UnseenMarks({ height }: { height: number }) {
  const marks = useCalmMarks();
  const open = useRef<View>(null);
  const foot = useRef<View>(null);
  const [isNeeded] = useState(() => marks.foot.get() == null || marks.open.get() == null);
  if (!isNeeded) return null;
  return (
    <>
      <View ref={open} onLayout={() => measureSettled(open, marks.open.set)} />
      <View pointerEvents="none" style={[styles.unseen, { height }]}>
        <View
          ref={foot}
          onLayout={() => measureSettled(foot, marks.foot.set)}
          style={pillStyles.place}
        />
      </View>
    </>
  );
}

/**
 * Where a view sits on screen once the page holds still. Folding the week
 * with the Home tab mounts the calm page while the page is still scrolled,
 * and a single reading kept that offset, drawing the picture too high
 * (owner, 2026-12-18), so it reads again each frame until two agree.
 */
export function measureSettled(view: RefObject<View | null>, set: (y: number | null) => void) {
  let last: number | null | undefined;
  let frames = 0;
  const read = () =>
    view.current?.measureInWindow((_x, y) => {
      if (view.current == null) return;
      const at = Number.isFinite(y) ? y : null;
      set(at);
      if (at !== last && frames++ < SETTLE_FRAMES) {
        last = at;
        requestAnimationFrame(read);
      }
    });
  read();
}
const SETTLE_FRAMES = 30;

/** The week's rows, keeping the last week's height while the next one loads so the page holds still. */
export function WeekRows({ isLoading, children }: { isLoading: boolean; children: ReactNode }) {
  const [height, setHeight] = useState(0);
  const { d } = useMotionPreference();
  // A week that had to load fades in; one already here is simply there.
  const [hasLoaded, setHasLoaded] = useState(false);
  if (isLoading && !hasLoaded) setHasLoaded(true);
  return (
    <View
      style={isLoading ? { minHeight: height } : undefined}
      onLayout={isLoading ? undefined : (event) => setHeight(event.nativeEvent.layout.height)}
    >
      {isLoading ? null : (
        <Animated.View
          entering={hasLoaded ? fadeIn(d(mobileMotion.duration.base)) : undefined}
          style={styles.rows}
        >
          {children}
        </Animated.View>
      )}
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
  onSlack,
}: {
  calm: CalmHome;
  chrome: CalmPageChrome<Value>;
  sky: CalmSky;
  /** How much taller this top can grow than it is now, for the picture to center under. */
  onSlack?: (slack: number) => void;
}) {
  const focused = useIsFocused();
  const { firstName, todayDate, unreadCount, viewSwitch, week, onFold } = chrome;
  const measures = useRef<{ copy: number | null; tallestCopy: number | null }>({
    copy: null,
    tallestCopy: null,
  });
  const switchSlot = useRef(mobileControl.md + mobileSpace.xl);
  const showsSwitch = viewSwitch != null && !calm.isUnpublished;
  const hidesSwitch = (chrome.hasSwitchSomeWeeks ?? false) && !showsSwitch;
  const report = (part?: Partial<typeof measures.current>) => {
    measures.current = { ...measures.current, ...part };
    onSlack?.(
      headerSlack({ ...measures.current, hiddenSwitch: hidesSwitch ? switchSlot.current : 0 }),
    );
  };
  useEffect(report);
  return (
    <GlassSkyProvider value={calmGlassTint(sky)}>
      <ChromeButtonGroundProvider value={CALM_BUTTON[sky.ink.isLight ? "onDeep" : "onPale"]}>
        <View>
          {focused ? <StatusBar style={sky.ink.isLight ? "light" : "dark"} /> : null}
          <View style={styles.greetingRow}>
            <View
              style={styles.greetingCopy}
              onLayout={
                onSlack ? (event) => report({ copy: event.nativeEvent.layout.height }) : undefined
              }
            >
              {onSlack ? (
                <TallestCopy
                  date={formatHomeDateLine(todayDate)}
                  onHeight={(height) => report({ tallestCopy: height })}
                />
              ) : null}
              <CalmSentence calm={calm} firstName={firstName} sky={sky} todayDate={todayDate} />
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
                <AppIcon color={sky.ink.primary} name="alerts" size={19} />
              </ChromeIconButton>
              {onFold ? (
                <ChromeIconButton
                  accessibilityLabel="Hide your week"
                  onPress={onFold}
                  onTint={sky.ink.isLight}
                >
                  <AppIcon color={sky.ink.primary} name="down" size={19} />
                </ChromeIconButton>
              ) : null}
            </View>
          </View>
          <View style={styles.week}>
            <WashInkFixed tone={sky.ink.isLight ? "blue" : "light"}>
              {onFold ? (
                // Open, the week tells its hours, or Team's coverage, as on every scheduled week.
                <HomeGlassWeek {...week} />
              ) : (
                // Team keeps its coverage figure; My schedule has none to show.
                <HomeGlassWeek {...week} hours={0} shiftCount={0} />
              )}
            </WashInkFixed>
          </View>
          {viewSwitch && showsSwitch ? (
            <View
              style={styles.viewSwitch}
              onLayout={(event) => {
                const { height } = event.nativeEvent.layout;
                switchSlot.current = height + mobileSpace.xl;
              }}
            >
              <SegmentedControl
                accessibilityLabel="Home view"
                fixedLabels
                veiled
                options={viewSwitch.options}
                sky={sky.switchGround}
                stretch
                track={sky.ink.isLight ? "tint" : "pale"}
                value={viewSwitch.value}
                onChange={viewSwitch.onChange}
              />
            </View>
          ) : null}
        </View>
      </ChromeButtonGroundProvider>
    </GlassSkyProvider>
  );
}

/** Today, the day's or week's sentence, and its quiet line. */
export function CalmSentence({
  calm,
  firstName,
  sky,
  todayDate,
}: {
  calm: CalmHome;
  firstName: string | null;
  sky: CalmSky;
  todayDate: string;
}) {
  const dealt = dealSaid(calm, sky.deal);
  return (
    <>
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
    </>
  );
}

/**
 * The sentence's tallest form, unseen: today, two lines of the headline and
 * one quiet line, measured where the real one sits.
 */
/** Any glyph sets one line's height; no words, so nothing reads or finds it. */
const LINE_HEIGHT_GLYPH = "\u00A0";

function TallestCopy({ date, onHeight }: { date: string; onHeight: (height: number) => void }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.tallest}
      onLayout={(event) => onHeight(event.nativeEvent.layout.height)}
    >
      <Text fit="fixed" style={styles.date}>
        {date}
      </Text>
      <View style={styles.twoLines} />
      <Text numberOfLines={1} style={styles.line}>
        {LINE_HEIGHT_GLYPH}
      </Text>
    </View>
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
    top: -2,
    right: -2,
  },
  headline: mobileHomeGlass.type.headline,
  tallest: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    opacity: 0,
  },
  twoLines: {
    height: mobileHomeGlass.type.headline.lineHeight * 2,
  },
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
  unseen: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    justifyContent: "flex-end",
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
  rows: {
    alignSelf: "stretch",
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
