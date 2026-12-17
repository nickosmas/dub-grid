import type { ReactNode } from "react";
import { useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { isFaceDark } from "../../../shared/theme/scene-pill";
import { getAvatarTone } from "../../../shared/lib/avatar-tone";
import { Text } from "../../../shared/components/Text";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileAvatarText,
  mobileRadii,
  mobilePillOverflow,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { ScheduleDateTile } from "../../schedule/components/ScheduleDateTile";
import {
  formatScheduleWeekday,
  getScheduleDateTileParts,
  withScheduleWeekday,
} from "../../schedule/lib/schedule";

const AVATAR_SIZE = 24;

/**
 * One shift as a ticket: its day as a tile, then the shift, the time and a
 * quiet meta line, with an optional control at the right (an open shift's
 * Claim). Inside a swap it sits on a gray panel and its tile takes the card's
 * own fill. `segments` replaces the title and time for a split shift. When
 * the tile names the month, the time line names the weekday.
 */
export function RequestTicket({
  date,
  todayDate = null,
  label,
  title,
  chips,
  time,
  meta,
  segments,
  trailing,
  panel,
  struck = false,
  absence,
  onPage = false,
}: {
  date: string | null;
  /** Today in the organization: fills the tile on the day and decides what it names. */
  todayDate?: string | null;
  /** Whose shift it is, when the card holds more than one person's. */
  label?: string | null;
  title: string;
  chips?: ReactNode;
  time?: string | null;
  meta?: string | null;
  segments?: ReactNode;
  trailing?: ReactNode;
  /**
   * A shift on its own panel: "solo", or a swap's, leaving room on one edge
   * for the disc. Gray inside a card; white straight on the page (`onPage`).
   */
  panel?: "solo" | "seam-below" | "seam-above";
  onPage?: boolean;
  /** The shift is gone: a call-off or cover was approved. */
  struck?: boolean;
  /** The absence a request trades this shift for ("Sick absence"), and who covers it. */
  absence?: { label: string; covering: string | null } | null;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const tileParts = date ? getScheduleDateTileParts(date, todayDate) : null;
  const weekdayFirst = date != null && tileParts?.namesMonth === true;
  const shownTime = time && weekdayFirst ? withScheduleWeekday(time, date) : time;

  return (
    <View
      style={[
        styles.ticket,
        panel && styles.panel,
        panel && onPage && styles.panelOnPage,
        panel === "seam-below" && styles.panelSeamBelow,
        panel === "seam-above" && styles.panelSeamAbove,
      ]}
    >
      {date ? (
        <ScheduleDateTile
          date={date}
          fill={panel && !onPage ? "surface" : "tinted"}
          size="compact"
          todayDate={todayDate}
          todayTestID="request-ticket-today"
        />
      ) : null}
      <View style={styles.body}>
        {label ? <Text style={styles.label}>{label}</Text> : null}
        {segments && weekdayFirst ? (
          <Text style={styles.time}>{formatScheduleWeekday(date)}</Text>
        ) : null}
        {segments ?? (
          <>
            <View style={styles.titleRow}>
              <Text style={[styles.title, struck && styles.struck]}>{title}</Text>
              {chips}
            </View>
            {shownTime ? <Text style={styles.time}>{shownTime}</Text> : null}
          </>
        )}
        {meta ? <Text style={styles.meta}>{meta}</Text> : null}
        {absence ? (
          <View style={styles.absenceRow}>
            <Text style={styles.absence}>
              <Text style={styles.absenceName}>{absence.label}</Text> in place of this shift
              {absence.covering ? `, with ${absence.covering} covering` : ""}
            </Text>
          </View>
        ) : null}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );
}

/**
 * Who asked and what, above a request's ticket: their initials and the
 * request's own sentence, its status at the right once it is no longer open.
 * Pressable when the card opens the whole request.
 */
export function RequestWho({
  avatarSeed,
  avatarColor,
  name,
  sentence,
  tag,
  onPress,
}: {
  avatarSeed: string;
  /** The person's stored avatar color; the seed's hash when absent. */
  avatarColor?: number | null;
  /** The requester's name, or "You". */
  name: string;
  /** What they asked, starting lower case: "asked you to swap shifts". */
  sentence: string;
  tag?: ReactNode;
  onPress?: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const isViewer = name === "You";
  const tone = getAvatarTone(avatarSeed, isFaceDark(mobileColors, isDark), avatarColor);

  return (
    <Pressable
      accessibilityHint={onPress ? "Opens the whole request" : undefined}
      accessibilityRole={onPress ? "button" : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.who, pressed && styles.whoPressed]}
    >
      {isViewer ? null : (
        <View
          style={[
            styles.avatar,
            { backgroundColor: tone.backgroundColor, borderColor: tone.borderColor },
          ]}
        >
          <Text fit="fixed" style={[styles.avatarText, { color: tone.textColor }]}>
            {getRequestInitials(name)}
          </Text>
        </View>
      )}
      <Text style={styles.whoText}>
        <Text style={styles.whoName}>{name}</Text> {sentence}
      </Text>
      {tag}
      {onPress ? (
        <Ionicons color={mobileColors.textSubtle} name="chevron-forward" size={18} />
      ) : null}
    </Pressable>
  );
}

/** A request's status as a small tinted tag, beside who asked. */
export function RequestTag({
  label,
  backgroundColor,
  textColor,
}: {
  label: string;
  backgroundColor: string;
  textColor: string;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <View style={[styles.tag, { backgroundColor }]}>
      <Text fit="compact" style={[styles.tagText, { color: textColor }]}>
        {label}
      </Text>
    </View>
  );
}

/** "Asked you to swap shifts" as it reads after a name. */
export function lowerFirst(sentence: string): string {
  return sentence.charAt(0).toLowerCase() + sentence.slice(1);
}

function getRequestInitials(name: string): string {
  const parts = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  const first = parts[0]?.charAt(0).toUpperCase() ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0).toUpperCase() ?? "") : "";
  return `${first}${last}` || "?";
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    ticket: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
    },
    panel: {
      padding: mobileSpace.md,
      borderRadius: mobileRadii.control,
      backgroundColor: mobileColors.surfaceSecondary,
    },
    // Straight on the page, a panel is a card of its own.
    panelOnPage: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.boxBorder,
    },
    panelSeamBelow: {
      paddingBottom: mobileSpace.lg + mobileSpace.xs,
    },
    panelSeamAbove: {
      paddingTop: mobileSpace.lg + mobileSpace.xs,
    },
    body: {
      flex: 1,
      minWidth: 0,
      gap: 0,
    },
    label: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.textMuted,
    },
    titleRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: mobileSpace.sm,
      rowGap: mobileSpace.xs,
    },
    title: {
      ...mobileText.rowTitle,
      color: mobileColors.textPrimary,
    },
    time: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
    },
    meta: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
    struck: {
      textDecorationLine: "line-through",
    },
    absenceRow: {
      marginTop: mobileSpace.sm,
      paddingTop: mobileSpace.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: mobileColors.borderSubtle,
    },
    absence: {
      ...mobileText.meta,
      color: mobileColors.textSecondary,
    },
    absenceName: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.textPrimary,
    },
    trailing: {
      flexShrink: 0,
    },
    who: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
      borderRadius: mobileRadii.control,
    },
    whoPressed: {
      opacity: 0.6,
    },
    avatar: {
      width: AVATAR_SIZE,
      height: AVATAR_SIZE,
      borderRadius: AVATAR_SIZE / 2,
      borderWidth: StyleSheet.hairlineWidth,
      alignItems: "center",
      justifyContent: "center",
    },
    avatarText: {
      ...mobileAvatarText(AVATAR_SIZE),
    },
    whoText: {
      ...mobileText.body,
      flex: 1,
      minWidth: 0,
      color: mobileColors.textSecondary,
    },
    whoName: {
      ...mobileText.bodyStrong,
      color: mobileColors.textPrimary,
    },
    tag: {
      ...mobilePillOverflow.displayContainer,
      borderRadius: mobileRadii.pill,
      paddingHorizontal: mobileSpace.sm,
      paddingVertical: mobileSpace.xs,
      flexShrink: 0,
    },
    tagText: {
      ...mobileTextWeighted("meta", "semibold"),
      ...mobilePillOverflow.displayText,
      includeFontPadding: false,
    },
  });
