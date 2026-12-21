import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type LayoutRectangle,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SvgXml } from "react-native-svg";
import type { MobileScheduleRange } from "@dubgrid/contracts";
import type { HolidayArt } from "@dubgrid/domain";
import { ChromeIconButton } from "../../../shared/components/ChromeIconButton";
import { ICON_CONTROL_SIZE } from "../../../shared/components/icon-control-style";
import { FitLines } from "../../../shared/components/FitLines";
import { FitText } from "../../../shared/components/FitText";
import { NumericBadge } from "../../../shared/components/NumericBadge";
import { SegmentedControl } from "../../../shared/components/SegmentedControl";
import { Text } from "../../../shared/components/Text";
import { WashInk, type WashTone } from "../../../shared/layout/WashInk";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileHomeGlass, mobileSpace } from "../../../shared/theme/tokens";
import { moonAge } from "../../calm-home/art/moon";
import { getWeekHeading } from "../../schedule/lib/week-range-label";
import { heroAmbient, type AmbientRect } from "../art/hero-ambient";
import { homeHolidayArt } from "../art/holiday-art";
import {
  formatHomeCoverageCaption,
  formatHomeDateLine,
  formatHomeWeekCaption,
  splitHoursFigure,
} from "../lib/home-glass-header";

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

// The drawings are sized for a phone's top; an iPhone Duo's is wider.
const DRAWING_MAX_WIDTH = 500;
// The drawing's space beside the week: taller than the week's own type, so a
// week with no figure keeps the same height and nothing moves between weeks.
const DRAWING_SIZE = 152;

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
  const ink = useLightInk();
  // On a holiday the drawing stands beside the week, and the arrows move under it.
  const beside = drawing != null && steps != null;

  const stepButtons = steps ? (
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
          )}
          <ChromeIconButton
            accessibilityLabel="Next week"
            onPress={steps.onNextWeek}
            onTint={tone !== "light"}
          >
            <Ionicons color={ink.glyph(tone)} name="chevron-forward" size={18} />
          </ChromeIconButton>
        </>
      )}
    </WashInk>
  ) : null;
  const label = (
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
                style={[styles.dates, ink.primary(tone)]}
              >
                {caption}
              </Text>
            ) : (
              <FitText align="start" fit="fixed" style={[styles.dates, ink.primary(tone)]}>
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
              <Text fit="fixed" style={[styles.caption, ink.secondary(tone)]}>
                {caption}
              </Text>
            </Pressable>
          )}
        </WashInk>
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
        <View style={styles.stepsRow}>{stepButtons}</View>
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
  holiday = null,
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
  }) {
  const { width } = useWindowDimensions();
  // Tonight's moon: a drawing's moon is drawn in its real phase.
  const drawing =
    holiday?.art && !sideColumn && width <= DRAWING_MAX_WIDTH
      ? homeHolidayArt(holiday.art, holiday.night, holiday.pick, moonAge(new Date()), holiday.year)
      : null;
  const ambient = useHeroAmbient(drawing ? (holiday?.art ?? null) : null, holiday?.night ?? false);
  return (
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

type AmbientPart = "greeting" | "week" | "drawing" | "switch";

/**
 * What falls across Home's top on a holiday: from the screen's edges and top
 * down to the foot of the header, behind everything, faint over the greeting,
 * the week's words and arrows and the switch, full beside the drawing.
 */
function useHeroAmbient(art: HolidayArt | null, night: boolean) {
  const { width: windowWidth } = useWindowDimensions();
  const rootRef = useRef<View>(null);
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const [rootHeight, setRootHeight] = useState(0);
  const [parts, setParts] = useState<Partial<Record<AmbientPart, LayoutRectangle>>>({});

  const onRootLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const next = event.nativeEvent.layout.height;
      setRootHeight((current) => (current === next ? current : next));
      // Measured once, at rest: the layer reaches from the screen's top-left
      // corner, and scrolls with the header from there.
      if (art) {
        rootRef.current?.measureInWindow((x, y) => setOrigin((current) => current ?? { x, y }));
      }
    },
    [art],
  );
  const track = useMemo(() => {
    const on = (part: AmbientPart) => (event: LayoutChangeEvent) => {
      const next = event.nativeEvent.layout;
      setParts((current) => {
        const was = current[part];
        return was &&
          was.x === next.x &&
          was.y === next.y &&
          was.width === next.width &&
          was.height === next.height
          ? current
          : { ...current, [part]: next };
      });
    };
    return {
      greeting: on("greeting"),
      week: on("week"),
      drawing: on("drawing"),
      switch: on("switch"),
    };
  }, []);

  const text = useMemo(() => {
    if (!origin) return [];
    const { greeting, week, drawing, switch: viewSwitch } = parts;
    const shift = (rect: LayoutRectangle): AmbientRect => ({
      x: rect.x + origin.x,
      y: rect.y + origin.y,
      width: rect.width,
      height: rect.height,
    });
    const rects: AmbientRect[] = [];
    if (greeting) rects.push(shift(greeting));
    if (viewSwitch) rects.push(shift(viewSwitch));
    if (week && drawing) {
      // The week's words stand left of the drawing; its arrows sit under it.
      rects.push(shift({ ...week, width: drawing.x - mobileSpace.md }));
      const below = drawing.y + drawing.height;
      rects.push(shift({ ...week, y: week.y + below, height: week.height - below }));
    } else if (week) {
      rects.push(shift(week));
    }
    return rects;
  }, [origin, parts]);
  const focus = useMemo<AmbientRect | null>(
    () =>
      origin && parts.drawing
        ? { ...parts.drawing, x: parts.drawing.x + origin.x, y: parts.drawing.y + origin.y }
        : null,
    [origin, parts.drawing],
  );

  const height = origin ? origin.y + rootHeight : 0;
  const xml = useMemo(
    () => (art && origin ? heroAmbient(art, night, windowWidth, height, text, focus) : null),
    [art, night, origin, windowWidth, height, text, focus],
  );
  const layer =
    xml && origin ? (
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={[styles.ambient, { left: -origin.x, top: -origin.y, width: windowWidth, height }]}
      >
        <SvgXml height="100%" width="100%" xml={xml} />
      </View>
    ) : null;
  return { rootRef, onRootLayout, track, layer };
}

/**
 * Home's white type turned to the theme's ink once it scrolls onto the light
 * end of the wash; off the wash, or over the blue, nothing is added.
 */
function useLightInk() {
  const mobileColors = useMobileColors();
  const onLight = (tone: WashTone | null) => tone === "light";
  return {
    primary: (tone: WashTone | null) =>
      onLight(tone) ? { color: mobileColors.textPrimary } : null,
    secondary: (tone: WashTone | null) =>
      onLight(tone) ? { color: mobileColors.textSecondary } : null,
    secondaryColor: (tone: WashTone | null) =>
      onLight(tone) ? mobileColors.textSecondary : mobileHomeGlass.textSecondary,
    faint: (tone: WashTone | null) => (onLight(tone) ? { color: mobileColors.textSubtle } : null),
    /** A button's glyph: white on the blue's dark glass, ink on the light's. */
    glyph: (tone: WashTone | null) =>
      onLight(tone) ? mobileColors.textPrimary : mobileHomeGlass.text,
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
  ambient: {
    position: "absolute",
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
