import { Fragment, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import type { MobileDashboardResponse, MobileShiftRequest } from "@dubgrid/contracts";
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
  type MobileColors,
} from "../../../shared/theme/tokens";
import {
  WEEK_HOURS_LIMIT,
  busiestThisWeek,
  formatDaysWorked,
  formatHours,
  isPastWeekLimit,
  sortShortShifts,
  titleForWeek,
  UPCOMING_SHORT_TITLE,
} from "../lib/team-week";
import { CoverageAreaCard, sortAreasWorstFirst, type CoverageSection } from "./CoverageAreaCard";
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

/**
 * The week's upcoming short shifts, each by day: only those that haven't
 * started, the ones still worth acting on.
 */
export function ShortWeekCard({
  openShifts,
  todayDate,
  onOpenShifts,
}: {
  openShifts: OpenShift[];
  todayDate: string;
  onOpenShifts: () => void;
}) {
  if (openShifts.length === 0) return null;
  const sorted = sortShortShifts(openShifts);
  const needed = openShifts.reduce((sum, shift) => sum + shift.needed, 0);
  return (
    <DashboardCard
      count={`${needed} staff`}
      title={UPCOMING_SHORT_TITLE}
      onOpen={hasMoreDashboardRows(sorted.length) ? onOpenShifts : undefined}
    >
      <DashboardRowList
        items={sorted}
        keyExtractor={(shift) => shift.id}
        limit={DASHBOARD_CARD_PREVIEW_LIMIT}
        renderItem={(shift) => (
          <ShortShiftRow shift={shift} todayDate={todayDate} onPress={onOpenShifts} />
        )}
      />
    </DashboardCard>
  );
}

/**
 * The week's coverage, one card per area, the most short first, a cell per
 * day: titled with the organization's own word for its areas.
 */
export function CoverageWeekCard({
  title,
  sections,
  percent,
}: {
  title: string;
  sections: CoverageSection[];
  percent: number | null;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  if (sections.length === 0) return null;
  return (
    <DashboardCard
      count={percent != null ? `${percent}%` : undefined}
      surface={false}
      title={title}
    >
      <View style={styles.areas}>
        {sortAreasWorstFirst(sections).map((section) => (
          <CoverageAreaCard key={section.focusAreaId} section={section} />
        ))}
      </View>
    </DashboardCard>
  );
}

/**
 * The week's five busiest people against the 40-hour mark, with the days
 * they work. Anyone past 40 hours or 5 days reads in red.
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
        const tone = past ? mobileColors.dangerText : mobileColors.textPrimary;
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
                      backgroundColor: past ? mobileColors.dangerText : mobileColors.brand,
                    },
                  ]}
                />
                <View style={[styles.mark, { left: `${(WEEK_HOURS_LIMIT / scale) * 100}%` }]} />
              </View>
              <Text style={[styles.hoursDays, past ? { color: mobileColors.dangerText } : null]}>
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

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    areas: {
      gap: mobileSpace.md,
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
