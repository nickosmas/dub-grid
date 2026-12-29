import { useState } from "react";
import { InvitationActions } from "@/components/gridmaster/person/PersonInvitationActions";
import { StatusPill } from "@/components/ui/status-pill";
import type { GridmasterInvitationRecord } from "@/features/gridmaster/client";
import { formatOrganizationRoleLabel } from "@/lib/client-facing";
import type { AssignableOrganizationRole } from "@/types";
import { InviteToOrganization } from "./InviteToOrganization";
import { formatDay } from "../person/person-format";
import { CellText, PortalTable, type TableColumn } from "../portal/PortalTable";

type InvitationView = "waiting" | "answered";

function isOpen(invitation: GridmasterInvitationRecord): boolean {
  return !invitation.accepted_at && !invitation.revoked_at;
}

function InvitationStatus({ invitation }: { invitation: GridmasterInvitationRecord }) {
  if (invitation.accepted_at) {
    return <StatusPill tone="success">Accepted {formatDay(invitation.accepted_at)}</StatusPill>;
  }
  if (invitation.revoked_at) {
    return <StatusPill>Revoked {formatDay(invitation.revoked_at)}</StatusPill>;
  }
  return Date.parse(invitation.expires_at) <= Date.now() ? (
    <StatusPill tone="danger">Expired {formatDay(invitation.expires_at)}</StatusPill>
  ) : (
    <StatusPill tone="info">Expires {formatDay(invitation.expires_at)}</StatusPill>
  );
}

const COLUMNS: TableColumn<GridmasterInvitationRecord>[] = [
  {
    id: "email",
    label: "Email",
    cell: (invitation) => <CellText title={invitation.email} />,
    sortBy: (invitation) => invitation.email,
  },
  {
    id: "role",
    label: "Role",
    cell: (invitation) => formatOrganizationRoleLabel(invitation.role_to_assign),
    sortBy: (invitation) => formatOrganizationRoleLabel(invitation.role_to_assign),
    from: "sm",
  },
  {
    id: "sent",
    label: "Sent",
    cell: (invitation) => formatDay(invitation.created_at),
    sortBy: (invitation) => invitation.created_at,
    startsDescending: true,
    from: "md",
  },
  {
    id: "status",
    label: "Status",
    cell: (invitation) => <InvitationStatus invitation={invitation} />,
  },
];

/** Invitations still waiting, which can be sent again or revoked, and the answered ones. */
export function InvitationsTab({
  invitations,
  orgId,
  organizationName,
  onRefresh,
}: {
  invitations: GridmasterInvitationRecord[];
  orgId: string;
  organizationName: string;
  onRefresh: () => void;
}) {
  const [view, setView] = useState<InvitationView>("waiting");
  const actions: TableColumn<GridmasterInvitationRecord> = {
    id: "actions",
    label: "",
    align: "right",
    cell: (invitation) => (
      <span className="flex flex-wrap justify-end gap-2">
        <InvitationActions
          invitation={{
            id: invitation.id,
            orgId,
            email: invitation.email,
            role: invitation.role_to_assign as AssignableOrganizationRole,
            expiresAt: invitation.expires_at,
            version: invitation.updated_at ?? invitation.created_at,
          }}
          onChanged={onRefresh}
        />
      </span>
    ),
  };
  return (
    <div className="flex flex-col gap-3">
      <InviteToOrganization
        orgId={orgId}
        organizationName={organizationName}
        onInvited={onRefresh}
      />
      <PortalTable<GridmasterInvitationRecord, InvitationView>
        label="Invitations"
        one="invitation"
        columns={view === "waiting" ? [...COLUMNS, actions] : COLUMNS}
        rows={invitations}
        rowKey={(invitation) => invitation.id}
        startSort={{ id: "sent", direction: "desc" }}
        views={[
          { value: "waiting", label: "Waiting", match: isOpen },
          { value: "answered", label: "Answered", match: (invitation) => !isOpen(invitation) },
        ]}
        view={view}
        onView={setView}
        searchLabel="Email"
        searchOf={(invitation) => [invitation.email]}
        empty={view === "waiting" ? "No invitations are waiting" : "No answered invitations"}
      />
    </div>
  );
}
