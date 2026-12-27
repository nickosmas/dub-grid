import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useMobileColors } from "../providers/ThemeModeProvider";
import { mobileSpace } from "../theme/tokens";
import { AppIcon } from "./AppIcon";
import type { AppIconName } from "./app-icons";
import { AppText } from "./AppText";
import { ChromeIconButton } from "./ChromeIconButton";
import { ICON_CONTROL_SIZE } from "./icon-control-style";
import { useSheetClose, type SheetClose } from "./sheet-close";

/** A caption this short, such as a name, sits under the title; a sentence reads below the bar. */
const SUBTITLE_IN_BAR_MAX = 32;

function BarIconButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: AppIconName;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  return (
    <ChromeIconButton accessibilityLabel={label} disabled={disabled} onPress={onPress}>
      <AppIcon
        color={disabled ? mobileColors.textSubtle : mobileColors.textPrimary}
        name={icon}
        size={22}
      />
    </ChromeIconButton>
  );
}

/** The sheet's X, for a sheet whose title row is its own; draws nothing outside a sheet. */
export function SheetCloseButton() {
  const close = useSheetClose();
  if (!close) return null;
  return (
    <BarIconButton
      disabled={close.disabled}
      icon="close"
      label={close.label}
      onPress={close.onClose}
    />
  );
}

/**
 * The top of every sheet on both phones (owner, 2026-12-26): the title in the
 * center, the X at the right, and Back at the left on a later step. The
 * sheet's action is never here; it is a full-width button at the foot.
 */
export function SheetBar({
  title,
  subtitle,
  close,
  onBack,
  style,
}: {
  title?: string;
  subtitle?: string;
  close: SheetClose | null;
  onBack?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const subtitleFitsBar = (subtitle?.length ?? 0) <= SUBTITLE_IN_BAR_MAX;
  const hasSides = Boolean(close || onBack);
  return (
    <View style={[styles.root, style]}>
      <View style={styles.bar}>
        {hasSides ? (
          <View style={styles.side}>
            {onBack ? (
              <BarIconButton
                disabled={close?.disabled ?? false}
                icon="back"
                label="Back"
                onPress={onBack}
              />
            ) : null}
          </View>
        ) : null}
        <View style={styles.titles}>
          {title ? (
            <AppText
              accessibilityRole="header"
              align="center"
              allowFontScaling={false}
              numberOfLines={2}
              variant="cardTitle"
            >
              {title}
            </AppText>
          ) : null}
          {subtitle && subtitleFitsBar ? (
            <AppText align="center" numberOfLines={2} tone="secondary" variant="meta">
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {hasSides ? (
          <View style={styles.side}>
            {close ? (
              <BarIconButton
                disabled={close.disabled}
                icon="close"
                label={close.label}
                onPress={close.onClose}
              />
            ) : null}
          </View>
        ) : null}
      </View>
      {subtitle && !subtitleFitsBar ? (
        <AppText style={styles.sentence} tone="secondary" variant="body">
          {subtitle}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: mobileSpace.sm,
    paddingHorizontal: mobileSpace.lg,
    paddingBottom: mobileSpace.md,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: mobileSpace.sm,
    minHeight: ICON_CONTROL_SIZE + mobileSpace.sm,
  },
  // Equal sides hold the title on the sheet's center line.
  side: {
    width: ICON_CONTROL_SIZE,
    height: ICON_CONTROL_SIZE,
  },
  titles: {
    flex: 1,
    alignItems: "center",
  },
  // In line with the text inside a field: the body's inset and the field's own.
  sentence: {
    paddingHorizontal: mobileSpace.xl,
  },
});
