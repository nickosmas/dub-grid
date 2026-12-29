"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/Button";
import InviteEmployeeModal from "@/components/InviteEmployeeModal";
import { fetchDepartments } from "@/features/settings/client";
import { queryKeys } from "@/lib/query-keys";
import { usePortal } from "../portal/navigation";

/** Invites someone new, on the organization's own form: name, phone, teams and permissions too. */
export function InviteToOrganization({
  orgId,
  organizationName,
  onInvited,
}: {
  orgId: string;
  organizationName: string;
  onInvited: () => void;
}) {
  const { can } = usePortal();
  const [open, setOpen] = useState(false);
  const departments = useQuery({
    queryKey: [...queryKeys.gridmaster.orgConfig(orgId), "departments"],
    queryFn: () => fetchDepartments(orgId),
    enabled: can("organizations.manage"),
    staleTime: 30_000,
  });
  if (!can("organizations.manage")) return null;
  return (
    <>
      <Button
        className="dg-btn dg-btn-secondary self-start"
        disabled={!departments.data}
        onClick={() => setOpen(true)}
      >
        Invite someone
      </Button>
      {open && departments.data ? (
        <InviteEmployeeModal
          employee={null}
          orgId={orgId}
          departments={departments.data}
          canGrantElevatedRoles
          organizationName={organizationName}
          onInvited={onInvited}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
