import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import type { MobileDashboardResponse } from "@dubgrid/contracts";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { WashInkOff } from "../../../shared/layout/WashInk";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
  mobileElevation,
} from "../../../shared/theme/tokens";
import { AppIcon } from "../../../shared/components/AppIcon";

export type CoverageSection = MobileDashboardResponse["coverageBySection"][number];
type CoverageDay = CoverageSection["daily"][number];

const WEEKDAY_LETTER = ["S", "M", "T", "W", "T", "F", "S"] as const;

/** How many people an area is short across the week. */
export function areaShortfall(section: CoverageSection): number {
  const daily = section.daily ?? [];
  if (daily.length === 0) return Math.max(0, section.openSlots);
  return daily.reduce((sum, day) => sum + Math.max(0, day.requiredCount - day.filledCount), 0);
}

/** The worst covered area first: most people short, then lowest coverage, then by name. */
export function sortAreasWorstFirst(sections: CoverageSection[]): CoverageSection[] {
  return sections
    .slice()
    .sort(
      (a, b) =>
        areaShortfall(b) - areaShortfall(a) ||
        a.pct - b.pct ||
        a.focusAreaName.localeCompare(b.focusAreaName),
    );
}

/**
 * A day's cell: staff scheduled out of staff needed ("1/3"), red while short
 * and green once staffed, as on the web; a dash when the area needs nobody.
 */
export function dayCell(day: CoverageDay): {
  kind: "short" | "staffed" | "none";
  text: string;
  label: string;
} {
  if (day.requiredCount <= 0) return { kind: "none", text: "-", label: "nobody needed" };
  const scheduled = Math.min(day.filledCount, day.requiredCount);
  const short = day.requiredCount - scheduled;
  const counts = `${scheduled} of ${day.requiredCount} scheduled`;
  return short > 0
    ? {
        kind: "short",
        text: `${scheduled}/${day.requiredCount}`,
        label: `${counts}, ${short} short`,
      }
    : { kind: "staffed", text: `${scheduled}/${day.requiredCount}`, label: counts };
}

function weekdayLetter(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return WEEKDAY_LETTER[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

/** The day's full name for a screen reader: "T" is two days. */
function weekdayName(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  });
}

/**
 * One area's week: its name and how many it is short, then a cell per day.
 * It opens the team schedule on that area, at its first short day.
 */
export function CoverageAreaCard({ section }: { section: CoverageSection }) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const daily = section.daily ?? [];
  const short = areaShortfall(section);
  const status = short > 0 ? `${short} short` : "Fully staffed";
  return (
    <View style={styles.card}>
      <WashInkOff>
        <PressableRow
          accessibilityLabel={`${section.focusAreaName}, ${status}`}
          onPress={() => {
            const firstGap = daily.find((day) => day.filledCount < day.requiredCount)?.dateKey;
            router.push({
              pathname: "/(tabs)/team",
              params: {
                focusAreaId: String(section.focusAreaId),
                ...(firstGap ? { date: firstGap } : {}),
              },
            });
          }}
          style={styles.header}
        >
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.name}>
            {section.focusAreaName}
          </Text>
          <Text
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={[styles.status, short > 0 ? styles.statusShort : null]}
          >
            {status}
          </Text>
          <AppIcon color={mobileColors.textMuted} name="forward" size={16} />
        </PressableRow>
        {daily.length > 0 ? (
          <View style={styles.week}>
            {daily.map((day) => {
              const cell = dayCell(day);
              return (
                <View
                  accessibilityLabel={`${weekdayName(day.dateKey)}, ${cell.label}`}
                  accessible
                  key={day.dateKey}
                  style={styles.day}
                >
                  <Text fit="compact" style={styles.letter}>
                    {weekdayLetter(day.dateKey)}
                  </Text>
                  <View
                    style={[
                      styles.cell,
                      cell.kind === "short"
                        ? styles.cellShort
                        : cell.kind === "staffed"
                          ? styles.cellStaffed
                          : null,
                    ]}
                  >
                    <Text
                      fit="compact"
                      numberOfLines={1}
                      style={[
                        styles.cellText,
                        cell.kind === "short"
                          ? styles.cellTextShort
                          : cell.kind === "staffed"
                            ? styles.cellTextStaffed
                            : null,
                      ]}
                    >
                      {cell.text}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}
      </WashInkOff>
    </View>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    card: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: mobileColors.cardBorder,
      paddingHorizontal: mobileSpace.lg,
      paddingBottom: mobileSpace.lg,
      overflow: "hidden",
      ...mobileElevation("card", isDark),
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
      paddingVertical: mobileSpace.md,
    },
    name: {
      ...mobileText.bodyStrong,
      color: mobileColors.textPrimary,
      flex: 1,
    },
    status: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
    statusShort: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.dangerText,
    },
    week: {
      flexDirection: "row",
      gap: mobileSpace.xs,
    },
    day: {
      flex: 1,
      alignItems: "center",
      gap: mobileSpace.xs,
    },
    letter: {
      ...mobileTextWeighted("micro", "semibold"),
      color: mobileColors.textMuted,
    },
    cell: {
      alignSelf: "stretch",
      height: 36,
      borderRadius: mobileRadii.control,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: mobileColors.surfaceMuted,
    },
    cellShort: {
      backgroundColor: mobileColors.dangerSoft,
    },
    cellStaffed: {
      backgroundColor: mobileColors.successSoft,
    },
    cellText: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
    cellTextShort: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.dangerText,
    },
    cellTextStaffed: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.successText,
    },
  });
