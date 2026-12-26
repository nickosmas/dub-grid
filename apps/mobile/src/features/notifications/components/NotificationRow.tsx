import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import type { MobileNotification } from "@dubgrid/contracts";
import { formatNotificationMetadata } from "@dubgrid/domain";
import { shiftChangeAlertDays } from "@dubgrid/schedule-core";
import { PressableRow } from "../../../shared/components/PressableRow";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileListRow,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { getScreenGutter } from "../../../shared/components/screen-layout";

/**
 * One alert as a line about what happened (item 63): a dot while it is new,
 * the title with its time on the same line, and the message, which stops at
 * three lines. A shift change that carries its days shows no message: it
 * opens to Before and After, which the line would only repeat. Tapping the
 * row opens what it is about. There is nothing to read, unread or archive:
 * looking at Alerts is reading it.
 */
export function NotificationRow({
  notification,
  fresh,
  time,
  onPress,
}: {
  notification: MobileNotification;
  /** New when this visit began: shows the dot. */
  fresh: boolean;
  time: string;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const notes = formatNotificationMetadata(notification.metadata, { audience: "org" });
  const opensToBeforeAndAfter = shiftChangeAlertDays(notification).length > 0;

  return (
    <PressableRow
      accessibilityLabel={[
        `${fresh ? "New: " : ""}${notification.title}`,
        opensToBeforeAndAfter ? null : notification.message,
        ...notes.map((note) => `${note.label}: ${note.value}`),
        time,
      ]
        .filter(Boolean)
        .map((part) => String(part).replace(/\.$/, ""))
        .join(". ")}
      onPress={onPress}
      style={styles.row}
    >
      <View style={styles.leading}>{fresh ? <View style={styles.dot} /> : null}</View>
      <View style={styles.copy}>
        <View style={styles.titleLine}>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.title}>
            {notification.title}
          </Text>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.time}>
            {time}
          </Text>
        </View>
        {opensToBeforeAndAfter ? null : (
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} numberOfLines={3} style={styles.message}>
            {notification.message}
          </Text>
        )}
        {notes.map((note) => (
          <Text key={note.label} maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.note}>
            <Text style={styles.noteLabel}>{note.label}: </Text>
            {note.value}
          </Text>
        ))}
      </View>
    </PressableRow>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: mobileSpace.sm,
      paddingVertical: mobileListRow.paddingVertical,
      paddingHorizontal: getScreenGutter(),
      backgroundColor: mobileColors.background,
    },
    // A fixed column so new and seen titles line up; the dot sits on the
    // title's first line rather than centred on a two-line row.
    leading: {
      width: mobileSpace.lg,
      alignItems: "center",
      paddingTop: (mobileText.body.lineHeight - mobileSpace.sm) / 2,
    },
    dot: {
      width: mobileSpace.sm,
      height: mobileSpace.sm,
      borderRadius: mobileSpace.xs,
      backgroundColor: mobileColors.brand,
    },
    copy: {
      flex: 1,
      gap: mobileListRow.titleGap,
    },
    titleLine: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: mobileSpace.xs,
    },
    title: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      color: mobileColors.textPrimary,
      flex: 1,
    },
    time: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
    message: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    note: {
      ...mobileText.meta,
      color: mobileColors.textSecondary,
    },
    noteLabel: {
      color: mobileColors.textMuted,
    },
  });
