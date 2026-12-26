import { DEFAULT_ORGANIZATION_LABELS, singularLabelNoun } from "@dubgrid/domain";
import { Stack } from "expo-router";
import { StyleSheet, View } from "react-native";
import { Screen } from "../../../src/shared/components/Screen";
import { StatusBanner } from "../../../src/shared/components/StatusBanner";
import { EmptyStateCard } from "../../../src/shared/components/EmptyStateCard";
import {
  CoverageAreaCard,
  sortAreasWorstFirst,
} from "../../../src/features/dashboard/components/CoverageAreaCard";
import { DashboardListSkeleton } from "../../../src/features/dashboard/components/DashboardSkeleton";
import { Text } from "../../../src/shared/components/Text";
import { useMobileColors } from "../../../src/shared/providers/ThemeModeProvider";
import { useExpandedDashboardQuery } from "../../../src/features/dashboard/hooks/useExpandedDashboardQuery";
import { useManualRefresh } from "../../../src/shared/hooks/useManualRefresh";
import { useMobileContentState } from "../../../src/shared/hooks/useMobileContentState";
import { mobileSpace, mobileText } from "../../../src/shared/theme/tokens";

/** Coverage by the organization's word for its areas: one card per area, worst first, a cell per day of the week. */
export default function CoverageExpandedScreen() {
  const { dashboardQuery, bootstrapQuery, heading } = useExpandedDashboardQuery();
  const mobileColors = useMobileColors();
  const manualRefresh = useManualRefresh(() => dashboardQuery.refetch());
  const title = (
    <Stack.Screen
      options={{
        title: `Coverage by ${singularLabelNoun(
          bootstrapQuery.data?.currentOrg?.labels?.focusArea ??
            DEFAULT_ORGANIZATION_LABELS.focusArea,
        ).toLowerCase()}`,
      }}
    />
  );
  const contentState = useMobileContentState({
    hasData: dashboardQuery.data !== undefined,
    isLoading: dashboardQuery.isLoading || bootstrapQuery.isLoading,
    error: dashboardQuery.error ?? bootstrapQuery.error,
  });

  if (contentState.kind === "loading") {
    return (
      <Screen bottomPaddingMode="tabbed" scrollEnabled={false}>
        {title}
        {contentState.showSkeleton ? <DashboardListSkeleton variant="meter" /> : null}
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
          title="Couldn't load coverage"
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

  const sections = sortAreasWorstFirst(dashboardQuery.data.coverageBySection);
  const filled = sections.reduce((sum, section) => sum + section.filledTotal, 0);
  const required = sections.reduce((sum, section) => sum + section.requiredTotal, 0);

  return (
    <Screen
      bottomPaddingMode="tabbed"
      refreshing={manualRefresh.isRefreshing}
      onRefresh={manualRefresh.refresh}
    >
      {title}
      {sections.length === 0 ? (
        dashboardQuery.data.metrics.coverageWindow === "unpublished" ? (
          <EmptyStateCard
            body="Coverage shows here once the week is published."
            fillScreen
            scene="not-published"
            title="Not published yet"
          />
        ) : (
          <EmptyStateCard
            body="Coverage shows here once staffing needs are set and the week is published."
            fillScreen
            scene="coverage-empty"
            title="No coverage to track yet"
          />
        )
      ) : (
        <View style={styles.page}>
          <Text style={[styles.caption, { color: mobileColors.textSecondary }]}>
            {`${heading.dates} · ${filled} of ${required} shifts staffed`}
          </Text>
          <View style={styles.cards}>
            {sections.map((section) => (
              <CoverageAreaCard key={section.focusAreaId} section={section} />
            ))}
          </View>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: mobileSpace.lg,
  },
  cards: {
    gap: mobileSpace.md,
  },
  caption: {
    ...mobileText.body,
  },
});
