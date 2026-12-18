import { ActionButtons } from "./ActionButtons";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useAppLockSurface } from "../lib/app-lock";
import { AppLockOverlay } from "./AppLockSurface";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { AppText } from "./AppText";
import { InsideSheetContext } from "./BottomSheetModal";
import { Button, type ButtonTone } from "./Button";
import { ConfirmSummaryBox, type ConfirmSummary } from "./ConfirmSummaryBox";
import { InlineError } from "./InlineError";
import { Pressable } from "./Pressable";
import { createIconControlStyle } from "./icon-control-style";
import { registerModalPresentation } from "../lib/modal-presentation";
import { hapticImpact } from "../lib/haptics";
import { useAsyncAction } from "../hooks/useAsyncAction";
import { fadeIn, fadeOut } from "../motion/entrance";
import { useMotionPreference } from "../motion/useMotionPreference";
import {
  mobileControl,
  mobileElevation,
  mobileMotion,
  mobileRadii,
  mobileSpace,
  type MobileColors,
} from "../theme/tokens";
import { useIsDarkMode, useMobileColors } from "../providers/ThemeModeProvider";

type ConfirmationTone = Extract<
  ButtonTone,
  "primary" | "secondary" | "neutral" | "danger" | "warning"
>;

/** How far the card sits below full size while hidden, and settles from. */
const CARD_ENTRANCE_SCALE = 0.98;

/**
 * The glyph for each tone's icon badge. Outline, not solid: this app's own
 * convention (`StatusBanner`'s `centeredIconName`) reaches for the outline
 * variant whenever an icon is the prominent, standalone focus rather than a
 * small accent beside text - the same role this badge plays here.
 */
const CONFIRMATION_ICON_NAME: Record<ConfirmationTone, keyof typeof Ionicons.glyphMap> = {
  primary: "checkmark-circle",
  secondary: "checkmark-circle",
  neutral: "information-circle",
  danger: "warning",
  warning: "warning",
};

/**
 * Background/icon colour for the tone badge, mirroring `StatusBanner`'s
 * tone-to-colour mapping (`dangerSoft`/`dangerText`, etc.) rather than
 * inventing a second one. `neutral` has no matching semantic-soft token in the
 * palette, so it composes the same control-surface tokens `Button`'s own
 * neutral tone already uses. Fill only: the badge carries no stroke.
 */
function getConfirmationIconColors(tone: ConfirmationTone, mobileColors: MobileColors) {
  switch (tone) {
    case "danger":
      return {
        background: mobileColors.dangerSoft,
        icon: mobileColors.dangerText,
      };
    case "warning":
      return {
        background: mobileColors.warningSoft,
        icon: mobileColors.warningText,
      };
    case "neutral":
      return {
        background: mobileColors.controlNeutralBg,
        icon: mobileColors.textSecondary,
      };
    case "primary":
    case "secondary":
    default:
      return {
        background: mobileColors.brandSoft,
        icon: mobileColors.brand,
      };
  }
}

/** A brief consequence decision. Editable tasks belong in a sheet or page. */
export type ConfirmationModalProps = {
  visible: boolean;
  title: string;
  /** A short lead. Consequences go in `summary`. */
  body?: string;
  children?: ReactNode;
  /** What the confirm does, as points in a box above the actions. */
  summary?: ConfirmSummary;
  confirmLabel: string;
  cancelLabel?: string;
  confirmTone?: ConfirmationTone;
  iconName?: keyof typeof Ionicons.glyphMap;
  /**
   * Why the last confirm failed, shown above the actions.
   *
   * A confirmation that stays open on failure has to say why *here*: this is a
   * `<Modal>`, its own native window, so a toast pushed from the caller's error
   * handler renders in the root window behind it and is never seen. Without
   * this the button simply stopped spinning and nothing else happened.
   */
  error?: string | null;
  /**
   * Adds the caller's pending state to the popup's async latch. Only needed when
   * the pending flag lives outside this popup; an async `onConfirm` already
   * spins on its own.
   */
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<unknown>;
  /**
   * A second answer beside the confirm, such as Keep shifts beside Clear
   * shifts. It takes the plain Cancel button's place; closing the popup from
   * its corner or the backdrop still cancels. With `keepsCancel` it sits
   * beside Cancel instead, for a question with three answers (Save, Discard,
   * Keep editing).
   */
  secondaryAction?: {
    label: string;
    onPress: () => void | Promise<unknown>;
    keepsCancel?: boolean;
  };
  /**
   * `"inline"` draws the same backdrop and card as an absolute overlay in
   * the parent instead of its own Modal, for a confirmation raised inside
   * an iOS page sheet: UIKit refuses a second presentation while the sheet
   * is up, so a nested Modal never appears.
   */
  presentation?: "modal" | "inline";
};

export function ConfirmationModal({
  visible,
  title,
  body,
  children,
  summary,
  confirmLabel,
  cancelLabel = "Cancel",
  confirmTone = "primary",
  iconName,
  error,
  loading,
  onCancel,
  onConfirm,
  secondaryAction,
  presentation = "modal",
}: ConfirmationModalProps) {
  const isDestructive = confirmTone === "danger";
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  // A real pixel value, not `maxHeight: "80%"`: that string only resolves
  // against a parent with a settled height, and `card`'s own parent
  // (`avoider`) has none of its own - it shrinks to fit `card`, which is
  // exactly what `card` is trying to bound. Yoga's percentage math against an
  // indeterminate ancestor can't be relied on, and empirically collapsed the
  // ScrollView below to a sliver, clipping the body text against the footer.
  // `BottomSheetModal` sidesteps the same trap by measuring the window itself.
  const { height: windowHeight } = useWindowDimensions();
  const presentationName = useRef(title);
  useEffect(() => {
    if (visible) return registerModalPresentation("confirmation", presentationName.current);
  }, [visible]);
  const styles = useMemo(
    () => createStyles(mobileColors, isDark, windowHeight),
    [mobileColors, isDark, windowHeight],
  );
  const iconColors = useMemo(
    () => getConfirmationIconColors(confirmTone, mobileColors),
    [confirmTone, mobileColors],
  );
  const { d, timing } = useMotionPreference();

  // The popup latches the confirm itself rather than leaving it to `Button`,
  // because the busy state has a second job here: a pending confirmation must
  // also refuse to be tapped away. Doing it in one place keeps the spinner
  // and the backdrop's dismissal reading from the same flag.
  const confirm = useAsyncAction(() => {
    if (isDestructive) {
      hapticImpact("medium");
    }
    return onConfirm();
  });
  const isBusy = Boolean(loading || confirm.isRunning);

  const cardScale = useSharedValue(CARD_ENTRANCE_SCALE);
  const cardOpacity = useSharedValue(0);
  // Resolve the motion configuration outside the UI-thread worklet.
  const fade = useMemo(() => timing("standard", 180), [timing]);

  useEffect(() => {
    if (visible) {
      cardScale.value = withTiming(1, fade);
      cardOpacity.value = withTiming(1, fade);
    } else {
      cardScale.value = withTiming(CARD_ENTRANCE_SCALE, fade);
      cardOpacity.value = withTiming(0, fade);
    }
  }, [visible, fade, cardScale, cardOpacity]);

  const cardAnimatedStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.value,
    transform: [{ scale: cardScale.value }],
  }));

  const lockEngaged = useAppLockSurface().engaged;
  const handleDismiss = () => {
    if (isBusy || lockEngaged) return;
    onCancel();
  };

  const surface = (
    <InsideSheetContext.Provider value>
      <View style={styles.root}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop]} />
        {/* Tapping outside dismisses, so there is nothing to tap when the
              confirmation is busy. */}
        {isBusy ? null : (
          <Pressable
            accessibilityLabel="Dismiss"
            accessibilityRole="button"
            style={StyleSheet.absoluteFill}
            onPress={handleDismiss}
          />
        )}
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          pointerEvents="box-none"
          style={styles.avoider}
        >
          <Animated.View accessibilityRole="alert" style={[styles.card, cardAnimatedStyle]}>
            {/* Every confirmation can be closed from its corner, like a sheet (owner, 2026-10-27). */}
            <Pressable
              accessibilityLabel="Close"
              accessibilityRole="button"
              accessibilityState={{ disabled: isBusy }}
              disabled={isBusy}
              hitSlop={10}
              style={({ pressed }) => [
                styles.closeButton,
                isBusy && styles.closeButtonDisabled,
                pressed && !isBusy && styles.closeButtonPressed,
              ]}
              onPress={handleDismiss}
            >
              <Ionicons color={mobileColors.textPrimary} name="close" size={20} />
            </Pressable>
            <View style={styles.header}>
              <View style={[styles.iconBadge, { backgroundColor: iconColors.background }]}>
                <Ionicons
                  color={iconColors.icon}
                  name={iconName ?? CONFIRMATION_ICON_NAME[confirmTone]}
                  size={24}
                />
              </View>
              <AppText align="center" variant="sectionTitle">
                {title}
              </AppText>
            </View>
            <ScrollView
              bounces={false}
              contentContainerStyle={styles.body}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              style={styles.scrollArea}
            >
              {body ? (
                <AppText align="center" tone="secondary" variant="body">
                  {body}
                </AppText>
              ) : null}
              {children}
              {summary ? <ConfirmSummaryBox summary={summary} /> : null}
              {error ? <InlineError message={error} /> : null}
            </ScrollView>
            {/* Keep actions visible while the body scrolls. */}
            <View style={styles.footer}>
              <ActionButtons
                primaryAction={
                  <Button
                    label={confirmLabel}
                    loading={isBusy}
                    onPress={confirm.run}
                    tone={confirmTone}
                  />
                }
              >
                {!secondaryAction || secondaryAction.keepsCancel ? (
                  <Button
                    disabled={isBusy}
                    label={cancelLabel}
                    onPress={handleDismiss}
                    tone="plain"
                  />
                ) : null}
                {secondaryAction ? (
                  <Button
                    disabled={isBusy}
                    label={secondaryAction.label}
                    onPress={secondaryAction.onPress}
                    tone="neutral"
                  />
                ) : null}
              </ActionButtons>
            </View>
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </InsideSheetContext.Provider>
  );

  if (presentation === "inline") {
    if (!visible) return null;
    // The Modal fades its own window in and out; inline, the backdrop does it
    // here, or it would snap on under the card's entrance and vanish at once.
    return (
      <Animated.View
        entering={fadeIn(d(mobileMotion.duration.fast))}
        exiting={fadeOut(d(mobileMotion.duration.fast))}
        style={StyleSheet.absoluteFill}
      >
        {surface}
      </Animated.View>
    );
  }

  return (
    <Modal
      animationType="fade"
      navigationBarTranslucent
      onRequestClose={handleDismiss}
      presentationStyle="overFullScreen"
      statusBarTranslucent
      transparent
      visible={visible}
    >
      {surface}
      {/* Inline confirmations sit inside a sheet, whose own overlay covers them. */}
      <AppLockOverlay />
    </Modal>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean, windowHeight: number) =>
  StyleSheet.create({
    root: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: mobileSpace.xl,
    },
    backdrop: {
      backgroundColor: mobileColors.overlay,
    },
    avoider: {
      width: "100%",
      maxWidth: 400,
      alignItems: "center",
    },
    card: {
      width: "100%",
      // A cap, not a fixed height: most confirmations are two lines and a
      // button stack, and a popup that always ran to 80% of the screen would
      // read as an oversized sheet wearing a different corner radius. A real
      // pixel value, not the string "80%" - see the comment where
      // `windowHeight` is read, above.
      maxHeight: windowHeight * 0.8,
      // Load-bearing, not decorative: without it Yoga has no bounded height
      // to hand the ScrollView below, and the ScrollView can collapse
      // instead of sizing to its content, clipping the body text against the
      // footer's divider. `BottomSheetModal`'s own `sheet` carries the same
      // `flexShrink: 1` for the same reason.
      flexShrink: 1,
      borderRadius: mobileRadii.card,
      backgroundColor: mobileColors.surface,
      overflow: "hidden",
      ...mobileElevation("overlay", isDark),
    },
    closeButton: {
      ...createIconControlStyle(mobileColors, isDark),
      position: "absolute",
      top: mobileSpace.md,
      right: mobileSpace.md,
      zIndex: 1,
    },
    closeButtonPressed: {
      transform: [{ scale: mobileMotion.press.iconOnlyScale }],
    },
    closeButtonDisabled: {
      opacity: 0.4,
    },
    header: {
      alignItems: "center",
      paddingHorizontal: mobileSpace.xl,
      paddingTop: mobileSpace["2xl"],
      paddingBottom: mobileSpace.sm,
    },
    // Fill only, like every badge: a stroke around a soft fill read as an
    // outline sticker on the card.
    iconBadge: {
      width: mobileControl.md,
      height: mobileControl.md,
      borderRadius: mobileRadii.pill,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: mobileSpace.md,
    },
    scrollArea: {
      flexShrink: 1,
    },
    body: {
      paddingHorizontal: mobileSpace.xl,
      paddingBottom: mobileSpace.lg,
      gap: mobileSpace.sm,
    },
    // No top divider: unlike a sheet, this card has no scrollable body long
    // enough to need a permanent "more below" cue, and the mockup this
    // redesign matches separates the actions with space alone.
    // The body ends 16 above and the footer adds 8: 24 above the actions, so
    // 24 below them too, per the popup-footer symmetry rule.
    footer: {
      paddingHorizontal: mobileSpace.xl,
      paddingTop: mobileSpace.sm,
      paddingBottom: mobileSpace["2xl"],
    },
  });
