"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { DEFAULT_ORGANIZATION_LABELS, pluralLabelNoun, singularLabelNoun } from "@dubgrid/domain";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { useQueryClient } from "@tanstack/react-query";
import StaffView from "@/components/StaffView";
import AddEmployeeModal from "@/components/AddEmployeeModal";
import { useAuth } from "@/components/AuthProvider";
import ProgressBar from "@/components/ProgressBar";
import { ProtectedRoute } from "@/components/RouteGuards";
import { PeopleDirectorySkeleton } from "@/components/LoadingSkeletons";
import { useOrganizationData, useEmployees, usePermissions } from "@/hooks";
import { MOBILE, useMediaQuery } from "@/hooks/useMediaQuery";
import { useSkeletonGate } from "@/hooks/useSkeletonGate";
import { PeopleGuides } from "@/features/guides/people/PeopleGuides";
import type { NewEmployeeData } from "@/components/AddEmployeeModal";
import OrganizationBootstrapRecovery from "@/components/onboarding/OrganizationBootstrapRecovery";
import { isCurrentUsersEmployee } from "@/lib/profile-links";
import { queryKeys } from "@/lib/query-keys";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { useSharedStepUp } from "@/hooks/useSharedStepUp";
import { useFocusAreaShiftsQuestion } from "@/hooks/useFocusAreaShiftsQuestion";
import type { BulkStatusChangeHandler, BulkStatusOutcome } from "@/features/employees/client";
import type { NewStaffInvite } from "@/features/employees/client/new-staff-invites";
import { useInviteNewStaff } from "@/features/employees/client/use-invite-new-staff";

// The People sections other than the directory, which draw their own content.
const OTHER_SECTIONS = new Set(["requests", "recurring-schedule"]);

function PeopleContent() {
  const {
    canViewStaff,
    canViewEmployeeDetails,
    canEditShifts,
    canViewRecurringShifts,
    canManageRecurringShifts,
    canManageEmployees,
    isSuperAdmin,
    isGridmaster,
    isLoading: permsLoading,
    orgId,
  } = usePermissions();
  const {
    org,
    focusAreas,
    assignments,
    shiftCategories,
    jobs,
    certifications,
    orgRoles,
    departments,
    assignmentLabelMap,
    absenceTypes,
    loading: refLoading,
    loadError,
    bootstrapRetryable,
    setupStatus,
  } = useOrganizationData();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const focusAreaQuestion = useFocusAreaShiftsQuestion();
  const retryOrganizationBootstrap = useCallback(async () => {
    await queryClient.resetQueries({ queryKey: queryKeys.org.bootstrap() });
  }, [queryClient]);
  const {
    employees,
    inactiveEmployees,
    removedEmployees,
    loading: empLoading,
    loadFailed: empLoadFailed,
    retryLoad: retryEmployees,
    handleAddEmployee,
    handleSaveEmployee,
    handleSaveSeniorityOrder,
    handleSaveEmployeeAndInvite,
    handleRemoveEmployee,
    handleDeactivateEmployee,
    handleActivateEmployee,
    handleReinstateEmployee,
    handleSuspendEmployee,
    handleSetSuspendedUntil,
    handleSetEmployeeReturnDate,
    handleSetPlannedChange,
    handleBulkStatusChange,
  } = useEmployees(orgId ?? org?.id ?? null, {
    saveOptionsFor: (emp) =>
      focusAreaQuestion.optionsFor(`${emp.firstName} ${emp.lastName}`, {
        self: isCurrentUsersEmployee(emp.userId, user?.id ?? null),
      }),
  });

  // Only an impersonating Gridmaster is asked for fresh proof (F-96).
  const statusStepUp = useSharedStepUp();

  const newStaffInvites = useInviteNewStaff(orgId ?? org?.id);
  const inviteAddedPeople = useCallback(
    async (added: { id: string; email: string }[], invites: NewStaffInvite[]) => {
      const result = await newStaffInvites.inviteAddedPeople(added, invites);
      if (result.status === "cancelled") {
        toast.info("No invites were sent. Invite them from their page.");
        return;
      }
      if (result.status === "error") {
        toast.error(result.message);
        return;
      }
      const { sent, failed } = result;
      if (failed.length > 0) {
        toast.error(
          `Couldn't invite ${failed.join(", ")}. Invite ${failed.length === 1 ? "them" : "each"} from their page.`,
        );
      }
      if (sent > 0) toast.success(sent === 1 ? "Invite sent" : `${sent} invites sent`);
    },
    [newStaffInvites],
  );
  /** Resolves whether the change went through; a cancelled prompt counts as not. */
  const runStatusChange = async (
    action: (accessToken?: string) => Promise<boolean>,
  ): Promise<boolean> => {
    let updated = false;
    try {
      const completed = await statusStepUp.run(async (accessToken) => {
        updated = await action(accessToken);
      });
      return completed && updated;
    } catch (err) {
      toast.error(formatClientErrorMessage(err, "Couldn't update their status. Try again."));
      return false;
    }
  };

  /** Each person's outcome, or null when the prompt was cancelled or the request refused. */
  const runBulkStatusChange: BulkStatusChangeHandler = async (action, empIds, options) => {
    let outcomes: BulkStatusOutcome[] | null = null;
    try {
      const completed = await statusStepUp.run(async (accessToken) => {
        outcomes = await handleBulkStatusChange(action, empIds, options, accessToken);
      });
      return completed ? outcomes : null;
    } catch (err) {
      toast.error(formatClientErrorMessage(err, "Couldn't change their status. Try again."));
      return null;
    }
  };

  const canGrantAccess = isSuperAdmin || isGridmaster;
  const [showAddModal, setShowAddModal] = useState(false);
  const isLoading = refLoading || empLoading || permsLoading;
  const showSkeleton = useSkeletonGate(isLoading);
  const isMobile = useMediaQuery(MOBILE);
  const searchParams = useSearchParams();
  // StaffView shows its sub-navigation only with a second section to switch to.
  const withSidebar =
    !isMobile &&
    (permsLoading ||
      canManageEmployees ||
      isSuperAdmin ||
      isGridmaster ||
      Boolean((orgId ?? org?.id) && canViewRecurringShifts));
  const [sidebarCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem("dg-sidebar-manual-collapse") === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!permsLoading && !canViewStaff) {
      toast.info("You don't have access to the People page.");
      window.location.replace("/schedule");
    }
  }, [permsLoading, canViewStaff]);

  const staffEmployees = useMemo(
    () =>
      employees.filter((e) => e.focusAreaIds.length > 0).sort((a, b) => a.seniority - b.seniority),
    [employees],
  );

  // While permissions are resolving, show the indicator. Once resolved, if
  // the viewer can't access People, render nothing — the useEffect above is
  // already navigating away, so flashing a fake loading bar to an
  // unauthorized user just wastes a paint. (audit L1)
  const skeleton = showSkeleton ? (
    <PeopleDirectorySkeleton
      withSidebar={withSidebar}
      sidebarCollapsed={sidebarCollapsed}
      showSummaries={permsLoading || canManageEmployees}
      showDirectory={!OTHER_SECTIONS.has(searchParams.get("section") ?? "")}
      certificationCards={refLoading ? undefined : certifications.length + 2}
    />
  ) : null;
  if (permsLoading) {
    return (
      <>
        <ProgressBar loading />
        {skeleton}
      </>
    );
  }
  if (!canViewStaff) {
    return null;
  }

  if (loadError && !org) {
    return (
      <OrganizationBootstrapRecovery
        automaticallyRetry={bootstrapRetryable}
        onRetry={retryOrganizationBootstrap}
      />
    );
  }

  if (empLoadFailed) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-8">
        <EmptyState
          title="Couldn't load your staff"
          description="Check your connection and try again."
          action={
            <Button type="button" className="dg-btn dg-btn-secondary" onClick={retryEmployees}>
              Try again
            </Button>
          }
        />
      </main>
    );
  }

  return (
    <>
      <ProgressBar loading={isLoading} />
      {statusStepUp.dialog}
      {newStaffInvites.dialog}
      {focusAreaQuestion.dialog}

      {skeleton}
      {!isLoading && !showSkeleton && (
        <>
          <StaffView
            employees={staffEmployees}
            inactiveEmployees={inactiveEmployees}
            removedEmployees={removedEmployees}
            focusAreas={focusAreas}
            certifications={certifications}
            roles={orgRoles}
            onSave={handleSaveEmployee}
            onSaveOrder={handleSaveSeniorityOrder}
            onSaveAndInvite={handleSaveEmployeeAndInvite}
            onRemove={(empId, note, lastDay) =>
              runStatusChange((token) =>
                lastDay
                  ? handleRemoveEmployee(empId, note, token, lastDay)
                  : handleRemoveEmployee(empId, note, token),
              )
            }
            onDeactivate={(empId, note, returnDate, absenceTypeId, startDate) =>
              runStatusChange((token) =>
                returnDate || startDate
                  ? handleDeactivateEmployee(
                      empId,
                      note,
                      token,
                      returnDate,
                      absenceTypeId,
                      startDate,
                    )
                  : handleDeactivateEmployee(empId, note, token),
              )
            }
            onSetReturnDate={handleSetEmployeeReturnDate}
            statusStepUpOpen={Boolean(statusStepUp.dialog)}
            onActivate={handleActivateEmployee}
            onReinstate={handleReinstateEmployee}
            onSuspend={(empId, dates) =>
              runStatusChange((token) => handleSuspendEmployee(empId, token, dates))
            }
            onSetSuspendedUntil={handleSetSuspendedUntil}
            onSetPlannedChange={(empId, plan) =>
              runStatusChange((token) => handleSetPlannedChange(empId, plan, token))
            }
            onBulkStatusChange={runBulkStatusChange}
            onAdd={() => setShowAddModal(true)}
            orgId={org?.id ?? ""}
            orgName={org?.name}
            timeZone={org?.timezone ?? null}
            assignments={assignments}
            shiftCategories={shiftCategories}
            jobs={jobs}
            assignmentLabelMap={assignmentLabelMap}
            absenceTypes={absenceTypes}
            departments={departments}
            departmentLabel={org?.departmentLabel}
            canEditShifts={canEditShifts}
            canViewRecurringShifts={canViewRecurringShifts}
            canManageRecurringShifts={canManageRecurringShifts}
            canViewEmployeeDetails={canViewEmployeeDetails}
            canManageEmployees={canManageEmployees}
            isSuperAdmin={isSuperAdmin}
            isGridmaster={isGridmaster}
            focusAreaLabel={org?.focusAreaLabel}
            certificationLabel={org?.certificationLabel}
            roleLabel={org?.roleLabel}
            useCompactRoleCertificationLabels={org?.useCompactRoleCertificationLabels ?? false}
            shiftDisplayMode={org?.shiftDisplayMode}
            defaultShiftEnabled={org?.defaultShiftEnabled ?? true}
            setupIncomplete={!setupStatus.isComplete}
          />

          {org && (
            <PeopleGuides
              orgId={org.id}
              isSandbox={org.workspaceKind === "sandbox"}
              employees={staffEmployees}
              viewerId={user?.id ?? null}
              canGrantAccess={canGrantAccess}
              hasAddMenu={canGrantAccess && departments.some(({ type }) => type === "management")}
              areaNoun={singularLabelNoun(
                org.focusAreaLabel || DEFAULT_ORGANIZATION_LABELS.focusArea,
              )}
              certificationsLabel={pluralLabelNoun(
                org.certificationLabel || DEFAULT_ORGANIZATION_LABELS.certification,
              )}
              canViewRecurring={canViewRecurringShifts}
              onAddOpen={setShowAddModal}
            />
          )}

          {showAddModal && (
            <AddEmployeeModal
              focusAreas={focusAreas}
              certifications={certifications}
              focusAreaLabel={org?.focusAreaLabel}
              certificationLabel={org?.certificationLabel}
              canGrantElevatedRoles={canGrantAccess}
              onAdd={async (dataList: NewEmployeeData[], invites: NewStaffInvite[]) => {
                // A failed add keeps the modal and its typed rows for a retry.
                const added = await handleAddEmployee(dataList);
                if (!added) return;
                setShowAddModal(false);
                await inviteAddedPeople(added, invites);
              }}
              onClose={() => setShowAddModal(false)}
            />
          )}
        </>
      )}
    </>
  );
}

export default function PeoplePageContent() {
  return (
    <ProtectedRoute>
      <PeopleContent />
    </ProtectedRoute>
  );
}
