import { Stack, router } from "expo-router";
import { Screen } from "../../../src/shared/components/Screen";
import { StatusBanner } from "../../../src/shared/components/StatusBanner";
import { EmptyStateCard } from "../../../src/shared/components/EmptyStateCard";
import { getOpenShiftsEmptyCopy } from "../../../src/features/dashboard/components/OpenShiftsCard";
import { ShortShiftRow } from "../../../src/features/dashboard/components/TeamRows";
import { DashboardListSkeleton } from "../../../src/features/dashboard/components/DashboardSkeleton";
import { DashboardRowList } from "../../../src/features/dashboard/components/DashboardRowList";
import { DashboardListSection } from "../../../src/features/dashboard/components/DashboardListSection";
import { useExpandedDashboardQuery } from "../../../src/features/dashboard/hooks/useExpandedDashboardQuery";
import {
  sortShortShifts,
  UPCOMING_SHORT_TITLE,
} from "../../../src/features/dashboard/lib/team-week";
import { useManualRefresh } from "../../../src/shared/hooks/useManualRefresh";
import { formatStaffNeeded } from "../../../src/shared/lib/staff-needed";
import { useMobileContentState } from "../../../src/shared/hooks/useMobileContentState";

/** The week's short shifts by day; a shift opens the open shifts in Requests. */
export default function OpenShiftsExpandedScreen() {
  const { dashboardQuery, bootstrapQuery, heading, todayDate } = useExpandedDashboardQuery();
  const manualRefresh = useManualRefresh(() => dashboardQuery.refetch());
  const contentState = useMobileContentState({
    hasData: dashboardQuery.data !== undefined,
    isLoading: dashboardQuery.isLoading || bootstrapQuery.isLoading,
    error: dashboardQuery.error ?? bootstrapQuery.error,
  });
  const title = <Stack.Screen options={{ title: UPCOMING_SHORT_TITLE }} />;

  if (contentState.kind === "loading") {
    return (
      <Screen bottomPaddingMode="tabbed" scrollEnabled={false}>
        {title}
        {contentState.showSkeleton ? <DashboardListSkeleton variant="figure" /> : null}
      </Screen>
    );
  }

  if (contentState.kind === "error") {
    return (
      <Screen bottomPaddingMode="tabbed">
        {title}
        <StatusBanner
          actionLabel="Try again"
          body={contentState.message}
          fillScreen
          title="Couldn't load short shifts"
          variant="centered"
          onAction={() => {
            void dashboardQuery.refetch();
          }}
        />
      </Screen>
    );
  }

  if (!dashboardQuery.data) {
    return null;
  }

  const shifts = sortShortShifts(dashboardQuery.data.openShifts);
  const needed = shifts.reduce((sum, shift) => sum + shift.needed, 0);

  return (
    <Screen
      bottomPaddingMode="tabbed"
      refreshing={manualRefresh.isRefreshing}
      onRefresh={manualRefresh.refresh}
    >
      {title}
      {shifts.length === 0 ? (
        <EmptyStateCard
          fillScreen
          {...getOpenShiftsEmptyCopy(dashboardQuery.data.metrics.coverageWindow)}
          scene={
            dashboardQuery.data.metrics.coverageWindow === "unpublished"
              ? "not-published"
              : "open-shifts-none"
          }
        />
      ) : (
        <DashboardListSection caption={`${formatStaffNeeded(needed)} · ${heading.dates}`}>
          <DashboardRowList
            items={shifts}
            keyExtractor={(shift) => shift.id}
            renderItem={(shift) => (
              <ShortShiftRow
                shift={shift}
                todayDate={todayDate}
                onPress={() => router.push("/(tabs)/requests/open-shifts")}
              />
            )}
          />
        </DashboardListSection>
      )}
    </Screen>
  );
}
