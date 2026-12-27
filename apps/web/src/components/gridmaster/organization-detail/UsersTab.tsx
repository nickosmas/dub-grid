import { useState } from "react";
import { toast } from "sonner";
import { permissionLevels } from "@dubgrid/authz";
import { Button } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import CustomSelect from "@/components/CustomSelect";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { requireCredentialAssurance } from "@/features/account/client";
import { assignGridmasterOrgRoleByEmail } from "@/features/gridmaster/client";
import { createOrganizationInvitation } from "@/features/organization/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { formatClientErrorMessage, formatOrganizationRoleLabel } from "@/lib/client-facing";
import type { AdminPermissions, AssignableOrganizationRole, OrganizationUser } from "@/types";
import { plural } from "../portal/labels";
import { usePortal } from "../portal/navigation";
import { PortalCard, PortalEmptyRow, PortalRow } from "../portal/PortalCard";

/** Granted levels, named and counted as the permissions editor shows them ("Staff: Edit"). */
export function permissionNames(p: AdminPermissions): string[] {
  return permissionLevels(p)
    .filter((level) => level.on)
    .map((level) => level.label);
}

/** The full list behind a "N permissions" summary, one level a line, or null when the summary names them. */
export function permissionsHint(p: AdminPermissions): string[] | null {
  const granted = permissionNames(p);
  return granted.length > 3 ? granted : null;
}

export function formatPermissions(p: AdminPermissions): string {
  const granted = permissionNames(p);
  if (granted.length === 0) return "None";
  if (granted.length > 3) return `${granted.length} permissions`;
  return granted.join("; ");
}

/** Everyone with an account here. Their access is changed on their own page. */
export function UsersTab({
  users,
  orgId,
  onUsersChanged,
}: {
  users: OrganizationUser[];
  orgId: string;
  onUsersChanged: () => void;
}) {
  const { can, go } = usePortal();
  const stepUp = useStepUpAction();
  const [addEmail, setAddEmail] = useState("");
  const [addRole, setAddRole] = useState<AssignableOrganizationRole>("user");
  const [showAddForm, setShowAddForm] = useState(false);
  const [adding, setAdding] = useState(false);

  async function handleAdd() {
    const email = addEmail.trim();
    const role = addRole;
    if (!email) {
      toast.error("Enter an email.");
      return;
    }
    setAdding(true);
    try {
      let invited = false;
      const completed = await stepUp.run(async (accessToken) => {
        invited = false;
        await requireCredentialAssurance(accessToken);
        try {
          await assignGridmasterOrgRoleByEmail(orgId, email, role, accessToken);
        } catch (err: unknown) {
          if ((err as { code?: unknown } | null)?.code !== "ACCOUNT_NOT_FOUND") throw err;
          await createOrganizationInvitation({ orgId, email, role }, accessToken);
          invited = true;
        }
      });
      if (!completed) return;
      toast.success(
        invited ? `Invitation sent to ${email}` : `Added as ${formatOrganizationRoleLabel(role)}`,
      );
      setAddEmail("");
      setShowAddForm(false);
      onUsersChanged();
    } catch (err: unknown) {
      toast.error(formatClientErrorMessage(err, "We couldn't add them. Try again."));
    } finally {
      setAdding(false);
    }
  }

  return (
    <>
      <PortalCard
        title={plural(users.length, "account")}
        actions={
          can("people.access.manage") ? (
            <Button
              className="dg-btn dg-btn-secondary dg-btn-sm"
              onClick={() => setShowAddForm(true)}
            >
              Add someone
            </Button>
          ) : null
        }
      >
        {users.length === 0 ? (
          <PortalEmptyRow>This organization has no accounts yet.</PortalEmptyRow>
        ) : (
          users.map((user) => {
            const name =
              [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email || "No name";
            const role = formatOrganizationRoleLabel(user.orgRole);
            return (
              <PortalRow
                key={user.id}
                avatar={
                  <PersonAvatar person={{ id: user.id, userId: user.id }} name={name} size={36} />
                }
                title={name}
                subtitle={user.email ?? undefined}
                meta={
                  user.orgRole === "admin" && user.adminPermissions ? (
                    <Hint
                      content={(permissionsHint(user.adminPermissions) ?? []).map(hint)}
                      disabled={!permissionsHint(user.adminPermissions)}
                    >
                      <span>
                        {role}, {formatPermissions(user.adminPermissions)}
                      </span>
                    </Hint>
                  ) : (
                    role
                  )
                }
                onOpen={() => go({ page: "person", target: { kind: "user", userId: user.id } })}
              />
            );
          })
        )}
      </PortalCard>

      {showAddForm && !stepUp.dialog ? (
        <ConfirmDialog
          title="Add someone to this organization"
          message={
            <div className="flex flex-col gap-3">
              <span>If no account uses this email, it gets an invitation instead.</span>
              <input
                className="dg-input"
                type="email"
                aria-label="Email"
                placeholder="Email"
                maxLength={320}
                value={addEmail}
                onChange={(event) => setAddEmail(event.target.value)}
              />
              <CustomSelect
                ariaLabel="Access role"
                value={addRole}
                options={[
                  { value: "user", label: "User" },
                  { value: "admin", label: "Admin" },
                  { value: "super_admin", label: "Super Admin" },
                ]}
                onChange={(next) => setAddRole(next as AssignableOrganizationRole)}
              />
            </div>
          }
          confirmLabel="Add"
          variant="info"
          isLoading={adding}
          onConfirm={handleAdd}
          onCancel={() => {
            setShowAddForm(false);
            setAddEmail("");
          }}
          hasUnsavedChanges={addEmail.trim().length > 0}
        />
      ) : null}
      {stepUp.dialog}
    </>
  );
}
