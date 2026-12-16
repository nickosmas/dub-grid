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
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../../../shared/theme/tokens";
import {
  WEEK_DAYS_LIMIT,
  WEEK_HOURS_LIMIT,
  busiestThisWeek,
  describeHoursNote,
  describeHoursRow,
  formatDaysWorked,
  formatShortHours,
  hoursSquares,
  hoursWeekHeads,
  type HoursSquare,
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
      more={
        hasMoreDashboardRows(requests.length) && onSeeAll
          ? { label: `${shownRequests.length} of ${requests.length} requests`, onPress: onSeeAll }
          : undefined
      }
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
      more={
        hasMoreDashboardRows(sorted.length)
          ? {
              label: `${DASHBOARD_CARD_PREVIEW_LIMIT} of ${sorted.length} short shifts`,
              onPress: onOpenShifts,
            }
          : undefined
      }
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
}: {
  title: string;
  sections: CoverageSection[];
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  if (sections.length === 0) return null;
  return (
    <DashboardCard surface={false} title={title}>
      <View style={styles.areas}>
        {sortAreasWorstFirst(sections).map((section) => (
          <CoverageAreaCard key={section.focusAreaId} section={section} />
        ))}
      </View>
    </DashboardCard>
  );
}

/**
 * The week's five busiest people (owner, 2026-12-15): each day a square
 * holding its hours, darker for a longer day and red from the day a limit
 * breaks, beside the week's hours and days, each red past its own limit.
 */
export function TeamHoursCard({
  weekTitle,
  weekStart,
  todayDate,
  teamHours,
  onSeeAll,
}: {
  weekTitle: string;
  weekStart: string;
  todayDate: string;
  teamHours: TeamHours[];
  onSeeAll?: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const rows = busiestThisWeek(teamHours);
  if (rows.length === 0) return null;
  const note = describeHoursNote(rows);
  const working = teamHours.filter((entry) => entry.totalHours > 0).length;
  return (
    <DashboardCard
      title={titleForWeek("Hours", weekTitle)}
      onOpen={working > rows.length ? onSeeAll : undefined}
      more={
        working > rows.length && onSeeAll
          ? { label: `Busiest ${rows.length} of ${working} people`, onPress: onSeeAll }
          : undefined
      }
    >
      <TeamHoursList rows={rows} weekStart={weekStart} todayDate={todayDate} />
      {note ? (
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.hoursNote}>
          {note}
        </Text>
      ) : null}
    </DashboardCard>
  );
}

function HoursWeekHeads({ weekStart, todayDate }: { weekStart: string; todayDate: string }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.squares}
    >
      {hoursWeekHeads(weekStart, todayDate).map((head) => (
        <View key={head.date} style={styles.head}>
          <Text fit="fixed" style={[styles.headText, head.isToday ? styles.headToday : null]}>
            {head.letter}
          </Text>
          <Text fit="fixed" style={[styles.headText, head.isToday ? styles.headToday : null]}>
            {head.day}
          </Text>
        </View>
      ))}
    </View>
  );
}

function HoursSquareView({ square }: { square: HoursSquare }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  if (square.shade == null) return <View style={[styles.square, styles.squareOff]} />;
  const fill = square.limit
    ? styles.squareOver
    : { backgroundColor: mobileColors[`hoursShade${square.shade}`] };
  const ink = square.limit
    ? mobileColors.dangerText
    : square.shade === 4
      ? mobileColors.hoursShadeStrongText
      : mobileColors.hoursShadeText;
  return (
    <View style={[styles.square, fill]}>
      <Text fit="fixed" numberOfLines={1} style={[styles.squareText, { color: ink }]}>
        {square.hours > 0 ? Math.round(square.hours * 10) / 10 : ""}
      </Text>
    </View>
  );
}

function HoursShadeKey() {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.key}
    >
      <Text style={styles.hoursNote}>Shorter day</Text>
      {([1, 2, 3, 4] as const).map((shade) => (
        <View
          key={shade}
          style={[styles.keySwatch, { backgroundColor: mobileColors[`hoursShade${shade}`] }]}
        />
      ))}
      <Text style={styles.hoursNote}>Longer</Text>
    </View>
  );
}

/** Each person's week as a square a day under the week's letters: shared by the card and its full list. */
export function TeamHoursList({
  rows,
  weekStart,
  todayDate,
}: {
  rows: TeamHours[];
  weekStart: string;
  todayDate: string;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const withDays = rows.some((row) => row.dailyHours.length > 0);
  return (
    <View>
      {withDays ? <HoursWeekHeads weekStart={weekStart} todayDate={todayDate} /> : null}
      {rows.map((row, index) => {
        const squares = hoursSquares(row, weekStart);
        const overHours = row.totalHours > WEEK_HOURS_LIMIT;
        const overDays = row.daysWorked > WEEK_DAYS_LIMIT;
        return (
          <Fragment key={row.employeeId}>
            {index > 0 || withDays ? <View style={styles.divider} /> : null}
            <PressableRow
              accessibilityLabel={describeHoursRow(row, squares)}
              onPress={() =>
                router.push({ pathname: "/person/[id]", params: { id: row.employeeId } })
              }
              style={styles.hoursRow}
            >
              <View style={styles.hoursLine}>
                <Text numberOfLines={1} style={styles.hoursName}>
                  {row.employeeName}
                </Text>
                <Text style={styles.hoursDays}>
                  <Text
                    style={[
                      styles.hoursFigure,
                      overHours ? { color: mobileColors.dangerText } : null,
                    ]}
                  >
                    {formatShortHours(row.totalHours)}
                  </Text>
                  <Text style={overDays ? { color: mobileColors.dangerText } : null}>
                    {` · ${formatDaysWorked(row.daysWorked)}`}
                  </Text>
                </Text>
              </View>
              {squares.length > 0 ? (
                <View style={styles.squares}>
                  {squares.map((square) => (
                    <HoursSquareView key={square.date} square={square} />
                  ))}
                </View>
              ) : null}
            </PressableRow>
          </Fragment>
        );
      })}
      {withDays ? <HoursShadeKey /> : null}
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
      color: mobileColors.textPrimary,
    },
    squares: {
      flexDirection: "row",
      gap: mobileSpace.xs,
    },
    head: {
      flex: 1,
      alignItems: "center",
      paddingBottom: mobileSpace.xs,
    },
    headText: {
      ...mobileText.caption,
      color: mobileColors.textMuted,
    },
    headToday: {
      ...mobileText.label,
      color: mobileColors.brand,
    },
    square: {
      flex: 1,
      height: 32,
      borderRadius: 7,
      alignItems: "center",
      justifyContent: "center",
    },
    squareOff: {
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: mobileColors.border,
    },
    squareOver: {
      backgroundColor: mobileColors.dangerSoft,
      borderWidth: 1.5,
      borderColor: mobileColors.danger,
    },
    squareText: {
      ...mobileText.label,
    },
    key: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.xs,
      paddingTop: mobileSpace.sm,
    },
    keySwatch: {
      width: 16,
      height: 14,
      borderRadius: 3,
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
