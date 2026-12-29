"use client";

import { changedElsewhereMessage } from "@dubgrid/domain";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import EditEmployeePanel, { type EditEmployeePanelHandle } from "@/components/EditEmployeePanel";
import Modal from "@/components/Modal";
import { EDITOR_ACTION_LABELS } from "@/components/ui/editor-action-labels";
import { useUnsavedChangesPrompt } from "@/components/ui/use-unsaved-changes-prompt";
import {
  EmployeeProfileConflictError,
  FocusAreaShiftsCancelledError,
  updateEmployee,
} from "@/features/employees/client";
import {
  invitationRequestForSave,
  inviteRoleOptions,
  type InviteOnSaveChoice,
} from "@/features/employees/client/invite-on-save";
import type { GridmasterPersonOrganization } from "@/features/gridmaster/person-record";
import { createOrganizationInvitation } from "@/features/organization/client";
import { useFocusAreaShiftsQuestion } from "@/hooks/useFocusAreaShiftsQuestion";
import type { StepUpRun } from "@/hooks/useStepUpAction";
import { formatClientErrorMessage } from "@/lib/client-facing";
import type { Employee } from "@/types";

/** The organization's own staff editor, naming the organization it saves to. */
export function EditStaffRecordDialog({
  employee,
  organization,
  canInvite,
  onClose,
  onSaved,
}: {
  employee: Employee;
  organization: GridmasterPersonOrganization;
  canInvite: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { org, terminology, choices, membership, invitations } = organization;
  const editor = useRef<EditEmployeePanelHandle>(null);
  const [dirty, setDirty] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [saveLabel, setSaveLabel] = useState<string>();
  const shiftsQuestion = useFocusAreaShiftsQuestion();
  const { requestClose, unsavedChangesDialog } = useUnsavedChangesPrompt({
    hasUnsavedChanges: dirty,
    onDiscard: onClose,
  });
  const pendingInvitation = invitations.find(
    (invitation) =>
      invitation.employeeId === employee.id && !invitation.acceptedAt && !invitation.revokedAt,
  );

  async function save(updated: Employee): Promise<Employee | false> {
    try {
      const saved = await updateEmployee(
        updated,
        org.id,
        employee.version,
        shiftsQuestion.optionsFor(`${updated.firstName} ${updated.lastName}`),
      );
      onSaved();
      return saved;
    } catch (error) {
      if (error instanceof FocusAreaShiftsCancelledError) return false;
      if (error instanceof EmployeeProfileConflictError) {
        toast.error(changedElsewhereMessage("their details"));
        onSaved();
        return false;
      }
      toast.error(formatClientErrorMessage(error, "Couldn't save that staff record. Try again."));
      return false;
    }
  }

  async function saveOnly(updated: Employee): Promise<boolean> {
    if (!(await save(updated))) return false;
    toast.success(
      pendingInvitation && (employee.email || "") !== (updated.email || "")
        ? `Staff record saved at ${org.name}. Their invitation to ${pendingInvitation.email} was canceled.`
        : `Staff record saved at ${org.name}`,
    );
    return true;
  }

  // The details stay saved whatever happens to the invitation.
  async function saveAndInvite(
    updated: Employee,
    invite: InviteOnSaveChoice,
    runStepUp: StepUpRun,
  ): Promise<boolean> {
    const saved = await save(updated);
    if (!saved) return false;
    try {
      const sent = await runStepUp((accessToken) =>
        createOrganizationInvitation(invitationRequestForSave(saved, invite, org.id), accessToken),
      );
      if (sent) {
        toast.success(
          `Staff record saved at ${org.name}. An invitation was sent to ${saved.email}.`,
        );
      } else {
        toast.info(`Staff record saved at ${org.name}. No invitation was sent.`);
      }
    } catch {
      toast.error(
        `Staff record saved at ${org.name}, but we couldn't send the invitation. Try again.`,
      );
    }
    onSaved();
    return true;
  }

  return (
    <>
      <Modal
        title={`Edit staff record at ${org.name}`}
        onClose={onClose}
        onRequestClose={requestClose}
        style={{ maxWidth: 640 }}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              className="dg-btn dg-btn-secondary"
              onClick={() => {
                if (requestClose()) onClose();
              }}
            >
              Cancel
            </Button>
            <Button
              className="dg-btn dg-btn-primary"
              disabled={!dirty || blocked}
              onClick={() => editor.current?.save()}
            >
              {saveLabel ?? EDITOR_ACTION_LABELS.save}
            </Button>
          </div>
        }
      >
        {/* The panel pads its own top for a slide-over; the dialog already has. */}
        <div className="-mt-5">
          <EditEmployeePanel
            ref={editor}
            hideActions
            flushHorizontal
            employee={employee}
            orgId={org.id}
            focusAreas={choices.focusAreas}
            certifications={choices.certifications}
            roles={choices.roles}
            focusAreaLabel={terminology.focusAreaLabel}
            certificationLabel={terminology.certificationLabel}
            roleLabel={terminology.roleLabel}
            isManagementUser={Boolean(
              membership && !membership.archivedAt && membership.departmentIds.length > 0,
            )}
            pendingInvitation={pendingInvitation}
            inviteOnSave={{
              canInvite,
              roleOptions: inviteRoleOptions(true),
              canSetAdminPermissions: true,
              onSaveAndInvite: saveAndInvite,
            }}
            onLockedEmailPress={() =>
              toast.info("They sign in with this email. Change it from Overview.")
            }
            onSave={saveOnly}
            onSaveCompleted={onClose}
            onCancel={onClose}
            onDirtyChange={setDirty}
            onSaveBlockedChange={setBlocked}
            onSaveLabelChange={setSaveLabel}
          />
        </div>
      </Modal>
      {shiftsQuestion.dialog}
      {unsavedChangesDialog}
    </>
  );
}
