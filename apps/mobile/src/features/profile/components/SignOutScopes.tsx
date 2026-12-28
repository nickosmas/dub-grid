import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import { PressableRow } from "../../../shared/components/PressableRow";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileText,
  mobileTextWeighted,
  type MobileColors,
  mobileSpace,
} from "../../../shared/theme/tokens";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import { ProfileIcon, ProfileList } from "./ProfilePrimitives";
import type { AppIconName } from "../../../shared/components/app-icons";

export type SignOutScope = "others" | "global";

/** The two bulk sign-outs, each with what it does, for `DevicesSheet`. */
export function SignOutScopes({
  hasOtherSessions,
  onSelect,
}: {
  hasOtherSessions: boolean;
  onSelect: (scope: SignOutScope) => void;
}) {
  return (
    <ProfileList>
      <ScopeOption
        description={
          hasOtherSessions ? "You stay signed in here." : "No other devices are signed in."
        }
        disabled={!hasOtherSessions}
        divider
        iconName="phone"
        label="Other devices"
        onPress={() => onSelect("others")}
      />
      <ScopeOption
        description="Including this one."
        iconName="signOut"
        label="All devices"
        tone="danger"
        onPress={() => onSelect("global")}
      />
    </ProfileList>
  );
}

function ScopeOption({
  description,
  disabled = false,
  divider = false,
  iconName,
  label,
  tone,
  onPress,
}: {
  description: string;
  disabled?: boolean;
  divider?: boolean;
  iconName: AppIconName;
  label: string;
  tone?: "danger";
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <PressableRow
      disabled={disabled}
      style={[styles.option, divider && !IS_NATIVE_LIST && styles.optionDivider]}
      onPress={onPress}
    >
      {divider && IS_NATIVE_LIST ? <View style={styles.insetDivider} /> : null}
      <ProfileIcon name={iconName} tone={tone} />
      <View style={styles.optionCopy}>
        <Text style={[styles.optionLabel, tone === "danger" && styles.optionLabelDanger]}>
          {label}
        </Text>
        <Text style={styles.optionDescription}>{description}</Text>
      </View>
    </PressableRow>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    // Inset to the text, past the icon column (16 + 28 + 12).
    insetDivider: {
      backgroundColor: mobileColors.borderSubtle,
      bottom: 0,
      height: StyleSheet.hairlineWidth,
      left: 56,
      position: "absolute",
      right: 0,
    },
    option: {
      alignItems: "center",
      flexDirection: "row",
      gap: 12,
      paddingHorizontal: 16,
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
    optionLabelDanger: {
      color: mobileColors.dangerText,
    },
    optionDescription: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
  });
