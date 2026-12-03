import { useMemo } from "react";
import type { DashboardContentProps } from "./DashboardContentProps";
import StaffHoursCard from "./StaffHoursCard";
import CoverageBySectionCard from "./CoverageBySectionCard";
import MyScheduleRow from "./MyScheduleRow";
import OpenShiftsCard from "./OpenShiftsCard";
import ActivityFeed from "./ActivityFeed";

export default function SuperAdminDashboard(props: DashboardContentProps) {
  const {
    org,
    hasCoverageRequirements,
    permissions,
    sectionCoverage,
    openShifts,
    publishedWindowState,
    publishHistory,
    activityItems,
    currentHours,
    activeEmployees,
    focusAreas,
    currentEmpId,
    currentPeriodShifts,
    recentPublishedChanges,
    publishedAssignmentIdByPair,
    assignmentById,
    absenceTypeById,
    jobs,
    shiftCategories,
    periodDates,
    periodLabel,
    overtimeThreshold,
    isMobile,
    isTablet,
    onExpandPanel,
  } = props;
  const overtimeHours = useMemo(
    () => currentHours.filter((entry) => entry.isOvertime),
    [currentHours],
  );
  const isManagementOnly = Boolean(permissions.isManagementUser) && !permissions.isOnSchedule;

  return (
    <>
      <MyScheduleRow
        currentEmpId={currentEmpId}
        currentPeriodShifts={currentPeriodShifts}
        recentPublishedChanges={recentPublishedChanges}
        publishedAssignmentIdByPair={publishedAssignmentIdByPair}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        jobs={jobs}
        shiftCategories={shiftCategories}
        focusAreas={focusAreas}
        periodDates={periodDates}
        periodLabel={periodLabel}
        isManagementOnly={isManagementOnly}
        scheduleNotes={props.scheduleNotes}
        indicatorTypes={props.indicatorTypes}
        isScheduleEditor={permissions.canEditShifts || permissions.canEditNotes}
        orgTimeZone={org.timezone}
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile || isTablet ? "1fr" : "1fr 1fr",
          gap: "var(--dg-space-lg)",
        }}
      >
        <CoverageBySectionCard
          sections={sectionCoverage}
          focusAreaLabel={org.focusAreaLabel || "section"}
          isMobile={isMobile}
          hasRequirements={hasCoverageRequirements}
          canManageCoverageRequirements={permissions.canManageCoverageRequirements}
          publishedWindowState={publishedWindowState}
          publishHistory={publishHistory}
          orgTimeZone={org.timezone}
          periodLabel={periodLabel}
          onExpand={() => onExpandPanel("coverage")}
        />
        <OpenShiftsCard
          openShifts={openShifts}
          publishedWindowState={publishedWindowState}
          publishHistory={publishHistory}
          orgTimeZone={org.timezone}
          periodLabel={periodLabel}
          onExpand={() => onExpandPanel("openShifts")}
        />
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile || isTablet ? "1fr" : "1fr 1fr",
          gap: "var(--dg-space-lg)",
        }}
      >
        <ActivityFeed
          items={activityItems}
          maxVisible={5}
          onExpand={() => onExpandPanel("activity")}
        />
        <StaffHoursCard
          employeeHours={overtimeHours}
          employees={activeEmployees}
          focusAreas={focusAreas}
          canNavigateToDetailsPage={permissions.canManageEmployees}
          maxVisible={5}
          heading="Overtime watch"
          subtitle={`Staff over ${overtimeThreshold}h ${periodLabel}`}
          emptyMessage="No overtime alerts this period"
          otThreshold={overtimeThreshold}
          onExpand={() => onExpandPanel("staffHours")}
        />
      </div>
    </>
  );
}
