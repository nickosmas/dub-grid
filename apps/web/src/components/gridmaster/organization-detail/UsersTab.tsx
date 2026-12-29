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
import { usePortal } from "../portal/navigation";
import { CellText, PortalTable, type TableColumn } from "../portal/PortalTable";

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

const accountName = (user: OrganizationUser) =>
  [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email || "No name";

const COLUMNS: TableColumn<OrganizationUser>[] = [
  {
    id: "name",
    label: "Name",
    cell: (user) => (
      <span className="flex items-center gap-2.5">
        <PersonAvatar
          person={{ id: user.id, userId: user.id }}
          name={accountName(user)}
          size={28}
        />
        <CellText title={accountName(user)} detail={user.email} />
      </span>
    ),
    sortBy: accountName,
  },
  {
    id: "role",
    label: "Role",
    cell: (user) => formatOrganizationRoleLabel(user.orgRole),
    sortBy: (user) => formatOrganizationRoleLabel(user.orgRole),
  },
  {
    id: "permissions",
    label: "Permissions",
    cell: ({ orgRole, adminPermissions }) => {
      if (orgRole !== "admin" || !adminPermissions) {
        return orgRole === "super_admin" ? "Everything" : "Standard";
      }
      const all = permissionsHint(adminPermissions);
      return (
        <Hint content={(all ?? []).map(hint)} disabled={!all}>
          <span>{formatPermissions(adminPermissions)}</span>
        </Hint>
      );
    },
    from: "md",
  },
];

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
  // Inviting a new address is Operations' to do; giving an account access is Security's.
  const canInvite = can("organizations.manage");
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
          if (!canInvite) {
            throw new Error("No account uses this email. Ask Operations to invite them.");
          }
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
      toast.error(formatClientErrorMessage(err, "Couldn't add them. Try again."));
    } finally {
      setAdding(false);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-3">
        {can("people.access.manage") ? (
          <Button
            className="dg-btn dg-btn-secondary self-start"
            onClick={() => setShowAddForm(true)}
          >
            Add someone
          </Button>
        ) : null}
        <PortalTable
          label="Accounts"
          one="account"
          columns={COLUMNS}
          rows={users}
          rowKey={(user) => user.id}
          onOpen={(user) => () =>
            go({ page: "person", target: { kind: "user", userId: user.id }, orgId })
          }
          startSort={{ id: "name", direction: "asc" }}
          searchLabel="Name or email"
          searchOf={(user) => [accountName(user), user.email]}
          filters={[
            {
              id: "role",
              label: "Role",
              options: [...new Set(users.map((user) => formatOrganizationRoleLabel(user.orgRole)))]
                .sort()
                .map((role) => ({ value: role, label: role })),
              read: (user) => [formatOrganizationRoleLabel(user.orgRole)],
            },
          ]}
          empty="This organization has no accounts yet"
        />
      </div>

      {showAddForm && !stepUp.dialog ? (
        <ConfirmDialog
          title="Add someone to this organization"
          message={
            <div className="flex flex-col gap-3">
              {canInvite ? (
                <span>If no account uses this email, it gets an invitation instead.</span>
              ) : (
                <span>They need a DubGrid account already.</span>
              )}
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
