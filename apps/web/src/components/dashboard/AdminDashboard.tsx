import { useMemo } from "react";
import { shiftDisplayNamesById } from "@dubgrid/domain";
import type { DashboardContentProps } from "./DashboardContentProps";
import ActionQueueCard, { buildActionItems } from "./ActionQueueCard";
import ActivityFeed from "./ActivityFeed";
import CoverageBySectionCard from "./CoverageBySectionCard";
import MyScheduleRow from "./MyScheduleRow";
import OpenShiftsCard from "./OpenShiftsCard";
import StaffHoursCard from "./StaffHoursCard";

export default function AdminDashboard(props: DashboardContentProps) {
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
    shiftRequests,
    currentEmpId,
    currentPeriodShifts,
    recentPublishedChanges,
    publishedAssignmentIdByPair,
    assignmentById,
    assignmentNameMap,
    absenceTypeById,
    jobs,
    shiftCategories,
    periodDates,
    draftNewCount,
    draftModifiedCount,
    draftDeletedCount,
    periodLabel,
    overtimeThreshold,
    isMobile,
    isTablet,
    onExpandPanel,
  } = props;
  const draftTotal = draftNewCount + draftModifiedCount + draftDeletedCount;
  const shiftLabelById = useMemo(
    () => shiftDisplayNamesById(shiftCategories, focusAreas),
    [shiftCategories, focusAreas],
  );
  const actionItems = useMemo(
    () =>
      buildActionItems({
        isAdmin: true,
        pendingApproval: permissions.canApproveShiftRequests ? shiftRequests.pendingApproval : [],
        swapProposals: [],
        openPickups: [],
        openShifts,
        draftTotal,
        currentEmpId,
        orgId: props.org.id,
        onResolve: permissions.canApproveShiftRequests ? shiftRequests.resolve : undefined,
        assignmentNameMap,
        shiftLabelById,
      }),
    [
      currentEmpId,
      props.org.id,
      draftTotal,
      openShifts,
      permissions.canApproveShiftRequests,
      shiftRequests.pendingApproval,
      shiftRequests.resolve,
      assignmentNameMap,
      shiftLabelById,
    ],
  );
  const actionableCoverageSections = useMemo(
    () =>
      sectionCoverage
        .map((section, index) => ({ section, index }))
        .sort((a, b) => {
          const aOpenSlots = a.section.requiredTotal - a.section.filledTotal;
          const bOpenSlots = b.section.requiredTotal - b.section.filledTotal;
          if (aOpenSlots !== bOpenSlots) {
            return bOpenSlots - aOpenSlots;
          }
          if (a.section.pct !== b.section.pct) {
            return a.section.pct - b.section.pct;
          }
          return a.index - b.index;
        })
        .slice(0, 4)
        .map(({ section }) => section),
    [sectionCoverage],
  );
  const overtimeHours = useMemo(
    () => currentHours.filter((entry) => entry.isOvertime),
    [currentHours],
  );
  const isManagementOnly = Boolean(permissions.isManagementUser) && !permissions.isOnSchedule;

  return (
    <>
      <ActionQueueCard items={actionItems} maxVisible={5} grouped />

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
        {permissions.canViewSchedule && (
          <CoverageBySectionCard
            sections={actionableCoverageSections}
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
        )}
        <OpenShiftsCard
          openShifts={openShifts}
          publishedWindowState={publishedWindowState}
          publishHistory={publishHistory}
          orgTimeZone={org.timezone}
          maxVisible={5}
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
