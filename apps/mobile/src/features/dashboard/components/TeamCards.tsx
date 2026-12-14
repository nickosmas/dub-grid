import { Fragment, useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import type {
  MobileDashboardResponse,
  MobileScheduleRange,
  MobileShiftRequest,
} from "@dubgrid/contracts";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { WashInk } from "../../../shared/layout/WashInk";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileHomeGlass,
  mobileListRow,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import {
  WEEK_HOURS_LIMIT,
  buildShortWeekDays,
  busiestThisWeek,
  formatDaysWorked,
  formatHours,
  isPastWeekLimit,
  sortShortShifts,
  titleForWeek,
} from "../lib/team-week";
import { DashboardCard } from "./DashboardCard";
import {
  DASHBOARD_CARD_PREVIEW_LIMIT,
  DashboardRowList,
  hasMoreDashboardRows,
} from "./DashboardRowList";
import { NeedsRequestRow, NeedsUnpublishedRow, ShortShiftRow } from "./TeamRows";

type OpenShift = MobileDashboardResponse["openShifts"][number];
type TeamHours = MobileDashboardResponse["teamHours"][number];

type NeedsItem =
  { kind: "request"; request: MobileShiftRequest } | { kind: "unpublished"; label: string };

/**
 * What is waiting on the manager this week: requests to answer, and changes
 * not published yet. Absent when nothing is.
 */
export function NeedsYouCard({
  requests,
  unpublishedLabel,
  onSeeAll,
}: {
  requests: MobileShiftRequest[];
  unpublishedLabel: string | null;
  onSeeAll?: () => void;
}) {
  const items: NeedsItem[] = [
    ...requests.map((request) => ({ kind: "request" as const, request })),
    ...(unpublishedLabel ? [{ kind: "unpublished" as const, label: unpublishedLabel }] : []),
  ];
  if (items.length === 0) return null;
  // Unpublished changes always show, after the requests the card has room for.
  const shownRequests = requests.slice(0, DASHBOARD_CARD_PREVIEW_LIMIT);
  const shown: NeedsItem[] = [
    ...shownRequests.map((request) => ({ kind: "request" as const, request })),
    ...(unpublishedLabel ? [{ kind: "unpublished" as const, label: unpublishedLabel }] : []),
  ];
  return (
    <DashboardCard
      count={String(items.length)}
      title="Needs you"
      onOpen={hasMoreDashboardRows(requests.length) ? onSeeAll : undefined}
    >
      <DashboardRowList
        items={shown}
        keyExtractor={(item) => (item.kind === "request" ? item.request.id : "unpublished")}
        renderItem={(item) =>
          item.kind === "request" ? (
            <NeedsRequestRow request={item.request} />
          ) : (
            <NeedsUnpublishedRow label={item.label} />
          )
        }
      />
    </DashboardCard>
  );
}

/** The week's seven days, each short day marked with how many it needs. */
export function ShortWeekStrip({
  range,
  openShifts,
  todayDate,
}: {
  range: MobileScheduleRange;
  openShifts: OpenShift[];
  todayDate: string;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const days = buildShortWeekDays(range, openShifts, todayDate);
  return (
    <View accessibilityRole="summary" style={styles.strip}>
      {days.map((day) => (
        <View
          accessibilityLabel={`${day.weekday} ${day.dayOfMonth}${day.short > 0 ? `, ${day.short} short` : ""}`}
          accessible
          key={day.date}
          style={styles.stripDay}
        >
          <Text fit="compact" style={styles.stripWeekday}>
            {day.weekday.charAt(0)}
          </Text>
          <View
            style={[
              styles.stripDate,
              day.isToday ? styles.stripToday : day.short > 0 ? styles.stripShort : null,
            ]}
          >
            <Text
              fit="compact"
              style={[
                styles.stripDateText,
                day.isToday ? styles.stripTodayText : day.short > 0 ? styles.stripShortText : null,
              ]}
            >
              {day.dayOfMonth}
            </Text>
          </View>
          <Text fit="compact" style={styles.stripMark}>
            {day.short > 0 ? `${day.short} short` : " "}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * The week's short shifts: the day strip, then each shift by day. Its title
 * names the week on screen and no other.
 */
export function ShortWeekCard({
  weekTitle,
  range,
  openShifts,
  todayDate,
  onOpenShifts,
  onOpenCoverage,
}: {
  weekTitle: string;
  range: MobileScheduleRange;
  openShifts: OpenShift[];
  todayDate: string;
  onOpenShifts: () => void;
  onOpenCoverage?: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  if (openShifts.length === 0) return null;
  const sorted = sortShortShifts(openShifts);
  const needed = openShifts.reduce((sum, shift) => sum + shift.needed, 0);
  return (
    <DashboardCard
      count={`${needed} staff`}
      title={titleForWeek("Short", weekTitle)}
      onOpen={hasMoreDashboardRows(sorted.length) ? onOpenShifts : undefined}
    >
      <ShortWeekStrip openShifts={openShifts} range={range} todayDate={todayDate} />
      <DashboardRowList
        items={sorted}
        keyExtractor={(shift) => shift.id}
        limit={DASHBOARD_CARD_PREVIEW_LIMIT}
        renderItem={(shift) => (
          <ShortShiftRow shift={shift} todayDate={todayDate} onPress={onOpenShifts} />
        )}
      />
      {onOpenCoverage ? (
        <Pressable
          accessibilityRole="button"
          onPress={onOpenCoverage}
          style={({ pressed }) => [styles.link, pressed ? styles.linkPressed : null]}
        >
          <Text style={styles.linkText}>Coverage by area</Text>
          <Ionicons color={mobileColors.brand} name="chevron-forward" size={16} />
        </Pressable>
      ) : null}
    </DashboardCard>
  );
}

/**
 * The week's five busiest people against the 40-hour mark, with the days
 * they work. Anyone past 40 hours or 5 days reads in the warning color.
 */
export function TeamHoursCard({
  weekTitle,
  teamHours,
  onSeeAll,
}: {
  weekTitle: string;
  teamHours: TeamHours[];
  onSeeAll?: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const rows = busiestThisWeek(teamHours);
  if (rows.length === 0) return null;
  return (
    <DashboardCard
      title={titleForWeek("Hours", weekTitle)}
      onOpen={teamHours.length > rows.length ? onSeeAll : undefined}
    >
      <TeamHoursList rows={rows} />
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.hoursNote}>
        The line marks {WEEK_HOURS_LIMIT} hours.
      </Text>
    </DashboardCard>
  );
}

/** Each person's week as a bar to the 40-hour mark: shared by the card and its full list. */
export function TeamHoursList({ rows }: { rows: TeamHours[] }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  // The scale runs a little past the longest week, and never short of the mark.
  const scale = Math.max(WEEK_HOURS_LIMIT * 1.2, ...rows.map((row) => row.totalHours));
  return (
    <View>
      {rows.map((row, index) => {
        const past = isPastWeekLimit(row);
        const tone = past ? mobileColors.warningText : mobileColors.textPrimary;
        return (
          <Fragment key={row.employeeId}>
            {index > 0 ? <View style={styles.divider} /> : null}
            <PressableRow
              accessibilityLabel={`${row.employeeName}, ${formatHours(row.totalHours)}, ${formatDaysWorked(row.daysWorked)}${past ? ", past a limit" : ""}`}
              onPress={() =>
                router.push({ pathname: "/person/[id]", params: { id: row.employeeId } })
              }
              style={styles.hoursRow}
            >
              <View style={styles.hoursLine}>
                <Text numberOfLines={1} style={styles.hoursName}>
                  {row.employeeName}
                </Text>
                <Text style={[styles.hoursFigure, { color: tone }]}>
                  {formatHours(row.totalHours)}
                </Text>
              </View>
              <View style={styles.track}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${Math.min(100, (row.totalHours / scale) * 100)}%`,
                      backgroundColor: past ? mobileColors.warningText : mobileColors.brand,
                    },
                  ]}
                />
                <View style={[styles.mark, { left: `${(WEEK_HOURS_LIMIT / scale) * 100}%` }]} />
              </View>
              <Text style={[styles.hoursDays, past ? { color: mobileColors.warningText } : null]}>
                {formatDaysWorked(row.daysWorked)}
              </Text>
            </PressableRow>
          </Fragment>
        );
      })}
    </View>
  );
}

/** "Published Fri, Dec 11 at 4:12 PM by Sam Lee", quiet under the cards. */
export function LastPublishedLine({ text }: { text: string | null }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  if (!text) return null;
  return (
    <WashInk initial="light" style={styles.published}>
      {(tone) => (
        <Text
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          style={[styles.publishedText, tone === "blue" ? styles.publishedOnBlue : null]}
        >
          {text}
        </Text>
      )}
    </WashInk>
  );
}

/** Nothing short and nothing waiting: one quiet card in place of the rest. */
export function AllSetCard() {
  return (
    <EmptyStateCard compact body="Every shift is staffed and nothing needs you." title="All set" />
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    strip: {
      flexDirection: "row",
      justifyContent: "space-between",
    },
    stripDay: {
      flex: 1,
      alignItems: "center",
      gap: mobileSpace.xs,
    },
    stripWeekday: {
      ...mobileTextWeighted("micro", "semibold"),
      color: mobileColors.textMuted,
    },
    stripDate: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
    },
    stripToday: {
      backgroundColor: mobileColors.brand,
    },
    stripShort: {
      backgroundColor: mobileColors.dangerSoft,
    },
    stripDateText: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
    },
    stripTodayText: {
      ...mobileTextWeighted("body", "semibold"),
      color: mobileColors.onBrandText,
    },
    stripShortText: {
      ...mobileTextWeighted("body", "semibold"),
      color: mobileColors.dangerText,
    },
    stripMark: {
      ...mobileText.micro,
      color: mobileColors.dangerText,
    },
    link: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.xs,
      alignSelf: "flex-start",
      paddingVertical: mobileSpace.xs,
    },
    linkPressed: {
      opacity: 0.55,
    },
    linkText: {
      ...mobileTextWeighted("body", "semibold"),
      color: mobileColors.brand,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: mobileColors.borderSubtle,
    },
    hoursRow: {
      gap: mobileSpace.xs,
      paddingVertical: mobileListRow.paddingVertical,
    },
    hoursLine: {
      flexDirection: "row",
      alignItems: "baseline",
      gap: mobileSpace.md,
    },
    hoursName: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
      flex: 1,
    },
    hoursFigure: {
      ...mobileText.bodyStrong,
    },
    track: {
      height: 6,
      borderRadius: mobileRadii.pill,
      backgroundColor: mobileColors.surfaceMuted,
      overflow: "visible",
    },
    fill: {
      height: 6,
      borderRadius: mobileRadii.pill,
    },
    mark: {
      position: "absolute",
      top: -3,
      width: 2,
      height: 12,
      marginLeft: -1,
      borderRadius: 1,
      backgroundColor: mobileColors.textMuted,
    },
    hoursDays: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
    hoursNote: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
    published: {
      alignItems: "center",
    },
    publishedText: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
      textAlign: "center",
    },
    publishedOnBlue: {
      color: mobileHomeGlass.textSecondary,
    },
  });
