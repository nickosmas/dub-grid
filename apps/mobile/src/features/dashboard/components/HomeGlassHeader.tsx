import { useEffect, useMemo, useRef } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { router, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SvgXml } from "react-native-svg";
import type { MobileScheduleRange } from "@dubgrid/contracts";
import type { HolidayArt, HolidayLook } from "@dubgrid/domain";
import { ChromeIconButton } from "../../../shared/components/ChromeIconButton";
import { ICON_CONTROL_SIZE } from "../../../shared/components/icon-control-style";
import { FitLines } from "../../../shared/components/FitLines";
import { FitText } from "../../../shared/components/FitText";
import { NumericBadge } from "../../../shared/components/NumericBadge";
import { SegmentedControl } from "../../../shared/components/SegmentedControl";
import { Text } from "../../../shared/components/Text";
import { WashInk, type WashTone } from "../../../shared/layout/WashInk";
import { GlassSkyProvider, washGlassTint } from "../../../shared/layout/GlassSky";
import { useIsDarkMode } from "../../../shared/providers/ThemeModeProvider";
import { homeWash } from "../../../shared/theme/home-wash";
import { mobileHomeGlass, mobileSpace } from "../../../shared/theme/tokens";
import { moonAge } from "../../calm-home/art/moon";
import { getWeekHeading, TODAY_ICON, todayLies } from "../../schedule/lib/week-range-label";
import { homeHolidayArt } from "../art/holiday-art";
import {
  formatHomeCoverageCaption,
  formatHomeDateLine,
  formatHomeWeekCaption,
  splitHoursFigure,
} from "../lib/home-glass-header";
import { useHeroAmbient } from "./HeroAmbient";
import { AppIcon } from "../../../shared/components/AppIcon";

/** A day worth a word's drawing on Home, from `useHomeGreeting`. */
export type HomeHolidayDrawing = {
  art: HolidayArt | null;
  /** The sun is down where the organization is. */
  night: boolean;
  /** Which of the day's drawings this visit shows. */
  pick: number;
  /** The calendar year where the organization is, which New Year's balloons spell. */
  year?: number;
};

// The drawing's space beside the week: taller than the week's own type, so a
// week with no figure keeps the same height and nothing moves between weeks.
const DRAWING_SIZE = 152;
/** Dates up to this long ("Dec 20 - 26") always fit beside the arrows; longer ones may shrink. */
const SHORT_DATES = 14;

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
  return (
    <WashInk initial="blue" style={styles.greetingCopy}>
      {(tone) => (
        <>
          {focused ? <StatusBar style="light" /> : null}
          <Text fit="fixed" style={[styles.date, LIGHT_INK.secondary(tone)]}>
            {formatHomeDateLine(todayDate)}
          </Text>
          {/* Its designed size at any text size; `fit` would hold it to one line. */}
          <FitLines
            accessibilityRole="header"
            allowFontScaling={false}
            maxLines={oneLine ? 1 : 2}
            style={[styles.greeting, LIGHT_INK.primary(tone)]}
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
 * The phone puts the arrows beside the figure, or under the week when a
 * holiday's drawing stands there; the iPhone Duo keeps them in the side column.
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
  drawing = null,
  onDrawingLayout,
}: WeekProps & {
  steps?: StepProps;
  /** A holiday's drawing, as SVG, to stand beside the week. */
  drawing?: string | null;
  onDrawingLayout?: (event: LayoutChangeEvent) => void;
}) {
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
  // While another week loads its figure isn't known, only its dates, so the
  // caption's line stays empty rather than close up: the arrows would move
  // under the finger that is stepping with them.
  const hadCaption = useRef(false);
  const hasFigure = figure != null;
  useEffect(() => {
    if (!loading) hadCaption.current = hasFigure;
  }, [hasFigure, loading]);
  const holdsCaption = loading && !hasFigure && hadCaption.current;
  // On a holiday the drawing stands beside the week, and any arrows move under it.
  const beside = drawing != null;

  const stepButtons = steps ? (
    <WashInk initial="blue" piece="control" style={styles.steps}>
      {(tone) => (
        <>
          {/* First, so the arrows stay under the finger as it comes and goes. */}
          {heading.isThisWeek ? null : (
            <ChromeIconButton
              accessibilityLabel="Today"
              onPress={steps.onToday}
              onTint={tone !== "light"}
            >
              <AppIcon
                color={LIGHT_INK.glyph(tone)}
                name={TODAY_ICON[todayLies(range.startDate, todayDate)]}
                size={18}
              />
            </ChromeIconButton>
          )}
          <ChromeIconButton
            accessibilityLabel="Previous week"
            onPress={steps.onPreviousWeek}
            onTint={tone !== "light"}
          >
            <AppIcon color={LIGHT_INK.glyph(tone)} name="back" size={18} />
          </ChromeIconButton>
          <ChromeIconButton
            accessibilityLabel="Next week"
            onPress={steps.onNextWeek}
            onTint={tone !== "light"}
          >
            <AppIcon color={LIGHT_INK.glyph(tone)} name="forward" size={18} />
          </ChromeIconButton>
        </>
      )}
    </WashInk>
  ) : null;
  const label = (
    <WashInk initial="blue" style={styles.weekLabelRow}>
      {(tone) => (
        <>
          <Text fit="fixed" style={[styles.eyebrow, LIGHT_INK.secondary(tone)]}>
            {weekLabel}
          </Text>
          {loading ? (
            <ActivityIndicator
              accessibilityLabel="Loading week"
              color={LIGHT_INK.secondaryColor(tone)}
              size="small"
              testID="period-loading"
            />
          ) : null}
        </>
      )}
    </WashInk>
  );
  const figureRow = (
    <View style={styles.figureRow}>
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
                style={[styles.figure, LIGHT_INK.primary(tone)]}
              >
                {figure.whole}
                <Text
                  fit="fixed"
                  style={[styles.figure, styles.figureFaint, LIGHT_INK.faint(tone)]}
                >
                  {figure.rest}
                </Text>
              </Text>
            </Pressable>
          )}
        </WashInk>
      ) : (
        // Nothing to measure: the dates take the figure's place.
        <WashInk initial="blue" style={styles.figureSpacer}>
          {(tone) =>
            // Beside a drawing the dates may take a second line: the drawing
            // is taller than both, so nothing moves. In a row with the arrows
            // they shrink to fit, so a week across two years keeps its end.
            beside ? (
              <Text
                allowFontScaling={false}
                ellipsizeMode="tail"
                numberOfLines={2}
                style={[styles.dates, LIGHT_INK.primary(tone)]}
              >
                {caption}
              </Text>
            ) : (
              <FitText
                align="start"
                fit="fixed"
                waitsForFit={caption.length > SHORT_DATES}
                style={[styles.dates, LIGHT_INK.primary(tone)]}
              >
                {caption}
              </FitText>
            )
          }
        </WashInk>
      )}
      {steps && !beside ? stepButtons : null}
    </View>
  );
  const captionLine = (
    <>
      {figure ? (
        <WashInk initial="blue">
          {(tone) => (
            <Pressable accessible={false} disabled={!openCoverage} onPress={openCoverage}>
              <Text fit="fixed" style={[styles.caption, LIGHT_INK.secondary(tone)]}>
                {caption}
              </Text>
            </Pressable>
          )}
        </WashInk>
      ) : holdsCaption ? (
        <View style={styles.captionPlace} testID="week-caption-place" />
      ) : null}
    </>
  );

  if (beside) {
    return (
      <View>
        <View style={styles.besideDrawing}>
          <View style={styles.weekCopy}>
            {label}
            {figureRow}
            {captionLine}
          </View>
          <HolidayDrawing xml={drawing} onLayout={onDrawingLayout} />
        </View>
        {steps ? <View style={styles.stepsRow}>{stepButtons}</View> : null}
      </View>
    );
  }
  return (
    <View>
      {label}
      {figureRow}
      {captionLine}
    </View>
  );
}

/** The day's drawing as SVG, or null on an ordinary day. Tonight's moon is drawn in its real phase. */
function useHolidayDrawing(holiday: HomeHolidayDrawing | null): string | null {
  const { art = null, night = false, pick = 0, year } = holiday ?? {};
  return useMemo(
    () => (art ? homeHolidayArt(art, night, pick, moonAge(new Date()), year) : null),
    [art, night, pick, year],
  );
}

/**
 * The week over an open iPhone Duo's list, which has its greeting and switch
 * in a header of its own: the same figure and, on a holiday, the same drawing
 * and falling pieces as a phone's top, scrolling with the list.
 */
export function DuoHomeWeek({
  holiday = null,
  ...week
}: WeekProps & { holiday?: HomeHolidayDrawing | null }) {
  const drawing = useHolidayDrawing(holiday);
  const ambient = useHeroAmbient(holiday?.art ?? null, holiday?.night ?? false, true);
  return (
    <View ref={ambient.rootRef} onLayout={ambient.onRootLayout}>
      {ambient.layer}
      <View onLayout={ambient.track.week}>
        <HomeGlassWeek {...week} drawing={drawing} onDrawingLayout={ambient.track.drawing} />
      </View>
    </View>
  );
}

/** A holiday's drawing beside the week. */
function HolidayDrawing({
  xml,
  onLayout,
}: {
  xml: string;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.drawing}
      onLayout={onLayout}
    >
      <SvgXml height="100%" width="100%" xml={xml} />
    </View>
  );
}

/**
 * The alerts bell on Home's blue, beside the greeting: on a phone, and on an
 * open iPhone Duo held tall, which has no side column for it.
 */
export function HomeGlassBell({ unreadCount }: { unreadCount: number }) {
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
          <AppIcon color={LIGHT_INK.glyph(tone)} name="alerts" size={19} />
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
  holiday = null,
  look = null,
  ...week
}: GreetingProps &
  WeekProps &
  StepProps & {
    unreadCount: number;
    viewSwitch?: HomeViewSwitch<Value>;
    /** On an iPhone Duo the arrows and Today stand in the side column instead. */
    sideColumn?: boolean;
    ownsStatusBar?: boolean;
    holiday?: HomeHolidayDrawing | null;
    /** The holiday look the wash behind wears, whose hue the switch's thumb takes. */
    look?: HolidayLook | null;
  }) {
  const isDark = useIsDarkMode();
  const drawing = useHolidayDrawing(holiday);
  const ambient = useHeroAmbient(holiday?.art ?? null, holiday?.night ?? false);
  return (
    <GlassSkyProvider value={washGlassTint(look, isDark)}>
      <View ref={ambient.rootRef} style={styles.root} onLayout={ambient.onRootLayout}>
        {ambient.layer}
        <View style={styles.greetingRow} onLayout={ambient.track.greeting}>
          <HomeGlassGreeting
            firstName={firstName}
            greeting={greeting}
            ownsStatusBar={ownsStatusBar}
            todayDate={todayDate}
          />
          <HomeGlassBell unreadCount={unreadCount} />
        </View>

        <View style={styles.week} onLayout={ambient.track.week}>
          <HomeGlassWeek
            {...week}
            drawing={drawing}
            onDrawingLayout={ambient.track.drawing}
            steps={sideColumn ? undefined : { onPreviousWeek, onNextWeek, onToday }}
            todayDate={todayDate}
          />
        </View>

        {viewSwitch ? (
          <View style={styles.viewSwitch} onLayout={ambient.track.switch}>
            <SegmentedControl
              accessibilityLabel="Home view"
              fixedLabels
              options={viewSwitch.options}
              sky={homeWash(look, true).colors[0]}
              stretch
              track="tint"
              value={viewSwitch.value}
              onChange={viewSwitch.onChange}
            />
          </View>
        ) : null}
      </View>
    </GlassSkyProvider>
  );
}

/**
 * Home's white type turned near-black once it scrolls past the blue; off the
 * wash, or over the blue, nothing is added.
 */
const onLight = (tone: WashTone | null) => tone === "light";
const LIGHT_INK = {
  primary: (tone: WashTone | null) => (onLight(tone) ? { color: mobileHomeGlass.inkOnPale } : null),
  secondary: (tone: WashTone | null) =>
    onLight(tone) ? { color: mobileHomeGlass.inkOnPale } : null,
  secondaryColor: (tone: WashTone | null) =>
    onLight(tone) ? mobileHomeGlass.inkOnPale : mobileHomeGlass.textSecondary,
  faint: (tone: WashTone | null) => (onLight(tone) ? { color: mobileHomeGlass.inkOnPale } : null),
  /** A button's glyph: white on the blue's dark glass, ink on the light's. */
  glyph: (tone: WashTone | null) =>
    onLight(tone) ? mobileHomeGlass.inkOnPale : mobileHomeGlass.text,
};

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
  besideDrawing: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: mobileSpace.md,
  },
  weekCopy: {
    flexGrow: 1,
    flexShrink: 0,
  },
  drawing: {
    width: DRAWING_SIZE,
    height: DRAWING_SIZE,
    flexShrink: 1,
    minWidth: 0,
  },
  stepsRow: {
    marginTop: mobileSpace.sm,
    flexDirection: "row",
    justifyContent: "flex-end",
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
  captionPlace: {
    height: mobileHomeGlass.type.caption.lineHeight,
  },
  figureSpacer: {
    flex: 1,
  },
  steps: {
    flexDirection: "row",
    gap: mobileSpace.sm,
  },
  caption: {
    ...mobileHomeGlass.type.caption,
    color: mobileHomeGlass.textSecondary,
  },
});
