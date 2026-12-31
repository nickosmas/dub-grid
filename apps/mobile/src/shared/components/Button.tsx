import type { PropsWithChildren, ReactNode } from "react";
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native";
import { Text } from "./Text";
import { FitText } from "./FitText";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import Animated from "react-native-reanimated";
import { useAsyncAction } from "../hooks/useAsyncAction";
import { usePressAnimation, type PressHaptic } from "../motion/usePressAnimation";
import { useIsDarkMode, useMobileColors } from "../providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileMotion,
  mobileRadius,
  mobileRadii,
  mobileControl,
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../theme/tokens";
import { fadedFill } from "../theme/faded-fill";
import { AppIcon } from "./AppIcon";
import type { AppIconName } from "./app-icons";

export type ButtonTone =
  | "primary"
  | "secondary"
  | "neutral"
  | "danger"
  | "success"
  | "warning"
  /**
   * A plain white pill whose colour comes from its icon rather than its fill.
   * Still solid and borderless like every other tone — it separates from the
   * tinted page the same way a card does.
   */
  | "plain"
  | "ghost"
  | "link";

export type ButtonSize = "sm" | "md" | "lg";

/** The size buttons take where a surface sets one, as a sheet's foot does. */
export const ButtonSizeContext = createContext<ButtonSize>("md");

/** `"pill"` is the default, matching every other rounded control in the app
 * (chips, the segmented control, the tab strip). `"squircle"` is reserved for
 * the rare button that intentionally needs a tighter corner. */
export type ButtonShape = "pill" | "squircle";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// Fixed for the app's run: the glass APIs are a property of the OS version.
const HAS_LIQUID_GLASS = isLiquidGlassAvailable();

/** The platform minimum for anything tappable. */
const MIN_TOUCH_TARGET = 44;

// Heights come from the shared control scale so a button beside a field, the
// search bar or a segmented control shares its baseline; each size's icon-only
// square is that same height.
const SIZE = {
  sm: {
    minHeight: mobileControl.sm,
    paddingHorizontal: mobileSpace.md,
    gap: mobileSpace.xs,
    icon: 16,
    iconOnly: mobileControl.sm,
  },
  md: {
    minHeight: mobileControl.md,
    paddingHorizontal: mobileSpace.xl,
    gap: mobileSpace.sm,
    icon: 18,
    iconOnly: mobileControl.md,
  },
  lg: {
    minHeight: mobileControl.lg,
    paddingHorizontal: mobileSpace["2xl"],
    gap: mobileSpace.sm,
    icon: 20,
    iconOnly: mobileControl.lg,
  },
} as const;

const LABEL_VARIANT = {
  sm: "bodyStrong",
  md: "rowTitle",
  lg: "cardTitle",
} as const satisfies Record<ButtonSize, keyof typeof mobileText>;

function isTextLabel(value: ReactNode): value is string | number {
  return typeof value === "string" || typeof value === "number";
}

/**
 * An icon button has no text to read, so its type requires
 * `accessibilityLabel`; a text button falls back to its label.
 */
type ButtonLabelling =
  | { iconOnly: true; accessibilityLabel: string }
  | { iconOnly?: false; accessibilityLabel?: string };

type ButtonProps = PropsWithChildren<
  ButtonLabelling & {
    label?: string;
    tone?: ButtonTone;
    shape?: ButtonShape;
    size?: ButtonSize;
    /** @deprecated pass `size="sm"`. */
    compact?: boolean;
    icon?: AppIconName;
    iconPosition?: "leading" | "trailing";
    /** @deprecated pass `icon`, or a node for genuinely custom accessories. */
    leadingAccessory?: ReactNode;
    /** Optional content after the label, such as a count badge. */
    trailingAccessory?: ReactNode;
    /** Toggle state for segment/filter usage. Surfaced to assistive tech. */
    selected?: boolean;
    /** Set when the button opens a sheet or panel, so screen readers announce it. */
    expanded?: boolean;
    disabled?: boolean;
    /**
     * Overrides the busy state the button works out for itself. Only needed when
     * the pending flag lives outside this button (a shared `actionLoading` keyed
     * by row, say); an `onPress` returning a promise already spins on its own.
     */
    loading?: boolean;
    /**
     * The button sits among content (a card, a list, a banner), so it stays a
     * flat fill. One at the foot of a page, sheet or popup leaves this off.
     */
    inline?: boolean;
    /** Defaults to true for text buttons, false for `iconOnly`. */
    fullWidth?: boolean;
    haptic?: PressHaptic;
    /**
     * The press event is forwarded, so a button nested inside a pressable row can
     * call `stopPropagation` and keep the row from also firing.
     */
    onPress: (event: GestureResponderEvent) => void | Promise<unknown>;
  }
>;

/**
 * The app's button. On iOS 26 one that stands on its own is Liquid Glass
 * tinted with the tone's fill, and the system draws its press; one `inline`
 * with content is that flat fill (owner, 2026-12-31), as everywhere else.
 * `ghost` and `link` are only text.
 */
export function Button({
  children,
  label,
  tone = "primary",
  shape = "pill",
  size,
  compact = false,
  icon,
  iconPosition = "leading",
  iconOnly = false,
  accessibilityLabel,
  leadingAccessory,
  trailingAccessory,
  selected,
  expanded,
  disabled = false,
  loading,
  inline = false,
  fullWidth,
  haptic = "selection",
  onPress,
}: ButtonProps) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  // A tap is easy to repeat, and `loading` only disables the pressable after
  // React re-renders, so a quick double-tap slips through and runs the action
  // twice. The latch inside `useAsyncAction` is a ref, checked synchronously
  // on the first press, so the second is already too late. A synchronous
  // `onPress` never spins.
  //
  // `||`, not `??`: a caller's own `loading` adds a pending state that lives
  // outside the press, it does not replace this one. With `??`, a screen
  // passing `loading={mutation.isPending}` silently suppressed the spinner
  // for any *other* async work the same press did.
  const action = useAsyncAction(onPress);
  const isBusy = Boolean(loading) || action.isRunning;

  const surroundingSize = useContext(ButtonSizeContext);
  const resolvedSize: ButtonSize = size ?? (compact ? "sm" : surroundingSize);
  const metrics = SIZE[resolvedSize];
  // A link is text, not a filled control. Given a filled button's padding it
  // starved its own label in a tight slot (onboarding's 64pt "Skip" box left
  // 24pt for the word), and iOS then shrank the text far past the floor the
  // scale-then-truncate rule sets for filled buttons. A link keeps text
  // padding and ellipsizes instead.
  const isLink = tone === "link";
  const paddingHorizontal = isLink ? mobileSpace.sm : metrics.paddingHorizontal;
  const isDisabled = disabled || isBusy;
  const stretches = fullWidth ?? !iconOnly;

  // Unavailable, a filled button is a faded version of its own color, never
  // gray (owner, 2026-12-27); at work it keeps its colors beside the spinner.
  // Only the fill fades, so the label still reads.
  const isUnavailable = disabled && !isBusy;
  const fillToken = FILL_TOKEN[tone];
  const isGlass = HAS_LIQUID_GLASS && !inline && tone !== "ghost" && tone !== "link";
  const fill = mobileColors[fillToken ?? QUIET_FILL_TOKEN[tone] ?? "controlNeutralBg"];
  const labelColor = resolveLabelColor(tone, mobileColors);
  const rippleColor = resolveRippleColor(tone, mobileColors);
  const isBorderlessRipple = tone === "ghost" || tone === "link" || iconOnly;

  const { animatedStyle, pressHandlers, androidRipple } = usePressAnimation({
    enabled: !isDisabled,
    haptic,
    rippleBorderless: isBorderlessRipple,
    rippleColor,
    // A small circular target needs a deeper press to register at all.
    scale: iconOnly ? mobileMotion.press.iconOnlyScale : mobileMotion.press.scale,
  });

  const content = children ?? label;
  // The label re-measures from full size whenever the button gets wider, so
  // a label shrunk in a narrow slot grows back after a rotation or a resize.
  const [contentWidth, setContentWidth] = useState<number | undefined>(undefined);
  const onContentLayout = useCallback((event: LayoutChangeEvent) => {
    setContentWidth(Math.round(event.nativeEvent.layout.width));
  }, []);
  const iconNode = icon ? (
    <AppIcon color={labelColor} name={icon} size={metrics.icon} />
  ) : (
    leadingAccessory
  );

  const shapeStyle = [
    styles.button,
    {
      minHeight: metrics.minHeight,
      paddingHorizontal: iconOnly ? 0 : paddingHorizontal,
    },
    // An icon-only button is a fixed square, so its own width/height define
    // the box. Leaving the base vertical padding on top of that squeezes the
    // content box below the glyph's line height, and the clip then cuts the
    // icon.
    iconOnly && {
      width: metrics.iconOnly,
      height: metrics.iconOnly,
      paddingVertical: 0,
    },
    shape === "pill" && styles.buttonPill,
  ];
  const row = (
    <View
      onLayout={isLink || iconOnly ? undefined : onContentLayout}
      style={[
        styles.content,
        { gap: iconOnly ? 0 : metrics.gap },
        // Opacity over glass stops it drawing, so a quiet tone dims its label.
        isGlass && isUnavailable && !fillToken && styles.buttonDisabled,
      ]}
    >
      {/* The spinner stands in for the icon while the button works. The
          action label stays unchanged; an icon-only button is spinner-only. */}
      {isBusy ? <ActivityIndicator color={labelColor} size="small" /> : null}
      {!isBusy && (iconOnly || iconPosition === "leading") ? iconNode : null}
      {!iconOnly && content && isLink ? (
        // A link is a sentence, not a control label: it keeps the full
        // multiplier and two lines, since a one-line link ate its own
        // question at accessibility sizes ("Need help with your subdom…").
        <Text
          ellipsizeMode="tail"
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          numberOfLines={2}
          style={[mobileText[LABEL_VARIANT[resolvedSize]], styles.label, { color: labelColor }]}
        >
          {content}
        </Text>
      ) : null}
      {!iconOnly && content && !isLink && !isTextLabel(content) ? (
        // An element label cannot be fitted by measurement (FitText keys on
        // the text), so it keeps one line and truncates, and scales to the
        // compact ceiling like every other button label (F-128).
        <Text
          ellipsizeMode="tail"
          fit="compact"
          numberOfLines={1}
          style={[mobileText[LABEL_VARIANT[resolvedSize]], styles.label, { color: labelColor }]}
        >
          {content}
        </Text>
      ) : null}
      {!iconOnly && isTextLabel(content) && content !== "" && !isLink ? (
        // A filled label is one line and fits its slot: the font shrinks by
        // measurement (never wraps, never ellipsizes at ordinary lengths)
        // and scaling is capped at the compact ceiling.
        <FitText
          ellipsizeMode="tail"
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          containerWidth={contentWidth}
          style={[mobileText[LABEL_VARIANT[resolvedSize]], styles.label, { color: labelColor }]}
        >
          {content}
        </FitText>
      ) : null}
      {!isBusy && !iconOnly && iconPosition === "trailing" ? iconNode : null}
      {!iconOnly ? trailingAccessory : null}
    </View>
  );

  return (
    <AnimatedPressable
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: isBusy, selected, expanded }}
      android_ripple={androidRipple}
      disabled={isDisabled}
      // The `sm` icon-only square is 36pt, under the 44pt minimum touch target.
      // Pad the difference out rather than growing the button, which is drawn
      // small deliberately. Every other size already clears it.
      hitSlop={iconOnly ? Math.max(0, (MIN_TOUCH_TARGET - metrics.iconOnly) / 2) : undefined}
      onPress={action.run}
      {...pressHandlers}
      style={[
        isGlass
          ? [styles.glassFrame, iconOnly && { width: metrics.iconOnly, height: metrics.iconOnly }]
          : [shapeStyle, styles.clip],
        stretches ? styles.buttonFullWidth : styles.buttonHugging,
        !isGlass && [
          styles[TONE_STYLE[tone]],
          isUnavailable &&
            (fillToken ? { backgroundColor: fadedFill(fill) } : styles.buttonDisabled),
          animatedStyle,
        ],
      ]}
    >
      {isGlass ? (
        <GlassView
          // A new scheme is a new glass: the view doesn't redraw for a changed one.
          key={isDark ? "dark" : "light"}
          colorScheme={isDark ? "dark" : "light"}
          glassEffectStyle="regular"
          isInteractive={!isDisabled}
          style={[shapeStyle, !iconOnly && styles.glass]}
          tintColor={isUnavailable && fill.startsWith("#") ? fadedFill(fill) : fill}
        >
          {row}
        </GlassView>
      ) : (
        row
      )}
    </AnimatedPressable>
  );
}

const FILL_TOKEN: Partial<Record<ButtonTone, keyof MobileColors>> = {
  primary: "buttonPrimaryBg",
  danger: "buttonDangerBg",
  success: "buttonSuccessBg",
  warning: "buttonWarningBg",
};

/** What tints the glass of a tone with no solid fill of its own. */
const QUIET_FILL_TOKEN: Partial<Record<ButtonTone, keyof MobileColors>> = {
  secondary: "controlSecondaryBg",
  neutral: "controlNeutralBg",
  plain: "controlNeutralBg",
};

const TONE_STYLE = {
  primary: "tonePrimary",
  secondary: "toneSecondary",
  neutral: "toneNeutral",
  danger: "toneDanger",
  success: "toneSuccess",
  warning: "toneWarning",
  plain: "tonePlain",
  ghost: "toneGhost",
  link: "toneLink",
} as const satisfies Record<ButtonTone, string>;

function resolveLabelColor(tone: ButtonTone, mobileColors: MobileColors): string {
  switch (tone) {
    // The main action is a solid blue fill with a white label (owner,
    // 2026-11-04: the soft fill read too light). `secondary` keeps the soft
    // blue as the step down beside it, and `neutral` a step further.
    case "primary":
      return mobileColors.textInverse;
    case "secondary":
      // Paired with the darker secondary fill; the standard brand blue on that
      // fill measures 4.03:1 and fails AA.
      return mobileColors.controlSecondaryFg;
    case "link":
      return mobileColors.brand;
    case "neutral":
      return mobileColors.textSecondary;
    case "plain":
      // Full-strength text on a white fill. The colour on this tone belongs to
      // the icon, so the label stays neutral and lets it lead.
      return mobileColors.textPrimary;
    case "danger":
    // Both take the same white label, which is what lets them share a branch.
    // It is the `button*Bg` fills, not this colour, that carry the contrast: on
    // the shared `danger`/`success` tokens white measures 3.76:1 and 2.28:1,
    // both under the 4.5:1 floor.
    case "success":
      return mobileColors.textInverse;
    // The one solid tone that inverts that. Its fill is web's amber, which a
    // white label sits on at 2.15:1, so the contrast moves to the label.
    case "warning":
      return mobileColors.buttonWarningFg;
    case "ghost":
    default:
      return mobileColors.textMuted;
  }
}

function resolveRippleColor(tone: ButtonTone, mobileColors: MobileColors): string {
  if (tone === "primary" || tone === "danger" || tone === "success" || tone === "warning") {
    return mobileColors.ripplePrimary;
  }
  return mobileColors.rippleNeutral;
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    button: {
      // Borderless across every tone, matching the web button system. A solid
      // fill carries the button; an outline on top of it is the thing that
      // dates the look. This base radius is the squircle exception — the
      // default `shape="pill"` always layers `buttonPill` on top of it.
      borderRadius: mobileRadius.md,
      borderWidth: 0,
      paddingVertical: mobileSpace.md,
      justifyContent: "center",
      alignItems: "center",
    },
    // Holds a ripple to the shape. Never on glass: a clip cuts the rim and
    // shadow it draws to slivers (owner, 2026-12-21).
    clip: {
      overflow: "hidden",
    },
    glassFrame: {
      alignItems: "stretch",
    },
    // Fills a frame its row stretched, so peers stay the same height.
    glass: {
      flexGrow: 1,
    },
    buttonPill: {
      borderRadius: mobileRadii.pill,
    },
    buttonFullWidth: {
      alignSelf: "stretch",
    },
    buttonHugging: {
      alignSelf: "flex-start",
    },
    buttonDisabled: {
      opacity: 0.62,
    },
    tonePrimary: {
      backgroundColor: mobileColors.buttonPrimaryBg,
    },
    toneSecondary: {
      backgroundColor: mobileColors.controlSecondaryBg,
    },
    toneNeutral: {
      backgroundColor: mobileColors.controlNeutralBg,
    },
    // The three solid tones take the `button*Bg` ramp rather than the shared
    // semantic tokens: those are tuned for icons and banners, where the colour
    // sits beside text, and they fail AA under this button's white label.
    toneDanger: {
      backgroundColor: mobileColors.buttonDangerBg,
    },
    toneSuccess: {
      backgroundColor: mobileColors.buttonSuccessBg,
    },
    toneWarning: {
      backgroundColor: mobileColors.buttonWarningBg,
    },
    // Grey, not white. This took `surface`, which since the page went white is
    // the same colour as the ground behind it — an invisible button. Buttons
    // carry no border and no shadow, so the fill is the only thing that can
    // draw one.
    tonePlain: {
      backgroundColor: mobileColors.controlNeutralBg,
    },
    toneGhost: {
      backgroundColor: "transparent",
    },
    toneLink: {
      backgroundColor: "transparent",
    },
    label: {
      flexShrink: 1,
      textAlign: "center",
    },
    content: {
      alignSelf: "stretch",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
    },
  });
