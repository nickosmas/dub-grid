import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import { BottomSheetModal, SheetHeader } from "../../../shared/components/BottomSheetModal";
import { PressableRow } from "../../../shared/components/PressableRow";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileRadii,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
  mobileSpace,
  mobileElevation,
} from "../../../shared/theme/tokens";
import { ProfileIcon } from "../../profile/components/ProfilePrimitives";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import { AppIcon } from "../../../shared/components/AppIcon";
import type { AppIconName } from "../../../shared/components/app-icons";

export type AddPersonKind = "scheduled" | "management";

/**
 * What kind of person is being added, asked the way web's Add menu asks it.
 * The button used to follow whichever roster tab was in front, which made
 * inviting a manager from the Schedule tab a two-step guess.
 */
export function AddPersonKindSheet({
  visible,
  onDismiss,
  onSelect,
}: {
  visible: boolean;
  onDismiss: () => void;
  onSelect: (kind: AddPersonKind) => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <BottomSheetModal
      header={<SheetHeader title="Add person" />}
      visible={visible}
      onDismiss={onDismiss}
    >
      <View style={styles.options}>
        <KindOption
          description="Appears on the schedule, with a staff profile."
          divider
          iconName="calendar"
          label="Scheduled staff"
          onPress={() => onSelect("scheduled")}
        />
        <KindOption
          description="Signs in, but isn't on the schedule."
          iconName="key"
          label="Administrative team"
          onPress={() => onSelect("management")}
        />
      </View>
    </BottomSheetModal>
  );
}

function KindOption({
  description,
  divider = false,
  iconName,
  label,
  onPress,
}: {
  description: string;
  divider?: boolean;
  iconName: AppIconName;
  label: string;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <PressableRow
      accessibilityLabel={label}
      style={[styles.option, divider && styles.optionDivider]}
      onPress={onPress}
    >
      <ProfileIcon name={iconName} />
      <View style={styles.optionCopy}>
        <Text style={styles.optionLabel}>{label}</Text>
        <Text style={styles.optionDescription}>{description}</Text>
      </View>
      <AppIcon color={mobileColors.textSubtle} name="forward" size={22} />
    </PressableRow>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    // Lifted off the white sheet by its shadow, as cards on the page are.
    options: {
      backgroundColor: mobileColors.surface,
      borderColor: IS_NATIVE_LIST ? "transparent" : mobileColors.borderSubtle,
      borderRadius: mobileRadii.card,
      borderWidth: 1,
      overflow: "hidden",
      ...mobileElevation("card", isDark),
    },
    option: {
      alignItems: "center",
      flexDirection: "row",
      gap: mobileSpace.md,
      paddingHorizontal: mobileSpace.lg,
      paddingVertical: mobileSpace.md,
    },
    optionDivider: {
      borderBottomColor: mobileColors.borderSubtle,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    optionCopy: {
      flex: 1,
      gap: mobileSpace.xs,
      minWidth: 0,
    },
    optionLabel: {
      ...mobileTextWeighted("cardTitle", "medium"),
      color: mobileColors.textPrimary,
    },
    optionDescription: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
  });
