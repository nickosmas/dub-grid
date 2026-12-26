import { Stack } from "expo-router";
import { StyleSheet, View } from "react-native";
import { Screen } from "../../../src/shared/components/Screen";
import { StatusBanner } from "../../../src/shared/components/StatusBanner";
import { EmptyStateCard } from "../../../src/shared/components/EmptyStateCard";
import { TeamHoursList } from "../../../src/features/dashboard/components/TeamCards";
import { DashboardListSkeleton } from "../../../src/features/dashboard/components/DashboardSkeleton";
import { DashboardListSection } from "../../../src/features/dashboard/components/DashboardListSection";
import { useExpandedDashboardQuery } from "../../../src/features/dashboard/hooks/useExpandedDashboardQuery";
import { titleForWeek } from "../../../src/features/dashboard/lib/team-week";
import { useManualRefresh } from "../../../src/shared/hooks/useManualRefresh";
import { useMobileContentState } from "../../../src/shared/hooks/useMobileContentState";
import { mobileSpace } from "../../../src/shared/theme/tokens";

/** Everyone's hours in the week, busiest first, a square a day. */
export default function StaffHoursExpandedScreen() {
  const { dashboardQuery, bootstrapQuery, heading, range, todayDate } = useExpandedDashboardQuery();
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
          body="Hours show here once someone is scheduled."
          fillScreen
          scene="hours-clear"
          title="Nobody scheduled"
        />
      ) : (
        <DashboardListSection caption={heading.dates}>
          <View style={styles.list}>
            <TeamHoursList rows={rows} weekStart={range.startDate} todayDate={todayDate} />
          </View>
        </DashboardListSection>
      )}
    </Screen>
  );
}

// The section's card has no padding of its own above and below, where the
// other lists' rows carry it; the day headings and the key need it here.
const styles = StyleSheet.create({
  list: {
    paddingVertical: mobileSpace.lg,
  },
});
