import { useMemo } from "react";
import { shiftDisplayNamesById } from "@dubgrid/domain";
import ActionQueueCard, { buildActionItems } from "./ActionQueueCard";
import type { DashboardContentProps } from "./DashboardContentProps";
import StaffHoursCard from "./StaffHoursCard";
import CoverageBySectionCard from "./CoverageBySectionCard";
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
    periodLabel,
    overtimeThreshold,
    isMobile,
    isTablet,
    onExpandPanel,
  } = props;
  // Needs you: what the old health summary counted, as Admins see it (61d).
  const draftTotal = props.draftNewCount + props.draftModifiedCount + props.draftDeletedCount;
  const shiftLabelById = useMemo(
    () => shiftDisplayNamesById(props.shiftCategories, focusAreas),
    [props.shiftCategories, focusAreas],
  );
  const actionItems = useMemo(
    () =>
      buildActionItems({
        isAdmin: true,
        pendingApproval: props.shiftRequests.pendingApproval,
        swapProposals: [],
        openPickups: [],
        openShifts,
        draftTotal,
        currentEmpId: props.currentEmpId,
        orgId: org.id,
        onResolve: props.shiftRequests.resolve,
        assignmentNameMap: props.assignmentNameMap,
        shiftLabelById,
      }),
    [
      draftTotal,
      openShifts,
      org.id,
      props.assignmentNameMap,
      props.currentEmpId,
      props.shiftRequests.pendingApproval,
      props.shiftRequests.resolve,
      shiftLabelById,
    ],
  );
  const overtimeHours = useMemo(
    () => currentHours.filter((entry) => entry.isOvertime),
    [currentHours],
  );

  return (
    <>
      {actionItems.length > 0 ? (
        <ActionQueueCard items={actionItems} maxVisible={5} grouped />
      ) : null}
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
