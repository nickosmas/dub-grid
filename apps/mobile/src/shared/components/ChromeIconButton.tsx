import { createContext, useContext, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { useIsDarkMode, useMobileColors } from "../providers/ThemeModeProvider";
import { mobileHomeGlass, mobileRadii } from "../theme/tokens";
import { ICON_CONTROL_SIZE } from "./icon-control-style";
import { Pressable } from "./Pressable";

export type ChromeIconButtonProps = {
  accessibilityLabel: string;
  onPress: () => void;
  /** The glyph. */
  children: ReactNode;
  /** Drawn over the button's top-right edge, such as an unread count. */
  badge?: ReactNode;
  /** Kept on screen but inert, such as Close while a request is in flight. */
  disabled?: boolean;
  /** On Home's brand-blue top: dark Liquid Glass, or without it a frosted circle instead of the tonal one. */
  onTint?: boolean;
};

/** A fill and edge every button inside draws under its glass, on a picture rather than a plain top. */
export type ChromeButtonGround = {
  fill: string;
  edge: string;
  /** Opaque, with no glass over it: Reduce Transparency. */
  isSolid?: boolean;
};

const ChromeButtonGroundContext = createContext<ChromeButtonGround | null>(null);

/**
 * Over a picture, Liquid Glass alone has nothing of its own to show: on a
 * flat, pale stretch of sky it all but disappears. Buttons inside draw `ground`
 * under the glass, so each stays a round button wherever it sits.
 */
export const ChromeButtonGroundProvider = ChromeButtonGroundContext.Provider;

// Fixed for the app's run: the glass APIs are a property of the OS version.
const HAS_LIQUID_GLASS = isLiquidGlassAvailable();

/**
 * A round icon button in a screen's own header: Liquid Glass where the OS
 * has it (iOS 26), otherwise a tonal circle with Android's ripple. Shape,
 * size and content are the same on both phones.
 */
export function ChromeIconButton({
  accessibilityLabel,
  onPress,
  children,
  badge,
  disabled = false,
  onTint = false,
}: ChromeIconButtonProps) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const glass = mobileHomeGlass[isDark ? "dark" : "light"];
  const ground = useContext(ChromeButtonGroundContext);
  const hasGlass = HAS_LIQUID_GLASS && !ground?.isSolid;
  // Liquid Glass draws its own rim; an edge of ours beside it reads as two.
  const grounded = ground
    ? [
        styles.circle,
        { backgroundColor: ground.fill },
        !hasGlass && [styles.tintEdge, { borderColor: ground.edge }],
      ]
    : null;

  return (
    <View style={styles.frame}>
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        accessibilityState={disabled ? { disabled } : undefined}
        disabled={disabled}
        android_ripple={
          hasGlass ? undefined : { color: mobileColors.rippleNeutral, borderless: false }
        }
        hitSlop={10}
        onPress={onPress}
        style={
          hasGlass
            ? (grounded ?? styles.frame)
            : grounded
              ? grounded
              : onTint
                ? [
                    styles.circle,
                    styles.tintEdge,
                    { backgroundColor: glass.frost, borderColor: glass.frostEdge },
                  ]
                : [styles.circle, { backgroundColor: mobileColors.controlSecondaryBg }]
        }
      >
        {hasGlass ? (
          <GlassView
            // On the blue, the light glass washes out under a white glyph;
            // the dark glass keeps it legible, as the Week | Month menu does.
            // A new scheme is a new glass: the view doesn't redraw for a changed one.
            key={onTint ? "dark" : "auto"}
            colorScheme={onTint ? "dark" : "auto"}
            glassEffectStyle="regular"
            isInteractive
            style={styles.circle}
          >
            {children}
          </GlassView>
        ) : (
          children
        )}
      </Pressable>
      {badge}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: ICON_CONTROL_SIZE,
    height: ICON_CONTROL_SIZE,
  },
  circle: {
    width: ICON_CONTROL_SIZE,
    height: ICON_CONTROL_SIZE,
    borderRadius: mobileRadii.pill,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  tintEdge: {
    borderWidth: StyleSheet.hairlineWidth,
  },
});
