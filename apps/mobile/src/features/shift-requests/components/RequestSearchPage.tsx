import type { RequestSearchSuggestions } from "@dubgrid/domain";
import { useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AvatarFill } from "../../../shared/components/AvatarFill";
import { Pressable } from "../../../shared/components/Pressable";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { getAvatarTone } from "../../../shared/lib/avatar-tone";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileAvatarText,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { REQUEST_ROW_AVATAR_SIZE } from "./RequestRow";
import { getRequestInitials } from "./RequestTicket";

const CHIP_HEIGHT = 40;

/**
 * The search before anything is typed: days, kinds and people that would find
 * something, each filling the field when tapped.
 */
export function RequestSearchStart({
  suggestions,
  avatarColors,
  onPick,
}: {
  suggestions: RequestSearchSuggestions;
  /** Each person's stored avatar color, by employee id. */
  avatarColors: ReadonlyMap<string, number | null>;
  onPick: (search: string) => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const group = (title: string, children: ReactNode) => (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={styles.groupTitle}>
        {title}
      </Text>
      {children}
    </View>
  );
  const chips = (labels: string[]) => (
    <View style={styles.chips}>
      {labels.map((label) => (
        <Pressable
          key={label}
          accessibilityLabel={`Search ${label}`}
          accessibilityRole="button"
          onPress={() => onPick(label)}
          style={styles.chip}
        >
          <Text fit="compact" numberOfLines={1} style={styles.chipText}>
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
  const { when, kinds, people } = suggestions;

  return (
    <View style={styles.start}>
      {when.length > 0 ? group("When", chips(when)) : null}
      {kinds.length > 0 ? group("Kind", chips(kinds)) : null}
      {people.length > 0
        ? group(
            "People",
            <View>
              {people.map(({ employeeId, name, count }) => {
                const tone = getAvatarTone(employeeId, isDark, avatarColors.get(employeeId));
                return (
                  <PressableRow
                    key={employeeId}
                    accessibilityLabel={`Search ${name}, ${count} waiting on you`}
                    onPress={() => onPick(name)}
                    style={styles.person}
                  >
                    <View style={styles.avatar}>
                      <AvatarFill size={REQUEST_ROW_AVATAR_SIZE} tone={tone} />
                      <Text fit="fixed" style={[styles.avatarText, { color: tone.textColor }]}>
                        {getRequestInitials(name)}
                      </Text>
                    </View>
                    <Text style={styles.personName}>{name}</Text>
                    <Text style={styles.personCount}>{`${count} waiting on you`}</Text>
                  </PressableRow>
                );
              })}
            </View>,
          )
        : null}
    </View>
  );
}

/** A search that finds nothing: the name it may have meant, or what to try. */
export function RequestSearchEmpty({
  title,
  meant,
  onPick,
}: {
  title: string;
  meant: string | null;
  onPick: (search: string) => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <View style={styles.empty}>
      <Text accessibilityRole="header" style={styles.emptyTitle}>
        {title}
      </Text>
      {meant ? (
        <Pressable accessibilityRole="button" style={styles.meant} onPress={() => onPick(meant)}>
          <Text fit="compact" numberOfLines={1} style={styles.meantText}>
            {`Did you mean ${meant}?`}
          </Text>
        </Pressable>
      ) : (
        <Text style={styles.emptyBody}>Try a name, a date like Dec 24, or a shift.</Text>
      )}
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    start: {
      gap: mobileSpace.lg,
      paddingTop: mobileSpace.md,
    },
    group: {
      gap: mobileSpace.sm,
    },
    groupTitle: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.textSecondary,
    },
    chips: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: mobileSpace.sm,
    },
    chip: {
      height: CHIP_HEIGHT,
      justifyContent: "center",
      paddingHorizontal: mobileSpace.lg,
      borderRadius: mobileRadii.pill,
      borderWidth: 1,
      borderColor: mobileColors.border,
      backgroundColor: mobileColors.surface,
    },
    chipText: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
    },
    person: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      minHeight: 48,
      borderRadius: mobileRadii.control,
    },
    avatar: {
      width: REQUEST_ROW_AVATAR_SIZE,
      height: REQUEST_ROW_AVATAR_SIZE,
      alignItems: "center",
      justifyContent: "center",
    },
    avatarText: {
      ...mobileAvatarText(REQUEST_ROW_AVATAR_SIZE),
    },
    personName: {
      ...mobileText.rowTitle,
      flex: 1,
      minWidth: 0,
      color: mobileColors.textPrimary,
    },
    personCount: {
      ...mobileText.meta,
      color: mobileColors.textSecondary,
    },
    empty: {
      alignItems: "center",
      gap: mobileSpace.sm,
      paddingTop: mobileSpace["2xl"],
      paddingHorizontal: mobileSpace.lg,
    },
    emptyTitle: {
      ...mobileText.sectionTitle,
      color: mobileColors.textPrimary,
      textAlign: "center",
    },
    meant: {
      minHeight: 44,
      justifyContent: "center",
    },
    meantText: {
      ...mobileTextWeighted("body", "semibold"),
      color: mobileColors.brand,
    },
    emptyBody: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
      textAlign: "center",
    },
  });
