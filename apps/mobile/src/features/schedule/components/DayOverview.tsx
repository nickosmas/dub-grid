import type { MobileScheduleEntry, MobileScheduleRange } from "@dubgrid/contracts";
import { PaneBackLink, type PaneBack } from "../../../shared/layout/PaneTitle";
import { formatScheduleDayLabel } from "@dubgrid/schedule-core";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AppIcon } from "../../../shared/components/AppIcon";
import { AppText } from "../../../shared/components/AppText";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Screen } from "../../../shared/components/Screen";
import { SkeletonGroup, SkeletonLine } from "../../../shared/components/skeleton";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import { useSkeletonGate } from "../../../shared/hooks/useSkeletonGate";
import { formatStaffNeeded } from "../../../shared/lib/staff-needed";
import { getDashboard, getOrgSchedule, getShiftRequests } from "../../../shared/lib/api";
import {
  keepPreviousDataForMobileIdentity,
  mobileQueryKeys,
} from "../../../shared/lib/mobile-query-keys";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE_COMPACT,
  mobileRadii,
  mobileSpace,
  type MobileColors,
  mobileElevation,
} from "../../../shared/theme/tokens";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { isAdminHomeRole } from "../../auth/hooks/useTabsGate";
import { coverageColor } from "../../dashboard/lib/coverage";
import { getAdminDashboardQueryKey } from "../../dashboard/hooks/useAdminDashboard";
import { buildDayCoverage, buildDayOpenShifts, findViewerDay } from "../lib/day-overview";
import { PersonAvatar } from "../../../shared/components/PersonAvatar";
import { buildDayRoster } from "../../shift-requests/lib/day-roster";

const NO_ENTRIES: readonly MobileScheduleEntry[] = [];

/**
 * One day at a glance, the Schedule split view's right pane on an open
 * iPhone Duo. Admins see each area's coverage (Home's own numbers), everyone
 * the day's open shifts; staff see their own day first and no coverage
 * numbers. Requests live on the Requests tab, not here (owner, 2026-12-01).
 */
export function DayOverview({
  date,
  range,
  entries: entriesProp,
  now,
  showDate = false,
  showViewerDay,
  showRoster = false,
  title = "Day overview",
  titleAccessory,
  back,
  children,
}: {
  date: string;
  range: MobileScheduleRange;
  /** The team's schedule for the week, when the page already has it; otherwise loaded here. */
  entries?: readonly MobileScheduleEntry[];
  now: Date;
  /** The day over the title, where the list beside it doesn't show it. */
  showDate?: boolean;
  /** The viewer's own day first; staff only unless set. */
  showViewerDay?: boolean;
  /** Each shift that day with who works it, as Home's Team view lists it. */
  showRoster?: boolean;
  title?: string;
  /** Beside the title, at the pane's trailing edge. */
  titleAccessory?: ReactNode;
  /** A link above the title back to the page this pane replaced. */
  back?: PaneBack;
  /** The page's own view of the day, after its open shifts and requests; it says when it's empty. */
  children?: ReactNode;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const accessToken = useAccessToken();
  const bootstrap = useBootstrap(accessToken).data;
  const timeZone = bootstrap?.currentOrg.timezone;
  const viewerEmpId = bootstrap?.linkedEmployee?.id ?? null;
  const permissions = bootstrap?.permissions;
  const showsCoverage = isAdminHomeRole(bootstrap?.effectiveRole);

  const requestsQuery = useQuery({
    queryKey: mobileQueryKeys.shiftRequests(accessToken, range),
    queryFn: ({ signal }) => getShiftRequests(accessToken!, range, signal),
    enabled: Boolean(accessToken && bootstrap),
    placeholderData: (previousData, previousQuery) =>
      keepPreviousDataForMobileIdentity(accessToken, previousData, previousQuery),
  });
  const canViewSchedule = Boolean(permissions?.canViewSchedule);
  const teamQuery = useQuery({
    queryKey: mobileQueryKeys.schedule(accessToken, "team", range),
    queryFn: ({ signal }) => getOrgSchedule(accessToken!, range, signal),
    enabled: Boolean(accessToken) && canViewSchedule && entriesProp === undefined,
  });
  const entries = entriesProp ?? teamQuery.data?.entries ?? NO_ENTRIES;
  const dashboardQuery = useQuery({
    queryKey: getAdminDashboardQueryKey(accessToken, range),
    queryFn: ({ signal }) => getDashboard(accessToken!, range, signal),
    enabled: Boolean(accessToken) && showsCoverage,
    placeholderData: (previousData, previousQuery) =>
      keepPreviousDataForMobileIdentity(accessToken, previousData, previousQuery),
  });

  const coverage = useMemo(
    () =>
      showsCoverage && dashboardQuery.data && !dashboardQuery.isPlaceholderData
        ? buildDayCoverage(dashboardQuery.data.coverageBySection, date)
        : [],
    [showsCoverage, dashboardQuery.data, dashboardQuery.isPlaceholderData, date],
  );
  const requestsData = requestsQuery.isPlaceholderData ? undefined : requestsQuery.data;
  const openShifts = useMemo(
    () => buildDayOpenShifts(requestsData?.openShifts ?? [], date, viewerEmpId),
    [requestsData, date, viewerEmpId],
  );
  const viewerDay = useMemo(
    () => findViewerDay(entries, date, viewerEmpId),
    [entries, date, viewerEmpId],
  );
  const roster = useMemo(
    () => (showRoster ? buildDayRoster(entries, date) : []),
    [showRoster, entries, date],
  );
  // Only a day the viewer works is said: not being on it shows already.
  const showsViewerDay =
    viewerEmpId !== null && viewerDay !== null && (showViewerDay ?? !showsCoverage);
  const showOpenShiftsSkeleton = useSkeletonGate(
    requestsData === undefined && !requestsQuery.isError,
  );
  const isSettled =
    requestsData !== undefined && (!showsCoverage || dashboardQuery.data !== undefined);
  const isEmpty =
    isSettled &&
    !showsViewerDay &&
    coverage.length === 0 &&
    openShifts.length === 0 &&
    roster.length === 0;

  return (
    <Screen bottomPaddingMode="tabbed">
      <View style={styles.page}>
        <View style={styles.heading}>
          {back ? <PaneBackLink back={back} /> : null}
          {showDate ? (
            <AppText tone="secondary" variant="meta">
              {formatScheduleDayLabel(date, now, timeZone)}
            </AppText>
          ) : null}
          <View style={styles.titleRow}>
            <AppText accessibilityRole="header" style={styles.rowGrow} variant="screenTitle">
              {title}
            </AppText>
            {titleAccessory ? <View style={styles.titleAccessory}>{titleAccessory}</View> : null}
          </View>
        </View>
        {showsViewerDay && viewerDay ? (
          <View style={styles.viewerDay}>
            <AppText style={styles.brandText} variant="meta">
              You work this day
            </AppText>
            <AppText variant="rowTitle">
              {[viewerDay.title, viewerDay.time].filter(Boolean).join(" · ")}
            </AppText>
          </View>
        ) : null}
        {coverage.length > 0 ? (
          <Section title="Coverage" styles={styles}>
            {coverage.map((row, index) => {
              const pct = Math.round((row.filled / row.required) * 100);
              return (
                <View
                  key={row.focusAreaId}
                  accessibilityLabel={`${row.name}, ${row.filled} of ${row.required} filled`}
                  accessible
                  style={[styles.row, index > 0 && styles.rowDivider]}
                >
                  <View style={styles.rowLine}>
                    <AppText style={styles.rowGrow} variant="rowTitle">
                      {row.name}
                    </AppText>
                    <AppText tone="secondary" variant="meta">
                      {`${row.filled} of ${row.required} filled`}
                    </AppText>
                  </View>
                  <View style={styles.track}>
                    <View
                      style={[
                        styles.fill,
                        {
                          backgroundColor: coverageColor(mobileColors, pct),
                          width: `${Math.min(100, pct)}%`,
                        },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </Section>
        ) : null}
        {openShifts.length > 0 ? (
          <Section title="Open shifts" styles={styles}>
            {openShifts.map((openShift, index) => (
              <PressableRow
                key={openShift.id}
                accessibilityLabel={[
                  openShift.title,
                  openShift.detail,
                  formatStaffNeeded(openShift.needed),
                  openShift.canClaim ? "You can claim" : null,
                ]
                  .filter(Boolean)
                  .join(". ")}
                onPress={() => router.push("/(tabs)/requests/open-shifts", { withAnchor: true })}
                style={[styles.row, styles.rowLine, index > 0 && styles.rowDivider]}
              >
                <View style={styles.rowGrow}>
                  <AppText variant="rowTitle">{openShift.title}</AppText>
                  <AppText tone="secondary" variant="meta">
                    {[formatStaffNeeded(openShift.needed), openShift.detail]
                      .filter(Boolean)
                      .join(" · ")}
                  </AppText>
                </View>
                {openShift.canClaim ? (
                  <View style={styles.pill}>
                    <AppText
                      maxFontSizeMultiplier={MAX_FONT_SCALE_COMPACT}
                      numberOfLines={1}
                      style={styles.pillText}
                      variant="badge"
                    >
                      You can claim
                    </AppText>
                  </View>
                ) : null}
                <AppIcon color={mobileColors.textMuted} name="forward" size={16} />
              </PressableRow>
            ))}
          </Section>
        ) : null}
        {showOpenShiftsSkeleton ? (
          <Section title="Open shifts" styles={styles}>
            <SkeletonGroup style={styles.row}>
              <SkeletonLine variant="rowTitle" width="48%" />
              <SkeletonLine variant="meta" width="64%" />
            </SkeletonGroup>
          </Section>
        ) : null}
        {requestsQuery.isError && requestsData === undefined ? (
          <StatusBanner
            actionLabel="Try again"
            title="Couldn't load open shifts"
            onAction={() => {
              void requestsQuery.refetch();
            }}
          />
        ) : null}
        {roster.length > 0 ? (
          <Section title="Working" styles={styles}>
            {roster.map((shift, index) => (
              <View key={shift.key} style={[styles.row, index > 0 && styles.rowDivider]}>
                <AppText variant="rowTitle">
                  {[shift.title, shift.focusArea, shift.time].filter(Boolean).join(" · ")}
                </AppText>
                {shift.people.map((person, personIndex) => (
                  <View key={`${person.employeeId}-${personIndex}`} style={styles.rowLine}>
                    <PersonAvatar
                      avatarColor={person.avatarColor}
                      id={person.employeeId}
                      name={person.name}
                      size={ROSTER_FACE_SIZE}
                    />
                    <AppText style={styles.rowGrow} tone="secondary" variant="body">
                      {person.name}
                    </AppText>
                  </View>
                ))}
              </View>
            ))}
          </Section>
        ) : null}
        {children}
        {isEmpty && children == null ? (
          <AppText tone="secondary" variant="body">
            {showRoster ? "Nobody works this day." : "No open shifts this day."}
          </AppText>
        ) : null}
      </View>
    </Screen>
  );
}

const ROSTER_FACE_SIZE = 32;

function Section({
  title,
  styles,
  children,
}: {
  title: string;
  styles: ReturnType<typeof createStyles>;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <AppText accessibilityRole="header" tone="muted" variant="sectionTitle">
        {title}
      </AppText>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function createStyles(mobileColors: MobileColors, isDark: boolean) {
  return StyleSheet.create({
    page: {
      gap: mobileSpace.xl,
    },
    heading: {
      gap: mobileSpace.xs,
    },
    titleRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: mobileSpace.md,
    },
    // A button taller than the title hangs outside its line, so the title
    // keeps its place and both centre on it.
    titleAccessory: {
      marginVertical: -mobileSpace.sm,
    },
    viewerDay: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      gap: mobileSpace.xs,
      padding: mobileSpace.lg,
      ...mobileElevation("card", isDark),
    },
    brandText: {
      color: mobileColors.brandText,
    },
    pillText: {
      color: mobileColors.controlSecondaryFg,
    },
    section: {
      gap: mobileSpace.sm,
    },
    card: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      overflow: "hidden",
      ...mobileElevation("card", isDark),
    },
    row: {
      gap: mobileSpace.xs,
      paddingHorizontal: mobileSpace.lg,
      paddingVertical: mobileSpace.md,
    },
    rowDivider: {
      borderTopColor: mobileColors.borderSubtle,
      borderTopWidth: StyleSheet.hairlineWidth,
    },
    rowLine: {
      alignItems: "center",
      flexDirection: "row",
      gap: mobileSpace.sm,
    },
    rowGrow: {
      flex: 1,
      gap: mobileSpace.xs,
    },
    track: {
      backgroundColor: mobileColors.surfaceMuted,
      borderRadius: mobileRadii.pill,
      height: 6,
      marginTop: mobileSpace.xs,
      overflow: "hidden",
    },
    fill: {
      borderRadius: mobileRadii.pill,
      height: 6,
    },
    pill: {
      backgroundColor: mobileColors.brandSoft,
      borderRadius: mobileRadii.pill,
      paddingHorizontal: mobileSpace.sm,
      paddingVertical: mobileSpace.xs,
    },
  });
}
