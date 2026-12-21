import { User, Trash2 } from "lucide-react";
import { useNavigationGuard } from "@/components/NavigationGuardProvider";
import ConfirmDialog from "@/components/ConfirmDialog";
import { changedElsewhereMessage, REMOVE_FROM_ORGANIZATION_MESSAGE } from "@dubgrid/domain";
import CustomSelect from "@/components/CustomSelect";
import { Form } from "@/components/Form";
import { Button } from "@/components/Button";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { EmptyState } from "@/components/EmptyState";
import PermissionsEditor from "@/components/PermissionsEditor";
import { assignGridmasterOrgRoleByEmail } from "@/features/gridmaster/client";
import { requireCredentialAssurance } from "@/features/account/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import {
  createOrganizationInvitation,
  OrganizationAccessConflictError,
  removeOrganizationMembershipGuarded,
  updateOrganizationMembershipGuarded,
} from "@/features/organization/client";
import { buildMembershipAccessChanges } from "@/lib/access-management";
import { formatClientErrorMessage, formatOrganizationRoleLabel } from "@/lib/client-facing";
import { labelStyle, sectionStyle } from "@/lib/styles";
import {
  type AdminPermissions,
  type AssignableOrganizationRole,
  type Organization,
  type OrganizationRole,
  type OrganizationUser,
} from "@/types";
import { useEffect, useRef, useState } from "react";
import { permissionLevels } from "@dubgrid/authz";
import { toast } from "sonner";
import { ButtonLoading } from "@/components/ButtonSpinner";
import {
  gmHeaderStyle,
  gmTableStyle,
  gmTdStyle,
  gmThStyle,
} from "@/components/gridmaster/table-styles";

// Users tab for the gridmaster OrganizationDetail view.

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

export function UsersTab({
  users,
  orgId,
  onUsersChanged,
  onImpersonate,
}: {
  users: OrganizationUser[];
  orgId: string;
  onUsersChanged: () => void;
  onImpersonate?: (userId: string, orgId?: string) => void;
}) {
  const stepUp = useStepUpAction();
  const [changingRole, setChangingRole] = useState<string | null>(null);
  const [roleChangeConfirm, setRoleChangeConfirm] = useState<{
    user: OrganizationUser;
    newRole: OrganizationRole;
  } | null>(null);
  const [editingPerms, setEditingPerms] = useState<OrganizationUser | null>(null);
  const [removeConfirm, setRemoveConfirm] = useState<OrganizationUser | null>(null);
  const [removing, setRemoving] = useState(false);
  const [addEmail, setAddEmail] = useState("");
  useNavigationGuard("gridmaster-add-user", { isDirty: () => addEmail.trim().length > 0 });
  const [addRole, setAddRole] = useState<AssignableOrganizationRole>("user");
  const [addUserConfirm, setAddUserConfirm] = useState<{
    email: string;
    role: AssignableOrganizationRole;
  } | null>(null);
  const [adding, setAdding] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenuId) return;
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpenMenuId(null);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [openMenuId]);

  function handleRoleChange(userId: string, newRole: OrganizationRole) {
    const target = users.find((u) => u.id === userId);
    if (!target || target.orgRole === newRole) return;
    setRoleChangeConfirm({ user: target, newRole });
  }

  async function handleConfirmRoleChange() {
    if (!roleChangeConfirm) return;
    const { user: target, newRole } = roleChangeConfirm;
    setChangingRole(target.id);
    try {
      if (!target?.updatedAt) {
        throw new Error(changedElsewhereMessage("their access"));
      }
      // The access endpoint dispatches role_changed itself; queueing one here
      // too landed two identical "Your role changed" alerts in the target's
      // inbox.
      const expectedUpdatedAt = target.updatedAt;
      // A Gridmaster's role change needs fresh proof (41d3, F-16).
      const completed = await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        await updateOrganizationMembershipGuarded(
          {
            orgId,
            userId: target.id,
            expectedUpdatedAt,
            orgRole: newRole,
            adminPermissions: newRole === "admin" ? target.adminPermissions : null,
          },
          accessToken,
        );
      });
      if (!completed) return;
      toast.success("Access role updated");
      setRoleChangeConfirm(null);
      onUsersChanged();
    } catch (err: unknown) {
      if (err instanceof OrganizationAccessConflictError) {
        toast.error(changedElsewhereMessage("their access"));
        onUsersChanged();
      } else {
        toast.error(
          formatClientErrorMessage(err, "We couldn't change their access role. Try again."),
        );
      }
    } finally {
      setChangingRole(null);
    }
  }

  async function handleRemove() {
    if (!removeConfirm) return;
    setRemoving(true);
    try {
      if (!removeConfirm.updatedAt) {
        throw new Error(changedElsewhereMessage("their access"));
      }
      const expectedUpdatedAt = removeConfirm.updatedAt;
      // Removing someone from an organization needs fresh proof (F-96).
      const completed = await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        await removeOrganizationMembershipGuarded(
          { orgId, userId: removeConfirm.id, expectedUpdatedAt },
          accessToken,
        );
      });
      if (!completed) return;
      toast.success("User removed from organization");
      setRemoveConfirm(null);
      onUsersChanged();
    } catch (err: unknown) {
      if (err instanceof OrganizationAccessConflictError) {
        toast.error(changedElsewhereMessage("their access"));
        onUsersChanged();
      } else {
        toast.error(formatClientErrorMessage(err, "We couldn't remove user. Try again."));
      }
    } finally {
      setRemoving(false);
    }
  }

  async function handleAddUser(e: React.FormEvent) {
    e.preventDefault();
    const email = addEmail.trim();
    if (!email) return;
    setAddUserConfirm({ email, role: addRole });
  }

  async function handleConfirmAddUser() {
    if (!addUserConfirm) return;
    setAdding(true);
    try {
      const { email, role } = addUserConfirm;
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
        invited
          ? `Invitation sent to ${email}`
          : `User added as ${formatOrganizationRoleLabel(role)}`,
      );
      setAddEmail("");
      setAddUserConfirm(null);
      setShowAddForm(false);
      onUsersChanged();
    } catch (err: unknown) {
      toast.error(formatClientErrorMessage(err, "We couldn't add user. Try again."));
    } finally {
      setAdding(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Toolbar */}
      <div style={{ display: "flex", alignItems: "center" }}>
        <span style={{ fontSize: "var(--dg-fs-caption)", color: "var(--dg-color-text-muted)" }}>
          {users.length} user{users.length !== 1 ? "s" : ""}
        </span>
        <div style={{ flex: 1 }} />
        <Button
          className="dg-btn dg-btn-primary"
          style={{ padding: "7px 14px", fontSize: "var(--dg-fs-label)" }}
          onClick={() => setShowAddForm(!showAddForm)}
        >
          {showAddForm ? (
            "Cancel"
          ) : (
            <>
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Add
            </>
          )}
        </Button>
      </div>

      {/* Add user form */}
      {showAddForm && (
        <Form onSubmit={handleAddUser} style={{ ...sectionStyle, padding: 16 }}>
          <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <label style={labelStyle}>Email</label>
              <input
                className="dg-input"
                type="email"
                value={addEmail}
                onChange={(e) => setAddEmail(e.target.value)}
                placeholder="user@example.com"
                required
              />
            </div>
            <div style={{ minWidth: 120 }}>
              <label style={labelStyle}>Role</label>
              <CustomSelect
                value={addRole}
                options={[
                  { value: "user", label: "User" },
                  { value: "admin", label: "Admin" },
                  { value: "super_admin", label: "Super Admin" },
                ]}
                onChange={(v) => setAddRole(v as AssignableOrganizationRole)}
                style={{ width: "100%" }}
              />
            </div>
            <button
              type="submit"
              className="dg-btn dg-btn-primary"
              disabled={adding}
              style={{ fontSize: "var(--dg-fs-caption)" }}
            >
              <ButtonLoading loading={adding}>Add</ButtonLoading>
            </button>
          </div>
        </Form>
      )}

      {/* Users table */}
      <div style={{ ...sectionStyle, overflow: "visible" }}>
        <div>
          <table style={gmTableStyle}>
            <thead>
              <tr>
                <th style={gmHeaderStyle("Email")}>Email</th>
                <th style={gmHeaderStyle("Organization role")}>Organization role</th>
                <th style={gmHeaderStyle("Permissions")}>Permissions</th>
                <th style={gmHeaderStyle("Actions")}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ ...gmTdStyle, padding: 16 }}>
                    <EmptyState size="compact" title="No users found" />
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id}>
                    <td style={{ ...gmTdStyle, fontWeight: 600 }}>{u.email ?? "-"}</td>
                    <td style={gmTdStyle}>
                      <CustomSelect
                        value={u.orgRole}
                        options={[
                          { value: "user", label: "User" },
                          { value: "admin", label: "Admin" },
                          { value: "super_admin", label: "Super Admin" },
                        ]}
                        onChange={(v) => handleRoleChange(u.id, v as OrganizationRole)}
                        disabled={changingRole === u.id || roleChangeConfirm?.user.id === u.id}
                        fontSize={12}
                      />
                    </td>
                    <td
                      style={{
                        ...gmTdStyle,
                        fontSize: "var(--dg-fs-footnote)",
                        color: "var(--dg-color-text-muted)",
                      }}
                    >
                      {u.orgRole === "admin" ? (
                        <Hint
                          content={(
                            (u.adminPermissions && permissionsHint(u.adminPermissions)) ||
                            []
                          ).map(hint)}
                          disabled={!u.adminPermissions || !permissionsHint(u.adminPermissions)}
                        >
                          <Button
                            className="dg-btn dg-btn-ghost"
                            style={{ fontSize: "var(--dg-fs-footnote)", padding: "2px 6px" }}
                            onClick={() => setEditingPerms(u)}
                          >
                            {u.adminPermissions
                              ? formatPermissions(u.adminPermissions)
                              : "Configure"}
                          </Button>
                        </Hint>
                      ) : u.orgRole === "super_admin" ? (
                        "All"
                      ) : (
                        "-"
                      )}
                    </td>
                    <td style={gmTdStyle}>
                      {(onImpersonate && u.platformRole !== "gridmaster") ||
                      u.orgRole !== "super_admin" ? (
                        <div
                          style={{ position: "relative" }}
                          ref={openMenuId === u.id ? menuRef : undefined}
                        >
                          <Hint content={hint("More actions")}>
                            <Button
                              className="dg-btn dg-btn-ghost"
                              style={{ padding: "4px 8px", lineHeight: 1 }}
                              aria-label={`More actions for ${u.email ?? "this user"}`}
                              aria-haspopup="menu"
                              aria-expanded={openMenuId === u.id}
                              onClick={() => setOpenMenuId(openMenuId === u.id ? null : u.id)}
                            >
                              <svg
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <circle cx="12" cy="5" r="1" />
                                <circle cx="12" cy="12" r="1" />
                                <circle cx="12" cy="19" r="1" />
                              </svg>
                            </Button>
                          </Hint>
                          {openMenuId === u.id && (
                            <div
                              className="dg-menu"
                              style={{
                                position: "absolute",
                                top: "calc(100% + 4px)",
                                right: 0,
                                zIndex: 200,
                                minWidth: 150,
                              }}
                            >
                              {onImpersonate && u.platformRole !== "gridmaster" && (
                                <Button
                                  className="dg-menu-item"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    onImpersonate(u.id, orgId);
                                  }}
                                >
                                  <User size={13} />
                                  Impersonate
                                </Button>
                              )}
                              {u.orgRole === "admin" && (
                                <Button
                                  className="dg-menu-item"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    setEditingPerms(u);
                                  }}
                                >
                                  <svg
                                    width="13"
                                    height="13"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  >
                                    <circle cx="12" cy="12" r="3" />
                                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                                  </svg>
                                  Permissions
                                </Button>
                              )}
                              {u.orgRole !== "super_admin" && (
                                <>
                                  <div className="dg-menu-divider" />
                                  <Button
                                    className="dg-menu-item dg-menu-item--danger"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setRemoveConfirm(u);
                                    }}
                                  >
                                    <svg
                                      width="13"
                                      height="13"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    >
                                      <polyline points="3 6 5 6 21 6" />
                                      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                      <path d="M10 11v6" />
                                      <path d="M14 11v6" />
                                      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                                    </svg>
                                    Remove
                                  </Button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Permissions editor modal */}
      {editingPerms && (
        <PermissionsEditor
          title={`Admin permissions: ${[editingPerms.firstName, editingPerms.lastName].filter(Boolean).join(" ") || editingPerms.email || "User"}`}
          initialPermissions={editingPerms.adminPermissions}
          showPermissionCounter
          buildReview={(perms, initial) => {
            const changes = buildMembershipAccessChanges(
              { ...editingPerms, adminPermissions: initial },
              {
                orgRole: editingPerms.orgRole,
                adminPermissions: perms,
              },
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
          onSave={async (perms) => {
            const expectedUpdatedAt = editingPerms.updatedAt;
            if (!expectedUpdatedAt) {
              throw new Error(changedElsewhereMessage("their access"));
            }
            try {
              // A Gridmaster's permission change needs fresh proof (41d4, F-61).
              const completed = await stepUp.run(async (accessToken) => {
                await requireCredentialAssurance(accessToken);
                await updateOrganizationMembershipGuarded(
                  {
                    orgId,
                    userId: editingPerms.id,
                    expectedUpdatedAt,
                    adminPermissions: perms,
                  },
                  accessToken,
                );
              });
              if (!completed) return false;
              toast.success("Permissions updated");
              onUsersChanged();
            } catch (err) {
              if (err instanceof OrganizationAccessConflictError) {
                toast.error(changedElsewhereMessage("their permissions"));
                onUsersChanged();
                throw err;
              }
              throw err;
            }
          }}
          onClose={() => setEditingPerms(null)}
        />
      )}

      {/* Remove confirm */}
      {removeConfirm && !stepUp.dialog && (
        <ConfirmDialog
          icon={Trash2}
          title={`Remove ${removeConfirm.email ?? removeConfirm.id} from this organization?`}
          message={REMOVE_FROM_ORGANIZATION_MESSAGE}
          confirmLabel="Remove"
          variant="danger"
          isLoading={removing}
          onConfirm={handleRemove}
          onCancel={() => setRemoveConfirm(null)}
        />
      )}

      {roleChangeConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title={`Change ${roleChangeConfirm.user.email ?? "this user"} from ${formatOrganizationRoleLabel(roleChangeConfirm.user.orgRole)} to ${formatOrganizationRoleLabel(roleChangeConfirm.newRole)}?`}
          confirmLabel="Change access role"
          variant="warning"
          isLoading={changingRole === roleChangeConfirm.user.id}
          onConfirm={handleConfirmRoleChange}
          onCancel={() => setRoleChangeConfirm(null)}
        />
      )}

      {stepUp.dialog}
      {addUserConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title={`Add ${addUserConfirm.email} as ${formatOrganizationRoleLabel(addUserConfirm.role)}?`}
          message="If no account uses this email, it gets an invitation instead."
          confirmLabel="Add"
          variant="warning"
          isLoading={adding}
          onConfirm={handleConfirmAddUser}
          onCancel={() => setAddUserConfirm(null)}
        />
      )}
    </div>
  );
}
