"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import CustomSelect from "@/components/CustomSelect";
import { requireCredentialAssurance } from "@/features/account/client";
import { assignGridmasterOrgRoleByEmail } from "@/features/gridmaster/client";
import type { GridmasterPersonRecord } from "@/features/gridmaster/person-record";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { formatClientErrorMessage, formatOrganizationRoleLabel } from "@/lib/client-facing";
import type { AssignableOrganizationRole } from "@/types";
import { usePortal } from "../portal/navigation";
import { PortalCard, PortalEmptyRow, PortalRow } from "../portal/PortalCard";
import { usePortalOrganizations } from "../portal/usePortalData";
import { MembershipFacts } from "./PersonOrganizationFacts";
import { PersonMembershipActions } from "./PersonMembershipActions";
import { formatDay } from "./person-format";

function AddToOrganization({
  email,
  name,
  joined,
  onChanged,
}: {
  email: string;
  name: string;
  joined: Set<string>;
  onChanged: () => void;
}) {
  const organizations = usePortalOrganizations();
  const stepUp = useStepUpAction();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [orgId, setOrgId] = useState("");
  const [role, setRole] = useState<AssignableOrganizationRole>("user");
  const options = (organizations.data ?? [])
    .filter((org) => org.state !== "archived" && !joined.has(org.id))
    .map((org) => ({ value: org.id, label: org.name }));
  if (options.length === 0) return null;

  async function add() {
    if (!orgId) {
      toast.error("Choose an organization.");
      return;
    }
    setBusy(true);
    try {
      const completed = await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        await assignGridmasterOrgRoleByEmail(orgId, email, role, accessToken);
      });
      if (!completed) return;
      toast.success("Added to the organization");
      setOpen(false);
      setOrgId("");
      onChanged();
    } catch (error) {
      toast.error(formatClientErrorMessage(error, "We couldn't add them. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button className="dg-btn dg-btn-secondary dg-btn-sm" onClick={() => setOpen(true)}>
        Add to an organization
      </Button>
      {open && !stepUp.dialog ? (
        <ConfirmDialog
          title={`Add ${name} to an organization`}
          message={
            <div className="flex flex-col gap-3">
              <CustomSelect
                ariaLabel="Organization"
                placeholder="Choose an organization"
                value={orgId}
                options={options}
                onChange={setOrgId}
              />
              <CustomSelect
                ariaLabel="Access role"
                value={role}
                options={[
                  { value: "user", label: "User" },
                  { value: "admin", label: "Admin" },
                  { value: "super_admin", label: "Super Admin" },
                ]}
                onChange={(next) => setRole(next as AssignableOrganizationRole)}
              />
            </div>
          }
          confirmLabel="Add"
          variant="info"
          isLoading={busy}
          onConfirm={add}
          onCancel={() => setOpen(false)}
        />
      ) : null}
      {stepUp.dialog}
    </>
  );
}

/** Each organization they belong to, their access there, and what can change it. */
export function PersonOrganizations({
  record,
  userId,
  email,
  name,
  onChanged,
}: {
  record: GridmasterPersonRecord;
  userId: string | null;
  /** Their email when they can still be given access, otherwise null. */
  email: string | null;
  name: string;
  onChanged: () => void;
}) {
  const { can, go } = usePortal();
  const [detailsOf, setDetailsOf] = useState<string | null>(null);
  const mayManage = can("people.access.manage");
  const joined = new Set(
    record.organizations
      .filter(({ membership }) => membership && !membership.archivedAt)
      .map(({ org }) => org.id),
  );

  return (
    <PortalCard
      title="Organizations"
      actions={
        mayManage && email ? (
          <AddToOrganization email={email} name={name} joined={joined} onChanged={onChanged} />
        ) : null
      }
    >
      {record.organizations.length === 0 ? (
        <PortalEmptyRow>They are in no organization.</PortalEmptyRow>
      ) : (
        record.organizations.map((organization) => {
          const { org, membership } = organization;
          const open = detailsOf === org.id;
          return (
            <div key={org.id}>
              <PortalRow
                title={org.name}
                subtitle={
                  !membership
                    ? "On staff, without access to the app"
                    : membership.archivedAt
                      ? `Access ended ${formatDay(membership.archivedAt)}`
                      : `${formatOrganizationRoleLabel(membership.orgRole)} since ${formatDay(membership.joinedAt)}`
                }
                actions={
                  <>
                    {membership ? (
                      <Button
                        className="dg-btn dg-btn-ghost dg-btn-sm"
                        aria-expanded={open}
                        onClick={() => setDetailsOf(open ? null : org.id)}
                      >
                        {open ? "Hide details" : "Details"}
                      </Button>
                    ) : null}
                    {can("organizations.lookup") ? (
                      <Button
                        className="dg-btn dg-btn-secondary dg-btn-sm"
                        onClick={() => go({ page: "organization", orgId: org.id })}
                      >
                        Open
                      </Button>
                    ) : null}
                    {mayManage && userId ? (
                      <PersonMembershipActions
                        organization={organization}
                        userId={userId}
                        name={name}
                        onChanged={onChanged}
                      />
                    ) : null}
                  </>
                }
              />
              {open ? (
                <div className="border-t border-[var(--dg-color-border-light)] px-5 py-2">
                  <MembershipFacts organization={organization} record={record} />
                </div>
              ) : null}
            </div>
          );
        })
      )}
    </PortalCard>
  );
}
