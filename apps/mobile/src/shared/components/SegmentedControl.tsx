import { useCallback, useEffect, useMemo, useState } from "react";
import { LayoutChangeEvent, StyleSheet, useWindowDimensions } from "react-native";
import { Text } from "./Text";
import { NumericBadge } from "./NumericBadge";
import { Pressable } from "./Pressable";
import Animated, { useAnimatedStyle, withSpring, withTiming } from "react-native-reanimated";
import { hapticSelection } from "../lib/haptics";
import { useMotionPreference } from "../motion/useMotionPreference";
import { useWashInk } from "../layout/WashInk";
import { useMobileColors, useThemeMode } from "../providers/ThemeModeProvider";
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

/** Inset of the thumb inside the track, on all four sides. */
const TRACK_PADDING = 2;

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
export function SegmentedControl<Value extends string>({
  options,
  value,
  onChange,
  size = "md",
  disabled = false,
  track = "neutral",
  stretch = false,
  fixedLabels = false,
  accessibilityLabel,
}: {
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
   * a see-through white track with a white thumb and dark labels.
   */
  track?: "neutral" | "background" | "tint" | "plain" | "pale";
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
}) {
  const mobileColors = useMobileColors();
  const { resolvedTheme } = useThemeMode();
  const isDark = resolvedTheme === "dark";
  const metrics = SIZE[size];
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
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

  const selectedLayout = layouts[value];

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

  // Resolved on the JS thread, never inside the worklet below: Reanimated
  // serializes a captured non-worklet function as a remote-function *object*,
  // so calling `d()` on the UI thread throws "d is not a function (it is
  // Object)". Worklets may only close over the resulting number. This branch
  // only runs under reduce-motion, which is why it stayed latent.
  const reducedDuration = d(mobileMotion.duration.fast);

  const thumbStyle = useAnimatedStyle(() => {
    if (!selectedLayout) return { width: 0, opacity: 0 };
    return {
      width: selectedLayout.width,
      opacity: 1,
      transform: [
        {
          translateX: motionEnabled
            ? withSpring(selectedLayout.x, mobileMotion.spring.snappy)
            : withTiming(selectedLayout.x, { duration: reducedDuration }),
        },
      ],
    };
  }, [reducedDuration, motionEnabled, selectedLayout?.width, selectedLayout?.x]);

  return (
    <Animated.View
      ref={wash.ref}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="tablist"
      onLayout={wash.onLayout}
      style={[
        styles.track,
        { minHeight: metrics.height },
        track === "background" && styles.trackBackground,
        track === "tint" && styles.trackTint,
        track === "pale" && styles.trackPale,
        stretch && styles.trackStretch,
        disabled && styles.trackDisabled,
      ]}
    >
      {/* Hidden via opacity until the selected segment has been measured, so it
          never flashes at zero width on first layout. */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.thumb,
          track === "tint" && styles.thumbTint,
          (track === "plain" || track === "pale") && styles.thumbPlain,
          thumbStyle,
        ]}
      />

      {options.map((option) => {
        const selected = option.value === value;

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
            onPress={() => {
              if (option.value === value) return;
              hapticSelection();
              onChange(option.value);
            }}
            onLayout={(event) => handleSegmentLayout(option.value, event)}
            style={[
              styles.segment,
              stretch && !measuring && styles.segmentStretch,
              stretch && !measuring && fit && { minWidth: fit.minWidth },
              // Stretched, a label is centred in an equal share, so the side
              // room only sets how narrow a share may go before the track grows.
              { paddingHorizontal: stretch ? mobileSpace.sm : metrics.paddingHorizontal },
            ]}
          >
            <Text
              fit={fixedLabels ? "fixed" : "compact"}
              style={[
                mobileText[metrics.labelVariant],
                mobilePillOverflow.interactiveText,
                selected ? styles.labelSelected : styles.labelIdle,
                track === "tint" && selected && styles.labelSelectedTint,
                (track === "plain" || track === "pale") &&
                  (selected ? styles.labelSelectedPlain : styles.labelIdlePlain),
                onBlue && !selected && styles.labelIdleTint,
              ]}
            >
              {option.label}
            </Text>
            <NumericBadge count={option.count ?? 0} tone={selected ? "onAccent" : "neutral"} />
          </Pressable>
        );
      })}
    </Animated.View>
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
    labelSelectedPlain: {
      color: mobileColors.textPrimary,
    },
    labelIdlePlain: {
      color: mobileColors.textSecondary,
    },
    trackPale: {
      backgroundColor: "rgba(255, 255, 255, 0.45)",
      borderColor: "rgba(255, 255, 255, 0.6)",
    },
    trackTint: {
      backgroundColor: mobileHomeGlass[isDark ? "dark" : "light"].frost,
      borderColor: mobileHomeGlass[isDark ? "dark" : "light"].frostEdge,
    },
    thumbTint: {
      backgroundColor: mobileHomeGlass[isDark ? "dark" : "light"].thumb,
    },
    labelIdleTint: {
      color: mobileHomeGlass.text,
    },
    labelSelectedTint: {
      color: mobileHomeGlass[isDark ? "dark" : "light"].thumbLabel,
    },
    trackStretch: {
      alignSelf: "stretch",
    },
    // Only under `trackStretch`: the row then has a width of its own, so
    // `flex: 1` shares it out instead of collapsing to zero.
    segmentStretch: {
      flex: 1,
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
    labelIdle: {
      color: mobileColors.textSecondary,
    },
    labelSelected: {
      color: mobileColors.onBrandText,
    },
  });
