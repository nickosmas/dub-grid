import Ionicons from "@expo/vector-icons/Ionicons";
import type { HolidayId } from "@dubgrid/domain";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import type { MobileScheduleWeekDay } from "@dubgrid/schedule-core";
import { router, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState, type ComponentProps, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChromeIconButton } from "../../../shared/components/ChromeIconButton";
import { NumericBadge } from "../../../shared/components/NumericBadge";
import { Pressable } from "../../../shared/components/Pressable";
import { useScreenVisibleBottom } from "../../../shared/components/ScreenVisibleBottom";
import {
  getScreenBottomPadding,
  getSideColumnTopOffset,
} from "../../../shared/components/screen-layout";
import { SegmentedControl } from "../../../shared/components/SegmentedControl";
import { Text } from "../../../shared/components/Text";
import { WashInkFixed } from "../../../shared/layout/WashInk";
import { riseIn } from "../../../shared/motion/entrance";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { useWindowInsets } from "../../../shared/navigation/useHasSideColumn";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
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
import { WhoIsWorkingRow } from "../../schedule/components/HomeNeedsSections";
import { MeHeroCard, MeWeekEmpty } from "../../schedule/components/MyScheduleSections";
import { useCalmShift } from "../hooks/useCalmShift";
import type { CalmSky } from "../hooks/useCalmSky";
import { calmOpens, type CalmHome } from "../lib/calm-home";
import { dealSaid } from "../lib/absence-words";
import { addressHeadline } from "../lib/headline";
import { calmPillWords } from "../lib/pill-words";
import { CALM_PILL } from "../lib/scene";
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
  /** The next shift and the week show under the sentence. */
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

/** The `WashInkProvider` height that keeps section titles white all the way down a deep sky. */
export function calmInkHeight(sky: CalmSky): number {
  return sky.ink.isLight ? Number.MAX_SAFE_INTEGER : 0;
}

/** The calm Home's picture, still behind the page as it scrolls, and just land and sky under the open week. */
export function CalmHomeGround({
  sky,
  isOpen,
  accent = null,
}: {
  sky: CalmSky;
  /** Pass the page's own open state: `calmOpens` decides it as `CalmHomePage` does. */
  isOpen: boolean;
  /** The holiday's touch, beside a sentence that enjoys it. */
  accent?: HolidayId | null;
}) {
  return <CalmBackdrop accent={accent} isPlain={isOpen} sky={sky} />;
}

/**
 * Home on a phone for a day with no work in it: one sentence over a picture of
 * the sky, with a pill at the foot naming the next shift. The pill opens that
 * shift and the week under the sentence, over the same picture.
 * `CalmHomeGround` goes behind the `Screen` it sits in.
 */
export function CalmHomePage<Value extends string>({
  calm,
  sky,
  chrome,
  weekDays,
  notices,
  week,
  openShifts,
  working,
  onOpenShift,
}: {
  calm: CalmHome;
  sky: CalmSky;
  chrome: CalmPageChrome<Value>;
  weekDays: readonly MobileScheduleWeekDay[];
  /** What needs you first: a changed schedule, a swap asked of you. */
  notices: ReactNode;
  /** The week's rows for the days given, or null with nothing in it. */
  week: ((days: MobileScheduleWeekDay[]) => ReactNode) | null;
  /** The open shifts to pick up, or null with none. */
  openShifts: ReactNode;
  /** Who else works a week with none of your shifts. */
  working: readonly MobileScheduleEntry[];
  onOpenShift: (date: string) => void;
}) {
  const { minHeight, pull } = useCalmPageHeight();
  const { d } = useMotionPreference();
  const { onOpenChange, todayDate } = chrome;
  const isOpen = chrome.isOpen && calmOpens(calm, openShifts != null);
  const shift = useCalmShift(calm.next?.date ?? null, todayDate);

  const pill: { label: string; detail?: string | null } | null = calm.next
    ? calmPillWords(calm.next, todayDate, sky.deal)
    : !calm.isWeekEmpty
      ? { label: "Your week" }
      : openShifts != null
        ? { label: "Open shifts" }
        : null;
  const workingDate =
    todayDate >= chrome.week.range.startDate && todayDate <= chrome.week.range.endDate
      ? todayDate
      : chrome.week.range.startDate;
  const whoIsWorking = (inline: boolean) =>
    working.length > 0 ? (
      <WhoIsWorkingRow
        date={workingDate}
        inline={inline}
        people={working}
        title="Who's working this week"
      />
    ) : null;

  return (
    <View
      style={[
        styles.front,
        isOpen ? { minHeight } : { minHeight: minHeight + pull, marginBottom: -pull },
      ]}
    >
      <CalmHeader
        calm={calm}
        chrome={{ ...chrome, isOpen }}
        // With no pill to open the week, the switch is the only way to Team.
        hasViewSwitch={isOpen || !pill}
        sky={sky}
      />
      {notices ? <View style={styles.notices}>{notices}</View> : null}
      {isOpen ? (
        <Animated.View entering={riseIn(d(mobileMotion.duration.base))} style={styles.open}>
          {shift ? (
            <MeHeroCard
              currentDate={todayDate}
              currentTime={shift.currentTime}
              featuredItem={shift.item}
              hasPendingRequest={shift.hasPendingRequest}
              shiftmates={shift.shiftmates}
              status="upcoming"
              surface
              timing={shift.timing}
              onPress={() => onOpenShift(shift.item.date)}
            />
          ) : null}
          <View style={styles.week}>
            <WashInkFixed tone={sky.ink.isLight ? "blue" : "light"}>
              <HomeGlassWeek {...chrome.week} />
            </WashInkFixed>
            <WeekRows isLoading={chrome.week.loading ?? false}>
              {week ? (
                week(weekDays.filter((day) => day.date !== shift?.item.date))
              ) : calm.isWeekEmpty ? null : (
                // The sentence already says the week holds nothing.
                <WashInkFixed tone={sky.ink.isLight ? "blue" : "light"}>
                  <MeWeekEmpty currentDate={todayDate} tinted weekDays={weekDays} />
                </WashInkFixed>
              )}
            </WeekRows>
          </View>
          {chrome.week.loading ? null : (
            <>
              {whoIsWorking(false)}
              {openShifts}
            </>
          )}
        </Animated.View>
      ) : (
        <View style={styles.foot}>
          {hasCalmWeekCard(calm, chrome.week) || working.length > 0 ? (
            <CalmWeekCard
              pill={pill}
              week={hasCalmWeekCard(calm, chrome.week) ? chrome.week : null}
              whoIsWorking={whoIsWorking(true)}
              onOpen={() => onOpenChange(true)}
            />
          ) : pill ? (
            <CalmPill {...pill} isDark={sky.isDark} onPress={() => onOpenChange(true)} />
          ) : null}
        </View>
      )}
    </View>
  );
}

/**
 * Team on a calm day: the same sentence, sky and switch as My schedule, with
 * the team's week under the switch (owner, 2026-12-11). Always open; the down
 * arrow goes back to the calm page.
 */
export function CalmTeamPage<Value extends string>({
  calm,
  sky,
  chrome,
  children,
}: {
  calm: CalmHome;
  sky: CalmSky;
  chrome: CalmPageChrome<Value>;
  /** The team's cards for the week on screen. */
  children: ReactNode;
}) {
  const { minHeight } = useCalmPageHeight();
  const { d } = useMotionPreference();
  return (
    <View style={[styles.front, { minHeight }]}>
      <CalmHeader calm={calm} chrome={chrome} hasViewSwitch sky={sky} />
      <Animated.View entering={riseIn(d(mobileMotion.duration.base))} style={styles.open}>
        <WashInkFixed tone={sky.ink.isLight ? "blue" : "light"}>
          <HomeGlassWeek {...chrome.week} />
        </WashInkFixed>
        <WeekRows isLoading={chrome.week.loading ?? false}>
          <View style={styles.cards}>{children}</View>
        </WeekRows>
      </Animated.View>
    </View>
  );
}

/**
 * The height that fills the page down to the tab bar, as `Screen` pads a page
 * that draws its own top, and `pull`: how far the closed page's foot reaches
 * into the bottom padding so its cards sit just above the tab bar, clear of
 * the picture's subject, without the page scrolling.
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

/** Today and its one sentence with the bell, and once open the way back, then My schedule | Team. */
function CalmHeader<Value extends string>({
  calm,
  chrome,
  hasViewSwitch,
  sky,
}: {
  calm: CalmHome;
  chrome: CalmPageChrome<Value>;
  hasViewSwitch: boolean;
  sky: CalmSky;
}) {
  const focused = useIsFocused();
  const { firstName, todayDate, unreadCount, viewSwitch, isOpen, onOpenChange } = chrome;
  const dealt = dealSaid(calm, sky.deal);
  return (
    <View style={styles.header}>
      {focused ? <StatusBar style={sky.ink.isLight ? "light" : "dark"} /> : null}
      <View style={styles.greetingRow}>
        <View style={styles.greetingCopy}>
          <Text fit="fixed" style={[styles.eyebrow, { color: sky.ink.secondary }]}>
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
        <View style={styles.buttons}>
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
          {isOpen ? (
            <ChromeIconButton
              accessibilityLabel="Hide your week"
              onPress={() => onOpenChange(false)}
              onTint={sky.ink.isLight}
            >
              <Ionicons color={sky.ink.primary} name="chevron-down" size={19} />
            </ChromeIconButton>
          ) : null}
        </View>
      </View>
      {viewSwitch && hasViewSwitch ? (
        <SegmentedControl
          accessibilityLabel="Home view"
          fixedLabels
          options={viewSwitch.options}
          stretch
          track={sky.ink.isLight ? "tint" : "pale"}
          value={viewSwitch.value}
          onChange={viewSwitch.onChange}
        />
      ) : null}
    </View>
  );
}

/**
 * The closed page steps weeks one way, whatever the week: this card, last in
 * the foot, just above the tab bar, holding the pill's words too. Without arrows (the iPhone Duo's side
 * column holds them) it shows only to name another week.
 */
function hasCalmWeekCard(calm: Pick<CalmHome, "isWeek">, week: WeekFigure): boolean {
  return Boolean(week.steps) || Boolean(calm.isWeek);
}

/**
 * The one card at the foot: the week's name and dates with the arrows on to
 * the next, under them what the pill would say, which opens the next shift
 * and the week, and last who's working. Never two cards competing (owner,
 * 2026-12-13). It never shows the week's hours: those are for the open week.
 */
function CalmWeekCard({
  week,
  pill,
  whoIsWorking,
  onOpen,
}: {
  week: WeekFigure | null;
  pill: { label: string; detail?: string | null } | null;
  whoIsWorking: ReactNode;
  onOpen: () => void;
}) {
  const colors = useMobileColors();
  const isDark = useIsDarkMode();
  return (
    <View
      style={[pillStyles.weekCard, { backgroundColor: colors.surface }]}
      testID="calm-week-card"
    >
      {week ? (
        <WashInkFixed tone={isDark ? "blue" : "light"}>
          <HomeGlassWeek {...week} coverage={null} hours={0} shiftCount={0} />
        </WashInkFixed>
      ) : null}
      {pill ? (
        <Pressable
          accessibilityLabel={pill.detail ? `${pill.label}, ${pill.detail}` : pill.label}
          accessibilityRole="button"
          onPress={onOpen}
          style={({ pressed }) => [
            week
              ? [pillStyles.cardRow, { borderTopColor: colors.borderSubtle }]
              : pillStyles.cardRowFirst,
            pressed && pillStyles.pillPressed,
          ]}
        >
          <Text fit="compact" style={[pillStyles.label, { color: colors.textPrimary }]}>
            {pill.label}
          </Text>
          {pill.detail ? (
            <Text fit="compact" style={[pillStyles.detail, { color: colors.textSecondary }]}>
              {pill.detail}
            </Text>
          ) : null}
          <View style={pillStyles.space} />
          <Ionicons color={colors.textSecondary} name="chevron-up" size={18} />
        </Pressable>
      ) : null}
      {whoIsWorking}
    </View>
  );
}

function CalmPill({
  label,
  detail,
  isDark,
  onPress,
}: {
  label: string;
  detail?: string | null;
  isDark: boolean;
  onPress: () => void;
}) {
  const tone = CALM_PILL[isDark ? "dark" : "light"];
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
      <Text fit="compact" style={[pillStyles.label, { color: tone.primary }]}>
        {label}
      </Text>
      {detail ? (
        <Text fit="compact" style={[pillStyles.detail, { color: tone.secondary }]}>
          {detail}
        </Text>
      ) : null}
      <View style={pillStyles.space} />
      <Ionicons color={tone.secondary} name="chevron-up" size={18} />
    </Pressable>
  );
}

const pillStyles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    gap: mobileSpace.sm,
    borderRadius: mobileRadii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: mobileSpace.xl,
    paddingRight: mobileSpace.lg,
  },
  weekCard: {
    borderRadius: mobileRadii.card,
    borderCurve: "continuous",
    paddingHorizontal: mobileSpace.lg,
    paddingTop: mobileSpace.md,
    paddingBottom: mobileSpace.sm,
  },
  cardRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    gap: mobileSpace.sm,
    marginTop: mobileSpace.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  cardRowFirst: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    gap: mobileSpace.sm,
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
  header: {
    gap: mobileSpace["2xl"],
  },
  greetingRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: mobileSpace.lg,
  },
  greetingCopy: {
    flex: 1,
    minWidth: 0,
    gap: mobileSpace.xs,
  },
  eyebrow: mobileHomeGlass.type.eyebrow,
  buttons: {
    gap: mobileSpace.md,
    marginTop: mobileSpace.lg,
  },
  badge: {
    position: "absolute",
    top: -2,
    right: -2,
  },
  notices: {
    gap: mobileSpace.lg,
    marginTop: mobileSpace.lg,
  },
  headline: mobileHomeGlass.type.headline,
  line: {
    ...mobileTextWeighted("bodyStrong", "regular"),
    marginTop: mobileSpace.md,
  },
  messageCopy: {
    flex: 1,
    minWidth: 0,
  },
  open: {
    gap: mobileSpace["2xl"],
    marginTop: mobileSpace["3xl"],
  },
  week: {
    gap: mobileSpace.lg,
  },
  cards: {
    gap: mobileSpacing.sectionGap,
  },
  foot: {
    flexGrow: 1,
    justifyContent: "flex-end",
    gap: mobileSpace.md,
    paddingTop: mobileSpace["4xl"],
  },
});
