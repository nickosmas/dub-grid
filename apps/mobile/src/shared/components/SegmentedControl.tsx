import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
} from "react";
import { LayoutChangeEvent, StyleSheet, useWindowDimensions, View } from "react-native";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { NativeGlassSwitch } from "../../../modules/glass-switch";
import { Text } from "./Text";
import { NumericBadge } from "./NumericBadge";
import { Pressable } from "./Pressable";
import Animated, {
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { hapticSelection } from "../lib/haptics";
import { glideVelocity } from "../motion/glideVelocity";
import { clampToStops, nearestStop, releaseStop, thumbWidthAt } from "../motion/segment-drag";
import { useMotionPreference } from "../motion/useMotionPreference";
import { useWashInk } from "../layout/WashInk";
import { useMobileColors, useThemeMode } from "../providers/ThemeModeProvider";
import { skyThumb } from "../theme/sky-thumb";
import {
  mobileElevation,
  mobileHomeGlass,
  mobileMotion,
  mobilePillOverflow,
  mobileControl,
  mobileRadii,
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../theme/tokens";

// Fixed for the app's run: the glass APIs are a property of the OS version.
const HAS_LIQUID_GLASS = isLiquidGlassAvailable();

export type SegmentedControlSize = "sm" | "md";

export type SegmentedOption<Value extends string> = {
  value: Value;
  label: string;
  /**
   * Optional count badge, drawn exactly as `ScrollableTabStrip` draws its own —
   * a count belongs in a pill beside the label, not spelled into it as
   * `Label (12)`. Omit entirely for controls that don't count anything; a zero
   * renders no badge, same as the strip.
   */
  count?: number;
};

const SIZE = {
  sm: { height: mobileControl.sm, paddingHorizontal: mobileSpace.md, labelVariant: "body" },
  md: { height: mobileControl.md, paddingHorizontal: mobileSpace.lg, labelVariant: "bodyStrong" },
} as const satisfies Record<
  SegmentedControlSize,
  { height: number; paddingHorizontal: number; labelVariant: keyof typeof mobileText }
>;

/** The track's outline on Home's night sky: a faint hairline (owner, 2026-12-18). */
const TRACK_RIM = StyleSheet.hairlineWidth;
/** Inset of the thumb inside the track, on all four sides. */
const TRACK_PADDING = 2;

/**
 * Critically damped, so the thumb glides in and stops without bouncing.
 * `snappy` overshoots by a few points, which at the track's end pressed the
 * thumb into the border before it settled back.
 */
const THUMB_SPRING = { damping: 40, stiffness: 400, mass: 1 } as const;

/** Sideways travel before a touch on the thumb drags it, and vertical travel that leaves it to the page. */
const DRAG_START = 6;
const DRAG_FAIL = 10;

/**
 * On Liquid Glass the solid thumb turns to a clear lens while it slides or is
 * held, a little proud of the track, then settles back (owner, 2026-12-22).
 * The labels stay above it: glass over them blurs and ghosts the words. Light
 * keeps most of the white, which the dark chosen label needs to read on.
 */
const LENS = {
  fill: { dark: 0, light: 0.7 },
  growX: 6,
  growY: 5,
  inMs: 60,
  holdMs: 230,
  outMs: 180,
} as const;

type SegmentedControlProps<Value extends string> = {
  options: ReadonlyArray<SegmentedOption<Value>>;
  value: Value;
  onChange: (value: Value) => void;
  size?: SegmentedControlSize;
  disabled?: boolean;
  /**
   * `"background"` fills the track with the theme's ground (white in light,
   * black in dark) instead of the neutral grey, for a control sitting on a
   * coloured wash where a grey box reads as a patch. The thumb is unchanged.
   * `"tint"` is for a control on Home's brand-blue top: a frosted track
   * with white labels and a raised white thumb (dark: a lighter frost).
   * `"plain"` is the quiet one: the gray track with the chosen segment raised
   * in the surface color and dark ink, as iOS draws it, for a header that
   * wants no brand color (Home's Month on an open iPhone Duo).
   * `"pale"` is for a pale picture in the light theme (the calm Home's sky):
   * a see-through darker track with a white thumb and dark labels.
   * On iOS 26 `"tint"` and `"pale"` are Liquid Glass, like the round buttons
   * beside them, under the same solid thumb (owner, 2026-12-22).
   */
  track?: "neutral" | "background" | "tint" | "plain" | "pale";
  /** On `"tint"`, the color behind the control: the dark theme's thumb takes its hue. Home's blue when left out. */
  sky?: string;
  /** The dark theme's track wears a veil: over a calm picture, or at the bright top of a wash. */
  veiled?: boolean;
  /**
   * Spreads the track across its row and gives every segment an equal
   * share, for a label set that no longer fits a content-sized pill (the
   * larger accessibility text sizes). The thumb still follows the measured
   * segment, so nothing else changes.
   */
  stretch?: boolean;
  /** Labels at their designed size whatever the system text size, for a header's switch. */
  fixedLabels?: boolean;
  accessibilityLabel?: string;
};

/**
 * On Home an iPhone with Liquid Glass gets UIKit's own control, whose sliding
 * thumb bends the labels under it (owner, 2026-12-23); no public glass effect
 * does. Everywhere else the control is drawn here.
 */
export function SegmentedControl<Value extends string>(props: SegmentedControlProps<Value>) {
  const { options, stretch, track = "neutral" } = props;
  const isHomeSwitch = stretch && (track === "tint" || track === "pale" || track === "plain");
  if (NativeGlassSwitch && HAS_LIQUID_GLASS && isHomeSwitch && !options.some((o) => o.count)) {
    return <GlassSegmentedControl {...props} track={track} NativeSwitch={NativeGlassSwitch} />;
  }
  return <DrawnSegmentedControl {...props} />;
}

const glassSwitchStyles = StyleSheet.create({
  rim: {
    ...StyleSheet.absoluteFill,
    borderRadius: mobileRadii.pill,
    borderWidth: TRACK_RIM,
  },
});

/** The colors of the drawn control, on UIKit's own track and thumb. */
function GlassSegmentedControl<Value extends string>({
  options,
  value,
  onChange,
  size = "md",
  disabled = false,
  track,
  sky,
  accessibilityLabel,
  NativeSwitch,
}: SegmentedControlProps<Value> & {
  track: "tint" | "pale" | "plain";
  NativeSwitch: NonNullable<typeof NativeGlassSwitch>;
}) {
  const mobileColors = useMobileColors();
  const isDark = useThemeMode().resolvedTheme === "dark";
  const wash = useWashInk("blue");
  const onBlue = track === "tint" && wash.tone !== "light";
  const theme = isDark ? "dark" : "light";
  const { fontFamily, fontSize } = mobileText[SIZE[size].labelVariant];

  const tintThumb = useMemo(
    () =>
      isDark ? skyThumb(sky ?? mobileHomeGlass.dark.gradient[0]) : mobileHomeGlass.light.thumb,
    [isDark, sky],
  );
  const plainThumb = isDark ? mobileColors.controlNeutralBorder : mobileColors.surface;
  const thumbColor =
    track === "tint" ? tintThumb : track === "pale" ? mobileHomeGlass.pale.thumb : plainThumb;

  const rimColor =
    track === "pale"
      ? mobileHomeGlass.pale.trackEdge
      : onBlue
        ? mobileHomeGlass[theme].trackRim
        : mobileColors.controlNeutralBorder;

  return (
    <View
      ref={wash.ref}
      onLayout={wash.onLayout}
      style={{ alignSelf: "stretch", height: SIZE[size].height }}
    >
      {/* Under the control, so the sliding lens bends the line too (owner, 2026-12-23). */}
      <View pointerEvents="none" style={[glassSwitchStyles.rim, { borderColor: rimColor }]} />
      <NativeSwitch
        chosenColor={
          track === "tint" ? mobileHomeGlass[theme].thumbLabel : mobileColors.textPrimary
        }
        colorScheme={onBlue ? "dark" : track === "pale" ? "light" : theme}
        fontFamily={fontFamily}
        fontSize={fontSize}
        idleColor={onBlue ? mobileHomeGlass.text : mobileColors.textSecondary}
        isEnabled={!disabled}
        label={accessibilityLabel}
        labels={options.map((option) => option.label)}
        selectedIndex={options.findIndex((option) => option.value === value)}
        style={StyleSheet.absoluteFill}
        thumbColor={thumbColor}
        onSelect={({ nativeEvent }) => {
          const next = options[nativeEvent.index];
          if (!next || next.value === value) return;
          hapticSelection();
          // UIKit has already moved the thumb; the page follows when it's ready.
          startTransition(() => onChange(next.value));
        }}
      />
    </View>
  );
}

/**
 * A pill track with a single sliding thumb, styled after a native
 * iOS/Android segmented control tinted with the app's accent color: a raised
 * theme-blue thumb travels behind the selected label, with its own shadow so
 * it reads as floating above the neutral track rather than as a flat fill.
 *
 * Replaces the two hand-rolled segmented controls (the dashboard period toggle
 * and the requests tab strip), which both drew a *per-segment* background. A
 * shared thumb that travels is the difference between "three buttons, one of
 * which is filled" and a control that reads as one thing.
 */
function DrawnSegmentedControl<Value extends string>({
  options,
  value,
  onChange,
  size = "md",
  disabled = false,
  track = "neutral",
  sky,
  veiled = false,
  stretch = false,
  fixedLabels = false,
  accessibilityLabel,
}: SegmentedControlProps<Value>) {
  const mobileColors = useMobileColors();
  const { resolvedTheme } = useThemeMode();
  const isDark = resolvedTheme === "dark";
  const metrics = SIZE[size];
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const edgeless = track === "tint" || track === "pale";
  const glassy = edgeless && HAS_LIQUID_GLASS;
  const darkThumb = useMemo(
    () =>
      track === "tint" && isDark
        ? { backgroundColor: skyThumb(sky ?? mobileHomeGlass.dark.gradient[0]) }
        : null,
    [isDark, sky, track],
  );
  const { enabled: motionEnabled, d } = useMotionPreference();

  // Each segment reports its own position and width.
  //
  // The track is content-sized (`alignSelf: "flex-start"`), so segments must
  // size to their labels — "Day" and "2 Weeks" are not the same width, and a
  // `flex: 1` child inside an auto-width row collapses to zero under Yoga,
  // which renders the control as an empty pill. Equal fractions would also
  // leave the thumb misaligned against those labels.
  const [layouts, setLayouts] = useState<Record<string, { x: number; width: number }>>({});
  const handleSegmentLayout = useCallback((optionValue: string, event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    setLayouts((current) => {
      const previous = current[optionValue];
      if (previous && previous.x === x && previous.width === width) return current;
      return { ...current, [optionValue]: { x, width } };
    });
  }, []);

  // The chosen segment moves the moment it is tapped; the screen's own
  // update follows as a transition, so a heavy view switch can't hold the
  // thumb still until it has rendered.
  const [shown, setShown] = useOptimistic(value);

  // Stretched, every segment gets an equal share but never less than the
  // widest label needs, so no label is ever cut short (owner, 2026-12-01). The
  // segments first lay out at their own widths to measure that, once per set
  // of labels and text size; a share too small makes the track grow instead.
  const { fontScale } = useWindowDimensions();
  const fitKey = `${options.map((option) => option.label).join("\u0000")}:${fontScale}:${size}`;
  const [fit, setFit] = useState<{ key: string; minWidth: number } | null>(null);
  const measuring = stretch && fit?.key !== fitKey;
  useEffect(() => {
    if (!measuring) return;
    const widths = options.map((option) => layouts[option.value]?.width);
    if (widths.some((width) => width == null)) return;
    setFit({ key: fitKey, minWidth: Math.ceil(Math.max(...(widths as number[]))) });
  }, [fitKey, layouts, measuring, options]);

  // On Home's wash the tint track stays frosted throughout (owner,
  // 2026-12-01); its idle labels are white over the blue and take the
  // theme's ink once it scrolls onto the light.
  const wash = useWashInk("blue");
  const onBlue = track === "tint" && wash.tone !== "light";
  // The faint outline follows the sky, not the theme: wherever the words are
  // white on a deep ground (owner, 2026-12-18). Glass draws a rim of its own.
  const nightRim = onBlue && !glassy;
  const glassScheme = onBlue ? "dark" : "light";
  const glassTint =
    track === "pale"
      ? mobileHomeGlass.pale.glassTint
      : isDark && veiled
        ? mobileHomeGlass.dark.veil
        : undefined;

  // Resolved on the JS thread, never inside the worklet below: Reanimated
  // serializes a captured non-worklet function as a remote-function *object*,
  // so calling `d()` on the UI thread throws "d is not a function (it is
  // Object)". Worklets may only close over the resulting number. This branch
  // only runs under reduce-motion, which is why it stayed latent.
  const reducedDuration = d(mobileMotion.duration.fast);

  // Where the thumb rests with no offset, read from its own layout: segment
  // positions are measured from the track's outer edge, and adding them to
  // the thumb's resting inset counted the border and padding twice, so the
  // thumb sat off centre and ran into the track's right edge.
  const [thumbOrigin, setThumbOrigin] = useState<number | null>(null);
  const thumbX = useSharedValue(0);
  const thumbWidth = useSharedValue(0);
  const thumbShown = useSharedValue(0);
  const placedValue = useRef<string | null>(null);
  const [lifted, setLifted] = useState(false);
  const lift = useSharedValue(0);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragging = useRef(false);
  const hasLens = glassy && motionEnabled;
  const lensFill = LENS.fill[isDark ? "dark" : "light"];
  const raiseLens = useCallback(
    (holdMs: number | null) => {
      // A drag taking over ends the press under it, which isn't letting go.
      if (!hasLens || (dragging.current && holdMs != null)) return;
      if (settle.current) clearTimeout(settle.current);
      setLifted(true);
      lift.value = withTiming(1, { duration: LENS.inMs });
      if (holdMs == null) return;
      settle.current = setTimeout(() => {
        setLifted(false);
        lift.value = withTiming(0, { duration: LENS.outMs });
      }, holdMs);
    },
    [hasLens, lift],
  );
  useEffect(
    () => () => {
      if (settle.current) clearTimeout(settle.current);
    },
    [],
  );
  const target = measuring ? undefined : layouts[shown];
  const targetX = target && thumbOrigin != null ? target.x - thumbOrigin : null;
  const targetWidth = target?.width ?? null;

  // Only a new choice slides; a layout change (the first measurement, the
  // track stretching, a text size change) puts the thumb straight in place.
  useEffect(() => {
    if (targetX == null || targetWidth == null) return;
    const slide = placedValue.current !== null && placedValue.current !== shown;
    placedValue.current = shown;
    if (!slide) {
      thumbX.value = targetX;
      thumbWidth.value = targetWidth;
    } else if (motionEnabled) {
      raiseLens(LENS.holdMs);
      thumbX.value = withSpring(targetX, THUMB_SPRING);
      thumbWidth.value = withSpring(targetWidth, THUMB_SPRING);
    } else {
      thumbX.value = withTiming(targetX, { duration: reducedDuration });
      thumbWidth.value = withTiming(targetWidth, { duration: reducedDuration });
    }
    thumbShown.value = 1;
  }, [
    motionEnabled,
    raiseLens,
    reducedDuration,
    shown,
    targetWidth,
    targetX,
    thumbShown,
    thumbWidth,
    thumbX,
  ]);

  const thumbStyle = useAnimatedStyle(() => ({
    width: thumbWidth.value,
    opacity: thumbShown.value * (hasLens ? 1 - lift.value * (1 - lensFill) : 1),
    transform: [{ translateX: thumbX.value }],
  }));
  const lensStyle = useAnimatedStyle(() => ({
    width: thumbWidth.value + 2 * LENS.growX * lift.value,
    top: TRACK_PADDING - LENS.growY * lift.value,
    bottom: TRACK_PADDING - LENS.growY * lift.value,
    transform: [{ translateX: thumbX.value - LENS.growX * lift.value }],
  }));

  const commit = (next: Value) => {
    startTransition(() => {
      setShown(next);
      onChange(next);
    });
  };
  const choose = (next: Value) => {
    if (next === shown) return;
    hapticSelection();
    commit(next);
  };

  // The thumb follows a finger that starts on it (owner, 2026-12-22). The
  // choice is made only on letting go, so the page never redraws mid-drag.
  // `dragFrom` is the thumb's place less the finger's, taken where the finger
  // came down: the gesture's own translation starts once it is recognized.
  const dragFrom = useSharedValue(0);
  const dragOver = useSharedValue(0);
  const shownIndex = options.findIndex((option) => option.value === shown);
  const optionKey = options.map((option) => option.value).join("\u0000");
  const stops = useMemo(
    () =>
      optionKey.split("\u0000").flatMap((optionValue) => {
        const layout = layouts[optionValue];
        return layout && thumbOrigin != null
          ? [{ x: layout.x - thumbOrigin, width: layout.width }]
          : [];
      }),
    [layouts, optionKey, thumbOrigin],
  );
  const canDrag =
    !disabled &&
    !measuring &&
    shownIndex >= 0 &&
    stops.length > 1 &&
    stops.length === options.length;
  const grab = useCallback(() => {
    dragging.current = true;
    raiseLens(null);
  }, [raiseLens]);
  const commitIndex = useRef<(index: number) => void>(() => undefined);
  useEffect(() => {
    commitIndex.current = (index) => {
      if (index !== shownIndex) commit(options[index].value);
    };
  });
  const letGo = useCallback(
    (index: number) => {
      dragging.current = false;
      raiseLens(LENS.holdMs);
      commitIndex.current(index);
    },
    [raiseLens],
  );
  // Kept across renders: turning to glass renders mid-drag, and a gesture
  // rebuilt there stops following the finger.
  const drag = useMemo(
    () =>
      Gesture.Pan()
        .enabled(canDrag)
        .maxPointers(1)
        .activeOffsetX([-DRAG_START, DRAG_START])
        .failOffsetY([-DRAG_FAIL, DRAG_FAIL])
        .onTouchesDown((event, manager) => {
          "worklet";
          const { x } = event.allTouches[0];
          const left = (thumbOrigin ?? 0) + thumbX.value;
          if (x < left || x > left + thumbWidth.value) manager.fail();
          else dragFrom.value = thumbX.value - x;
        })
        .onStart(() => {
          "worklet";
          dragOver.value = shownIndex;
          runOnJS(grab)();
        })
        .onUpdate((event) => {
          "worklet";
          const x = clampToStops(stops, dragFrom.value + event.x);
          thumbX.value = x;
          thumbWidth.value = thumbWidthAt(stops, x);
          const over = nearestStop(stops, x);
          if (over === dragOver.value) return;
          dragOver.value = over;
          runOnJS(hapticSelection)();
        })
        .onEnd((event, success) => {
          "worklet";
          // Not the thumb's place: a quick flick can end before any update.
          const released = clampToStops(stops, dragFrom.value + event.x);
          const index = success ? releaseStop(stops, released, event.velocityX) : shownIndex;
          const stop = stops[index];
          if (motionEnabled) {
            const velocity = glideVelocity(event.velocityX, thumbX.value, stop.x, THUMB_SPRING);
            thumbX.value = withSpring(stop.x, { ...THUMB_SPRING, velocity });
            thumbWidth.value = withSpring(stop.width, THUMB_SPRING);
          } else {
            thumbX.value = withTiming(stop.x, { duration: reducedDuration });
            thumbWidth.value = withTiming(stop.width, { duration: reducedDuration });
          }
          // A flick can choose a segment the thumb hadn't reached.
          if (success && index !== dragOver.value) runOnJS(hapticSelection)();
          runOnJS(letGo)(index);
        }),
    [
      canDrag,
      dragFrom,
      dragOver,
      grab,
      letGo,
      motionEnabled,
      reducedDuration,
      shownIndex,
      stops,
      thumbOrigin,
      thumbWidth,
      thumbX,
    ],
  );

  const idleColor = onBlue ? mobileHomeGlass.text : mobileColors.textSecondary;
  const selectedColor =
    track === "tint"
      ? mobileHomeGlass[isDark ? "dark" : "light"].thumbLabel
      : track === "plain" || track === "pale"
        ? mobileColors.textPrimary
        : mobileColors.onBrandText;

  const lens =
    hasLens && thumbOrigin != null ? (
      <Animated.View pointerEvents="none" style={[styles.lens, { left: thumbOrigin }, lensStyle]}>
        <GlassView
          key={glassScheme}
          colorScheme={glassScheme}
          glassEffectStyle={{
            style: lifted ? "clear" : "none",
            animate: true,
            animationDuration: (lifted ? LENS.inMs : LENS.outMs) / 1000,
          }}
          style={styles.glass}
        />
      </Animated.View>
    ) : null;

  return (
    <GestureDetector gesture={drag}>
      <Animated.View
        ref={wash.ref}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="tablist"
        onLayout={wash.onLayout}
        style={[
          styles.track,
          { minHeight: metrics.height },
          track === "background" && styles.trackBackground,
          track === "tint" && !glassy && styles.trackTint,
          darkThumb != null && veiled && !glassy && styles.trackVeiled,
          track === "pale" && !glassy && styles.trackPale,
          glassy && styles.trackGlass,
          edgeless && styles.trackEdgeless,
          nightRim && styles.trackNightRim,
          stretch && styles.trackStretch,
          disabled && styles.trackDisabled,
        ]}
      >
        {glassy ? (
          <GlassView
            // A new scheme or tint is a new glass: the view doesn't redraw for a changed one.
            key={`${glassScheme} ${glassTint ?? ""}`}
            colorScheme={glassScheme}
            glassEffectStyle="regular"
            pointerEvents="none"
            style={styles.glass}
            tintColor={glassTint}
          />
        ) : null}

        {/* Hidden via opacity until the selected segment has been measured, so it
          never flashes at zero width on first layout. */}
        <Animated.View
          pointerEvents="none"
          onLayout={(event) => {
            const { x } = event.nativeEvent.layout;
            setThumbOrigin((current) => (current === x ? current : x));
          }}
          style={[
            styles.thumb,
            track === "tint" && (darkThumb ?? styles.thumbTint),
            track === "plain" && styles.thumbPlain,
            track === "pale" && styles.thumbPale,
            edgeless && styles.thumbEdgeless,
            nightRim && styles.thumbNightRim,
            thumbStyle,
          ]}
        />

        {lens}

        {options.map((option) => {
          const selected = option.value === shown;
          const layout = layouts[option.value];

          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected, disabled }}
              // The badge is a sibling the explicit label hides from assistive
              // tech; the value slot reads the count right after the name.
              accessibilityValue={option.count ? { text: String(option.count) } : undefined}
              disabled={disabled}
              hitSlop={4}
              onPress={() => choose(option.value)}
              onPressIn={() => option.value === shown && raiseLens(null)}
              onPressOut={() => option.value === shown && raiseLens(LENS.holdMs)}
              onLayout={(event) => handleSegmentLayout(option.value, event)}
              style={({ pressed }) => [
                styles.segment,
                stretch && !measuring && styles.segmentStretch,
                stretch && !measuring && fit && { minWidth: fit.minWidth },
                // Stretched, a label is centred in an equal share, so the side
                // room only sets how narrow a share may go before the track grows.
                { paddingHorizontal: stretch ? mobileSpace.sm : metrics.paddingHorizontal },
                pressed && !selected && styles.segmentPressed,
              ]}
            >
              <SegmentLabel
                fixed={fixedLabels}
                idleColor={idleColor}
                label={option.label}
                offset={layout && thumbOrigin != null ? layout.x - thumbOrigin : null}
                selected={selected}
                selectedColor={selectedColor}
                thumbShown={thumbShown}
                thumbWidth={thumbWidth}
                thumbX={thumbX}
                variant={metrics.labelVariant}
                width={layout?.width ?? null}
              />
              <NumericBadge count={option.count ?? 0} tone={selected ? "onAccent" : "neutral"} />
            </Pressable>
          );
        })}
      </Animated.View>
    </GestureDetector>
  );
}

const AnimatedText = Animated.createAnimatedComponent(Text);

/**
 * A label whose ink follows the thumb: it turns as the thumb slides under it,
 * so no label is ever drawn in the thumb's ink on the bare track, or in the
 * track's ink on the thumb, while the thumb is still on its way.
 */
function SegmentLabel({
  label,
  fixed,
  variant,
  selected,
  idleColor,
  selectedColor,
  offset,
  width,
  thumbX,
  thumbWidth,
  thumbShown,
}: {
  label: string;
  fixed: boolean;
  variant: "body" | "bodyStrong";
  selected: boolean;
  idleColor: string;
  selectedColor: string;
  offset: number | null;
  width: number | null;
  thumbX: SharedValue<number>;
  thumbWidth: SharedValue<number>;
  thumbShown: SharedValue<number>;
}) {
  const inkStyle = useAnimatedStyle(() => {
    if (offset == null || !width || thumbShown.value === 0) {
      return { color: selected ? selectedColor : idleColor };
    }
    const left = Math.max(thumbX.value, offset);
    const right = Math.min(thumbX.value + thumbWidth.value, offset + width);
    const cover = Math.min(1, Math.max(0, (right - left) / width));
    return { color: interpolateColor(cover, [0, 1], [idleColor, selectedColor]) };
  }, [idleColor, offset, selected, selectedColor, width]);

  return (
    <AnimatedText
      fit={fixed ? "fixed" : "compact"}
      style={[mobileText[variant], mobilePillOverflow.interactiveText, inkStyle]}
    >
      {label}
    </AnimatedText>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    track: {
      ...mobilePillOverflow.interactiveContainer,
      flexDirection: "row",
      alignSelf: "flex-start",
      alignItems: "stretch",
      backgroundColor: mobileColors.controlNeutralBg,
      borderRadius: mobileRadii.pill,
      // A hairline around the outer track. The neutral fill alone sits at
      // 1.22:1 on a white page, which is only just perceivable, so the border
      // is what actually draws the control's outer edge. `controlNeutralBorder`
      // rather than `borderSubtle`: that one is tuned against white and
      // disappears into this fill at 1.02:1.
      borderWidth: 1,
      borderColor: mobileColors.controlNeutralBorder,
      padding: TRACK_PADDING,
    },
    trackBackground: {
      backgroundColor: mobileColors.background,
    },
    thumbPlain: {
      backgroundColor: isDark ? mobileColors.controlNeutralBorder : mobileColors.surface,
    },
    trackPale: {
      backgroundColor: mobileHomeGlass.pale.track,
      borderColor: mobileHomeGlass.pale.trackEdge,
    },
    thumbPale: {
      backgroundColor: mobileHomeGlass.pale.thumb,
    },
    // On Home's picture the track's outline hugged the thumb's rounded ends as
    // a second edge (owner, 2026-12-17). Its fill alone draws the track there,
    // as iOS draws its own; the outline's width goes to the inset, so the
    // control keeps its size.
    trackEdgeless: {
      borderWidth: 0,
      padding: TRACK_PADDING + 1,
    },
    thumbEdgeless: {
      top: TRACK_PADDING + 1,
      bottom: TRACK_PADDING + 1,
    },
    // On the night sky the track gets a faint hairline back, so the whole
    // control reads as one (owner, 2026-12-18). Its width comes out of the
    // inset, so the control and the thumb's gap keep their size.
    trackNightRim: {
      borderWidth: TRACK_RIM,
      borderColor: mobileHomeGlass[isDark ? "dark" : "light"].trackRim,
      padding: TRACK_PADDING + 1 - TRACK_RIM,
    },
    thumbNightRim: {
      top: TRACK_PADDING + 1 - TRACK_RIM,
      bottom: TRACK_PADDING + 1 - TRACK_RIM,
    },
    lens: {
      position: "absolute",
    },
    // The frosted fill is as light as the thumb on these grounds.
    trackVeiled: {
      backgroundColor: mobileHomeGlass.dark.veil,
    },
    trackTint: {
      backgroundColor: mobileHomeGlass[isDark ? "dark" : "light"].frost,
      borderColor: mobileHomeGlass[isDark ? "dark" : "light"].frostEdge,
    },
    thumbTint: {
      backgroundColor: mobileHomeGlass.light.thumb,
    },
    // The glass is the track. Never clipped: a clip cuts the rim and shadow it
    // draws to slivers (owner, 2026-12-21).
    trackGlass: {
      backgroundColor: "transparent",
      overflow: "visible",
    },
    glass: {
      ...StyleSheet.absoluteFill,
      borderRadius: mobileRadii.pill,
    },
    trackStretch: {
      alignSelf: "stretch",
    },
    // Only under `trackStretch`: the row then has a width of its own, so
    // `flex: 1` shares it out instead of collapsing to zero.
    segmentStretch: {
      flex: 1,
    },
    // A tap the thumb hasn't reached yet dims its label, as iOS does.
    segmentPressed: {
      opacity: 0.55,
    },
    trackDisabled: {
      opacity: 0.4,
    },
    thumb: {
      position: "absolute",
      top: TRACK_PADDING,
      bottom: TRACK_PADDING,
      // Theme blue, like a native segmented/tab control tinted with the app's
      // accent color. The raised shadow still carries the "floating pill"
      // read; the color on top of it is what says *this* segment is active.
      backgroundColor: mobileColors.brand,
      borderRadius: mobileRadii.pill,
      ...mobileElevation("raised", isDark),
    },
    // No `flex`: the track is content-sized, so each segment sizes to its own
    // label. Adding flex here collapses every segment to zero width.
    segment: {
      alignItems: "center",
      flexDirection: "row",
      flexShrink: 1,
      gap: mobileSpace.sm,
      justifyContent: "center",
      minWidth: 0,
      overflow: "hidden",
    },
  });
