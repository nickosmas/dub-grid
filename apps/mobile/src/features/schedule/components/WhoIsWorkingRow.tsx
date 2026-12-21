import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useMemo } from "react";
import { StyleSheet } from "react-native";
import { AvatarStack, type AvatarStackPerson } from "../../../shared/components/AvatarStack";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileRadii,
  mobileSpace,
  mobileTextWeighted,
  type MobileColors,
  mobileElevation,
} from "../../../shared/theme/tokens";
import { getInitials } from "./MyScheduleSections";

type WorkingPerson = {
  employeeId: string;
  employeeName: string;
  employeeAvatarColor?: number | null;
};

const FACE_SIZE = 28;

/**
 * Who else works: the first few faces, then how many more (owner, 2026-12-20).
 * It opens the Schedule tab on the day or week rather than listing the team here.
 */
export function WhoIsWorkingRow({
  title,
  people,
  date,
}: {
  title: string;
  people: readonly WorkingPerson[];
  /** The day the Schedule tab opens on. */
  date: string;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const count = `${people.length} ${people.length === 1 ? "person" : "people"}`;
  return (
    <PressableRow
      accessibilityLabel={`${title}, ${count}`}
      accessibilityRole="button"
      onPress={() => router.push({ pathname: "/(tabs)/team", params: { date } })}
      style={styles.whoRow}
    >
      <Text numberOfLines={2} style={styles.whoTitle}>
        {title}
      </Text>
      <AvatarStack
        ground={mobileColors.surface}
        people={workingStackPeople(people)}
        size={FACE_SIZE}
        total={people.length}
      />
      <Ionicons color={mobileColors.textSubtle} name="chevron-forward" size={18} />
    </PressableRow>
  );
}

/** Who's working, as a face stack draws them. */
export function workingStackPeople(people: readonly WorkingPerson[]): AvatarStackPerson[] {
  return people.map((person) => ({
    id: person.employeeId,
    initials: getInitials(person.employeeName),
    avatarColor: person.employeeAvatarColor,
  }));
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    whoRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      borderRadius: mobileRadii.card,
      borderCurve: "continuous",
      backgroundColor: mobileColors.surface,
      paddingHorizontal: mobileSpace.lg,
      paddingVertical: mobileSpace.md,
      ...mobileElevation("card", isDark),
    },
    whoTitle: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      flex: 1,
      minWidth: 0,
      color: mobileColors.textPrimary,
    },
  });
