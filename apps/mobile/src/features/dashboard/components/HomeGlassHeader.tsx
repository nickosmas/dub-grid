import { ActivityIndicator, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import type { MobileScheduleRange } from "@dubgrid/contracts";
import { ChromeIconButton } from "../../../shared/components/ChromeIconButton";
import { NumericBadge } from "../../../shared/components/NumericBadge";
import { SegmentedControl } from "../../../shared/components/SegmentedControl";
import { Text } from "../../../shared/components/Text";
import { mobileHomeGlass, mobileSpace } from "../../../shared/theme/tokens";
import { getWeekHeading } from "../../schedule/lib/week-range-label";
import {
  formatHomeCoverageCaption,
  formatHomeDateLine,
  formatHomeWeekCaption,
  getHomeGreeting,
  splitHoursFigure,
} from "../lib/home-glass-header";

export type HomeViewSwitch<Value extends string> = {
  options: ReadonlyArray<{ value: Value; label: string }>;
  value: Value;
  onChange: (value: Value) => void;
};

type GreetingProps = {
  todayDate: string;
  /** The hour of the day in the organization's time zone, for the greeting. */
  hour: number;
  firstName: string | null;
};

type WeekProps = {
  range: MobileScheduleRange;
  todayDate: string;
  timeZone?: string | null;
  hours: number | null;
  /** The Team view's figure: coverage as a whole percent, null when unmeasured. */
  coverage?: { percent: number | null; openGaps: number } | null;
  shiftCount: number;
  loading?: boolean;
};

type StepProps = {
  onPreviousWeek: () => void;
  onNextWeek: () => void;
  onToday: () => void;
};

/**
 * Today's date over the greeting, on Home's blue. `oneLine` puts the name on
 * the greeting's line, as the open iPhone Duo's header does. The status bar
 * sits on the blue too, so its text is white while Home shows; the root
 * layout's own style comes back when another tab is in front.
 */
export function HomeGlassGreeting({
  todayDate,
  hour,
  firstName,
  oneLine = false,
}: GreetingProps & { oneLine?: boolean }) {
  const focused = useIsFocused();
  return (
    <View style={styles.greetingCopy}>
      {focused ? <StatusBar style="light" /> : null}
      <Text fit="fixed" style={styles.eyebrow}>
        {formatHomeDateLine(todayDate)}
      </Text>
      <Text
        accessibilityRole="header"
        numberOfLines={oneLine ? 1 : undefined}
        style={styles.greeting}
      >
        {getHomeGreeting(hour)}
        {firstName ? `${oneLine ? " " : "\n"}${firstName}` : null}
      </Text>
    </View>
  );
}

/**
 * The week by where it lies, its big figure and the caption under it: your
 * hours, or with `coverage` instead of `hours` the team's coverage with its
 * open gaps; a week with nothing to measure shows its dates. The phone puts
 * the arrows beside the figure; the iPhone Duo keeps them in the side column.
 */
export function HomeGlassWeek({
  range,
  todayDate,
  timeZone,
  hours,
  coverage = null,
  shiftCount,
  loading = false,
  steps,
}: WeekProps & { steps?: StepProps }) {
  const heading = getWeekHeading(range, todayDate, timeZone);
  const coveragePercent = hours == null ? (coverage?.percent ?? null) : null;
  const figure =
    hours != null
      ? { ...splitHoursFigure(hours), label: `${hours} hours scheduled` }
      : coveragePercent != null
        ? {
            whole: String(coveragePercent),
            rest: "%",
            label: `Coverage ${coveragePercent} percent`,
          }
        : null;
  const caption =
    hours != null
      ? formatHomeWeekCaption(shiftCount, heading.dates)
      : coveragePercent != null && coverage
        ? formatHomeCoverageCaption(coverage.openGaps, heading.dates)
        : heading.dates.toUpperCase();
  const weekLabel = coveragePercent != null ? `${heading.title} · Coverage` : heading.title;

  return (
    <View>
      <View style={styles.weekLabelRow}>
        <Text fit="fixed" style={styles.eyebrow}>
          {weekLabel.toUpperCase()}
        </Text>
        {loading ? (
          <ActivityIndicator
            accessibilityLabel="Loading week"
            color={mobileHomeGlass.textSecondary}
            size="small"
            testID="period-loading"
          />
        ) : null}
      </View>
      <View style={styles.figureRow}>
        {figure ? (
          <Text accessibilityLabel={figure.label} fit="fixed" style={styles.figure}>
            {figure.whole}
            <Text fit="fixed" style={[styles.figure, styles.figureFaint]}>
              {figure.rest}
            </Text>
          </Text>
        ) : (
          // Nothing to measure: the dates take the figure's place beside the arrows.
          <Text fit="fixed" style={[styles.caption, styles.figureSpacer]}>
            {caption}
          </Text>
        )}
        {steps ? (
          <View style={styles.steps}>
            <ChromeIconButton
              accessibilityLabel="Previous week"
              onPress={steps.onPreviousWeek}
              onTint
            >
              <Ionicons color={mobileHomeGlass.text} name="chevron-back" size={18} />
            </ChromeIconButton>
            {heading.isThisWeek ? null : (
              // The way this week lies: back from a later week, forward from
              // an earlier one. Ionicons draws only the clockwise arrow.
              <ChromeIconButton accessibilityLabel="Today" onPress={steps.onToday} onTint>
                <Ionicons
                  color={mobileHomeGlass.text}
                  name="refresh-outline"
                  size={18}
                  style={range.startDate > todayDate ? styles.mirrored : undefined}
                />
              </ChromeIconButton>
            )}
            <ChromeIconButton accessibilityLabel="Next week" onPress={steps.onNextWeek} onTint>
              <Ionicons color={mobileHomeGlass.text} name="chevron-forward" size={18} />
            </ChromeIconButton>
          </View>
        ) : null}
      </View>
      {figure ? (
        <Text fit="fixed" style={styles.caption}>
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Home's top on a phone, drawn on the brand-blue gradient: today and the
 * greeting with the alerts bell, then the week with its hours and arrows,
 * then the My schedule | Team switch when there is one. The Team view passes
 * `coverage` instead of `hours`.
 */
export function HomeGlassHeader<Value extends string>({
  todayDate,
  hour,
  firstName,
  unreadCount,
  onPreviousWeek,
  onNextWeek,
  onToday,
  viewSwitch,
  sideColumn = false,
  ...week
}: GreetingProps &
  WeekProps &
  StepProps & {
    unreadCount: number;
    viewSwitch?: HomeViewSwitch<Value>;
    /** On an iPhone Duo the arrows and Today stand in the side column instead. */
    sideColumn?: boolean;
  }) {
  return (
    <View style={styles.root}>
      <View style={styles.greetingRow}>
        <HomeGlassGreeting firstName={firstName} hour={hour} todayDate={todayDate} />
        <View style={styles.bell}>
          <ChromeIconButton
            accessibilityLabel="Open alerts"
            badge={
              <NumericBadge
                count={unreadCount}
                label={`${unreadCount} unread alerts`}
                max={9}
                size="sm"
                style={styles.badge}
                tone="danger"
              />
            }
            onPress={() => router.push("/alerts")}
            onTint
          >
            <Ionicons color={mobileHomeGlass.text} name="notifications" size={19} />
          </ChromeIconButton>
        </View>
      </View>

      <View style={styles.week}>
        <HomeGlassWeek
          {...week}
          steps={sideColumn ? undefined : { onPreviousWeek, onNextWeek, onToday }}
          todayDate={todayDate}
        />
      </View>

      {viewSwitch ? (
        <SegmentedControl
          accessibilityLabel="Home view"
          options={viewSwitch.options}
          stretch
          track="tint"
          value={viewSwitch.value}
          onChange={viewSwitch.onChange}
        />
      ) : null}
    </View>
  );
}

const EYEBROW = {
  ...mobileHomeGlass.type.eyebrow,
  color: mobileHomeGlass.textSecondary,
} as const;

const styles = StyleSheet.create({
  root: {
    paddingTop: mobileSpace.sm,
    gap: mobileSpace["2xl"],
  },
  greetingRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: mobileSpace.lg,
  },
  // Grows beside the bell, but sizes to its lines: `flex: 1` would collapse
  // it to nothing in a column with no height of its own (the Duo's header).
  greetingCopy: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    gap: mobileSpace.xs,
  },
  eyebrow: EYEBROW,
  greeting: {
    ...mobileHomeGlass.type.greeting,
    color: mobileHomeGlass.text,
  },
  // About centred on the greeting's first line: the date line (16) and its
  // gap (4) above it, then half the line's 36 less half the button's 44.
  bell: {
    marginTop: mobileSpace.lg,
  },
  badge: {
    position: "absolute",
    top: -2,
    right: -2,
  },
  // A step more room above the week than between the rest.
  week: {
    marginTop: mobileSpace.sm,
  },
  weekLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: mobileSpace.sm,
    minHeight: 28,
  },
  figureRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: mobileSpace.md,
  },
  figure: {
    ...mobileHomeGlass.type.figure,
    color: mobileHomeGlass.text,
  },
  figureFaint: {
    color: mobileHomeGlass.textFaint,
  },
  figureSpacer: {
    flex: 1,
  },
  steps: {
    flexDirection: "row",
    gap: mobileSpace.sm,
  },
  mirrored: {
    transform: [{ scaleX: -1 }],
  },
  caption: {
    ...EYEBROW,
    letterSpacing: 1.4,
  },
});
