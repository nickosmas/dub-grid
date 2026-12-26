import type { ReactNode } from "react";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
  mobileElevation,
} from "../../../shared/theme/tokens";
import { ScheduleDateTile } from "../../schedule/components/ScheduleDateTile";
import {
  formatScheduleWeekday,
  getScheduleDateTileParts,
  withScheduleWeekday,
} from "../../schedule/lib/schedule";

/**
 * One shift as a ticket: its day as a tile, then the shift, the time and a
 * quiet meta line, with an optional control at the right (an open shift's
 * Claim). Inside a swap it sits on a gray panel. `segments` replaces the title and time for a split shift. When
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
          todayDate={todayDate}
          todayTestID="request-ticket-today"
          tone={panel && !onPage ? "onPanel" : "card"}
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

/** "Asked you to swap shifts" as it reads after a name. */
export function lowerFirst(sentence: string): string {
  return sentence.charAt(0).toLowerCase() + sentence.slice(1);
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
      borderColor: mobileColors.borderSubtle,
      ...mobileElevation("card", isDark),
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
  });
