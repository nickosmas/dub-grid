"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import {
  InvitationAccessConflictError,
  resendOrganizationInvitationGuarded,
  revokeOrganizationInvitationGuarded,
} from "@/features/organization/client";
import { formatClientErrorMessage } from "@/lib/client-facing";
import type { Invitation } from "@/types";
import { changedElsewhereMessage } from "@dubgrid/domain";

const CONFLICT_MESSAGE = changedElsewhereMessage("this invitation");

/** An open invitation, as the person page and an organization's list both hold it. */
export interface OpenInvitation {
  id: string;
  orgId: string;
  email: string;
  /** When it last changed, so a change made elsewhere is caught. */
  version: string;
}

/**
 * Resend or revoke an open invitation. The resend route rotates an expired
 * one, so an expired invitation is resent rather than re-sent from scratch.
 */
export function InvitationActions({
  invitation,
  onChanged,
}: {
  invitation: OpenInvitation;
  onChanged: () => void;
}) {
  const [confirm, setConfirm] = useState<"resend" | "revoke" | null>(null);
  const [busy, setBusy] = useState(false);

  const input = {
    orgId: invitation.orgId,
    invitationId: invitation.id,
    expectedUpdatedAt: invitation.version,
  };

  async function handleConfirm() {
    setBusy(true);
    try {
      if (confirm === "resend") {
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
      toast.error(formatClientErrorMessage(error, "We couldn't update that invitation."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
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
      {confirm && (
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
        version: invitation.updatedAt ?? invitation.createdAt,
      }}
      onChanged={onChanged}
    />
  );
}
