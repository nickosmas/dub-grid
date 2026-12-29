"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import { InviteRoleField } from "@/components/staff/InviteRoleField";
import { inviteRoleOptions } from "@/features/employees/client/invite-on-save";
import {
  InvitationAccessConflictError,
  replaceOrganizationInvitationAccessGuarded,
  resendOrganizationInvitationGuarded,
  revokeOrganizationInvitationGuarded,
} from "@/features/organization/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { formatClientErrorMessage, formatOrganizationRoleLabel } from "@/lib/client-facing";
import type { AssignableOrganizationRole, Invitation } from "@/types";
import { changedElsewhereMessage } from "@dubgrid/domain";
import { usePortal } from "../portal/navigation";

const CONFLICT_MESSAGE = changedElsewhereMessage("this invitation");

/** An open invitation, as the person page and an organization's list both hold it. */
export interface OpenInvitation {
  id: string;
  orgId: string;
  email: string;
  /** Left out where the list doesn't hold them, so the role can't be changed there. */
  role?: AssignableOrganizationRole;
  expiresAt?: string;
  /** When it last changed, so a change made elsewhere is caught. */
  version: string;
}

/**
 * Change the role on an open invitation, resend it or revoke it. The resend route rotates an expired
 * one, so an expired invitation is resent rather than re-sent from scratch.
 */
export function InvitationActions({
  invitation,
  onChanged,
}: {
  invitation: OpenInvitation;
  onChanged: () => void;
}) {
  const { can } = usePortal();
  const stepUp = useStepUpAction();
  const [confirm, setConfirm] = useState<"role" | "resend" | "revoke" | null>(null);
  const [role, setRole] = useState<AssignableOrganizationRole>(invitation.role ?? "user");
  const [busy, setBusy] = useState(false);

  const input = {
    orgId: invitation.orgId,
    invitationId: invitation.id,
    expectedUpdatedAt: invitation.version,
  };

  // An expired one is resent first: the server only changes a role that can still be used.
  const canChangeRole =
    can("organizations.manage") &&
    invitation.role !== undefined &&
    invitation.expiresAt !== undefined &&
    new Date(invitation.expiresAt).getTime() > Date.now();

  async function handleConfirm() {
    setBusy(true);
    try {
      if (confirm === "role") {
        const completed = await stepUp.run(async (accessToken) => {
          await replaceOrganizationInvitationAccessGuarded(
            { ...input, roleToAssign: role },
            accessToken,
          );
        });
        if (!completed) return;
        toast.success(`${invitation.email} is now invited as ${formatOrganizationRoleLabel(role)}`);
      } else if (confirm === "resend") {
        await resendOrganizationInvitationGuarded(input);
        toast.success(`Invitation sent again to ${invitation.email}`);
      } else {
        await revokeOrganizationInvitationGuarded(input);
        toast.success("Invitation revoked");
      }
      setConfirm(null);
      onChanged();
    } catch (error) {
      if (error instanceof InvitationAccessConflictError) {
        toast.error(CONFLICT_MESSAGE);
        onChanged();
        return;
      }
      toast.error(formatClientErrorMessage(error, "Couldn't update that invitation."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {canChangeRole ? (
        <Button
          className="dg-btn dg-btn-secondary dg-btn-sm"
          onClick={() => {
            setRole(invitation.role ?? "user");
            setConfirm("role");
          }}
          disabled={busy}
        >
          Change role
        </Button>
      ) : null}
      <Button
        className="dg-btn dg-btn-secondary dg-btn-sm"
        onClick={() => setConfirm("resend")}
        disabled={busy}
      >
        Resend
      </Button>
      <Button
        className="dg-btn dg-btn-danger dg-btn-sm"
        onClick={() => setConfirm("revoke")}
        disabled={busy}
      >
        Revoke
      </Button>
      {confirm === "role" && !stepUp.dialog ? (
        <ConfirmDialog
          title={`Change the role for ${invitation.email}?`}
          message={
            <div className="flex flex-col gap-3">
              <span>A new link is sent, and the old one stops working.</span>
              <InviteRoleField value={role} options={inviteRoleOptions(true)} onChange={setRole} />
            </div>
          }
          confirmLabel="Change role"
          variant="info"
          isLoading={busy}
          confirmDisabled={role === invitation.role}
          onConfirm={handleConfirm}
          onCancel={() => setConfirm(null)}
          hasUnsavedChanges={role !== invitation.role}
        />
      ) : null}
      {stepUp.dialog}
      {(confirm === "resend" || confirm === "revoke") && (
        <ConfirmDialog
          title={
            confirm === "resend"
              ? `Resend the invitation to ${invitation.email}?`
              : `Revoke the invitation to ${invitation.email}?`
          }
          message={
            confirm === "resend" ? "A new link is sent, and the old one stops working." : undefined
          }
          confirmLabel={confirm === "resend" ? "Resend" : "Revoke"}
          variant={confirm === "resend" ? "info" : "danger"}
          isLoading={busy}
          onConfirm={handleConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  );
}

export function PersonInvitationActions({
  invitation,
  onChanged,
}: {
  invitation: Invitation;
  onChanged: () => void;
}) {
  if (invitation.acceptedAt || invitation.revokedAt) return null;
  return (
    <InvitationActions
      invitation={{
        id: invitation.id,
        orgId: invitation.orgId,
        email: invitation.email,
        role: invitation.roleToAssign,
        expiresAt: invitation.expiresAt,
        version: invitation.updatedAt ?? invitation.createdAt,
      }}
      onChanged={onChanged}
    />
  );
}
