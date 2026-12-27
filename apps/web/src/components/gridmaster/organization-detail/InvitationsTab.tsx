import { InvitationActions } from "@/components/gridmaster/person/PersonInvitationActions";
import type { GridmasterInvitationRecord } from "@/features/gridmaster/client";
import { formatOrganizationRoleLabel } from "@/lib/client-facing";
import { formatDay } from "../person/person-format";
import { PortalCard, PortalEmptyRow, PortalRow } from "../portal/PortalCard";

function isOpen(invitation: GridmasterInvitationRecord): boolean {
  return !invitation.accepted_at && !invitation.revoked_at;
}

function describe(invitation: GridmasterInvitationRecord): string {
  if (invitation.accepted_at) return `Accepted ${formatDay(invitation.accepted_at)}`;
  if (invitation.revoked_at) return `Revoked ${formatDay(invitation.revoked_at)}`;
  const sent = `Sent ${formatDay(invitation.created_at)}`;
  return Date.parse(invitation.expires_at) <= Date.now()
    ? `${sent}, expired ${formatDay(invitation.expires_at)}`
    : `${sent}, expires ${formatDay(invitation.expires_at)}`;
}

/** Invitations still waiting, which can be sent again or revoked, then the answered ones. */
export function InvitationsTab({
  invitations,
  orgId,
  onRefresh,
}: {
  invitations: GridmasterInvitationRecord[];
  orgId: string;
  onRefresh: () => void;
}) {
  const waiting = invitations.filter(isOpen);
  const answered = invitations.filter((invitation) => !isOpen(invitation));
  const row = (invitation: GridmasterInvitationRecord) => (
    <PortalRow
      key={invitation.id}
      title={invitation.email}
      subtitle={`${formatOrganizationRoleLabel(invitation.role_to_assign)}. ${describe(invitation)}`}
      actions={
        isOpen(invitation) ? (
          <InvitationActions
            invitation={{
              id: invitation.id,
              orgId,
              email: invitation.email,
              version: invitation.updated_at ?? invitation.created_at,
            }}
            onChanged={onRefresh}
          />
        ) : undefined
      }
    />
  );

  return (
    <div className="flex flex-col gap-[18px]">
      <PortalCard title="Waiting">
        {waiting.length === 0 ? (
          <PortalEmptyRow>No invitations are waiting.</PortalEmptyRow>
        ) : (
          waiting.map(row)
        )}
      </PortalCard>
      {answered.length > 0 ? <PortalCard title="Answered">{answered.map(row)}</PortalCard> : null}
    </div>
  );
}
