import { Stack } from "expo-router";
import { Screen } from "../../../src/shared/components/Screen";
import { StatusBanner } from "../../../src/shared/components/StatusBanner";
import { EmptyStateCard } from "../../../src/shared/components/EmptyStateCard";
import { TeamHoursList } from "../../../src/features/dashboard/components/TeamCards";
import { DashboardListSkeleton } from "../../../src/features/dashboard/components/DashboardSkeleton";
import { DashboardListSection } from "../../../src/features/dashboard/components/DashboardListSection";
import { useExpandedDashboardQuery } from "../../../src/features/dashboard/hooks/useExpandedDashboardQuery";
import { WEEK_HOURS_LIMIT, titleForWeek } from "../../../src/features/dashboard/lib/team-week";
import { useManualRefresh } from "../../../src/shared/hooks/useManualRefresh";
import { useMobileContentState } from "../../../src/shared/hooks/useMobileContentState";

/** Everyone's hours in the week, busiest first, against the 40-hour mark. */
export default function StaffHoursExpandedScreen() {
  const { dashboardQuery, bootstrapQuery, heading } = useExpandedDashboardQuery();
  const manualRefresh = useManualRefresh(() => dashboardQuery.refetch());
  const contentState = useMobileContentState({
    hasData: dashboardQuery.data !== undefined,
    isLoading: dashboardQuery.isLoading || bootstrapQuery.isLoading,
    error: dashboardQuery.error ?? bootstrapQuery.error,
  });
  const title = <Stack.Screen options={{ title: titleForWeek("Hours", heading.title) }} />;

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
          title="Couldn't load hours"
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

  const rows = dashboardQuery.data.teamHours.filter((entry) => entry.totalHours > 0);

  return (
    <Screen
      bottomPaddingMode="tabbed"
      refreshing={manualRefresh.isRefreshing}
      onRefresh={manualRefresh.refresh}
    >
      {title}
      {rows.length === 0 ? (
        <EmptyStateCard
          body="Hours show here once someone is scheduled this week."
          scene="hours-clear"
          title="Nobody scheduled"
        />
      ) : (
        <DashboardListSection
          caption={`${heading.dates} · the line marks ${WEEK_HOURS_LIMIT} hours`}
        >
          <TeamHoursList rows={rows} />
        </DashboardListSection>
      )}
    </Screen>
  );
}
