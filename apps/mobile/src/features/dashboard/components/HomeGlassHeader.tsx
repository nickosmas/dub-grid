import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { router, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import Animated from "react-native-reanimated";
import type { MobileScheduleRange } from "@dubgrid/contracts";
import { ChromeIconButton } from "../../../shared/components/ChromeIconButton";
import { ICON_CONTROL_SIZE } from "../../../shared/components/icon-control-style";
import { FitLines } from "../../../shared/components/FitLines";
import { NumericBadge } from "../../../shared/components/NumericBadge";
import { SegmentedControl } from "../../../shared/components/SegmentedControl";
import { Text } from "../../../shared/components/Text";
import { WashInk, useFixedInk, type WashTone } from "../../../shared/layout/WashInk";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileHomeGlass, mobileSpace } from "../../../shared/theme/tokens";
import { getWeekHeading } from "../../schedule/lib/week-range-label";
import {
  formatHomeCoverageCaption,
  formatHomeDateLine,
  formatHomeWeekCaption,
  splitHoursFigure,
} from "../lib/home-glass-header";

export type HomeViewSwitch<Value extends string> = {
  options: ReadonlyArray<{ value: Value; label: string }>;
  value: Value;
  onChange: (value: Value) => void;
};

type GreetingProps = {
  todayDate: string;
  /** The greeting's first line, from `useHomeGreeting`: "Good morning,". */
  greeting: string;
  firstName: string | null;
};

type WeekProps = {
  range: MobileScheduleRange;
  todayDate: string;
  timeZone?: string | null;
  hours: number | null;
  /** The Team view's figure: coverage as a whole percent, null when unmeasured. */
  coverage?: {
    percent: number | null;
    openGaps: number;
    /** Opens Coverage by area from the figure and its caption. */
    onOpen?: () => void;
  } | null;
  shiftCount: number;
  loading?: boolean;
};

type AnimatedViewProps = ComponentProps<typeof Animated.View>;

/** How the week's parts change in place, on a page that stays while its week turns. */
export type WeekMotion = Pick<AnimatedViewProps, "entering" | "exiting" | "layout"> & {
  buttonEntering: AnimatedViewProps["entering"];
  buttonExiting: AnimatedViewProps["exiting"];
};

type StepProps = {
  onPreviousWeek: () => void;
  onNextWeek: () => void;
  onToday: () => void;
};

/**
 * Today's date over the greeting, on Home's blue. The name shares the
 * greeting's line when both fit, and otherwise takes its own; `oneLine` keeps
 * it there always, as the open iPhone Duo's header does. Never more than
 * its lines: a long name shrinks the greeting and name together. The status bar
 * sits on the blue too, so its text is white while Home shows; the root
 * layout's own style comes back when another tab is in front.
 */
export function HomeGlassGreeting({
  todayDate,
  greeting,
  firstName,
  oneLine = false,
  ownsStatusBar = true,
}: GreetingProps & {
  oneLine?: boolean;
  /** Off where Home is only drawn, as in the tour, whose status bar sits on light. */
  ownsStatusBar?: boolean;
}) {
  const focused = useIsFocused() && ownsStatusBar;
  const ink = useLightInk();
  return (
    <WashInk initial="blue" style={styles.greetingCopy}>
      {(tone) => (
        <>
          {focused ? <StatusBar style="light" /> : null}
          <Text fit="fixed" style={[styles.date, ink.secondary(tone)]}>
            {formatHomeDateLine(todayDate)}
          </Text>
          {/* Its designed size at any text size; `fit` would hold it to one line. */}
          <FitLines
            accessibilityRole="header"
            allowFontScaling={false}
            maxLines={oneLine ? 1 : 2}
            style={[styles.greeting, ink.primary(tone)]}
            wrapAs={firstName && !oneLine ? `${greeting}\n${firstName}` : undefined}
          >
            {firstName ? `${greeting} ${firstName}` : greeting}
          </FitLines>
        </>
      )}
    </WashInk>
  );
}

/**
 * The week's name, then its big figure and the caption under it: your hours, or
 * with `coverage` instead of `hours` the team's coverage with the staff it needs; a
 * week with no shifts, or nothing to measure, shows its dates in the figure's
 * place. All in sentence case, the same on the calm page (owner, 2026-12-13).
 * The phone puts the arrows beside the figure; the iPhone Duo keeps them in
 * the side column.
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
  motion,
}: WeekProps & { steps?: StepProps; motion?: WeekMotion }) {
  const heading = getWeekHeading(range, todayDate);
  // With no shifts the week has no hours to show, only its dates.
  const shownHours = shiftCount > 0 || hours !== 0 ? hours : null;
  const coveragePercent = shownHours == null ? (coverage?.percent ?? null) : null;
  const figure =
    shownHours != null
      ? { ...splitHoursFigure(shownHours), label: `${shownHours} hours scheduled` }
      : coveragePercent != null
        ? {
            whole: String(coveragePercent),
            rest: "%",
            label: `Coverage ${coveragePercent} percent`,
          }
        : null;
  const caption =
    shownHours != null
      ? formatHomeWeekCaption(shiftCount, heading.dates)
      : coveragePercent != null && coverage
        ? formatHomeCoverageCaption(coverage.openGaps, heading.dates)
        : heading.dates;
  const weekLabel = coveragePercent != null ? `${heading.title} · Coverage` : heading.title;
  const openCoverage = coveragePercent != null ? coverage?.onOpen : undefined;
  const ink = useLightInk();
  const swap = motion ? { entering: motion.entering, exiting: motion.exiting } : null;
  const kind = figure ? "figure" : "dates";

  return (
    <View>
      <Animated.View key={motion ? `label-${weekLabel}` : "label"} {...swap}>
        <WashInk initial="blue" style={styles.weekLabelRow}>
          {(tone) => (
            <>
              <Text fit="fixed" style={[styles.eyebrow, ink.secondary(tone)]}>
                {weekLabel}
              </Text>
              {loading ? (
                <ActivityIndicator
                  accessibilityLabel="Loading week"
                  color={ink.secondaryColor(tone)}
                  size="small"
                  testID="period-loading"
                />
              ) : null}
            </>
          )}
        </WashInk>
      </Animated.View>
      <View style={styles.figureRow}>
        <Animated.View key={kind} {...swap} style={figure ? undefined : styles.figureSpacer}>
          {figure ? (
            <WashInk initial="blue">
              {(tone) => (
                <Pressable
                  accessibilityHint={openCoverage ? "Opens coverage by area" : undefined}
                  accessibilityRole={openCoverage ? "button" : undefined}
                  disabled={!openCoverage}
                  onPress={openCoverage}
                >
                  <Text
                    accessibilityLabel={figure.label}
                    fit="fixed"
                    style={[styles.figure, ink.primary(tone)]}
                  >
                    {figure.whole}
                    <Text fit="fixed" style={[styles.figure, styles.figureFaint, ink.faint(tone)]}>
                      {figure.rest}
                    </Text>
                  </Text>
                </Pressable>
              )}
            </WashInk>
          ) : (
            // Nothing to measure: the dates take the figure's place beside the arrows.
            <WashInk initial="blue">
              {(tone) => (
                <Text fit="fixed" numberOfLines={1} style={[styles.dates, ink.primary(tone)]}>
                  {caption}
                </Text>
              )}
            </WashInk>
          )}
        </Animated.View>
        {steps ? (
          <Animated.View layout={motion?.layout}>
            <WashInk initial="blue" style={styles.steps}>
              {(tone) => (
                <>
                  <ChromeIconButton
                    accessibilityLabel="Previous week"
                    onPress={steps.onPreviousWeek}
                    onTint={tone !== "light"}
                  >
                    <Ionicons color={ink.glyph(tone)} name="chevron-back" size={18} />
                  </ChromeIconButton>
                  {heading.isThisWeek ? null : (
                    // The way this week lies: back from a later week, forward from
                    // an earlier one. Ionicons draws only the clockwise arrow.
                    <Animated.View
                      entering={motion?.buttonEntering}
                      exiting={motion?.buttonExiting}
                    >
                      <ChromeIconButton
                        accessibilityLabel="Today"
                        onPress={steps.onToday}
                        onTint={tone !== "light"}
                      >
                        <Ionicons
                          color={ink.glyph(tone)}
                          name="refresh-outline"
                          size={18}
                          style={range.startDate > todayDate ? styles.mirrored : undefined}
                        />
                      </ChromeIconButton>
                    </Animated.View>
                  )}
                  <Animated.View layout={motion?.layout}>
                    <ChromeIconButton
                      accessibilityLabel="Next week"
                      onPress={steps.onNextWeek}
                      onTint={tone !== "light"}
                    >
                      <Ionicons color={ink.glyph(tone)} name="chevron-forward" size={18} />
                    </ChromeIconButton>
                  </Animated.View>
                </>
              )}
            </WashInk>
          </Animated.View>
        ) : null}
      </View>
      {figure ? (
        <Animated.View {...swap}>
          <WashInk initial="blue">
            {(tone) => (
              <Pressable accessible={false} disabled={!openCoverage} onPress={openCoverage}>
                <Text fit="fixed" style={[styles.caption, ink.secondary(tone)]}>
                  {caption}
                </Text>
              </Pressable>
            )}
          </WashInk>
        </Animated.View>
      ) : null}
    </View>
  );
}

/**
 * The alerts bell on Home's blue, beside the greeting: on a phone, and on an
 * open iPhone Duo held tall, which has no side column for it.
 */
export function HomeGlassBell({ unreadCount }: { unreadCount: number }) {
  const ink = useLightInk();
  return (
    <WashInk initial="blue" style={styles.bell}>
      {(tone) => (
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
          onTint={tone !== "light"}
        >
          <Ionicons color={ink.glyph(tone)} name="notifications" size={19} />
        </ChromeIconButton>
      )}
    </WashInk>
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
  greeting,
  firstName,
  unreadCount,
  onPreviousWeek,
  onNextWeek,
  onToday,
  viewSwitch,
  sideColumn = false,
  ownsStatusBar = true,
  ...week
}: GreetingProps &
  WeekProps &
  StepProps & {
    unreadCount: number;
    viewSwitch?: HomeViewSwitch<Value>;
    /** On an iPhone Duo the arrows and Today stand in the side column instead. */
    sideColumn?: boolean;
    ownsStatusBar?: boolean;
  }) {
  return (
    <View style={styles.root}>
      <View style={styles.greetingRow}>
        <HomeGlassGreeting
          firstName={firstName}
          greeting={greeting}
          ownsStatusBar={ownsStatusBar}
          todayDate={todayDate}
        />
        <HomeGlassBell unreadCount={unreadCount} />
      </View>

      <View style={styles.week}>
        <HomeGlassWeek
          {...week}
          steps={sideColumn ? undefined : { onPreviousWeek, onNextWeek, onToday }}
          todayDate={todayDate}
        />
      </View>

      {viewSwitch ? (
        <View style={styles.viewSwitch}>
          <SegmentedControl
            accessibilityLabel="Home view"
            fixedLabels
            options={viewSwitch.options}
            stretch
            track="tint"
            value={viewSwitch.value}
            onChange={viewSwitch.onChange}
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * Home's white type turned to the theme's ink once it scrolls onto the light
 * end of the wash; off the wash, or over the blue, nothing is added.
 */
function useLightInk() {
  const mobileColors = useMobileColors();
  const fixed = useFixedInk();
  const onLight = (tone: WashTone | null) => tone === "light";
  const primary = (tone: WashTone | null) =>
    fixed?.primary ?? (onLight(tone) ? mobileColors.textPrimary : mobileHomeGlass.text);
  const secondary = (tone: WashTone | null) =>
    fixed?.secondary ??
    (onLight(tone) ? mobileColors.textSecondary : mobileHomeGlass.textSecondary);
  return {
    primary: (tone: WashTone | null) => ({ color: primary(tone) }),
    secondary: (tone: WashTone | null) => ({ color: secondary(tone) }),
    secondaryColor: secondary,
    /** The figure's unit: over a picture no fainter than its other small words. */
    faint: (tone: WashTone | null) =>
      fixed
        ? { color: fixed.secondary }
        : onLight(tone)
          ? { color: mobileColors.textSubtle }
          : null,
    /** A button's glyph: white on the blue's dark glass, ink on the light's. */
    glyph: primary,
  };
}

const EYEBROW = {
  ...mobileHomeGlass.type.eyebrow,
  color: mobileHomeGlass.textSecondary,
} as const;

const styles = StyleSheet.create({
  root: {
    paddingTop: mobileSpace.sm,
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
  },
  date: {
    ...mobileHomeGlass.type.date,
    color: mobileHomeGlass.textSecondary,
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
  week: {
    marginTop: mobileSpace["3xl"],
  },
  viewSwitch: {
    marginTop: mobileSpace["2xl"],
  },
  weekLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: mobileSpace.sm,
    minHeight: mobileHomeGlass.type.eyebrow.lineHeight,
  },
  // As tall as the arrows, so the week's name sits right over them.
  figureRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: mobileSpace.md,
    minHeight: ICON_CONTROL_SIZE,
  },
  figure: {
    ...mobileHomeGlass.type.figure,
    color: mobileHomeGlass.text,
  },
  figureFaint: {
    color: mobileHomeGlass.textFaint,
  },
  dates: {
    ...mobileHomeGlass.type.dates,
    color: mobileHomeGlass.text,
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
    ...mobileHomeGlass.type.caption,
    color: mobileHomeGlass.textSecondary,
  },
});
