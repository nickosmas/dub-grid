import Ionicons from "@expo/vector-icons/Ionicons";
import type { MobileScheduleEntry, MobileScheduleRange } from "@dubgrid/contracts";
import type { MobileScheduleWeekDay } from "@dubgrid/schedule-core";
import { router, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useMemo, useState, type ReactNode, type RefObject } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "../../../shared/components/Button";
import { ChromeIconButton } from "../../../shared/components/ChromeIconButton";
import { NumericBadge } from "../../../shared/components/NumericBadge";
import { Pressable } from "../../../shared/components/Pressable";
import type { ScreenScrollHandle } from "../../../shared/components/Screen";
import { useScreenVisibleBottom } from "../../../shared/components/ScreenVisibleBottom";
import {
  getScreenBottomPadding,
  getScreenGutter,
  getSideColumnTopOffset,
} from "../../../shared/components/screen-layout";
import { SegmentedControl } from "../../../shared/components/SegmentedControl";
import { Text } from "../../../shared/components/Text";
import { useWindowInsets } from "../../../shared/navigation/useHasSideColumn";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileHomeGlass,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import type { HomeViewSwitch } from "../../dashboard/components/HomeGlassHeader";
import { formatHomeDateLine, getHomeGreeting } from "../../dashboard/lib/home-glass-header";
import { WhoIsWorkingRow } from "../../schedule/components/HomeNeedsSections";
import { getWeekHeading } from "../../schedule/lib/week-range-label";
import type { CalmSky } from "../hooks/useCalmSky";
import type { CalmHome } from "../lib/calm-home";
import { CALM_PILL } from "../lib/scene";
import { CalmBackdrop, sceneFootColor } from "./CalmBackdrop";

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

/** What the two Homes hand the calm page about its top: shared by the staff and manager Home. */
export type CalmPageChrome<Value extends string> = CalmHeaderProps & {
  viewSwitch?: HomeViewSwitch<Value>;
  scrollViewRef: RefObject<ScreenScrollHandle | null>;
  /** Scrolled past the picture, so the status bar sits on the plain page. */
  isPastPicture: boolean;
  /** Null where the iPhone Duo's side column holds the arrows. */
  steps: StepProps | null;
};

/**
 * Home on a phone for a day with no work in it: one sentence over a picture of
 * the sky, the next shift under it, and the week a scroll away. It fills the
 * `Screen` it sits in, so it draws the status bar's ground too.
 */
export function CalmHomePage<Value extends string>({
  calm,
  sky,
  chrome,
  range,
  weekDays,
  notices,
  week,
  openShifts,
  working,
  onOpenNext,
}: {
  calm: CalmHome;
  sky: CalmSky;
  chrome: CalmPageChrome<Value>;
  range: MobileScheduleRange;
  weekDays: readonly MobileScheduleWeekDay[];
  /** What needs you first: a changed schedule, a swap asked of you. */
  notices: ReactNode;
  /** The week's rows for the days given. */
  week: (days: MobileScheduleWeekDay[]) => ReactNode;
  /** The open shifts to pick up, or null with none. */
  openShifts: ReactNode;
  /** Who else works a week with none of your shifts. */
  working: readonly MobileScheduleEntry[];
  onOpenNext: (date: string) => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const insets = useSafeAreaInsets();
  const windowInsets = useWindowInsets();
  const { height: windowHeight } = useWindowDimensions();
  const visibleBottom = useScreenVisibleBottom();
  const [pictureHeight, setPictureHeight] = useState(0);
  const { todayDate } = chrome;

  const hasWeek = !calm.isWeekEmpty;
  const hasMore = hasWeek || openShifts != null;
  // As `Screen` pads a page that draws its own top.
  const topInset = Math.max(insets.top, 8) + getSideColumnTopOffset(windowInsets);
  const footInset = insets.bottom + mobileSpace["2xl"];
  const bottomPadding = getScreenBottomPadding("tabbed", insets.bottom);
  // With nothing below it the page's own foot stands under the picture.
  const spare = hasMore ? 0 : Math.max(bottomPadding - footInset, 0);
  const minHeight = (visibleBottom ?? windowHeight - footInset) - topInset - spare;
  const bleed = {
    left: -(getScreenGutter() + insets.left),
    right: -(getScreenGutter() + insets.right),
  };
  const scrollToWeek = () =>
    chrome.scrollViewRef.current?.scrollTo({ y: topInset + pictureHeight, animated: true });

  return (
    <View>
      <View onLayout={(event) => setPictureHeight(event.nativeEvent.layout.height)}>
        <View
          pointerEvents="none"
          style={[
            styles.backdrop,
            bleed,
            { top: -topInset, bottom: hasMore ? 0 : -Math.max(bottomPadding, footInset) },
          ]}
        >
          <View style={[styles.above, { backgroundColor: sky.palette.sky[0] }]} />
          <CalmBackdrop isDark={sky.isDark} scene={calm.scene} sun={sky.sun} />
          {hasMore ? null : (
            <View
              style={[
                styles.below,
                { backgroundColor: sceneFootColor(calm.scene, sky.palette, sky.isDim) },
              ]}
            />
          )}
        </View>
        <View style={[styles.front, { minHeight }]}>
          <CalmHeader chrome={chrome} sky={sky} />
          {notices ? <View style={styles.notices}>{notices}</View> : null}
          <View style={[styles.message, !chrome.viewSwitch && styles.messageHigh]}>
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
            {calm.next ? (
              <View style={styles.next}>
                <CalmPill
                  detail={calm.next.when}
                  icon="chevron-forward"
                  label={calm.next.label}
                  onPress={() => onOpenNext(calm.next!.date)}
                />
              </View>
            ) : null}
          </View>
          <View style={styles.foot}>
            {hasWeek ? (
              <CalmPill icon="chevron-down" label="Your week" stretch onPress={scrollToWeek} />
            ) : (
              <>
                {chrome.steps ? (
                  <WeekSteps {...chrome.steps} color={sky.ink.primary} onTint={sky.ink.isLight} />
                ) : null}
                {openShifts != null ? (
                  <CalmPill
                    icon="chevron-down"
                    label="Open shifts"
                    stretch
                    onPress={scrollToWeek}
                  />
                ) : null}
                {working.length > 0 ? (
                  <WhoIsWorkingRow
                    date={todayDate}
                    people={working}
                    title="Who's working this week"
                  />
                ) : null}
              </>
            )}
          </View>
        </View>
        {hasMore ? <View style={{ height: footInset }} /> : null}
      </View>
      {hasMore ? (
        <View
          style={[
            styles.more,
            // A screenful, so a short week still scrolls the picture out of view.
            { minHeight: windowHeight - bottomPadding, paddingTop: topInset + mobileSpace.sm },
          ]}
        >
          {hasWeek ? (
            <CalmWeek
              range={range}
              steps={chrome.steps}
              todayDate={todayDate}
              week={week}
              weekDays={weekDays}
            />
          ) : null}
          {openShifts}
        </View>
      ) : null}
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
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const focused = useIsFocused();
  const { firstName, hour, todayDate, unreadCount, viewSwitch, isPastPicture } = chrome;
  const isLightInk = isPastPicture ? sky.isDark : sky.ink.isLight;
  return (
    <View style={styles.header}>
      {focused ? <StatusBar style={isLightInk ? "light" : "dark"} /> : null}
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

/** The week from today on, with the days before it a tap away. */
function CalmWeek({
  range,
  todayDate,
  weekDays,
  week,
  steps,
}: {
  range: MobileScheduleRange;
  todayDate: string;
  weekDays: readonly MobileScheduleWeekDay[];
  week: (days: MobileScheduleWeekDay[]) => ReactNode;
  steps: StepProps | null;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const [isWhole, setWhole] = useState(false);
  const ahead = weekDays.filter((day) => day.date >= todayDate);
  return (
    <View style={styles.week}>
      <View style={styles.weekHeading}>
        <View style={styles.weekCopy}>
          <Text accessibilityRole="header" style={styles.weekTitle}>
            Your week
          </Text>
          <Text style={styles.weekDates}>{getWeekHeading(range, todayDate).dates}</Text>
        </View>
        {steps ? <WeekSteps {...steps} color={mobileColors.textPrimary} onTint={false} /> : null}
      </View>
      {week(isWhole ? [...weekDays] : ahead)}
      {ahead.length < weekDays.length ? (
        <Button
          label={isWhole ? "Show less" : "Show full week"}
          tone="ghost"
          onPress={() => setWhole(!isWhole)}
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
  icon,
  stretch = false,
  onPress,
}: {
  label: string;
  detail?: string;
  icon: "chevron-forward" | "chevron-down";
  /** The width of the page, with its arrow at the far end. */
  stretch?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        pillStyles.pill,
        stretch && pillStyles.pillStretch,
        pressed && pillStyles.pillPressed,
      ]}
    >
      <Text fit="compact" style={pillStyles.label}>
        {label}
      </Text>
      {detail ? (
        <Text fit="compact" style={pillStyles.detail}>
          {detail}
        </Text>
      ) : null}
      {stretch ? <View style={pillStyles.space} /> : null}
      <Ionicons color={CALM_PILL.secondary} name={icon} size={18} />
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
    alignSelf: "flex-start",
    maxWidth: "100%",
    minHeight: 48,
    gap: mobileSpace.sm,
    borderRadius: mobileRadii.pill,
    backgroundColor: CALM_PILL.fill,
    paddingLeft: mobileSpace.xl,
    paddingRight: mobileSpace.lg,
  },
  pillStretch: {
    alignSelf: "stretch",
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

/** Past the top of the page, where a pull to refresh shows what's above the picture. */
const OVERSCROLL = 1000;

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    backdrop: {
      position: "absolute",
    },
    above: {
      position: "absolute",
      top: -OVERSCROLL,
      left: 0,
      right: 0,
      // A hairline of overlap, so no seam shows between the two.
      height: OVERSCROLL + 1,
    },
    below: {
      position: "absolute",
      bottom: -OVERSCROLL,
      left: 0,
      right: 0,
      height: OVERSCROLL + 1,
    },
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
    next: {
      marginTop: mobileSpace.xl,
    },
    foot: {
      flexGrow: 1,
      justifyContent: "flex-end",
      gap: mobileSpace.md,
      paddingTop: mobileSpace["4xl"],
    },
    more: {
      gap: mobileSpace["2xl"],
    },
    week: {
      gap: mobileSpace.lg,
    },
    weekHeading: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
    },
    weekCopy: {
      flex: 1,
      minWidth: 0,
    },
    weekTitle: {
      ...mobileTextWeighted("sectionTitle", "semibold"),
      color: mobileColors.textPrimary,
    },
    weekDates: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
  });
