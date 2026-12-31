import { bannerIconColor, type StatusIconTone } from "@dubgrid/design-tokens";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "./Text";
import { ToneSymbol } from "./ToneSymbol";
import { EmptyScene } from "./empty-scene/EmptyScene";
import type { EmptySceneKind } from "./empty-scene/scenes";
import { Button } from "./Button";
import { fillScreenAnchorStyles } from "./fill-screen-anchor";
import { useIsDarkMode, useMobileColors } from "../providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileRadii,
  mobileText,
  type MobileColors,
  mobileSpace,
} from "../theme/tokens";

type StatusBannerTone = "error" | "warning" | "info" | "success";
type StatusBannerVariant = "inline" | "centered";
/** Why a load failed, as `getMobileQueryContentState` reports it. */
type StatusBannerCause = "network" | "unauthorized" | "generic";

// The fill is the tone's border colour. The soft tints are a step off white,
// which was enough behind an outline; with the outline gone (a flat tint, as
// the platforms draw a notice) the fill alone separates the banner from the
// page, so it steps up the same hue's ramp.
const createStatusBannerTone = (mobileColors: MobileColors) =>
  ({
    error: {
      symbolTone: "danger" as StatusIconTone,
      backgroundColor: mobileColors.dangerBorder,
      titleColor: mobileColors.textPrimary,
      bodyColor: mobileColors.textSecondary,
      inlineActionTone: "danger" as const,
    },
    warning: {
      symbolTone: "warning" as StatusIconTone,
      backgroundColor: mobileColors.warningBorder,
      titleColor: mobileColors.textPrimary,
      bodyColor: mobileColors.textSecondary,
      inlineActionTone: "secondary" as const,
    },
    info: {
      symbolTone: "info" as StatusIconTone,
      backgroundColor: mobileColors.brandBorder,
      titleColor: mobileColors.textPrimary,
      bodyColor: mobileColors.textSecondary,
      inlineActionTone: "secondary" as const,
    },
    success: {
      symbolTone: "success" as StatusIconTone,
      backgroundColor: mobileColors.successBorder,
      titleColor: mobileColors.textPrimary,
      bodyColor: mobileColors.textSecondary,
      inlineActionTone: "secondary" as const,
    },
  }) as const;

export function StatusBanner({
  title,
  body,
  tone = "error",
  variant = "inline",
  actionLabel,
  onAction,
  fillScreen = false,
  cause,
  scene,
}: {
  title: string;
  body?: string;
  tone?: StatusBannerTone;
  variant?: StatusBannerVariant;
  /** The centered state draws the struck-out wifi when this is `network`. */
  cause?: StatusBannerCause;
  /** The centered state's drawing, where neither failure scene says it. */
  scene?: EmptySceneKind;
  actionLabel?: string;
  onAction?: () => void;
  fillScreen?: boolean;
  /** @deprecated The banner is always a flat tint without an outline. */
  bordered?: boolean;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const statusBannerTone = useMemo(() => createStatusBannerTone(mobileColors), [mobileColors]);
  const palette = statusBannerTone[tone];
  const iconColor = bannerIconColor(palette.symbolTone, useIsDarkMode() ? "dark" : "light");

  if (variant === "centered") {
    return (
      <CenteredStatus
        actionLabel={actionLabel}
        body={body}
        fillScreen={fillScreen}
        scene={scene ?? (cause === "network" ? "offline" : "load-failed")}
        onAction={onAction}
        title={title}
      />
    );
  }

  return (
    <View style={[styles.banner, { backgroundColor: palette.backgroundColor }]}>
      <View style={styles.copyRow}>
        <View style={styles.icon}>
          <ToneSymbol color={iconColor} size={24} tone={palette.symbolTone} />
        </View>
        <View style={styles.copy}>
          <Text
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={[styles.title, { color: palette.titleColor }]}
          >
            {title}
          </Text>
          {body ? (
            <Text
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              style={[styles.body, { color: palette.bodyColor }]}
            >
              {body}
            </Text>
          ) : null}
        </View>
      </View>
      {actionLabel && onAction ? (
        <View style={styles.actionRow}>
          <Button
            compact
            inline
            label={actionLabel}
            onPress={onAction}
            tone={palette.inlineActionTone}
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * A page that couldn't load, drawn like an empty state: a scene, the copy,
 * then Try again. A "!" over "check your connection" said nothing a picture
 * of the connection couldn't (owner, 2026-11-30).
 */
function CenteredStatus({
  title,
  body,
  scene,
  actionLabel,
  onAction,
  fillScreen,
}: {
  title: string;
  body?: string;
  scene: EmptySceneKind;
  actionLabel?: string;
  onAction?: () => void;
  fillScreen: boolean;
}) {
  const mobileColors = useMobileColors();
  const centeredStyles = useMemo(() => createCenteredStyles(mobileColors), [mobileColors]);
  // `Screen`'s `contentContainerStyle` carries `flexGrow: 1`, so `flex: 1` here
  // claims the viewport's leftover space even inside a scroll view, and the two
  // spacers place the message within it. See `fill-screen-anchor` for why not
  // dead centre.
  return (
    <View style={[centeredStyles.card, fillScreen ? fillScreenAnchorStyles.fill : null]}>
      {fillScreen ? <View style={fillScreenAnchorStyles.spacerAbove} /> : null}
      <EmptyScene kind={scene} />
      <View style={centeredStyles.copy}>
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={centeredStyles.title}>
          {title}
        </Text>
        {body ? (
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={centeredStyles.body}>
            {body}
          </Text>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        // `fullWidth={false}` gives the button `alignSelf: "flex-start"`.
        // Centre it on the wrapper's main axis so that child-level cross-axis
        // override cannot pull it back to the left.
        <View style={centeredStyles.actionRow}>
          <Button compact fullWidth={false} label={actionLabel} onPress={onAction} tone="primary" />
        </View>
      ) : null}
      {fillScreen ? <View style={fillScreenAnchorStyles.spacerBelow} /> : null}
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    banner: {
      borderRadius: mobileRadii.card,
      padding: 16,
      gap: mobileSpace.md,
    },
    copyRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
    },
    icon: {
      flexShrink: 0,
      marginTop: 1,
    },
    copy: {
      flex: 1,
      gap: 4,
    },
    title: {
      ...mobileText.cardTitle,
    },
    body: {
      ...mobileText.body,
    },
    actionRow: {
      alignItems: "flex-start",
    },
  });

const createCenteredStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    card: {
      paddingHorizontal: 4,
      paddingVertical: 32,
      gap: 16,
      alignItems: "center",
    },
    copy: {
      gap: mobileSpace.sm,
      alignItems: "center",
    },
    actionRow: {
      alignSelf: "stretch",
      flexDirection: "row",
      justifyContent: "center",
    },
    title: {
      ...mobileText.screenTitle,
      color: mobileColors.textPrimary,
      textAlign: "center",
    },
    body: {
      ...mobileText.body,
      color: mobileColors.textSubtle,
      textAlign: "center",
      maxWidth: 320,
    },
  });
