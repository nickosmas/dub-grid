import Ionicons from "@expo/vector-icons/Ionicons";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import type { MobileScheduleWeekDay } from "@dubgrid/schedule-core";
import { router, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState, type ComponentProps, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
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
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { useWindowInsets } from "../../../shared/navigation/useHasSideColumn";
import {
  mobileHomeGlass,
  mobileMotion,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
} from "../../../shared/theme/tokens";
import { HomeGlassWeek, type HomeViewSwitch } from "../../dashboard/components/HomeGlassHeader";
import { formatHomeDateLine, getHomeGreeting } from "../../dashboard/lib/home-glass-header";
import { WhoIsWorkingRow } from "../../schedule/components/HomeNeedsSections";
import { MeHeroCard } from "../../schedule/components/MyScheduleSections";
import { useCalmShift } from "../hooks/useCalmShift";
import type { CalmSky } from "../hooks/useCalmSky";
import type { CalmHome } from "../lib/calm-home";
import { CALM_PILL } from "../lib/scene";
import { CalmBackdrop } from "./CalmBackdrop";

type CalmHeaderProps = {
  firstName: string | null;
  /** The hour of the day in the organization's time zone, for the greeting. */
  hour: number;
  todayDate: string;
  unreadCount: number;
};

type StepProps = {
  onPreviousWeek: () => void;
  onNextWeek: () => void;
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

/** The calm Home's picture, still behind the page as it scrolls. */
export function CalmHomeGround({ calm, sky }: { calm: CalmHome; sky: CalmSky }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <CalmBackdrop isDark={sky.isDark} scene={calm.scene} sun={sky.sun} />
    </View>
  );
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
  const insets = useSafeAreaInsets();
  const windowInsets = useWindowInsets();
  const { height: windowHeight } = useWindowDimensions();
  const visibleBottom = useScreenVisibleBottom();
  const { d } = useMotionPreference();
  const { isOpen, onOpenChange, todayDate } = chrome;
  const shift = useCalmShift(calm.next?.date ?? null, todayDate);

  // As `Screen` pads a page that draws its own top.
  const topInset = Math.max(insets.top, 8) + getSideColumnTopOffset(windowInsets);
  const footInset = insets.bottom + mobileSpace["2xl"];
  const spare = Math.max(getScreenBottomPadding("tabbed", insets.bottom) - footInset, 0);
  const minHeight = (visibleBottom ?? windowHeight - footInset) - topInset - spare;

  const pill = calm.next
    ? { label: calm.next.label, detail: calm.next.when }
    : !calm.isWeekEmpty
      ? { label: "Your week" }
      : openShifts != null
        ? { label: "Open shifts" }
        : null;
  const whoIsWorking =
    working.length > 0 ? (
      <WhoIsWorkingRow
        date={
          todayDate >= chrome.week.range.startDate && todayDate <= chrome.week.range.endDate
            ? todayDate
            : chrome.week.range.startDate
        }
        people={working}
        title="Who's working this week"
      />
    ) : null;

  return (
    <View style={[styles.front, { minHeight }]}>
      <CalmHeader chrome={chrome} sky={sky} />
      {notices ? <View style={styles.notices}>{notices}</View> : null}
      <View style={[styles.message, !chrome.viewSwitch && styles.messageHigh]}>
        <View style={styles.messageCopy}>
          <Text
            accessibilityRole="header"
            allowFontScaling={false}
            style={[styles.headline, { color: sky.ink.primary }]}
          >
            {calm.headline}
          </Text>
          {calm.line ? (
            <Text style={[styles.line, { color: sky.ink.secondary }]}>{calm.line}</Text>
          ) : null}
        </View>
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
      {isOpen ? (
        <Animated.View
          entering={FadeInDown.duration(d(mobileMotion.duration.base))}
          style={styles.open}
        >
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
              {week?.(weekDays.filter((day) => day.date !== shift?.item.date))}
            </WeekRows>
          </View>
          {chrome.week.loading ? null : (
            <>
              {whoIsWorking}
              {openShifts}
            </>
          )}
        </Animated.View>
      ) : (
        <View style={styles.foot}>
          {calm.isWeekEmpty && !calm.next && chrome.week.steps ? (
            <WeekSteps {...chrome.week.steps} color={sky.ink.primary} onTint={sky.ink.isLight} />
          ) : null}
          {whoIsWorking}
          {pill ? <CalmPill {...pill} onPress={() => onOpenChange(true)} /> : null}
        </View>
      )}
    </View>
  );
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

/** Today and the greeting with the bell, then My schedule | Team when there is one. */
function CalmHeader<Value extends string>({
  chrome,
  sky,
}: {
  chrome: CalmPageChrome<Value>;
  sky: CalmSky;
}) {
  const focused = useIsFocused();
  const { firstName, hour, todayDate, unreadCount, viewSwitch } = chrome;
  return (
    <View style={styles.header}>
      {focused ? <StatusBar style={sky.ink.isLight ? "light" : "dark"} /> : null}
      <View style={styles.greetingRow}>
        <View style={styles.greetingCopy}>
          <Text fit="fixed" style={[styles.eyebrow, { color: sky.ink.secondary }]}>
            {formatHomeDateLine(todayDate)}
          </Text>
          <Text
            accessibilityRole="header"
            allowFontScaling={false}
            style={[styles.greeting, { color: sky.ink.primary }]}
          >
            {getHomeGreeting(hour)}
            {firstName ? `\n${firstName}` : null}
          </Text>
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
        </View>
      </View>
      {viewSwitch ? (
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

function WeekSteps({
  onPreviousWeek,
  onNextWeek,
  color,
  onTint,
}: StepProps & { color: string; onTint: boolean }) {
  return (
    <View style={stepStyles.row}>
      <ChromeIconButton accessibilityLabel="Previous week" onPress={onPreviousWeek} onTint={onTint}>
        <Ionicons color={color} name="chevron-back" size={18} />
      </ChromeIconButton>
      <ChromeIconButton accessibilityLabel="Next week" onPress={onNextWeek} onTint={onTint}>
        <Ionicons color={color} name="chevron-forward" size={18} />
      </ChromeIconButton>
    </View>
  );
}

function CalmPill({
  label,
  detail,
  onPress,
}: {
  label: string;
  detail?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [pillStyles.pill, pressed && pillStyles.pillPressed]}
    >
      <Text fit="compact" style={pillStyles.label}>
        {label}
      </Text>
      {detail ? (
        <Text fit="compact" style={pillStyles.detail}>
          {detail}
        </Text>
      ) : null}
      <View style={pillStyles.space} />
      <Ionicons color={CALM_PILL.secondary} name="chevron-up" size={18} />
    </Pressable>
  );
}

const stepStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: mobileSpace.sm,
  },
});

const pillStyles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    gap: mobileSpace.sm,
    borderRadius: mobileRadii.pill,
    backgroundColor: CALM_PILL.fill,
    paddingLeft: mobileSpace.xl,
    paddingRight: mobileSpace.lg,
  },
  pillPressed: {
    opacity: 0.8,
  },
  label: {
    ...mobileTextWeighted("body", "semibold"),
    color: CALM_PILL.primary,
  },
  detail: {
    ...mobileText.body,
    flexShrink: 1,
    color: CALM_PILL.secondary,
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
  greeting: mobileHomeGlass.type.greeting,
  bell: {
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
  message: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: mobileSpace.md,
    marginTop: mobileSpace["4xl"],
  },
  messageHigh: {
    marginTop: mobileSpace["5xl"],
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
  foot: {
    flexGrow: 1,
    justifyContent: "flex-end",
    gap: mobileSpace.md,
    paddingTop: mobileSpace["4xl"],
  },
});
