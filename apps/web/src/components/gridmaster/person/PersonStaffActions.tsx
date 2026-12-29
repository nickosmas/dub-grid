"use client";

import { changedElsewhereMessage } from "@dubgrid/domain";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import { MaybeHint } from "@/components/ui/hint";
import {
  EmployeeStatusActions,
  StatusCardActions,
} from "@/components/staff-detail/EmployeeStatusActions";
import {
  activateEmployee,
  deactivateEmployee,
  EmployeeProfileConflictError,
  EmployeeStatusConflictError,
  plannedChangeToast,
  reinstateEmployee,
  removeEmployee,
  setEmployeePlannedChange,
  setEmployeeReturnDate,
  setEmployeeSuspendedUntil,
  suspendEmployee,
  type PlannedChange,
  type SuspensionDates,
} from "@/features/employees/client";
import type {
  GridmasterPersonOrganization,
  GridmasterStaffRecord,
} from "@/features/gridmaster/person-record";
import { EditStaffRecordDialog } from "./EditStaffRecordDialog";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { requireCredentialAssurance } from "@/features/account/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import type { Employee } from "@/types";

const CONFLICT_MESSAGE = changedElsewhereMessage("their details");

function toEmployee(record: GridmasterStaffRecord): Employee {
  const {
    orgId: _orgId,
    createdBy: _createdBy,
    updatedBy: _updatedBy,
    updatedAt: _updatedAt,
    ...employee
  } = record;
  return employee;
}

/** What a change here leaves alone, named while that stays short. */
function unaffected(names: readonly string[]): string[] {
  if (names.length === 0) return [];
  return names.length > 3
    ? [`Nothing changes at their ${names.length} other organizations.`]
    : [`Nothing changes at ${new Intl.ListFormat("en-US").format(names)}.`];
}

/** Status and record edits for one staff record, through the People routes. */
export function PersonStaffActions({
  employee,
  organization,
  otherOrganizationNames = [],
  canInvite = false,
  onChanged,
}: {
  employee: GridmasterStaffRecord;
  /** Where this staff record is, and so the only place these actions reach. */
  organization: GridmasterPersonOrganization;
  /** The person's other organizations, which stay as they are. */
  otherOrganizationNames?: readonly string[];
  canInvite?: boolean;
  onChanged: () => void;
}) {
  const { absenceTypes, timeZone } = organization;
  const organizationName = organization.org.name;
  const [editing, setEditing] = useState(false);
  const stepUp = useStepUpAction();

  function handleFailure(error: unknown, fallback: string) {
    if (
      error instanceof EmployeeProfileConflictError ||
      error instanceof EmployeeStatusConflictError
    ) {
      toast.error(CONFLICT_MESSAGE);
      onChanged();
      return;
    }
    toast.error(formatClientErrorMessage(error, fallback));
  }

  async function changeStatus(change: () => Promise<unknown>, done: string) {
    try {
      await change();
      toast.success(`${done} at ${organizationName}`);
      onChanged();
    } catch (error) {
      handleFailure(error, "Couldn't update their status. Try again.");
    }
  }

  /** Taking access or shifts away needs fresh proof from Gridmaster (F-96). */
  async function changeWithProof(change: (accessToken: string) => Promise<unknown>, done: string) {
    try {
      const completed = await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        await change(accessToken);
      });
      if (!completed) return;
      toast.success(`${done} at ${organizationName}`);
      onChanged();
    } catch (error) {
      handleFailure(error, "Couldn't update their status. Try again.");
    }
  }

  const { id, orgId, version } = employee;
  const statusProps = {
    employee: toEmployee(employee),
    canEdit: true,
    absenceTypes,
    timeZone,
    stepUpOpen: Boolean(stepUp.dialog),
    reach: { organizationName, elsewhere: unaffected(otherOrganizationNames) },
    onDeactivate: (
      _id: string,
      note?: string,
      returnDate?: string,
      absenceTypeId?: number | null,
      startDate?: string,
    ) =>
      changeWithProof(
        (token) =>
          deactivateEmployee(id, note, orgId, version, token, returnDate, absenceTypeId, startDate),
        startDate ? "Time away scheduled" : "Marked away",
      ),
    onActivate: (_id: string, startDate?: string) =>
      changeStatus(
        () => activateEmployee(id, orgId, version, startDate),
        startDate
          ? "Restore scheduled"
          : employee.status === "removed"
            ? "Restored"
            : "Marked active",
      ),
    onSetReturnDate: (_id: string, returnDate: string | null, absenceTypeId?: number | null) =>
      changeStatus(
        () => setEmployeeReturnDate(id, orgId, version, returnDate, absenceTypeId),
        returnDate ? "Return date saved" : "Return date cleared",
      ),
    onReinstate: () => changeStatus(() => reinstateEmployee(id, orgId, version), "Reinstated"),
    onSuspend: (_id: string, dates?: SuspensionDates) =>
      changeWithProof(
        (token) => suspendEmployee(id, orgId, version, token, dates),
        dates?.startDate ? "Suspension scheduled" : "Suspended",
      ),
    onSetSuspendedUntil: (_id: string, until: string | null) =>
      changeStatus(
        () => setEmployeeSuspendedUntil(id, orgId, version, until),
        until ? "End date saved" : "End date cleared",
      ),
    onSetPlannedChange: (_id: string, plan: PlannedChange | null) =>
      changeWithProof(
        (token) => setEmployeePlannedChange(id, orgId, version, plan, token),
        plannedChangeToast(plan, employee.plannedStatus),
      ),
    onRemove: (_id: string, note?: string, lastDay?: string) =>
      changeWithProof(
        (token) => removeEmployee(id, orgId, version, note, token, lastDay),
        lastDay ? "Last day saved" : "Offboarded",
      ),
  };

  return (
    <>
      <MaybeHint
        content={
          employee.status === "removed" ? "Restore them first to edit their staff record" : null
        }
      >
        <Button
          className="dg-btn dg-btn-secondary dg-btn-sm"
          onClick={() => setEditing(true)}
          disabled={employee.status === "removed"}
        >
          Edit staff record
        </Button>
      </MaybeHint>
      {employee.plannedStatus && employee.plannedFrom ? (
        <EmployeeStatusActions {...statusProps} variant="card" label="Edit plan" focus="plan" />
      ) : null}
      <StatusCardActions {...statusProps} />

      {editing && (
        <EditStaffRecordDialog
          employee={toEmployee(employee)}
          organization={organization}
          canInvite={canInvite}
          onClose={() => setEditing(false)}
          onSaved={onChanged}
        />
      )}
      {stepUp.dialog}
    </>
  );
}
