"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Trash2 } from "lucide-react";
import { changedElsewhereMessage, REMOVE_FROM_ORGANIZATION_MESSAGE } from "@dubgrid/domain";
import CustomSelect from "@/components/CustomSelect";
import PermissionsEditor from "@/components/PermissionsEditor";
import { requireCredentialAssurance } from "@/features/account/client";
import {
  OrganizationAccessConflictError,
  removeOrganizationMembershipGuarded,
  updateOrganizationMembershipGuarded,
} from "@/features/organization/client";
import type { GridmasterPersonOrganization } from "@/features/gridmaster/person-record";
import { ChangeTeamsDialog } from "./ChangeTeamsDialog";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { buildMembershipAccessChanges } from "@/lib/access-management";
import { formatClientErrorMessage, formatOrganizationRoleLabel } from "@/lib/client-facing";
import type { AssignableOrganizationRole } from "@/types";

const ROLE_OPTIONS: { value: AssignableOrganizationRole; label: string }[] = [
  { value: "user", label: "User" },
  { value: "admin", label: "Admin" },
  { value: "super_admin", label: "Super Admin" },
];

const CONFLICT_MESSAGE = changedElsewhereMessage("their access");

/**
 * Role, permissions and removal for one organization's membership, through
 * the same guarded routes and step-up the organization's Users tab uses.
 */
export function PersonMembershipActions({
  organization,
  userId,
  name,
  onChanged,
}: {
  organization: GridmasterPersonOrganization;
  userId: string;
  name: string;
  onChanged: () => void;
}) {
  const stepUp = useStepUpAction();
  const membership = organization.membership;
  const orgId = organization.org.id;
  const [roleConfirm, setRoleConfirm] = useState(false);
  const [nextRole, setNextRole] = useState<AssignableOrganizationRole>("user");
  const [removeConfirm, setRemoveConfirm] = useState(false);
  const [editingPermissions, setEditingPermissions] = useState(false);
  const [editingTeams, setEditingTeams] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!membership || membership.archivedAt) return null;
  const expectedUpdatedAt = membership.updatedAt;
  const currentPermissions = membership.adminPermissions;
  const teams = organization.names?.administrativeTeams ?? [];

  function handleFailure(error: unknown, fallback: string) {
    if (error instanceof OrganizationAccessConflictError) {
      toast.error(CONFLICT_MESSAGE);
      onChanged();
      return;
    }
    toast.error(formatClientErrorMessage(error, fallback));
  }

  async function handleRoleChange() {
    setBusy(true);
    try {
      // A Gridmaster's role change needs fresh proof (41d3, F-16).
      const completed = await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        await updateOrganizationMembershipGuarded(
          {
            orgId,
            userId,
            expectedUpdatedAt,
            orgRole: nextRole,
            adminPermissions: nextRole === "admin" ? currentPermissions : null,
          },
          accessToken,
        );
      });
      if (!completed) return;
      toast.success("Access role updated");
      setRoleConfirm(false);
      onChanged();
    } catch (error) {
      handleFailure(error, "Couldn't change their role. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setBusy(true);
    try {
      // Removing someone from an organization needs fresh proof (F-96).
      const completed = await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        await removeOrganizationMembershipGuarded(
          { orgId, userId, expectedUpdatedAt },
          accessToken,
        );
      });
      if (!completed) return;
      toast.success(`Removed from ${organization.org.name}`);
      setRemoveConfirm(false);
      onChanged();
    } catch (error) {
      handleFailure(error, "Couldn't remove their access. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        className="dg-btn dg-btn-secondary dg-btn-sm"
        onClick={() => {
          setNextRole(membership.orgRole === "user" ? "admin" : "user");
          setRoleConfirm(true);
        }}
        disabled={busy}
      >
        Change access role
      </Button>
      {membership.orgRole === "admin" ? (
        <Button
          className="dg-btn dg-btn-secondary dg-btn-sm"
          onClick={() => setEditingPermissions(true)}
          disabled={busy}
        >
          Edit permissions
        </Button>
      ) : null}
      {teams.length > 0 ? (
        <Button
          className="dg-btn dg-btn-secondary dg-btn-sm"
          onClick={() => setEditingTeams(true)}
          disabled={busy}
        >
          Change teams
        </Button>
      ) : null}
      <Button
        className="dg-btn dg-btn-danger dg-btn-sm"
        onClick={() => setRemoveConfirm(true)}
        disabled={busy}
      >
        Remove from organization
      </Button>

      {roleConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title={`Change this person's access role in ${organization.org.name}?`}
          message={
            <div className="flex flex-col gap-3">
              <span>
                They&apos;re {formatOrganizationRoleLabel(membership.orgRole)} now. The new access
                role applies at their next sign-in.
              </span>
              <CustomSelect
                ariaLabel="New access role"
                value={nextRole}
                options={ROLE_OPTIONS.filter((option) => option.value !== membership.orgRole)}
                onChange={setNextRole}
              />
            </div>
          }
          confirmLabel="Change access role"
          variant="warning"
          isLoading={busy}
          onConfirm={handleRoleChange}
          onCancel={() => setRoleConfirm(false)}
        />
      )}

      {removeConfirm && !stepUp.dialog && (
        <ConfirmDialog
          icon={Trash2}
          title={`Remove this person from ${organization.org.name}?`}
          message={REMOVE_FROM_ORGANIZATION_MESSAGE}
          confirmLabel="Remove"
          variant="danger"
          isLoading={busy}
          onConfirm={handleRemove}
          onCancel={() => setRemoveConfirm(false)}
        />
      )}

      {editingTeams && (
        <ChangeTeamsDialog
          org={organization.org}
          userId={userId}
          name={name}
          teams={teams}
          current={membership.departmentIds}
          onChanged={onChanged}
          onClose={() => setEditingTeams(false)}
        />
      )}

      {editingPermissions && (
        <PermissionsEditor
          title={`Admin permissions: ${name}`}
          initialPermissions={membership.adminPermissions}
          showPermissionCounter
          buildReview={(permissions, initial) => {
            const changes = buildMembershipAccessChanges(
              { orgRole: membership.orgRole, adminPermissions: initial },
              { orgRole: membership.orgRole, adminPermissions: permissions },
            );
            return changes.length > 0
              ? {
                  title: "Save permission changes?",
                  description: "They change what this person can see and do in the organization.",
                  changes,
                  confirmLabel: "Save",
                }
              : null;
          }}
          obscured={Boolean(stepUp.dialog)}
          onSave={async (permissions) => {
            try {
              // A Gridmaster's permission change needs fresh proof (41d4, F-61).
              const completed = await stepUp.run(async (accessToken) => {
                await requireCredentialAssurance(accessToken);
                await updateOrganizationMembershipGuarded(
                  { orgId, userId, expectedUpdatedAt, adminPermissions: permissions },
                  accessToken,
                );
              });
              if (!completed) return false;
              toast.success("Permissions updated");
              onChanged();
            } catch (error) {
              if (error instanceof OrganizationAccessConflictError) {
                // Reported here, so the editor must not toast it a second time.
                toast.error(CONFLICT_MESSAGE);
                onChanged();
                return false;
              }
              throw error;
            }
          }}
          onClose={() => setEditingPermissions(false)}
        />
      )}
      {stepUp.dialog}
    </>
  );
}
